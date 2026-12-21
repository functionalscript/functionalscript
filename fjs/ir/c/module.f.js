/**
 * The C emitter: a module that the [checker](../check/module.f.js) took, as
 * the text of one C translation unit, which clang or gcc compiles
 * ([c-backend.md](../../../doc/sasha-gil/ir/c-backend.md), slice c1).
 *
 * It reads the types that the checker answered, as the
 * [WASM emitter](../wasm/module.f.js) does, and maps each to what C has:
 *
 * - **A scalar is one C value.** A range is a `uint32_t` or an `int32_t`
 *   where it fits 32 bits, and a `uint64_t` or an `int64_t` where it does
 *   not, signed where it holds a negative integer. A float is a `double`, a
 *   closed brand is its width's integer, and a sum is its tag, a `uint32_t`:
 *   `bool` is `0` for `false` and `1` for `true`.
 * - **A product is its fields' values**, each a C value of its own, and
 *   `unit` and `never` are none. A local of a product is a local for each
 *   field. The checker takes no parameter and no result of more than one
 *   value, in this slice.
 * - **Integer arithmetic runs in an unsigned word**, as WASM's does: the
 *   wider of the words of the operands and of the result, or 64 bits for a
 *   shift whose count may reach 32. Unsigned arithmetic is modulo the word
 *   in C, and the checker's range of the result fits its word, so the cast
 *   to the result's type keeps the exact result. A shift's count is below
 *   its word's width by its range, and a divisor is never 0 by its own, so
 *   no operator is undefined in C.
 * - **A comparison runs in the word that [`compareIn`](../module.f.js)
 *   picks**, signed where an operand may be negative.
 * - **A value converts where it meets another type**, by a cast: where it
 *   is an operand, an argument, the value of a `br`, or where an arm or a
 *   body meets its `match`, `block` or function, and where a branch on a
 *   comparison narrowed a local. A literal is written in the type that it
 *   meets.
 * - **A term is statements, then expressions of its values.** The
 *   expressions read only locals and have no effect, so they may be read in
 *   any order. A call is a statement whose result goes to a local, so the
 *   calls of a term's operands run in the order that the IR gives, which C
 *   leaves unspecified for the arguments of one call.
 * - **Every local is declared once, at the top of its function**, and
 *   zeroed, so that a `goto` skips no declaration. A local is named for the
 *   IR's name with the number of its place in the function: `v3_x`.
 * - **A `match` of a `bool` is a `?:`** where neither arm has a statement,
 *   and an `if` that sets the match's locals where one has. A `block` is
 *   its body and a label after it, which a `br` sets the block's locals
 *   for and jumps to, and a `br` to `return` is a `return`.
 * - **A `loop` is a label, and its parameters are locals.** A `br` to it
 *   computes every next value into a local of its own before it sets any
 *   parameter, then jumps back to the label.
 * - **`trunc_sat` saturates to the range's word**, by a helper of the
 *   prelude, then clamps to each bound of the range inside that word.
 *   `to_bits` and `from_bits` copy the bits with `memcpy`, and `canon`
 *   gives the one NaN for every NaN.
 * - **A `trap` calls `fjsh_trap`** with the text of its site,
 *   `where: reason`, which prints it and aborts, in this slice.
 *
 * A function of the module is `static` unless the module exports it, and an
 * export keeps its name after `fjs_`, so a host calls `fjs_max`. The C
 * functions keep the module's order, after a prototype of each.
 *
 * Slice c1 takes scalars, products and sums alone: a module that imports an
 * interface, defines a type, has a constant, or exports a name that is no C
 * identifier is refused, and so is one with a code value or a `call_ref`,
 * with the function of the first one.
 *
 * @module
 *
 * @import { Checked, CheckedFn, Int, OpName, Type, Typed, TypedArm } from '../types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { OrderedMap } from '../../types/ordered_map/types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { _CType, _Code, _Decl, _EmitTerm, _Env, _Local, _Sequence, _Target } from './private.ts'
 */

import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { bitsOf } from '../../types/number/module.f.js'
import { isNegativeZero } from '../../types/number/is_negative_zero/module.f.js'
import { at, empty, fromEntries, setReplace } from '../../types/ordered_map/module.f.js'
import { error, ok } from '../../types/result/module.f.js'
import { concat } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { asInt, compareIn, equal, fits, i, inside, never, u } from '../module.f.js'

// types

