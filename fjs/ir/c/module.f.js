/**
 * The C emitter: a module that the [checker](../check/module.f.js) took, as
 * the text of one C translation unit, or of several (`emitUnits`), which
 * clang or gcc compiles
 * ([c-backend.md](../../../doc/sasha-gil/ir/c-backend.md), slices c1 to c3
 * and c6).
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
 * - **Every local is declared once, at the top of its function**, so that
 *   a `goto` skips no declaration, and with no value: each path sets a local
 *   before it reads it, and one that ends in a call that does not return is
 *   ended for C too. A zero there would be a second store of each local,
 *   which clang's time for a function grows as the square of. A local is
 *   named for the IR's name with the number of its place in the function:
 *   `v3_x`.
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
 *   `where: reason`, which keeps it in `fjs_trap_reason` and jumps to
 *   the host's catch point, `fjs_catch` (choice C2 A): before each call into
 *   the program, the host sets `fjs_catch` to a `sigjmp_buf` of its own that
 *   it `sigsetjmp`ed, and sets the one before back after the call, so a
 *   host function that calls into the program again catches that entry's
 *   traps itself. Nothing between the trap and the catch point has
 *   anything to clean up: the host recovers the heap from its roots, as it
 *   does for WASM. A host function fails by `fjs_fail`, which traps the
 *   same way. With no catch point set, a trap prints its text and aborts.
 *
 * A function of the module is `static` unless the module exports it, and an
 * export keeps its name after `fjs_`, so a host calls `fjs_max`. The C
 * functions keep the module's order, after a prototype of each.
 *
 * - **A sealed value is its carrier**, a `uint64_t` for an `i64` carrier
 *   and a `uint32_t` for an `i32` one, which the interface that names the
 *   type, or the module that defines it, gives. `seal`, `unseal` and
 *   `release` are the value itself. A `match` of one calls the type's
 *   `kind` once, into a local, and tests it in an `if` chain.
 * - **A function of an interface is a C function that the host defines**,
 *   declared `extern` after the prelude as `fjsi_`, then the length of its
 *   ABI's name, that name and its own, each character that is no letter or
 *   digit written `_`, its code in hex and `_`, so that two functions never
 *   share a name: `fjsi_12_test_3a_host_read`.
 *
 *   A function of the same ABI and name is one of the host: interfaces
 *   that share the ABI must declare it alike. A constant of an interface
 *   is an `extern const` of the same name.
 * - **A constant of the module is a `static`** for each scalar, named
 *   `fjsc_`, its place and its name, which `fjs_init` sets, one constant at
 *   a time in their order, and a guarded one has a `ready` flag, which
 *   `fjs_init` sets after it and each read tests first, trapping with
 *   `name read before init` where it is not set. State is static, one
 *   program in a process (c-backend.md, choice C4).
 * - **A code value is a `uint32_t` index into `fjst_code`**, the static
 *   table of the functions whose code a term takes, in the module's order,
 *   beside `fjst_signature`, the number of each one's C pointer type. A
 *   `call_ref` keeps the callee's index in a local, evaluates the
 *   arguments, traps where the index is past the table or its function's
 *   pointer type is not the code type's, then calls the entry cast to that
 *   type (choice C6): the checker proves neither, and a call of a function
 *   through a pointer of another type is undefined in C.
 *
 * - **The memory is the program's own** (choice C3): `fjs_start` reserves
 *   4 GiB of addresses and a guard page past them with `mmap`, and makes
 *   as many pages touchable as hold the data segment, which it copies to
 *   `data_base`, `0x100`. L0's `Memory` is the memory prelude's functions,
 *   `fjsm_load32` and the like, `memcpy`s at `fjsm_memory` plus the
 *   address, so an address past the memory faults, as it traps in WASM,
 *   with no check in the code; `copy` checks both ranges first.
 * - **A string literal is a static**, once for each type and spelling: its
 *   bits where its type's encoding packs it short, its encoding's static
 *   tag ORed with the address of a block of the data segment, its length
 *   then its UTF-16 units, eight-aligned, where it is longer, and else, set
 *   by `fjs_start`, what the type's maker, a function of the host, answers
 *   of the address and the count of its units in the segment.
 *
 * What a C compiler can not see by itself, the C says:
 *
 * - **A constant or a string literal whose value is known** before the
 *   program runs ([`known`](./known/module.f.js)) is a `static const`, not
 *   a static that `fjs_init` or `fjs_start` sets.
 * - **A function that only computes, or only reads**, has
 *   `__attribute__((const))` or `__attribute__((pure))` on its prototype
 *   ([`effects`](./effects/module.f.js)).
 * - **A test of a tag above bit 31**, `(x & mask) == tag`, is a test of the
 *   field shifted down, so that a chain of them is a test of a range.
 *
 * The emitter refuses a module that exports `start`, since `fjs_start`
 * starts the program.
 *
 * @module
 *
 * @import { Checked, CheckedFn, Int, Interface, OpName, Param, Sealed, Type, Typed, TypedArm } from '../types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Ready } from '../pipeline/types.ts'
 * @import { OrderedMap } from '../../types/ordered_map/types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { _CType, _Callee, _Code, _Constant, _Decl, _EmitTerm, _Env, _Literal, _Local, _Pieces, _Sealed, _Sequence, _Target } from './private.ts'
 * @import { Known } from './known/types.ts'
 */

import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { bitsOf } from '../../types/number/module.f.js'
import { isNegativeZero } from '../../types/number/is_negative_zero/module.f.js'
import { at, empty, fromEntries, setReplace } from '../../types/ordered_map/module.f.js'
import { error, ok } from '../../types/result/module.f.js'
import { concat } from '../../types/list/module.f.js'
import { stringToList } from '../../text/utf16/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { asInt, compareIn, definedBy, equal, fits, i, inside, interfacesOf, never, u } from '../module.f.js'
import { effectsOf } from './effects/module.f.js'
import { knownOf } from './known/module.f.js'

// types

/** The C type of a scalar that is no sealed value. @type {(t: Type) => _CType} */
const wordType = t => {
    const x = asInt(t)
    if (x !== null) {
        const wide = fits(32)(x) ? '32' : '64'
        return x[1] < 0n ? `int${wide}_t` : `uint${wide}_t`
    }
    // A sum is its tag, and a code value its index in the table.
    return t[0] === 'f64' || t[0] === 'f64c' ? 'double' : 'uint32_t'
}

/**
 * The C type of a scalar: a sealed value's is its carrier's word, which the
 * interface that names the type gives, and any other's is its word.
 *
 * @type {(sealed: _Sealed, t: Type) => _CType}
 */
const ctype = (sealed, t) => t[0] === 'sealed'
    ? assertNotNullish(at(t[2])(assertNotNullish(at(t[1])(sealed)))).carrier === 'i64' ? 'uint64_t' : 'uint32_t'
    : wordType(t)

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

/** Whether a value of `t` is one scalar by the kind of `t` alone. @type {(t: Type) => boolean} */
const isOneScalar = t => t[0] !== 'product' && t[0] !== 'sum'

/** The C types of a value of `t`. @type {(sealed: _Sealed, t: Type) => readonly _CType[]} */
const ctypes = (sealed, t) => isOneScalar(t) ? [ctype(sealed, t)] : scalars('', t).map(([, x]) => ctype(sealed, x))

// names

/** Whether a UTF-16 unit may stand in a C identifier: a letter, a digit or `_`. @type {(c: number) => boolean} */
const identifierUnit = c => (c >= 0x61 && c <= 0x7A) || (c >= 0x41 && c <= 0x5A) || (c >= 0x30 && c <= 0x39) || c === 0x5F

/** Whether a character may stand in a C identifier. @type {(c: string) => boolean} */
const identifierChar = c => identifierUnit(c.charCodeAt(0))

/** Whether each unit of a text may stand in a C identifier, as those of most names may. @type {(s: string) => boolean} */
const isPlain = s => {
    for (let k = 0; k < s.length; k += 1) {
        if (!identifierUnit(s.charCodeAt(k))) { return false }
    }
    return true
}

/** A name as part of a C identifier: each character that may not stand in one is `_`. @type {(s: string) => string} */
const sanitize = s => isPlain(s) ? s : s.split('').map(c => identifierChar(c) ? c : '_').join('')

/**
 * A name as part of a C identifier, one to one: a letter or a digit stays,
 * and any other character, `_` too, is `_`, its code in hex and `_`.
 *
 * @type {(s: string) => string}
 */
const encoded = s => s.split('').map(c => identifierChar(c) && c !== '_' ? c : `_${c.charCodeAt(0).toString(16)}_`).join('')