/** The C type of a scalar. @type {(t: Type) => _CType} */
const ctype = t => {
    const x = asInt(t)
    if (x !== null) {
        const wide = fits(32)(x) ? '32' : '64'
        return x[1] < 0n ? `int${wide}_t` : `uint${wide}_t`
    }
    // A sum is its tag: the checker took no other scalar in this slice.
    return t[0] === 'f64' || t[0] === 'f64c' ? 'double' : 'uint32_t'
}

/**
 * The scalars of a value of `t`, each named and typed, in their order: a
 * product's are its fields', each named `name.k`, and `unit` and `never`
 * have none.
 *
 * @type {(name: string, t: Type) => readonly (readonly [string, Type])[]}
 */
const scalars = (name, t) =>
    t[0] === 'product' ? t[1].flatMap(([k, x]) => scalars(`${name}.${k}`, x))
    : t[0] === 'sum' && t[1].length === 0 ? []
    : [[name, t]]

/** The C types of a value of `t`. @type {(t: Type) => readonly _CType[]} */
const ctypes = t => scalars('', t).map(([, x]) => ctype(x))

// names

/** Whether a character may stand in a C identifier. @type {(c: string) => boolean} */
const identifierChar = c => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_'

/** A name as part of a C identifier: each character that may not stand in one is `_`. @type {(s: string) => string} */
const sanitize = s => s.split('').map(c => identifierChar(c) ? c : '_').join('')

/** Whether a name is a C identifier, which an export's name must be. @type {(s: string) => boolean} */
const isIdentifier = s => s.length > 0 && !(s[0] >= '0' && s[0] <= '9') && s.split('').every(identifierChar)

/** The C local of the name at `k`, the `k`th that its function declares. @type {(k: number, name: string) => string} */
const localName = (k, name) => `v${k}_${sanitize(name)}`

/** The locals of a value of `t`, named for its scalars, from the function's `k`th name on. @type {(k: number, name: string, t: Type) => readonly _Decl[]} */
const localsOf = (k, name, t) => scalars(name, t).map(([x, s], j) => [localName(k + j, x), ctype(s)])

/** The names of declarations. @type {(ds: readonly _Decl[]) => readonly string[]} */
const namesOf = ds => ds.map(([x]) => x)

// literals

/** An integer as C text: decimal below 0x1_0000, else hexadecimal. @type {(v: bigint) => string} */
const digits = v => v < 0x1_0000n ? `${v}` : `0x${v.toString(16)}`

/** An integer literal of a C word type, of a value that the type holds, or, for an unsigned word, a negative value modulo the word. @type {(ct: _CType, v: bigint) => string} */
const intLiteral = (ct, v) => {
    const bits = ct === 'int32_t' || ct === 'uint32_t' ? 32n : 64n
    if (ct === 'uint32_t' || ct === 'uint64_t') { return `UINT${bits}_C(${digits(v < 0n ? v + (1n << bits) : v)})` }
    if (v === -(1n << (bits - 1n))) { return `INT${bits}_MIN` }
    return v < 0n ? `(-INT${bits}_C(${digits(-v)}))` : `INT${bits}_C(${digits(v)})`
}

/**
 * A float literal: the shortest decimal that reads back as the float, which
 * C compilers round correctly, or its bits where it is not finite or is -0.
 *
 * @type {(v: number) => string}
 */
const floatLiteral = v => {
    if (!Number.isFinite(v) || isNegativeZero(v)) { return `fjsh_from_bits(UINT64_C(0x${bitsOf(v).toString(16)}))` }
    const s = `${v}`
    const text = s.includes('.') || s.includes('e') ? s : `${s}.0`
    return v < 0 ? `(${text})` : text
}

/** A literal as a value of `t`. @type {(t: Type, v: bigint | number) => string} */
const literal = (t, v) => typeof v === 'number' ? floatLiteral(v) : intLiteral(ctype(t), v)

/** A C string literal of text: `"` and `\` escaped, and any character outside printable ASCII a `?`. @type {(s: string) => string} */
const stringLiteral = s => `"${s.split('').map(c => c === '"' || c === '\\' ? `\\${c}` : c >= ' ' && c <= '~' ? c : '?').join('')}"`

// code

/** No code: no statement, no value and no name. @type {_Code} */
const none = { stmts: null, vals: [], locals: null, taken: 0, size: 0, dead: false }

/** Statements, each a line of C at `env`'s indent. @type {(env: _Env, lines: readonly string[]) => _Code} */
const lines = (env, ls) => ({ ...none, stmts: ls.map(x => `${env.indent}${x}`), size: ls.length })

/** Names that a function declares. @type {(decls: readonly _Decl[]) => _Code} */
const declares = decls => ({ ...none, locals: decls, taken: decls.length })

/** Values, of no statement. @type {(vals: readonly string[]) => _Code} */
const values = vals => ({ ...none, vals })

/**
 * Codes one after another: their statements and names in their order, and
 * the values of the last, which says whether a path runs past them. The
 * statements and names are lists, concatenated without a copy, which
 * `functionText` flattens once.
 *
 * @type {(...codes: readonly _Code[]) => _Code}
 */
const seq = (...codes) => codes.reduce((a, b) => ({
    stmts: concat(a.stmts)(b.stmts),
    vals: b.vals,
    locals: concat(a.locals)(b.locals),
    taken: a.taken + b.taken,
    size: a.size + b.size,
    dead: b.dead,
}), none)

/** A code that no path runs past, with no value. @type {(c: _Code) => _Code} */
const ended = c => ({ ...c, vals: [], dead: true })

/** Assignments of values to locals, in their order. @type {(env: _Env, names: readonly string[], vals: readonly string[]) => _Code} */
const assign = (env, names, vals) => lines(env, names.map((x, k) => `${x} = ${vals[Number(k)]};`))

/** An expression as `to`, from `from`: a cast where the two differ. @type {(from: _CType, to: _CType, x: string) => string} */
const cast = (from, to, x) => from === to ? x : `(${to})${x}`

/** The values of a value of `from` as one of `to`, a type that holds it. @type {(vals: readonly string[], from: Type, to: Type) => readonly string[]} */
const convert = (vals, from, to) => {
    const a = ctypes(from)
    const b = ctypes(to)
    return vals.map((x, k) => cast(a[Number(k)], b[Number(k)], x))
}

/** The env of the terms after `taken` more names. @type {(env: _Env, taken: number) => _Env} */
const after = (env, taken) => ({ ...env, next: env.next + taken })

/** The env of the statements one level in, as an arm's are. @type {(env: _Env) => _Env} */
const deeper = env => ({ ...env, indent: `${env.indent}    ` })

/**
 * The first number of each group of `sizes`, numbered in order from `start`
 * on, by a list that grows at its head and is turned once.
 *
 * @type {(start: number, sizes: readonly number[]) => readonly number[]}
 */
const offsets = (start, sizes) => toArray(sizes.reduce(
    ({ from, list }, n) => ({ from: from + n, list: { first: from, tail: list } }),
    { from: start, list: /** @type {List<number>} */ (null) }).list).toReversed()

/**
 * Terms in their order, each as a value of the type beside it, their
 * statements one after another, and the values of each. None is dead: the
 * checker takes no term that gives no value where a value is used.
 *
 * `value` is `valueOf`, handed in since the two call each other.
 *
 * @type {(value: (env: _Env, x: Typed, to: Type) => _Code, env: _Env, parts: readonly (readonly [Typed, Type])[]) => _Sequence}
 */
const sequenceBy = (value, env, parts) => {
    const { code, each } = parts.reduce(
        (done, [x, to]) => {
            const c = value(after(env, done.code.taken), x, to)
            return { code: seq(done.code, c), each: { first: c.vals, tail: done.each } }
        },
        { code: none, each: /** @type {List<readonly string[]>} */ (null) })
    const all = toArray(each).toReversed()
    return { code: { ...code, vals: all.flat() }, each: all }
}

/**
 * A term as a value of `to`, a type that holds the term's: a literal is
 * written in `to`'s type, a `make` writes each field as a value of `to`'s,
 * and any other term is cast to it.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, x: Typed, to: Type) => _Code}
 */
const valueOf = (emitTerm, env, [type, t], to) => {
    if (t[0] === 'lit') { return values([literal(to, /** @type {bigint | number} */ (t[2]))]) }
    if (t[0] === 'make') {
        // The checker types a `make` as a product, which only a product of the same fields holds.
        assert(to[0] === 'product', to)
        const fields = to[1]
        return sequenceBy((e, x, y) => valueOf(emitTerm, e, x, y), env, t[1].map(([, x], j) => /** @type {const} */ ([x, fields[Number(j)][1]]))).code
    }
    const c = emitTerm(env, [type, t])
    return c.dead ? c : { ...c, vals: convert(c.vals, type, to) }
}