/** Whether a name is a C identifier. @type {(s: string) => boolean} */
const isIdentifier = s => s.length > 0 && !(s[0] >= '0' && s[0] <= '9') && isPlain(s)

/**
 * The names whose `fjs_` name is not an export's: the emitter's own, in
 * `program.h`, and the C host's, in [`host.h`](./host/host.h) and
 * [`effects.h`](./host/effects.h), which a program is built with. `start` is
 * not here, since `refusal` takes it not.
 *
 * @type {readonly string[]}
 */
const reserved = [
    'catch', 'fail', 'memory_base', 'trap_reason',
    'array', 'bigint', 'bigint_i64', 'number', 'object', 'root', 'string', 'string_ascii', 'thrown', 'write',
    'is_function', 'kind', 'units',
    'exit_code', 'options', 'run_effect', 'string_utf8',
]

/**
 * The C name of an export: `fjs_` and its name where that is a C
 * identifier that is not `reserved`, as `fjs_max`, and else `fjsx_` and its
 * name `encoded`, as `fjsx_any_2e_host_5f_kind` of `any.host_kind` and
 * `fjsx_write` of `write`. No `fjsx_` name starts with `fjs_`, so no two
 * exports share a C name, and none has the name of a part of the program or
 * its host.
 *
 * @type {(name: string) => string}
 */
export const exportName = name => isIdentifier(name) && !reserved.includes(name) ? `fjs_${name}` : `fjsx_${encoded(name)}`

/** The C local of the name at `k`, the `k`th that its function declares. @type {(k: number, name: string) => string} */
const localName = (k, name) => `v${k}_${sanitize(name)}`

/** The locals of a value of `t`, named for its scalars, from the function's `k`th name on. @type {(sealed: _Sealed, k: number, name: string, t: Type) => readonly _Decl[]} */
const localsOf = (sealed, k, name, t) => isOneScalar(t) ? [[localName(k, name), ctype(sealed, t)]] : scalars(name, t).map(([x, s], j) => [localName(k + j, x), ctype(sealed, s)])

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
const literal = (t, v) => typeof v === 'number' ? floatLiteral(v) : intLiteral(wordType(t), v)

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

/** The values of a value of `from` as one of `to`, a type that holds it. @type {(sealed: _Sealed, vals: readonly string[], from: Type, to: Type) => readonly string[]} */
const convert = (sealed, vals, from, to) => {
    if (from === to) { return vals }
    const a = ctypes(sealed, from)
    const b = ctypes(sealed, to)
    // most values are of the C types already
    return a.every((x, k) => x === b[Number(k)]) ? vals : vals.map((x, k) => cast(a[Number(k)], b[Number(k)], x))
}

/** The env of the terms after `taken` more names. @type {(env: _Env, taken: number) => _Env} */
const after = (env, taken) => taken === 0 ? env : { ...env, next: env.next + taken }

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
    if (t[0] === 'lit' && typeof t[2] !== 'string') { return values([literal(to, t[2])]) }
    if (t[0] === 'make') {
        // The checker types a `make` as a product, which only a product of the same fields holds.
        assert(to[0] === 'product', to)
        const fields = to[1]
        return sequenceBy((e, x, y) => valueOf(emitTerm, e, x, y), env, t[1].map(([, x], j) => /** @type {const} */ ([x, fields[Number(j)][1]]))).code
    }
    const c = emitTerm(env, [type, t])
    if (c.dead) { return c }
    const vals = convert(env.module.sealed, c.vals, type, to)
    return vals === c.vals ? c : { ...c, vals }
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
    // C is told that no path runs past it, so that it reads no local there that the path did not set.
    if (equal(result, never)) { return ended(lines(env, [`${call};`, '__builtin_unreachable();'])) }
    const [c] = ctypes(env.module.sealed, result)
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
    const ct = wordType(t)
    const bits = ct.includes('32') ? 32 : 64
    const [, lo, hi] = t[1] < 0n ? i(bits) : u(bits)
    const cut = `fjsh_trunc_sat_${suffix(ct)}(${x})`
    return t[1] > lo || t[2] < hi ? `fjsh_clamp_${suffix(ct)}(${cut}, ${intLiteral(ct, t[1])}, ${intLiteral(ct, t[2])})` : cut
}

/** One value of an operator's operands, by its index. @type {(each: readonly (readonly string[])[], k: number) => string} */
const operand = (each, k) => each[Number(k)][0]

/** How many of the low bits of a positive integer are zeros, from `k` on. @type {(x: bigint, k: bigint) => bigint} */
const lowZeros = (x, k) => ((x >> k) & 1n) === 1n ? k : lowZeros(x, k + 1n)

/** The integer of a typed literal, or `null`. @type {(x: Typed) => bigint | null} */
const integerOf = ([, t]) => t[0] === 'lit' && typeof t[2] === 'bigint' ? t[2] : null

/** A literal of its own range. @type {(v: bigint) => Typed} */
const exactly = v => [['int', v, v], ['lit', ['int', v, v], v]]

/**
 * The operands of `eq` where it tests a field of a 64-bit word by a mask,
 * `(x & mask) == tag`, as those of the test of the field shifted down,
 * `((x >> k) & low) == (tag >> k)`: a C compiler tests a chain of such tags
 * as a range, and each constant is small. Only for a mask that is one run
 * of bits, reaches past bit 31, and holds every bit of the tag.
 *
 * @type {(args: readonly Typed[]) => readonly Typed[]}
 */
const fieldTest = args => {
    const [[, x], tagged] = args
    const tag = integerOf(tagged)
    if (x[0] !== 'op' || x[1] !== 'and' || tag === null) { return args }
    const [word, masked] = x[2]
    const mask = integerOf(masked)
    if (mask === null || mask <= 0xffff_ffffn || tag < 0n || (tag & mask) !== tag) { return args }
    const k = lowZeros(mask, 0n)
    const low = mask >> k
    if (k === 0n || (low & (low + 1n)) !== 0n) { return args }
    /** @type {Typed} */
    const field = [['int', 0n, low], ['op', 'and', [[u(64), ['op', 'shr', [word, exactly(k)]]], exactly(low)]]]
    return [field, exactly(tag >> k)]
}

/**
 * An operator: its operands, each a value of the type that it runs in, then
 * the C expression, cast to the result's type.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, type: Type, name: OpName, args: readonly Typed[]) => _Code}
 */
const operator = (emitTerm, env, type, name, given) => {
    const args = name === 'eq' ? fieldTest(given) : given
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
    // A sealed value and the bits of its carrier are one C value.
    if (name === 'unseal' || name === 'release') { return run([args[0][0]], each => operand(each, 0)) }
    // A code value and its index in the table are one `uint32_t`.
    if (name === 'code_bits' || name === 'code_at') { return run([args[0][0]], each => operand(each, 0)) }
    if (name === 'seal') { return run([ctype(env.module.sealed, type) === 'uint64_t' ? u(64) : u(32)], each => operand(each, 0)) }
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
    return run(types, each => cast(uw, wordType(result), `(${types.map((x, k) => cast(wordType(x), uw, operand(each, k))).join(` ${binary(name)} `)})`))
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
    const results = localsOf(env.module.sealed, env.next + c.taken + a.taken + b.taken, 'match', type)
    const names = namesOf(results)
    /** An arm's statements, then its values into the match's locals. @type {(x: _Code) => _Code} */
    const arm = x => x.dead ? { ...x, dead: false } : seq(x, assign(inner, names, x.vals))
    const all = seq(c, lines(rest, [`if (${cond}) {`]), arm(a), lines(rest, ['} else {']), arm(b), lines(rest, ['}']), declares(results))
    return a.dead && b.dead ? ended(all) : { ...all, vals: names }
}

/** A function that a term calls: of the module, `self` or the name it defines, or of an interface that it imports. @type {(env: _Env, module: string, name: string) => _Callee} */
const calleeOf = (env, module, name) => assertNotNullish(at(name)(assertNotNullish(at(module)(env.module.modules))))

/**
 * The value of a `match` of a sealed type: the operand in a local, named
 * `match`, where it is no `get`, which each arm's name reads, then its tag,
 * which the type's `kind` answers, in a local named for the operand,
 * `v.kind`, where an arm tests it, and an `if` chain whose last arm is the
 * `else`, each arm setting the match's locals.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, type: Type, operand: Typed, arms: readonly TypedArm[]) => _Code}
 */