/**
 * Terms in their order, each as a value of the type beside it, by
 * `valueOf`.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, parts: readonly (readonly [Typed, Type])[]) => _Sequence}
 */
const sequence = (emitTerm, env, parts) => sequenceBy((e, x, to) => valueOf(emitTerm, e, x, to), env, parts)

/**
 * A call: its result in a fresh local named for the function, where it has
 * one. The checker takes a function of one value at most, so no result is
 * a `struct` in this slice.
 *
 * @type {(env: _Env, name: string, result: Type, call: string) => _Code}
 */
const called = (env, name, result, call) => {
    if (equal(result, never)) { return ended(lines(env, [`${call};`])) }
    const [c] = ctypes(result)
    if (c === undefined) { return lines(env, [`${call};`]) }
    const local = localName(env.next, name)
    return seq(declares([[local, c]]), lines(env, [`${local} = ${call};`]), values([local]))
}

// operators

/** The C operator of an integer or float operator of two operands. @type {(name: OpName) => string} */
const binary = name => {
    switch (name) {
        case 'add': { return '+' }
        case 'sub': { return '-' }
        case 'mul': { return '*' }
        case 'div': { return '/' }
        case 'rem': { return '%' }
        case 'and': { return '&' }
        case 'or': { return '|' }
        case 'xor': { return '^' }
        case 'shl': { return '<<' }
        case 'shr': { return '>>' }
        case 'eq': { return '==' }
        case 'lt': { return '<' }
        default: { return '<=' }
    }
}

/** The helper name of a word: `s32`, `u32`, `s64` or `u64`. @type {(ct: _CType) => string} */
const suffix = ct => `${ct[0] === 'i' ? 's' : 'u'}${ct.includes('32') ? '32' : '64'}`

/**
 * `trunc_sat` of a float to `t`: the prelude's truncation that saturates to
 * the word of `t`, then a clamp to the bounds of `t`, where one lies inside
 * the word's.
 *
 * @type {(t: Int, x: string) => string}
 */
const truncSat = (t, x) => {
    const ct = ctype(t)
    const bits = ct.includes('32') ? 32 : 64
    const [, lo, hi] = t[1] < 0n ? i(bits) : u(bits)
    const cut = `fjsh_trunc_sat_${suffix(ct)}(${x})`
    return t[1] > lo || t[2] < hi ? `fjsh_clamp_${suffix(ct)}(${cut}, ${intLiteral(ct, t[1])}, ${intLiteral(ct, t[2])})` : cut
}

/** One value of an operator's operands, by its index. @type {(each: readonly (readonly string[])[], k: number) => string} */
const operand = (each, k) => each[Number(k)][0]

/**
 * An operator: its operands, each a value of the type that it runs in, then
 * the C expression, cast to the result's type.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, type: Type, name: OpName, args: readonly Typed[]) => _Code}
 */
const operator = (emitTerm, env, type, name, args) => {
    /** The operands as values of `types`, then `f` of their expressions. @type {(types: readonly Type[], f: (each: readonly (readonly string[])[]) => string) => _Code} */
    const run = (types, f) => {
        const { code, each } = sequence(emitTerm, env, args.map((x, k) => /** @type {const} */ ([x, types[Number(k)]])))
        return { ...code, vals: [f(each)] }
    }
    const own = args.map(([t]) => t)
    if (name === 'trunc_sat') {
        // The checker types `trunc_sat` as the range that it saturates to.
        assert(type[0] === 'int', type)
        return run(own, each => truncSat(type, operand(each, 0)))
    }
    // A closed brand is its width's integer; `as` is a value of its result's type.
    if (name === 'code_unit_of' || name === 'unit7_of' || name === 'id6_of' || name === 'as') { return run([type], each => operand(each, 0)) }
    if (name === 'canon') { return run(own, each => `fjsh_canon(${operand(each, 0)})`) }
    if (name === 'from_bits') { return run([u(64)], each => `fjsh_from_bits(${operand(each, 0)})`) }
    const ints = args.flatMap(([t]) => {
        const x = asInt(t)
        return x === null ? [] : [x]
    })
    if (name === 'float') { return run(own, each => `(double)${operand(each, 0)}`) }
    if (ints.length === 0) {
        switch (name) {
            case 'neg': { return run(own, each => `(-${operand(each, 0)})`) }
            case 'abs': { return run(own, each => `__builtin_fabs(${operand(each, 0)})`) }
            case 'sqrt': { return run(own, each => `__builtin_sqrt(${operand(each, 0)})`) }
            case 'to_bits': { return run(own, each => `fjsh_to_bits(${operand(each, 0)})`) }
            case 'eq': case 'lt': case 'le': { return run(own, each => `(uint32_t)(${operand(each, 0)} ${binary(name)} ${operand(each, 1)})`) }
            default: { return run(own, each => `(${operand(each, 0)} ${binary(name)} ${operand(each, 1)})`) }
        }
    }
    if (name === 'eq' || name === 'lt' || name === 'le') {
        // Both operands are of the word's type, so that C compares them as that word: signed where either may be negative.
        const { bits, signed } = assertNotNullish(compareIn(ints[0], ints[1]))
        const w = signed ? i(bits) : u(bits)
        return run([w, w], each => `(uint32_t)(${operand(each, 0)} ${binary(name)} ${operand(each, 1)})`)
    }
    // Integer operators answer an integer: the checker typed the result as one.
    const result = /** @type {Int} */ (type)
    // A shift whose count may reach 32 runs in 64 bits, as WASM's does.
    const wideShift = (name === 'shl' || name === 'shr') && ints[1][2] >= 32n
    const bits = [result, ...ints].some(x => !fits(32)(x)) || wideShift ? 64 : 32
    /** @type {_CType} */
    const uw = bits === 32 ? 'uint32_t' : 'uint64_t'
    // A C conversion to an unsigned word is modulo the word, so each operand is cast to it from its own type, and a literal is written in it.
    const types = args.map(([x, [tag]]) => tag === 'lit' ? (bits === 32 ? u(32) : u(64)) : x)
    return run(types, each => cast(uw, ctype(result), `(${types.map((x, k) => cast(ctype(x), uw, operand(each, k))).join(` ${binary(name)} `)})`))
}

// terms

/**
 * The value of a `match` of a `bool`, or of one arm: the operand's
 * statements, then a `?:` where neither arm has a statement, else an `if`
 * whose arms set the match's locals, named `match`.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, type: Type, operand: Typed, arms: readonly TypedArm[]) => _Code}
 */
const match = (emitTerm, env, type, operand, arms) => {
    const c = emitTerm(env, operand)
    const rest = after(env, c.taken)
    if (arms.length === 1) { return seq(c, valueOf(emitTerm, rest, arms[0][2], type)) }
    const [[, , yes], [, , no]] = arms[0][0].includes('true') ? arms : [arms[1], arms[0]]
    const [cond] = c.vals
    const inner = deeper(rest)
    const a = valueOf(emitTerm, inner, yes, type)
    const b = valueOf(emitTerm, after(inner, a.taken), no, type)
    if (!a.dead && !b.dead && a.size === 0 && b.size === 0) {
        return { ...seq(c, a, b), vals: a.vals.map((x, k) => `(${cond} ? ${x} : ${b.vals[Number(k)]})`) }
    }
    const results = localsOf(env.next + c.taken + a.taken + b.taken, 'match', type)
    const names = namesOf(results)
    /** An arm's statements, then its values into the match's locals. @type {(x: _Code) => _Code} */
    const arm = x => x.dead ? { ...x, dead: false } : seq(x, assign(inner, names, x.vals))
    const all = seq(c, lines(rest, [`if (${cond}) {`]), arm(a), lines(rest, ['} else {']), arm(b), lines(rest, ['}']), declares(results))
    return a.dead && b.dead ? ended(all) : { ...all, vals: names }
}

/** A `return` of a function's value, or of none. @type {(vals: readonly string[]) => string} */
const returned = vals => vals.length === 0 ? 'return;' : `return ${vals[0]};`