const sealedMatch = (emitTerm, env, type, operand, arms) => {
    const [of, x] = operand
    // `term` hands this a `match` of a sealed type alone.
    assert(of[0] === 'sealed', of)
    const { variants, kind } = assertNotNullish(at(of[2])(assertNotNullish(at(of[1])(env.module.sealed))))
    const c = emitTerm(env, operand)
    const named = x[0] === 'get' ? x[1] : 'match'
    const kept = x[0] === 'get' ? [] : localsOf(env.module.sealed, env.next + c.taken, named, of)
    const slot = x[0] === 'get' ? c.vals[0] : kept[0][0]
    const keep = seq(c, declares(kept), x[0] === 'get' ? none : assign(env, [slot], c.vals))
    const rest = after(env, keep.taken)
    /** The env of an arm, where its name reads the operand. @type {(e: _Env, binder: string | null) => _Env} */
    const scoped = (e, binder) =>
        binder === null ? e : { ...e, locals: setReplace(binder)(/** @type {_Local} */ ([[slot], of]))(e.locals) }
    if (arms.length === 1) { return seq(keep, valueOf(emitTerm, scoped(rest, arms[0][1]), arms[0][2], type)) }
    // The checker takes a `match` only of a sealed type that names its kind.
    const reader = calleeOf(env, of[1], assertNotNullish(kind))
    const [tagType] = ctypes(env.module.sealed, reader.result)
    const tag = localName(rest.next, `${named}.kind`)
    const read = seq(declares([[tag, tagType]]), lines(rest, [`${tag} = ${reader.symbol}(${slot});`]))
    const inner = deeper(after(rest, read.taken))
    const bodies = arms.reduce(
        ({ taken, list }, [, binder, body]) => {
            const b = valueOf(emitTerm, scoped(after(inner, taken), binder), body, type)
            return { taken: taken + b.taken, list: { first: b, tail: list } }
        },
        { taken: 0, list: /** @type {List<_Code>} */ (null) })
    const codes = toArray(bodies.list).toReversed()
    const results = localsOf(env.module.sealed, inner.next + bodies.taken, 'match', type)
    const names = namesOf(results)
    const tags = fromEntries(variants.map((v, j) => /** @type {const} */ ([v, j])))
    /** The test of an arm: its tag is one of the arm's variants. @type {(vs: readonly string[]) => string} */
    const test = vs => vs.map(v => `${tag} == ${intLiteral(tagType, BigInt(assertNotNullish(at(v)(tags))))}`).join(' || ')
    const chain = codes.map((b, k) => seq(
        lines(rest, [k === 0 ? `if (${test(arms[0][0])}) {` : k === codes.length - 1 ? '} else {' : `} else if (${test(arms[Number(k)][0])}) {`]),
        b.dead ? { ...b, dead: false } : seq(b, assign(inner, names, b.vals)),
    ))
    const all = seq(keep, read, ...chain, lines(rest, ['}']), declares(results))
    return codes.every(b => b.dead) ? ended(all) : { ...all, vals: names }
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
            const ctypesOf = params.flatMap(([, x]) => ctypes(env.module.sealed, x))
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

/**
 * The key of a string literal: its type's module and name, and its
 * spelling. The checker types a string literal as a sealed type, and two
 * that differ only in the variants they hold are one literal.
 *
 * @type {(t: Type, s: string) => string}
 */
const literalKey = (t, s) => {
    assert(t[0] === 'sealed', t)
    return `${t[1]}\u0000${t[2]}\u0000${s}`
}

/** The C type of a pointer to a function of `params` and `result`, as a cast writes it. @type {(sealed: _Sealed, params: readonly Type[], result: Type) => string} */
const pointerType = (sealed, params, result) => {
    const [r = 'void'] = ctypes(sealed, result)
    const ps = params.flatMap(x => ctypes(sealed, x))
    return `${r} (*)(${ps.length === 0 ? 'void' : ps.join(', ')})`
}

/**
 * A `call_ref`: the callee's index in a local, named `code`, then the
 * arguments, then a check that the index is in the table and that its
 * function has the code type's signature, which traps where it has not,
 * then the call through the table's pointer, cast to that signature. The
 * checker proves neither (c-backend.md, choice C6), and a call through a
 * pointer of another type is undefined in C.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, type: Type, callee: Typed, args: readonly Typed[]) => _Code}
 */
const callRef = (emitTerm, env, type, callee, args) => {
    const [of] = callee
    // The checker takes a `call_ref` of a code value alone.
    assert(of[0] === 'code', of)
    const c = emitTerm(env, callee)
    const slot = localName(env.next + c.taken, 'code')
    const kept = seq(c, declares([[slot, 'uint32_t']]), assign(env, [slot], c.vals))
    const { code, each } = sequence(emitTerm, after(env, kept.taken), args.map((x, k) => /** @type {const} */ ([x, of[1][Number(k)][1]])))
    const rest = after(env, kept.taken + code.taken)
    const pointer = pointerType(env.module.sealed, of[1].map(([, x]) => x), of[2])
    const signature = at(pointer)(env.module.signatures)
    const wrong = stringLiteral(`${env.module.where}: call_ref of no function of its type`)
    if (signature === null || env.module.tableSize === 0) {
        const trapped = seq(kept, code, lines(rest, [`fjsh_trap(${wrong});`]))
        // The checker takes the call as one that answers, so what follows it reads a value, which no run reaches.
        return equal(type, never) ? ended(trapped) : { ...trapped, vals: ctypes(env.module.sealed, type).map(() => '0') }
    }
    const check = lines(rest, [`if (${slot} >= UINT32_C(${env.module.tableSize}) || fjst_signature[${slot}] != UINT32_C(${signature})) { fjsh_trap(${wrong}); }`])
    return seq(kept, code, check, called(rest, 'call_ref', type, `((${pointer})fjst_code[${slot}])(${each.flat().join(', ')})`))
}

/** @type {_EmitTerm} */
const term = (env, [type, t]) => {
    switch (t[0]) {
        case 'lit': {
            const v = t[2]
            // A string literal is a static of its own.
            return typeof v === 'string' ? values([assertNotNullish(at(literalKey(type, v))(env.module.literals))]) : valueOf(term, env, [type, t], type)
        }
        case 'get': {
            const [names, bound] = assertNotNullish(at(t[1])(env.locals))
            return values(convert(env.module.sealed, names, bound, type))
        }
        case 'let': {
            const [, name, value, body] = t
            const v = term(env, value)
            const holds = localsOf(env.module.sealed, env.next + v.taken, name, value[0])
            const names = namesOf(holds)
            const b = term({ ...after(env, v.taken + holds.length), locals: setReplace(name)(/** @type {_Local} */ ([names, value[0]]))(env.locals) }, body)
            return seq(v, declares(holds), assign(env, names, v.vals), b)
        }
        case 'op': { return operator(term, env, type, t[1], t[2]) }
        case 'call': {
            const [, module, name, args] = t
            const callee = calleeOf(env, module, name)
            const { code, each } = sequence(term, env, args.map((x, k) => /** @type {const} */ ([x, callee.params[Number(k)]])))
            const text = `${callee.symbol}(${each.flat().join(', ')})`
            // A function that gives back its argument answers nothing, and the call's value is that argument's.
            return callee.returns === null
                ? seq(code, called(after(env, code.taken), name, callee.result, text))
                : seq(code, lines(env, [`${text};`]), values(each[Number(callee.returns)]))
        }
        case 'make': { return sequence(term, env, t[1].map(([, x]) => /** @type {const} */ ([x, x[0]]))).code }
        case 'field': {
            const [, e, name] = t
            const [of] = e
            // The checker reads a field of a product only.
            assert(of[0] === 'product', of)
            const k = of[1].findIndex(([f]) => f === name)
            const start = of[1].slice(0, k).flatMap(([, f]) => ctypes(env.module.sealed, f)).length
            const c = term(env, e)
            return { ...c, vals: c.vals.slice(start, start + ctypes(env.module.sealed, type).length) }
        }
        case 'variant': {
            const [, sum, name, payload] = t
            return { ...term(env, payload), vals: [intLiteral('uint32_t', BigInt(sum[1].findIndex(([k]) => k === name)))] }
        }
        case 'match': { return t[1][0][0] === 'sealed' ? sealedMatch(term, env, type, t[1], t[2]) : match(term, env, type, t[1], t[2]) }
        case 'block': {
            const [, label, , body] = t
            const results = localsOf(env.module.sealed, env.next, label, type)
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
            const own = params.map(([k, x], j) => localsOf(env.module.sealed, firstOf[Number(j)], k, x))
            const slots = params.map(([, x], j) => /** @type {_Local} */ ([namesOf(own[Number(j)]), x]))
            const declared = own.flat()
            const cLabel = `L${env.next + firsts.code.taken + declared.length}_${sanitize(label)}`
            const locals = params.reduce((ls, [k], j) => setReplace(k)(slots[Number(j)])(ls), env.locals)
            const inner = { ...after(env, firsts.code.taken + declared.length + 1), locals, labels: setReplace(label)(/** @type {_Target} */ (['loop', cLabel, slots]))(env.labels) }
            const b = valueOf(term, inner, body, type)
            return seq(firsts.code, declares([...declared, [cLabel, null]]), assign(env, namesOf(declared), firsts.each.flat()), lines(env, [`${cLabel}:;`]), b)
        }
        case 'br': { return br(term, env, assertNotNullish(at(t[1])(env.labels)), t[2]) }
        case 'code': { return values([intLiteral('uint32_t', BigInt(assertNotNullish(at(t[1])(env.module.codes))))]) }
        case 'call_ref': { return callRef(term, env, type, t[1], t[2]) }
        case 'constant': {
            const [, module, name] = t
            const [names, bound, ready] = assertNotNullish(at(name)(assertNotNullish(at(module)(env.module.constants))))
            const read = values(convert(env.module.sealed, names, bound, type))
            return ready === null ? read : seq(lines(env, [`if (!${ready}) { fjsh_trap(${stringLiteral(`${env.module.where}: ${name} read before init`)}); }`]), read)
        }
        // the only term left: a `trap`
        default: {
            // `refusal` took no other term.
            assert(t[0] === 'trap', t)
            return ended(lines(env, [`fjsh_trap(${stringLiteral(`${env.module.where}: ${t[1]}`)});`]))
        }
    }
}

// refusals


/**
 * Why the C emitter takes not what the pass pipeline answered, or `null`: a
 * module made ready for another target, or one that exports `start`, whose
 * C name `fjs_start` is the program's start.
 *
 * @type {(ready: Ready) => string | null}
 */
const refusal = ({ profile: { target }, module: m }) => {
    if (target !== 'c') { return `a module made ready for ${target}` }
    // The checker takes no function named `init`, the WASM module's own export, so only `start` would share an entry's name.
    return m.exports.includes('start') ? 'the export start would be fjs_start, which starts the program' : null
}

// functions and modules

/** The C headers that every translation unit includes, after a note of how to compile it. @type {readonly string[]} */
const includes = [
    '/* Written by fjs/ir/c. Compile with -ffp-contract=off, so that a float operator rounds as WASM\'s does. */',
    '#include <stdint.h>',
    '#include <stdio.h>',
    '#include <stdlib.h>',
    '#include <string.h>',
    '#include <setjmp.h>',
]

/** The catch point of traps, `fjsh_trap` and `fjs_fail`, defined, `fjsh_trap` with `linkage` before it. @type {(linkage: string) => readonly string[]} */
const trapsDefined = linkage => [
    'sigjmp_buf *fjs_catch = 0;',
    'const char *fjs_trap_reason = 0;',
    `__attribute__((noreturn, cold)) ${linkage}void fjsh_trap(const char *where) {`,
    '    fjs_trap_reason = where;',
    '    if (fjs_catch != 0) { siglongjmp(*fjs_catch, 1); }',
    '    fprintf(stderr, "trap with no catch: %s\\n", where);',
    '    abort();',
    '}',
    '__attribute__((noreturn, cold)) void fjs_fail(const char *why) { fjsh_trap(why); }',
]

/** The helpers that the functions call. @type {readonly string[]} */
const helpers = [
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
]

/**
 * The prelude of a module that is one translation unit: the C headers it
 * needs, a note of how to compile it, the catch point of traps, `fjs_fail`,
 * and the helpers that the functions call.
 */
export const prelude = [...includes, ...trapsDefined('static '), ...helpers].join('\n')

/**
 * The prelude of the shared header of a module of several translation
 * units: what `prelude` defines, declared, and the helpers, which each unit
 * has of its own.
 */
const sharedPrelude = [
    ...includes,
    '',
    'extern sigjmp_buf *fjs_catch;',
    'extern const char *fjs_trap_reason;',
    '__attribute__((noreturn, cold)) void fjsh_trap(const char *where);',
    '__attribute__((noreturn, cold)) void fjs_fail(const char *why);',
    ...helpers,
].join('\n')

/** The bytes of a page of the memory, as WASM's. @type {number} */
const pageBytes = 0x1_0000

/** The pages that the memory may grow to: 4 GiB, all that a `u(32)` address reaches. @type {number} */
const maxPages = 0x1_0000

/**
 * The memory of a module that imports L0's `Memory` or has string
 * literals, after the prelude: one buffer at `fjsm_memory`, of
 * `fjsm_pages` pages (c-backend.md, choice C3). `fjsm_reserve` reserves 4
 * GiB of addresses and a guard page past them, none of which a process may
 * touch, and `fjsm_grow` lets it touch more pages, so an address past the
 * memory, read or written by up to 8 bytes, is a fault of the hardware, as
 * it is a trap in WASM, with no check in the code: `fjsm_reserve`
 * installs a handler of `SIGSEGV` and `SIGBUS` that traps, as `fjsh_trap`
 * does, where the fault's address is in the reserved addresses, and hands
 * any other fault, and a signal that a program sent, to what was there
 * before it, a handler or the default action (choice C2, guard pages A). A stack overflow is such a fault, which c5 settles.
 * A C compiler may drop a load whose value nothing uses, and with it the
 * fault, where WASM traps: a debug build checks each address first, and
 * that check stays.
 * `copy` checks both of
 * its ranges first, as WASM's does, since `memmove` would write some bytes
 * before a fault, and would not fault where it copies none.
 *
 * A debug build checks each address of a load and a store first, by
 * `fjsm_check`, as WASM's engine does, so that a load whose value nothing
 * uses traps too (choice C2, debug A).
 *
 * Where `part` is `header` or `owner`, the memory of a module of several
 * translation units: what the shared header declares, and the helpers that
 * each unit has of its own, or what the unit that owns the state defines.
 *
 * @type {(debug: boolean, part?: 'unit' | 'header' | 'owner') => string}
 */
const memoryText = (debug, part = 'unit') => {
    /** What a load or a store of `n` bytes checks first: in a debug build, its address. @type {(n: number) => string} */
    const check = n => debug ? `fjsm_check(a, ${n}); ` : ''
    const linkage = part === 'unit' ? 'static ' : ''
    /** @type {readonly string[]} */
    const head = ['#include <signal.h>', '#include <sys/mman.h>', '']
    /** @type {readonly string[]} */
    const state = [
        `${linkage}uint8_t *fjsm_memory = 0;`,
        `${linkage}uint32_t fjsm_pages = 0;`,
    ]
    /** @type {readonly string[]} */
    const owned = [
        'static struct sigaction fjsm_before[2];',
        '__attribute__((unused)) static void fjsm_fault(int s, siginfo_t *info, void *context) {',
        '    uint8_t *a = (uint8_t *)info->si_addr;',
        '    // A signal that a program sent has no access that runs again, and no address.',
        '    // macOS gives a sent `SIGBUS`, and on arm64 a sent `SIGSEGV`, the code of a fault, so there it is taken as one.',
        '    int sent = info->si_code <= 0 || info->si_code == SI_USER;',
        `    if (!sent && fjsm_memory != 0 && a >= fjsm_memory && a < fjsm_memory + ((size_t)${maxPages} + 1) * ${pageBytes}) { fjsh_trap("memory: out of bounds"); }`,
        '    struct sigaction *before = &fjsm_before[s == SIGBUS];',
        '    // `SIG_DFL` and `SIG_IGN` are no functions to call, whatever the flags are.',
        '    if (before->sa_handler != SIG_DFL && before->sa_handler != SIG_IGN) {',
        '        if (before->sa_flags & SA_SIGINFO) { before->sa_sigaction(s, info, context); } else { before->sa_handler(s); }',
        '        return;',
        '    }',
        '    if (sent && before->sa_handler == SIG_IGN) { return; }',
        '    // No handler takes it, so the default action ends the process, for an ignored fault too: its access would run again without end, as on macOS.',
        '    signal(s, SIG_DFL);',
        '    raise(s);',
        '}',
        `__attribute__((unused)) ${linkage}int32_t fjsm_grow(uint32_t n) {`,
        '    uint32_t old = fjsm_pages;',
        `    if ((uint64_t)old + n > UINT64_C(${maxPages})) { return -1; }`,
        `    if (n != 0 && mprotect(fjsm_memory + (size_t)old * ${pageBytes}, (size_t)n * ${pageBytes}, PROT_READ | PROT_WRITE) != 0) { return -1; }`,
        '    fjsm_pages = old + n;',
        '    return (int32_t)old;',
        '}',
        `__attribute__((unused)) static void fjsm_reserve(uint32_t pages) {`,
        `    void *p = mmap(0, ((size_t)${maxPages} + 1) * ${pageBytes}, PROT_NONE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);`,
        '    if (p == MAP_FAILED) { fjsh_trap("memory: no addresses to reserve"); }',
        '    fjsm_memory = (uint8_t *)p;',
        '    struct sigaction fault;',
        '    memset(&fault, 0, sizeof fault);',
        '    fault.sa_sigaction = fjsm_fault;',
        '    // on the thread\'s alternate stack where it has one, so that a stack overflow reaches the handler before ours too',
        '    fault.sa_flags = SA_SIGINFO | SA_NODEFER | SA_ONSTACK;',
        '    sigemptyset(&fault.sa_mask);',
        '    if (sigaction(SIGSEGV, &fault, &fjsm_before[0]) != 0 || sigaction(SIGBUS, &fault, &fjsm_before[1]) != 0) { fjsh_trap("memory: no handler of faults"); }',
        '    if (fjsm_grow(pages) < 0) { fjsh_trap("memory: no pages to start with"); }',
        '}',
    ]
    const size = /** @type {const} */ ('__attribute__((unused)) static inline uint32_t fjsm_size(void) { return fjsm_pages; }')
    const base = 'uint8_t *fjs_memory_base(void) { return fjsm_memory; }'
    /** @type {readonly string[]} */
    const accesses = [
        ...(debug ? [`static inline void fjsm_check(uint32_t a, uint32_t n) { if ((uint64_t)a + n > (uint64_t)fjsm_pages * ${pageBytes}) { fjsh_trap("memory: out of bounds"); } }`] : []),
        `__attribute__((unused)) static inline uint32_t fjsm_load8(uint32_t a) { ${check(1)}uint8_t v; memcpy(&v, fjsm_memory + a, 1); return v; }`,
        `__attribute__((unused)) static inline uint32_t fjsm_load16(uint32_t a) { ${check(2)}uint16_t v; memcpy(&v, fjsm_memory + a, 2); return v; }`,
        `__attribute__((unused)) static inline uint32_t fjsm_load32(uint32_t a) { ${check(4)}uint32_t v; memcpy(&v, fjsm_memory + a, 4); return v; }`,
        `__attribute__((unused)) static inline uint64_t fjsm_load64(uint32_t a) { ${check(8)}uint64_t v; memcpy(&v, fjsm_memory + a, 8); return v; }`,
        `__attribute__((unused)) static inline void fjsm_store8(uint32_t a, uint32_t v) { ${check(1)}uint8_t x = (uint8_t)v; memcpy(fjsm_memory + a, &x, 1); }`,
        `__attribute__((unused)) static inline void fjsm_store16(uint32_t a, uint32_t v) { ${check(2)}uint16_t x = (uint16_t)v; memcpy(fjsm_memory + a, &x, 2); }`,
        `__attribute__((unused)) static inline void fjsm_store32(uint32_t a, uint32_t v) { ${check(4)}memcpy(fjsm_memory + a, &v, 4); }`,
        `__attribute__((unused)) static inline void fjsm_store64(uint32_t a, uint64_t v) { ${check(8)}memcpy(fjsm_memory + a, &v, 8); }`,
        `__attribute__((unused)) static inline void fjsm_copy(uint32_t to, uint32_t from, uint32_t n) {`,
        `    uint64_t size = (uint64_t)fjsm_pages * ${pageBytes};`,
        '    if ((uint64_t)to + n > size || (uint64_t)from + n > size) { fjsh_trap("memory: copy out of bounds"); }',
        '    memmove(fjsm_memory + to, fjsm_memory + from, n);',
        '}',
        '_Static_assert(__BYTE_ORDER__ == __ORDER_LITTLE_ENDIAN__, "the memory of fjs/ir/c is little-endian, as the memory of WASM is");',
    ]
    const lines = part === 'unit' ? [...head, ...state, ...owned, size, base, ...accesses]
        : part === 'owner' ? [...head, ...state, ...owned, base]
        : ['extern uint8_t *fjsm_memory;', 'extern uint32_t fjsm_pages;', 'int32_t fjsm_grow(uint32_t n);', size, ...accesses]
    return lines.join('\n')
}

/** The memory of a release build. */
export const memoryPrelude = memoryText(false)

/**
 * The C parameters of a function, for each of its parameters: one for each
 * scalar, named for it with its place among them all: `p0_a`.
 *
 * @type {(sealed: _Sealed, f: { readonly params: readonly Param[] }) => readonly (readonly _Decl[])[]}
 */
const paramsOf = (sealed, f) => {
    const groups = f.params.map(([k, x]) => scalars(k, x))
    const firstOf = offsets(0, groups.map(g => g.length))
    return groups.map((g, j) => g.map(([n, y], k) => /** @type {_Decl} */ ([`p${firstOf[Number(j)] + k}_${sanitize(n)}`, ctype(sealed, y)])))
}

/** @type {OrderedMap<_Local>} */
const noLocals = empty

/** @type {OrderedMap<_Target>} */
const noLabels = empty

/** A function of C: its head, then the locals of `code`, its statements and `last`. @type {(head: string, code: _Code, last: readonly string[]) => string} */
const blockText = (head, code, last) => {
    const declared = toArray(code.locals).flatMap(([x, ct]) => ct === null ? [] : [`    ${ct} ${x};`])
    return [`${head} {`, ...declared, ...toArray(code.stmts), ...last.map(x => `    ${x}`), '}'].join('\n')
}

/** A function's C text: its head, then its locals, its statements and its return. @type {(env: _Env, f: CheckedFn, head: string) => string} */
const functionText = (env, f, head) => {
    const params = paramsOf(env.module.sealed, f)
    const locals = fromEntries(f.params.map(([k, x], j) => /** @type {const} */ ([k, /** @type {_Local} */ ([namesOf(params[Number(j)]), x])])))
    const body = valueOf(term, { ...env, locals, labels: setReplace('return')(/** @type {_Target} */ (['return', f.result]))(noLabels) }, f.body, f.result)
    // A `void` function ends with no `return`, and one whose body ends on no path tells C so.
    const last = ctypes(env.module.sealed, f.result).length === 0 ? [] : body.dead ? ['__builtin_unreachable();'] : [returned(body.vals)]
    return blockText(head, body, last)
}

/**
 * The C name of a function or a constant of an interface: `fjsi_`, the length of its
 * ABI's name, encoded, then that name and its own, so that no two pairs
 * share one.
 *
 * @type {(abi: string, name: string) => string}
 */
const importName = (abi, name) => {
    const a = encoded(abi)
    return `fjsi_${a.length}_${a}_${encoded(name)}`
}

/** Where the data segment starts in the memory: past 256 bytes, which no address of a literal shares with `0`, as the counting host's does. @type {number} */
const dataBase = 0x100

/** The string literals of a typed term, each with its type, as a list. @type {(x: Typed) => List<readonly [Type, string]>} */
const literalsOf = ([type, t]) => t[0] === 'lit' && typeof t[2] === 'string'
    ? [[type, t[2]]]
    : inside(t).reduce((list, x) => concat(list)(literalsOf(x)), /** @type {List<readonly [Type, string]>} */ (null))

/**
 * The string literals of a module, each once for its type and spelling, in
 * the order that they first stand, functions first: the static that holds
 * each, the C function of the host that makes it from its units in the data
 * segment, or its bits where its type's encoding packs it short or points
 * at a block of the segment, and the bytes of the segment, where a block is
 * eight-aligned and a run of units for a maker is not, as the WASM
 * emitter's are.
 *
 * @type {(interfaces: readonly (readonly [string, Interface])[], sealed: _Sealed, m: Checked) => { readonly literals: readonly _Literal[], readonly bytes: readonly number[] }}
 */
const literalsIn = (interfaces, sealed, m) => {
    const written = toArray([...m.functions.map(([, f]) => f.body), ...m.constants.map(([, c]) => c.value)].reduce(
        (list, x) => concat(list)(literalsOf(x)), /** @type {List<readonly [Type, string]>} */ (null)))
    const keys = written.map(([t, v]) => literalKey(t, v))
    const firsts = fromEntries(keys.map((k, j) => /** @type {const} */ ([k, j])).toReversed())
    const unique = written.filter((_, j) => at(keys[Number(j)])(firsts) === j)
    const byName = fromEntries(interfaces)
    const shapes = unique.map(([type, v]) => {
        // `literalKey` took only a sealed type, whose interface names its maker.
        const [, module, name] = /** @type {Sealed} */ (type)
        const literal = assertNotNullish(assertNotNullish(at(name)(assertNotNullish(at(module)(sealed)))).literal)
        const units = toArray(stringToList(v))
        const { encoding } = literal
        const tag = encoding?.shortTags[Number(units.length)]
        const maker = encoding === undefined ? importName(assertNotNullish(at(literal.module)(byName)).abi, literal.member) : null
        /** @type {readonly number[]} */
        const payload = encoding === undefined ? units.flatMap(x => [x % 0x100, Math.floor(x / 0x100)])
            : tag === undefined ? [...[0, 8, 16, 24].map(shift => (units.length >>> shift) & 0xff), ...units.flatMap(x => [x % 0x100, Math.floor(x / 0x100)])]
            : []
        const bits = encoding === undefined ? null
            : tag === undefined ? encoding.staticTag
            : units.reduce((box, x, k) => box | (BigInt(x) << (encoding.unitShift + BigInt(16 * k))), tag)
        return { type, v, units: units.length, maker, payload, bits, block: encoding !== undefined && tag === undefined }
    })
    // Each literal's offset in the segment: past the one before, and eight-aligned where it is a block.
    const placed = shapes.reduce(({ end, list }, x) => {
        const at8 = x.block ? Math.ceil(end / 8) * 8 : end
        return { end: at8 + x.payload.length, list: { first: at8, tail: list } }
    }, { end: 0, list: /** @type {List<number>} */ (null) })
    const offsets = toArray(placed.list).toReversed()
    const bytes = toArray(shapes.reduce((list, x, j) => {
        const before = j === 0 ? 0 : offsets[Number(j - 1)] + shapes[Number(j - 1)].payload.length
        // A block is eight-aligned, so fewer than 8 bytes pad it.
        return concat(list)([...[0, 0, 0, 0, 0, 0, 0].slice(0, offsets[Number(j)] - before), ...x.payload])
    }, /** @type {List<number>} */ (null)))
    return {
        literals: shapes.map(({ type, v, units, maker, bits, block }, j) => ({
            key: literalKey(type, v),
            type,
            symbol: `fjsl_${j}`,
            maker,
            units,
            address: dataBase + offsets[Number(j)],
            bits,
            block,
        })),
        bytes,
    }
}

/**
 * `fjs_start`, which the host calls once before `fjs_init`, and which every
 * module has, so that no host asks whether it does. Where the module has
 * a memory, it reserves
 * the memory and lets the program touch as many pages as hold the data
 * segment at `data_base`, at least one, copies the segment there, and sets
 * the static of each string literal that has a maker.
 *
 * @type {(literals: readonly _Literal[], bytes: readonly number[]) => string}
 */
const startText = (literals, bytes) => {
    const pages = Math.max(1, Math.ceil((dataBase + bytes.length) / pageBytes))
    return [
        'void fjs_start(void) {',
        `    fjsm_reserve(UINT32_C(${pages}));`,
        ...(bytes.length === 0 ? [] : [`    memcpy(fjsm_memory + ${dataBase}, fjsd_data, ${bytes.length});`]),
        ...literals.flatMap(x => x.maker === null ? [] : [`    ${x.symbol} = ${x.maker}(UINT32_C(${x.address}), UINT32_C(${x.units}));`]),
        '}',
    ].join('\n')
}

/** The hexadecimal digits. */
const nibbles = '0123456789abcdef'.split('')

/** The C text of each byte, by its value: `0x00` to `0xff`. @type {readonly string[]} */
const byteTexts = nibbles.flatMap(h => nibbles.map(l => `0x${h}${l}`))

/** Bytes as the rows of a C initializer, 16 to a row. @type {(bytes: readonly number[]) => readonly string[]} */
const rows = bytes => {
    /** @type {List<string>} */
    let done = null
    for (let k = 0; k < bytes.length; k += 16) {
        done = concat(done)([`    ${bytes.slice(k, k + 16).map(x => byteTexts[Number(x)]).join(', ')},`])
    }
    return toArray(done)
}

/**
 * The C head of a function: its result, its name and its parameters. A
 * function that gives back a parameter, `returns`, answers nothing.
 *
 * @type {(sealed: _Sealed, symbol: string, f: { readonly params: readonly Param[], readonly result: Type, readonly returns?: string }) => string}
 */
const headOf = (sealed, symbol, f) => {
    const [result = 'void'] = f.returns === undefined ? ctypes(sealed, f.result) : []
    const params = paramsOf(sealed, f).flat()
    const list = params.length === 0 ? 'void' : params.map(([x, ct]) => `${ct} ${x}`).join(', ')
    return `${result} ${symbol}(${list})`
}

/** The names of the scalars of a constant, after `prefix`: one for each. @type {(prefix: string, name: string, t: Type) => readonly string[]} */
const constantNames = (prefix, name, t) => scalars(name, t).map(([x]) => `${prefix}${sanitize(x)}`)

/** The codes that a typed term takes, as a list. @type {(x: Typed) => List<string>} */
const codesOf = ([, t]) => t[0] === 'code' ? [t[1]] : inside(t).reduce((list, x) => concat(list)(codesOf(x)), /** @type {List<string>} */ (null))

/** The most statements of a function that evaluates constants, unless one constant has more: a C compiler's time grows faster than a function does. @type {number} */
const initSize = 500

/**
 * `init`, which evaluates each constant of the module that is not `known`, in its order, into
 * its statics, its trap sites named for the constant, and sets a guarded
 * constant's `ready` flag after it. Past {@link initSize} statements, it
 * calls functions that do so, `fjsp_0` first, each for the constants after
 * the one before it. An export starts with `fjs_`, so none has such a name.
 *
 * @type {(env: _Env, constants: Checked['constants'], known: OrderedMap<Known>) => string}
 */
const initText = (env, constants, known) => {
    /** The statements that evaluate a constant, after the code `before` of its function. @type {(before: _Code, constant: Checked['constants'][number]) => _Code} */
    const evaluated = (before, [name, c]) => {
        const [names, , ready] = assertNotNullish(at(name)(assertNotNullish(at('self')(env.module.constants))))
        const v = valueOf(term, { ...after(env, before.taken), module: { ...env.module, where: name } }, c.value, c.type)
        // The checker takes no constant whose term gives no value.
        return seq(before, v, assign(env, names, v.vals), ready === null ? none : lines(env, [`${ready} = 1;`]))
    }
    const [full, last] = constants.filter(([name]) => at(name)(known) === null).reduce(
        (/** @type {readonly [List<_Code>, _Code]} */ [done, code], c) => code.size < initSize
            ? /** @type {const} */ ([done, evaluated(code, c)])
            : /** @type {const} */ ([concat(done)([code]), evaluated(none, c)]),
        /** @type {readonly [List<_Code>, _Code]} */ ([null, none]))
    const parts = toArray(concat(full)([last]))
    if (parts.length === 1) { return blockText('void fjs_init(void)', last, []) }
    return [
        ...parts.map((code, k) => blockText(`static __attribute__((noinline)) void fjsp_${k}(void)`, code, [])),
        blockText('void fjs_init(void)', none, parts.map((_, k) => `fjsp_${k}();`)),
    ].join('\n\n')
}

/**
 * The pieces of the C of a module that the checker took, which `emit` and
 * `emitUnits` lay out: whether it has a memory, the declarations of what
 * the host gives, the constants and literals whose value is known, its
 * state, as `type name` each, the data segment, the
 * prototype of each function, with `linkage` before one that is not exported,
 * the table's declarations and values, each function's text by its name,
 * `fjs_start` and `fjs_init`. Or why the C emitter takes not the module.
 *
 * @type {(ready: Ready, debug: boolean, linkage: string) => Result<_Pieces, string>}
 */
const piecesOf = (ready, debug, linkage) => {
    const { module: m } = ready
    const why = refusal(ready)
    if (why !== null) { return error(`${why}: not in the C emitter`) }
    const interfaces = interfacesOf(m)
    /** @type {_Sealed} */
    const sealed = fromEntries(interfaces.map(([name, x]) => /** @type {const} */ ([name, fromEntries(x.types)])))
    const exported = fromEntries(m.exports.map(x => /** @type {const} */ ([x, true])))
    const own = fromEntries(m.functions.map(([name, f], k) => /** @type {const} */ ([name, /** @type {_Callee} */ ({
        symbol: at(name)(exported) !== null ? exportName(name) : `f${k}_${sanitize(name)}`,
        params: f.params.map(([, x]) => x),
        result: f.result,
        returns: null,
    })])))
    // A function of one ABI and one name is one of the host, which interfaces that share the ABI declare alike.
    const hosted = m.imports.filter(([, x]) => x.instructions !== true)
    const literals = literalsIn(interfaces, sealed, m)
    // A function that makes a literal of the data segment is the host's too, of the address and the count of its units.
    const makers = literals.literals.flatMap(({ maker, type }) => maker === null ? [] : [/** @type {const} */ ([maker, { params: [/** @type {Param} */ (['p', u(32)]), /** @type {Param} */ (['n', u(32)])], result: type }])])
    const declared = [...hosted.flatMap(([, x]) => x.functions.map(([name, f]) => /** @type {const} */ ([importName(x.abi, name), f]))), ...makers]
    const firsts = fromEntries(declared.toReversed())
    const clash = declared.find(([symbol, f]) => {
        const first = assertNotNullish(at(symbol)(firsts))
        return pointerType(sealed, first.params.map(([, y]) => y), first.result) !== pointerType(sealed, f.params.map(([, y]) => y), f.result)
    })
    if (clash !== undefined) { return error(`the module imports ${clash[0]} of two types: not in the C emitter`) }
    const externs = [
        ...declared.filter(([symbol, f]) => at(symbol)(firsts) === f).map(([symbol, f]) => `extern ${headOf(sealed, symbol, f)};`),
        ...hosted.flatMap(([, x]) => (x.constants ?? []).flatMap(([name, t]) => scalars(name, t).map(([y]) => importName(x.abi, y)).map((y, k) => `extern const ${ctypes(sealed, t)[Number(k)]} ${y};`))),
    ]
    const defined = definedBy(m)
    /** @type {OrderedMap<OrderedMap<_Callee>>} */
    const modules = fromEntries([
        /** @type {const} */ (['self', own]),
        ...(defined === null ? [] : [/** @type {const} */ ([defined, own])]),
        ...m.imports.map(([module, x]) => /** @type {const} */ ([module, fromEntries(x.functions.map(([name, f]) => /** @type {const} */ ([name, /** @type {_Callee} */ ({
            symbol: x.instructions === true ? `fjsm_${name}` : importName(x.abi, name),
            params: f.params.map(([, y]) => y),
            result: f.result,
            returns: f.returns === undefined ? null : f.params.findIndex(([k]) => k === f.returns),
        })])))])),
    ])
    /** @type {OrderedMap<OrderedMap<_Constant>>} */
    const constants = fromEntries([
        /** @type {const} */ (['self', fromEntries(m.constants.map(([name, c], k) => /** @type {const} */ ([name, /** @type {_Constant} */ ([
            constantNames(`fjsc_${k}_`, name, c.type),
            c.type,
            c.guarded === true ? `fjsr_${k}_${sanitize(name)}` : null,
        ])])))]),
        ...m.imports.map(([module, x]) => /** @type {const} */ ([module, fromEntries((x.constants ?? []).map(([name, t]) => /** @type {const} */ ([name, /** @type {_Constant} */ ([
            scalars(name, t).map(([y]) => importName(x.abi, y)),
            t,
            null,
        ])])))])),
    ])
    // What no code sets, defined; then each static of the state, as `type name`: the scalars of each constant, its `ready` flag, each literal's.
    const known = knownOf(m)
    /** @type {readonly string[]} */
    const fixed = [
        ...m.constants.flatMap(([name, c]) => {
            const v = at(name)(known)
            if (v === null) { return [] }
            // A known value is one scalar.
            const [[x]] = assertNotNullish(at(name)(assertNotNullish(at('self')(constants))))
            const [ct] = ctypes(sealed, c.type)
            return [`${ct} ${x} = ${typeof v === 'number' ? floatLiteral(v) : intLiteral(ct, v)}`]
        }),
        ...literals.literals.flatMap(({ type, symbol, bits, block, address }) => {
            const ct = ctype(sealed, type)
            return bits === null ? [] : [`${ct} ${symbol} = ${intLiteral(ct, block ? bits | BigInt(address) : bits)}`]
        }),
    ].map(x => `__attribute__((unused)) static const ${x};`)
    /** @type {readonly string[]} */
    const state = [
        ...m.constants.flatMap(([name, c]) => {
            if (at(name)(known) !== null) { return [] }
            const [names, , ready] = assertNotNullish(at(name)(assertNotNullish(at('self')(constants))))
            const ts = ctypes(sealed, c.type)
            return [...names.map((x, k) => `${ts[Number(k)]} ${x}`), ...(ready === null ? [] : [`uint32_t ${ready}`])]
        }),
        ...literals.literals.flatMap(({ type, symbol, bits }) => bits === null ? [`${ctype(sealed, type)} ${symbol}`] : []),
    ]
    // The functions whose code a term takes, in the module's order, each once.
    const taken = fromEntries(toArray([...m.functions.map(([, f]) => f.body), ...m.constants.map(([, c]) => c.value)].reduce(
        (list, x) => concat(list)(codesOf(x)), /** @type {List<string>} */ (null))).map(x => /** @type {const} */ ([x, true])))
    const referenced = m.functions.filter(([name]) => at(name)(taken) !== null)
    const pointers = referenced.map(([, f]) => pointerType(sealed, f.params.map(([, x]) => x), f.result))
    // Each pointer type of the table's functions, numbered from 0 in the order that it first stands.
    const { numbered: signatures } = pointers.reduce(
        ({ numbered, count }, x) => at(x)(numbered) === null ? { numbered: setReplace(x)(count)(numbered), count: count + 1 } : { numbered, count },
        { numbered: /** @type {OrderedMap<number>} */ (empty), count: 0 })
    const knownLiterals = fromEntries(literals.literals.flatMap(({ key, bits }) => bits === null ? [] : [/** @type {const} */ ([key, true])]))
    const effects = effectsOf(m, debug, name => at(name)(known) !== null, ([type, t]) => t[0] === 'lit' && at(literalKey(type, `${t[2]}`))(knownLiterals) !== null)
    const heads = m.functions.map(([name, f]) => `${at(name)(exported) !== null ? '' : linkage}${headOf(sealed, assertNotNullish(at(name)(own)).symbol, f)}`)
    const prototypes = m.functions.map(([name], k) => {
        const effect = at(name)(effects)
        return `${effect === null ? '' : `__attribute__((${effect})) `}${heads[Number(k)]};`
    })
    const { literals: made, bytes } = literals
    const memory = made.length > 0 || m.imports.some(([, x]) => x.instructions === true)
    const data = bytes.length === 0 ? [] : [`static const uint8_t fjsd_data[${bytes.length}] = {`, ...rows(bytes), '};']
    const tableDecls = referenced.length === 0 ? [] : [
        `void (*const fjst_code[${referenced.length}])(void)`,
        `const uint32_t fjst_signature[${referenced.length}]`,
    ]
    /** @type {readonly string[]} */
    const tableValues = [
        `{ ${referenced.map(([name]) => `(void (*)(void))${assertNotNullish(at(name)(own)).symbol}`).join(', ')} }`,
        `{ ${pointers.map(x => `UINT32_C(${at(x)(signatures)})`).join(', ')} }`,
    ]
    /** @type {_Env} */
    const env = {
        locals: noLocals, labels: noLabels, next: 0, indent: '    ',
        module: {
            modules, sealed, constants, where: '', signatures, tableSize: referenced.length,
            codes: fromEntries(referenced.map(([name], k) => /** @type {const} */ ([name, k]))),
            literals: fromEntries(made.map(x => /** @type {const} */ ([x.key, x.symbol]))),
        },
    }
    const bodies = m.functions.map(([name, f], k) => /** @type {const} */ ([name, functionText({ ...env, module: { ...env.module, where: name } }, f, heads[Number(k)])]))
    return ok({
        memory, externs, known: fixed, state, data, prototypes, tableDecls, tableValues, bodies,
        start: memory ? startText(made, bytes) : 'void fjs_start(void) {\n}',
        init: m.constants.length === 0 ? [] : [initText(env, m.constants, known)],
    })
}

/**
 * A module that the checker took as the text of one C translation unit: the
 * prelude; a declaration of each function and constant of an interface that
 * it imports, which the host gives; the statics of its constants, and the
 * `ready` flag of each guarded one; a prototype of each of its functions;
 * the table of the functions whose code it takes, with the signature of
 * each; each function; `fjs_start`, which every module has, empty where
 * it has no memory; then `fjs_init`, where it has constants. Or why the C
 * emitter takes not the module. A `debug` build checks each address of the
 * memory before it reads or writes there; a release build, the default,
 * leans on the guard pages (choice C3).
 *
 * @type {(ready: Ready, debug?: boolean) => Result<string, string>}
 */
export const emit = (ready, debug = false) => {
    const r = piecesOf(ready, debug, 'static ')
    if (r[0] === 'error') { return r }
    const { memory, externs, known, state, data, prototypes, tableDecls, tableValues, bodies, start, init } = r[1]
    const statics = state.map(x => `static ${x} = 0;`)
    const table = tableDecls.length === 0 ? [] : [...tableDecls.map((x, k) => `static ${x} = ${tableValues[Number(k)]};`), '']
    return ok([
        prelude, '',
        ...(memory ? [memoryText(debug), ''] : []),
        ...(externs.length === 0 ? [] : [...externs, '']),
        ...(known.length === 0 ? [] : [...known, '']),
        ...(statics.length === 0 ? [] : [...statics, '']),
        ...(data.length === 0 ? [] : [...data, '']),
        ...prototypes, '',
        ...table,
        bodies.map(([, x]) => x).join('\n\n'),
        '', start,
        ...init.flatMap(x => ['', x]),
        '',
    ].join('\n'))
}

/**
 * Whether a file is a translation unit that {@link emitUnits} names:
 * `program.c`, or `program.1.c` and on. A build takes each one that it finds
 * in a directory, and what writes a module there removes the ones of
 * another module first.
 *
 * @type {(file: string) => boolean}
 */
export const isUnitName = file => {
    const [name, k, ...rest] = file.split('.')
    if (name !== 'program') { return false }
    if (rest.length === 0) { return k === 'c' }
    const n = Number(k)
    return rest.length === 1 && rest[0] === 'c' && Number.isInteger(n) && n > 0 && `${n}` === k
}

/** The name of the shared header of a module of several translation units. */
const sharedHeader = /** @type {const} */ ('program.internal.h')

/**
 * Where to cut the functions of a module, in its order, in up to `count`
 * runs of about the same bytes of C each, none empty: the index at which
 * each run ends. A function is in the run in whose share of the bytes it
 * starts.
 *
 * @type {(sizes: readonly number[], count: number) => readonly number[]}
 */
const runsOf = (sizes, count) => {
    const starts = offsets(0, sizes)
    const total = sizes.reduce((sum, n) => sum + n, 0)
    const runs = sizes.map((_, k) => Math.floor(starts[Number(k)] * count / total))
    return runs.flatMap((run, k) => k + 1 === runs.length || runs[Number(k + 1)] !== run ? [k + 1] : [])
}

/**
 * A module that the checker took as the text of several C translation
 * units, so that a C compiler compiles them at once: the shared header,
 * `program.internal.h`, which declares the state, the table, each
 * function, `fjs_start` and `fjs_init`, and has the helpers, which each unit
 * gets a copy of; `program.c`, which owns the state: the statics, the table,
 * the data segment, `fjs_start` and `fjs_init`; and up to `count` units of the functions, `program.1.c` and
 * on, in the module's order, of about the same bytes of C each. Each file
 * comes as its name and its text, and each function with the length of its
 * C, by its name, so that a driver can tell which ones a C compiler takes
 * long on. Or why the C emitter takes not the module.
 *
 * @type {(ready: Ready, debug: boolean, count: number) => Result<{ readonly files: readonly (readonly [string, string])[], readonly sizes: readonly (readonly [string, number])[] }, string>}
 */
export const emitUnits = (ready, debug, count) => {
    const r = piecesOf(ready, debug, '')
    if (r[0] === 'error') { return r }
    const { memory, externs, known, state, data, prototypes, tableDecls, tableValues, bodies, start, init } = r[1]
    const shared = [
        '#ifndef FJS_PROGRAM_INTERNAL_H',
        '#define FJS_PROGRAM_INTERNAL_H',
        sharedPrelude, '',
        ...(memory ? [memoryText(debug, 'header'), ''] : []),
        ...(externs.length === 0 ? [] : [...externs, '']),
        ...(known.length === 0 ? [] : [...known, '']),
        ...(state.length === 0 ? [] : [...state.map(x => `extern ${x};`), '']),
        ...(tableDecls.length === 0 ? [] : [...tableDecls.map(x => `extern ${x};`), '']),
        ...prototypes,
        'void fjs_start(void);',
        ...(init.length === 0 ? [] : ['void fjs_init(void);']),
        '',
        '#endif',
        '',
    ].join('\n')
    const owner = [
        `#include "${sharedHeader}"`, '',
        ...trapsDefined(''), '',
        ...(memory ? [memoryText(debug, 'owner'), ''] : []),
        ...(state.length === 0 ? [] : [...state.map(x => `${x} = 0;`), '']),
        ...(data.length === 0 ? [] : [...data, '']),
        ...(tableDecls.length === 0 ? [] : [...tableDecls.map((x, k) => `${x} = ${tableValues[Number(k)]};`), '']),
        start,
        ...init.flatMap(x => ['', x]),
        '',
    ].join('\n')
    const sizes = bodies.map(([name, x]) => /** @type {const} */ ([name, x.length]))
    const ends = runsOf(sizes.map(([, n]) => n), count)
    const units = ends.map((end, k) => /** @type {const} */ ([
        `program.${k + 1}.c`,
        [`#include "${sharedHeader}"`, '', bodies.slice(k === 0 ? 0 : ends[Number(k - 1)], end).map(([, x]) => x).join('\n\n'), ''].join('\n'),
    ]))
    return ok({ files: [[sharedHeader, shared], ['program.c', owner], ...units], sizes })
}

/**
 * The header of a module's C, `program.h`, that a host includes: the catch
 * point of traps, `fjs_trap_reason` and `fjs_fail`; `fjs_start`, which
 * every module has; `fjs_memory_base`, where the module has a memory;
 * `fjs_init`, where it has constants; the head of each function that it
 * exports; and what the host gives: each function and constant of an
 * interface that it imports, but the memory's, and each maker of a literal.
 * Or why the C emitter takes not the module.
 *
 * @type {(ready: Ready) => Result<string, string>}
 */
export const header = ready => {
    const { module: m } = ready
    const why = refusal(ready)
    if (why !== null) { return error(`${why}: not in the C emitter`) }
    const interfaces = interfacesOf(m)
    /** @type {_Sealed} */
    const sealed = fromEntries(interfaces.map(([name, x]) => /** @type {const} */ ([name, fromEntries(x.types)])))
    const exported = fromEntries(m.exports.map(x => /** @type {const} */ ([x, true])))
    const { literals } = literalsIn(interfaces, sealed, m)
    const memory = literals.length > 0 || m.imports.some(([, x]) => x.instructions === true)
    // What the host gives, as `emit` declares it: each function of an interface but the memory's, once, and each maker of a literal.
    const given = [
        ...m.imports.flatMap(([, x]) => x.instructions === true ? [] : x.functions.map(([name, f]) => `${headOf(sealed, importName(x.abi, name), f)};`)),
        ...m.imports.flatMap(([, x]) => (x.constants ?? []).flatMap(([name, t]) => {
            const types = ctypes(sealed, t)
            return scalars(name, t).map(([y], k) => `extern const ${types[Number(k)]} ${importName(x.abi, y)};`)
        })),
        ...literals.flatMap(({ maker, type }) => maker === null ? [] : [`${headOf(sealed, maker, { params: [['p', u(32)], ['n', u(32)]], result: type })};`]),
    ]
    const firsts = fromEntries(given.map((x, k) => /** @type {const} */ ([x, k])).toReversed())
    return ok([
        '/* Written by fjs/ir/c: the entries of a program, for its host. */',
        '#ifndef FJS_PROGRAM_H',
        '#define FJS_PROGRAM_H',
        '#include <stdint.h>',
        '#include <setjmp.h>',
        '',
        'extern sigjmp_buf *fjs_catch;',
        'extern const char *fjs_trap_reason;',
        '__attribute__((noreturn)) void fjs_fail(const char *why);',
        'void fjs_start(void);',
        ...(memory ? ['uint8_t *fjs_memory_base(void);'] : []),
        ...(m.constants.length === 0 ? [] : ['void fjs_init(void);']),
        ...m.functions.flatMap(([name, f]) => at(name)(exported) === null ? [] : [`${headOf(sealed, exportName(name), f)};`]),
        ...(given.length === 0 ? [] : ['', '/* What the host gives. */', ...given.filter((x, k) => at(x)(firsts) === k)]),
        '',
        '#endif',
        '',
    ].join('\n'))
}