/** A `br`: its value into the target's locals, then a jump, or a `return`. @type {(emitTerm: _EmitTerm, env: _Env, target: _Target, value: Typed) => _Code} */
const br = (emitTerm, env, target, value) => {
    switch (target[0]) {
        case 'block': {
            const [, label, results, type] = target
            const v = valueOf(emitTerm, env, value, type)
            return ended(seq(v, assign(env, results, v.vals), lines(env, [`goto ${label};`])))
        }
        case 'return': {
            const [, type] = target
            const v = valueOf(emitTerm, env, value, type)
            return ended(seq(v, lines(env, [returned(v.vals)])))
        }
        default: {
            const [, label, params] = target
            // The checker takes a `br` to a loop only with a `make` of the loop's parameters.
            const [, t] = value
            assert(t[0] === 'make', t)
            const { code, each } = sequence(emitTerm, env, t[1].map(([, x], j) => /** @type {const} */ ([x, params[Number(j)][1]])))
            const names = params.flatMap(([ns]) => ns)
            const vals = each.flat()
            // A value that is its parameter's own needs no local; every other one is computed before any parameter is set.
            const changed = names.flatMap((x, k) => vals[Number(k)] === x ? [] : [/** @type {const} */ ([x, vals[Number(k)], k])])
            const ctypesOf = params.flatMap(([, x]) => ctypes(x))
            const temps = changed.map(([x, , k], j) => /** @type {_Decl} */ ([localName(env.next + code.taken + j, `next.${x}`), ctypesOf[Number(k)]]))
            return ended(seq(
                code,
                declares(temps),
                lines(env, [
                    ...changed.map(([, v], j) => `${temps[Number(j)][0]} = ${v};`),
                    ...changed.map(([x], j) => `${x} = ${temps[Number(j)][0]};`),
                    `goto ${label};`,
                ]),
            ))
        }
    }
}

/** @type {_EmitTerm} */
const term = (env, [type, t]) => {
    switch (t[0]) {
        case 'lit': { return valueOf(term, env, [type, t], type) }
        case 'get': {
            const [names, bound] = assertNotNullish(at(t[1])(env.locals))
            return values(convert(names, bound, type))
        }
        case 'let': {
            const [, name, value, body] = t
            const v = term(env, value)
            const holds = localsOf(env.next + v.taken, name, value[0])
            const names = namesOf(holds)
            const b = term({ ...after(env, v.taken + holds.length), locals: setReplace(name)(/** @type {_Local} */ ([names, value[0]]))(env.locals) }, body)
            return seq(v, declares(holds), assign(env, names, v.vals), b)
        }
        case 'op': { return operator(term, env, type, t[1], t[2]) }
        case 'call': {
            const [, , name, args] = t
            const callee = assertNotNullish(at(name)(env.functions))
            const { code, each } = sequence(term, env, args.map((x, k) => /** @type {const} */ ([x, callee.params[Number(k)]])))
            return seq(code, called(after(env, code.taken), name, callee.result, `${callee.symbol}(${each.flat().join(', ')})`))
        }
        case 'make': { return sequence(term, env, t[1].map(([, x]) => /** @type {const} */ ([x, x[0]]))).code }
        case 'field': {
            const [, e, name] = t
            const [of] = e
            // The checker reads a field of a product only.
            assert(of[0] === 'product', of)
            const k = of[1].findIndex(([f]) => f === name)
            const start = of[1].slice(0, k).flatMap(([, f]) => ctypes(f)).length
            const c = term(env, e)
            return { ...c, vals: c.vals.slice(start, start + ctypes(type).length) }
        }
        case 'variant': {
            const [, sum, name, payload] = t
            return { ...term(env, payload), vals: [intLiteral('uint32_t', BigInt(sum[1].findIndex(([k]) => k === name)))] }
        }
        case 'match': { return match(term, env, type, t[1], t[2]) }
        case 'block': {
            const [, label, , body] = t
            const results = localsOf(env.next, label, type)
            const names = namesOf(results)
            const cLabel = `L${env.next + results.length}_${sanitize(label)}`
            const inner = { ...after(env, results.length + 1), labels: setReplace(label)(/** @type {_Target} */ (['block', cLabel, names, type]))(env.labels) }
            const b = valueOf(term, inner, body, type)
            const all = seq(declares([...results, [cLabel, null]]), b, b.dead ? none : assign(env, names, b.vals), lines(env, [`${cLabel}:;`]))
            return equal(type, never) ? ended(all) : { ...all, vals: names }
        }
        case 'loop': {
            const [, label, params, body] = t
            const firsts = sequence(term, env, params.map(([, x, first]) => /** @type {const} */ ([first, x])))
            const groups = params.map(([k, x]) => scalars(k, x))
            const firstOf = offsets(env.next + firsts.code.taken, groups.map(g => g.length))
            const own = params.map(([k, x], j) => localsOf(firstOf[Number(j)], k, x))
            const slots = params.map(([, x], j) => /** @type {_Local} */ ([namesOf(own[Number(j)]), x]))
            const declared = own.flat()
            const cLabel = `L${env.next + firsts.code.taken + declared.length}_${sanitize(label)}`
            const locals = params.reduce((ls, [k], j) => setReplace(k)(slots[Number(j)])(ls), env.locals)
            const inner = { ...after(env, firsts.code.taken + declared.length + 1), locals, labels: setReplace(label)(/** @type {_Target} */ (['loop', cLabel, slots]))(env.labels) }
            const b = valueOf(term, inner, body, type)
            return seq(firsts.code, declares([...declared, [cLabel, null]]), assign(env, namesOf(declared), firsts.each.flat()), lines(env, [`${cLabel}:;`]), b)
        }
        case 'br': { return br(term, env, assertNotNullish(at(t[1])(env.labels)), t[2]) }
        // the only term left in this slice: a `trap`
        default: {
            // `refusal` took no other term.
            assert(t[0] === 'trap', t)
            return ended(lines(env, [`fjsh_trap(${stringLiteral(`${env.where}: ${t[1]}`)});`]))
        }
    }
}

// refusals

/**
 * Why slice c1 takes no value of `t`, or `null`: a code value. A sealed type
 * needs an interface or a definition, which `refusal` refuses first.
 *
 * @type {(t: Type) => string | null}
 */
const typeRefusal = t =>
    t[0] === 'code' ? 'a code value'
    : t[0] === 'product' || t[0] === 'sum' ? t[1].map(([, x]) => typeRefusal(x)).find(x => x !== null) ?? null
    : null

/**
 * The first construct of a typed term that slice c1 takes not, or `null`: a
 * value of a type that it takes not, or a `call_ref`, whose callee is such
 * a value. A string literal, a call of an interface and a constant need an
 * import or a constant, which `refusal` refuses first.
 *
 * @type {(x: Typed) => string | null}
 */
const refusalIn = ([type, t]) =>
    typeRefusal(type) ?? (t[0] === 'call_ref' ? 'a call_ref' : null) ?? inside(t).map(refusalIn).find(x => x !== null) ?? null

/** Why slice c1 takes not a function, or `null`. @type {(f: CheckedFn) => string | null} */
const fnRefusal = f =>
    f.params.map(([, x]) => typeRefusal(x)).find(x => x !== null) ?? typeRefusal(f.result) ?? refusalIn(f.body)

/** Why slice c1 takes not a module, or `null`. @type {(m: Checked) => string | null} */
const refusal = m => {
    if (m.imports.length > 0) { return `the module imports ${m.imports[0][0]}` }
    if (m.defines !== undefined) { return 'the module defines types' }
    if (m.constants.length > 0) { return `the module has the constant ${m.constants[0][0]}` }
    const named = m.exports.find(x => !isIdentifier(x))
    if (named !== undefined) { return `the export ${named} is no C identifier` }
    const found = m.functions.map(([name, f]) => {
        const r = fnRefusal(f)
        return r === null ? null : `${name}: ${r}`
    }).find(x => x !== null)
    return found ?? null
}

// functions and modules

/**
 * The prelude of every translation unit: the C headers it needs, a note of
 * how to compile it, and the helpers that the functions call.
 */
export const prelude = [
    '/* Written by fjs/ir/c. Compile with -ffp-contract=off, so that a float operator rounds as WASM\'s does. */',
    '#include <stdint.h>',
    '#include <stdio.h>',
    '#include <stdlib.h>',
    '#include <string.h>',
    '',
    '__attribute__((noreturn, cold, unused)) static void fjsh_trap(const char *where) {',
    '    fprintf(stderr, "trap: %s\\n", where);',
    '    abort();',
    '}',
    '__attribute__((unused)) static inline uint64_t fjsh_to_bits(double x) { uint64_t b; memcpy(&b, &x, sizeof b); return b; }',
    '__attribute__((unused)) static inline double fjsh_from_bits(uint64_t b) { double x; memcpy(&x, &b, sizeof x); return x; }',
    '__attribute__((unused)) static inline double fjsh_canon(double x) { return x != x ? fjsh_from_bits(UINT64_C(0x7ff8000000000000)) : x; }',
    '__attribute__((unused)) static inline int32_t fjsh_trunc_sat_s32(double x) { return x != x ? 0 : x <= -2147483648.0 ? INT32_MIN : x >= 2147483648.0 ? INT32_MAX : (int32_t)x; }',
    '__attribute__((unused)) static inline uint32_t fjsh_trunc_sat_u32(double x) { return x != x || x <= -1.0 ? 0 : x >= 4294967296.0 ? UINT32_MAX : (uint32_t)x; }',
    '__attribute__((unused)) static inline int64_t fjsh_trunc_sat_s64(double x) { return x != x ? 0 : x <= -9223372036854775808.0 ? INT64_MIN : x >= 9223372036854775808.0 ? INT64_MAX : (int64_t)x; }',
    '__attribute__((unused)) static inline uint64_t fjsh_trunc_sat_u64(double x) { return x != x || x <= -1.0 ? 0 : x >= 18446744073709551616.0 ? UINT64_MAX : (uint64_t)x; }',
    '__attribute__((unused)) static inline int32_t fjsh_clamp_s32(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }',
    '__attribute__((unused)) static inline uint32_t fjsh_clamp_u32(uint32_t v, uint32_t lo, uint32_t hi) { return v < lo ? lo : v > hi ? hi : v; }',
    '__attribute__((unused)) static inline int64_t fjsh_clamp_s64(int64_t v, int64_t lo, int64_t hi) { return v < lo ? lo : v > hi ? hi : v; }',
    '__attribute__((unused)) static inline uint64_t fjsh_clamp_u64(uint64_t v, uint64_t lo, uint64_t hi) { return v < lo ? lo : v > hi ? hi : v; }',
].join('\n')

/**
 * The C parameters of a function, for each of its parameters: one for each
 * scalar, named for it with its place among them all: `p0_a`.
 *
 * @type {(f: CheckedFn) => readonly (readonly _Decl[])[]}
 */
const paramsOf = f => {
    const groups = f.params.map(([k, x]) => scalars(k, x))
    const firstOf = offsets(0, groups.map(g => g.length))
    return groups.map((g, j) => g.map(([n, y], k) => /** @type {_Decl} */ ([`p${firstOf[Number(j)] + k}_${sanitize(n)}`, ctype(y)])))
}

/** @type {OrderedMap<_Local>} */
const noLocals = empty

/** @type {OrderedMap<_Target>} */
const noLabels = empty

/** A function's C text: its head, then its locals, its statements and its return. @type {(env: _Env, f: CheckedFn, head: string) => string} */
const functionText = (env, f, head) => {
    const params = paramsOf(f)
    const locals = fromEntries(f.params.map(([k, x], j) => /** @type {const} */ ([k, /** @type {_Local} */ ([namesOf(params[Number(j)]), x])])))
    const body = valueOf(term, { ...env, locals, labels: setReplace('return')(/** @type {_Target} */ (['return', f.result]))(noLabels) }, f.body, f.result)
    const declared = toArray(body.locals).flatMap(([x, ct]) => ct === null ? [] : [`    ${ct} ${x} = 0;`])
    // A `void` function ends with no `return`, and one whose body ends on no path tells C so.
    const last = ctypes(f.result).length === 0 ? [] : body.dead ? ['__builtin_unreachable();'] : [returned(body.vals)]
    return [`${head} {`, ...declared, ...toArray(body.stmts), ...last.map(x => `    ${x}`), '}'].join('\n')
}

/**
 * A module that the checker took as the text of one C translation unit: the
 * prelude, a prototype of each function, then each function, or why slice c1 takes not the module.
 *
 * @type {(m: Checked) => Result<string, string>}
 */
export const emit = m => {
    const why = refusal(m)
    if (why !== null) { return error(`${why}: not in slice c1 of the C emitter`) }
    const exported = fromEntries(m.exports.map(x => /** @type {const} */ ([x, true])))
    const callees = m.functions.map(([name, f], k) => /** @type {const} */ ([name, {
        symbol: at(name)(exported) !== null ? `fjs_${name}` : `f${k}_${sanitize(name)}`,
        params: f.params.map(([, x]) => x),
        result: f.result,
    }]))
    const functions = fromEntries(callees)
    /** The C head of a function: its result, its name and its parameters. @type {(name: string, f: CheckedFn) => string} */
    const headOf = (name, f) => {
        const { symbol } = assertNotNullish(at(name)(functions))
        const [result = 'void'] = ctypes(f.result)
        const params = paramsOf(f).flat()
        const list = params.length === 0 ? 'void' : params.map(([x, ct]) => `${ct} ${x}`).join(', ')
        return `${at(name)(exported) !== null ? '' : 'static '}${result} ${symbol}(${list})`
    }
    const heads = m.functions.map(([name, f]) => headOf(name, f))
    const bodies = m.functions.map(([name, f], k) => functionText({ locals: noLocals, labels: noLabels, next: 0, functions, where: name, indent: '    ' }, f, heads[Number(k)]))
    return ok([prelude, '', ...heads.map(x => `${x};`), '', bodies.join('\n\n'), ''].join('\n'))
}
