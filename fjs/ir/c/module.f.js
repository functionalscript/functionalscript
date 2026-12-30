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
 * - **A function hinted `never` is `noinline`**: the hint says that its body
 *   makes a caller slower, and a C compiler would weigh its size alone.
 * - **A function of more than 100,000 characters of C is `FJSH_LARGE`**,
 *   which asks clang to make it small. In the compiler's own C 236 of 7,565
 *   functions are so large, and hold 57% of the text: clang spent half of a
 *   link with LTO on copies of the runtime's functions in them, and they run
 *   little. A build with a profile defines `FJSH_LARGE` as nothing.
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
 *   with no check in the code; `copy` checks both ranges first. A build
 *   may define `FJSM_BASE`, the address where the memory begins, on a
 *   system that keeps those 4 GiB free, as Linux on x86-64 does at 1 GiB:
 *   then no access reads where the memory is, and on x86-64 the address is
 *   part of the instruction.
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
 * @import { Checked, CheckedFn, Int, OpName, Param, SealedDef, Type, Typed, TypedArm, WordTest } from '../types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Ready } from '../pipeline/types.ts'
 * @import { OrderedMap } from '../../types/ordered_map/types.ts'
 * @import { RecentMap } from '../../types/recent_map/types.ts'
 * @import { Cells, List } from '../../types/list/types.ts'
 * @import { Literals } from '../pipeline/literals/types.ts'
 * @import { Split } from '../split/types.ts'
 * @import { Known } from './known/types.ts'
 * @import { _CType, _Callee, _Code, _Constant, _Decl, _EmitTerm, _Env, _Lines, _Literal, _Literals, _Local, _Out, _Pieces, _Sealed, _Target } from './private.ts'
 */

import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { bitsOf } from '../../types/number/module.f.js'
import { isNegativeZero } from '../../types/number/is_negative_zero/module.f.js'
import { at, empty, fromEntries, lookup, replace, setReplace } from '../../types/ordered_map/module.f.js'
import { bind as bindName, find } from '../../types/recent_map/module.f.js'
import { error, ok } from '../../types/result/module.f.js'
import { concat } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { done, settleSplit, splitMap, splitOk } from '../split/module.f.js'
import { asInt, compareIn, definedBy, equal, fits, i, interfacesOf, never, u } from '../module.f.js'
import { effectsOf } from './effects/module.f.js'
import { knownOf } from './known/module.f.js'

// types

/** The integers of a word of 32 bits and of 64, unsigned and signed. */
const words = /** @type {const} */ ({ u32: u(32), u64: u(64), i32: i(32), i64: i(64) })

/** The C type of a scalar that is no sealed value. @type {(t: Type) => _CType} */
const wordType = t => {
    const x = asInt(t)
    if (x !== null) {
        const wide = !fits(32)(x)
        return x[1] < 0n ? (wide ? 'int64_t' : 'int32_t') : wide ? 'uint64_t' : 'uint32_t'
    }
    // A sum is its tag, and a code value its index in the table.
    return t[0] === 'f64' || t[0] === 'f64c' ? 'double' : 'uint32_t'
}

/** Whether a type is `never`, so that a term of it does not complete. @type {(t: Type) => boolean} */
const isNever = t => equal(t, never)

/** The definition of a sealed type, which the interface that names it gives. @type {(sealed: _Sealed, t: Extract<Type, readonly ['sealed', ...unknown[]]>) => SealedDef} */
const definitionOf = (sealed, t) => assertNotNullish(lookup(t[2], assertNotNullish(lookup(t[1], sealed))))

/**
 * The C type of a scalar: a sealed value's is its carrier's word, which the
 * interface that names the type gives, and any other's is its word.
 *
 * @type {(sealed: _Sealed, t: Type) => _CType}
 */
const ctype = (sealed, t) => t[0] === 'sealed'
    ? definitionOf(sealed, t).carrier === 'i64' ? 'uint64_t' : 'uint32_t'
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

/** A code that wrote nothing, whose next name is the `next`th. @type {(next: number) => _Out} */
const blank = next => ({ stmts: null, decls: null, next })

/** What `out` declares so far, and no statement of it: what the statements of an arm start from. @type {(out: _Out) => _Out} */
const opened = out => ({ stmts: null, decls: out.decls, next: out.next })

/** `out` with the number of one more name taken, as a label takes one, so that no two share a name. @type {(out: _Out) => _Out} */
const numbered = out => ({ stmts: out.stmts, decls: out.decls, next: out.next + 1 })

/** A statement after `out`, at `env`'s indent. @type {(env: _Env, out: _Out, text: string) => _Out} */
const line = (env, out, text) => ({ stmts: { first: `${env.indent}${text}`, tail: out.stmts }, decls: out.decls, next: out.next })

/** An assignment as a line. @type {(env: _Env, name: string, value: string) => string} */
const setting = (env, name, value) => `${env.indent}${name} = ${value};`

/** The line that declares a local. @type {(name: string, type: _CType) => string} */
const declaring = (name, type) => `    ${type} ${name};`

/** The names `decls` declared after `out`. @type {(out: _Out, decls: readonly _Decl[]) => _Out} */
const declare = (out, ds) => {
    let { decls } = out
    for (const [name, type] of ds) { decls = { first: declaring(name, type), tail: decls } }
    return { stmts: out.stmts, decls, next: out.next + ds.length }
}

/** Assignments of values to locals after `stmts`, in their order. @type {(env: _Env, stmts: _Lines, names: readonly string[], vals: readonly string[]) => _Lines} */
const assigned = (env, stmts, names, vals) => {
    let all = stmts
    for (let k = 0; k < names.length; k += 1) { all = { first: setting(env, names[Number(k)], vals[Number(k)]), tail: all } }
    return all
}

/** Assignments of values to locals after `out`, in their order. @type {(env: _Env, out: _Out, names: readonly string[], vals: readonly string[]) => _Out} */
const assign = (env, out, names, vals) => ({ stmts: assigned(env, out.stmts, names, vals), decls: out.decls, next: out.next })

/** A local declared and set after `out`: most of what a function writes, so it makes one `_Out`. @type {(env: _Env, out: _Out, name: string, type: _CType, value: string) => _Out} */
const bind = (env, out, name, type, value) => ({
    stmts: { first: setting(env, name, value), tail: out.stmts },
    decls: { first: declaring(name, type), tail: out.decls },
    next: out.next + 1,
})

/** The values of a code that some path runs past, as that of each operand is: the checker takes no term that gives no value where a value is used. @type {(vals: readonly string[] | null) => readonly string[]} */
const live = assertNotNullish

/**
 * Lines in their order, whose last is first in `lines`, as a list of short
 * arrays before `after`: a function has hundreds of lines, and an array of
 * each few of them takes fewer objects than a list of them all.
 *
 * @type {(lines: _Lines, after: Cells<readonly string[]>) => Cells<readonly string[]>}
 */
const forward = (lines, after) => {
    let all = after
    let rest = lines
    /** What stands before the block that `rest` is of, the innermost first. @type {Cells<_Lines>} */
    let before = null
    // the lines that are in no array yet, the first of them in `a`
    let count = 0
    let a = ''
    let b = ''
    let c = ''
    while (true) {
        if (rest === null) {
            if (before === null) { break }
            rest = before.first
            before = before.tail
            continue
        }
        const { first } = rest
        if (typeof first !== 'string') {
            before = { first: rest.tail, tail: before }
            rest = first
            continue
        }
        if (count === 3) {
            all = { first: [first, a, b, c], tail: all }
            count = 0
        } else {
            c = b
            b = a
            a = first
            count += 1
        }
        rest = rest.tail
    }
    return count === 0 ? all : { first: count === 1 ? [a] : count === 2 ? [a, b] : [a, b, c], tail: all }
}

/** How many lines there are. @type {(lines: _Lines) => number} */
const countOf = lines => {
    let count = 0
    for (let rest = forward(lines, null); rest !== null; rest = rest.tail) { count += rest.first.length }
    return count
}

/** An expression as `to`, from `from`: a cast where the two differ. @type {(from: _CType, to: _CType, x: string) => string} */
const cast = (from, to, x) => from === to ? x : `(${to})${x}`

/** The values of a value of `from` as one of `to`, a type that holds it. @type {(sealed: _Sealed, vals: readonly string[], from: Type, to: Type) => readonly string[]} */
const convert = (sealed, vals, from, to) => {
    // A sealed type is held by the same one alone, whatever variants each takes.
    if (from === to || (from[0] === 'sealed' && to[0] === 'sealed')) { return vals }
    if (isOneScalar(from) && isOneScalar(to)) {
        const a = ctype(sealed, from)
        const b = ctype(sealed, to)
        // most values are of the C type already
        return a === b ? vals : [cast(a, b, vals[0])]
    }
    const a = ctypes(sealed, from)
    const b = ctypes(sealed, to)
    return vals.map((x, k) => cast(a[Number(k)], b[Number(k)], x))
}

/**
 * The most spaces before a line. Were every level indented, a chain of
 * arms, as a long `switch` and early `return`s are, would have more spaces
 * than C: as the square of its length, all of it counted by the budgets of
 * the text.
 */
const widest = /** @type {const} */ (32)

/** The env of the statements one level in, as an arm's are: indented by four more spaces, up to {@link widest}. @type {(env: _Env) => _Env} */
const deeper = env => env.indent.length < widest ? { ...env, indent: `${env.indent}    ` } : env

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
 * A term as a value of `to`, a type that holds the term's: a literal is
 * written in `to`'s type, a `make` writes each field as a value of `to`'s,
 * and any other term is cast to it.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, out: _Out, x: Typed, to: Type) => _Code}
 */
const valueOf = (emitTerm, env, out, x, to) => {
    const [type, t] = x
    if (t[0] === 'lit' && typeof t[2] !== 'string') { return [out, [literal(to, t[2])]] }
    if (t[0] === 'make') {
        // The checker types a `make` as a product, which only a product of the same fields holds.
        assert(to[0] === 'product', to)
        const fields = to[1]
        const { last, each } = t[1].reduce(({ last, each }, [, y], j) => {
            const [next, vals] = valueOf(emitTerm, env, last, y, fields[Number(j)][1])
            return { last: next, each: { first: live(vals), tail: each } }
        }, { last: out, each: /** @type {Cells<readonly string[]>} */ (null) })
        return [last, toArray(each).toReversed().flat()]
    }
    const code = emitTerm(env, out, x)
    const [last, vals] = code
    if (vals === null) { return code }
    const converted = convert(env.module.sealed, vals, type, to)
    return converted === vals ? code : [last, converted]
}

/**
 * Terms in their order, each as a value of the type beside it, their
 * statements one after another, and the values of each. None is dead: the
 * checker takes no term that gives no value where a value is used.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, out: _Out, xs: readonly Typed[], types: readonly Type[]) => readonly [_Out, readonly (readonly string[])[]]}
 */
const sequence = (emitTerm, env, out, xs, types) => {
    let last = out
    /** @type {Cells<readonly string[]>} */
    let each = null
    for (let k = 0; k < xs.length; k += 1) {
        const [next, vals] = valueOf(emitTerm, env, last, xs[Number(k)], types[Number(k)])
        last = next
        each = { first: live(vals), tail: each }
    }
    return [last, toArray(each).toReversed()]
}

/**
 * The arguments of a call, as {@link sequence} writes them, and their list as
 * C has it. Most calls take one argument or two, and make no array of them.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, out: _Out, args: readonly Typed[], types: readonly Type[]) => readonly [_Out, string]}
 */
const argumentsOf = (emitTerm, env, out, args, types) => {
    if (args.length > 2 || !types.every(isOneScalar)) {
        const [last, each] = sequence(emitTerm, env, out, args, types)
        return [last, each.flat().join(', ')]
    }
    if (args.length === 0) { return [out, ''] }
    const [first, a] = valueOf(emitTerm, env, out, args[0], types[0])
    const x = live(a)[0]
    if (args.length === 1) { return [first, x] }
    const [last, b] = valueOf(emitTerm, env, first, args[1], types[1])
    return [last, `${x}, ${live(b)[0]}`]
}

/**
 * A call: its result in a fresh local, `v`, its number and `name`, the
 * function's as part of a C identifier, where it has one. The checker takes a function of one value at most, so no result is
 * a `struct` in this slice.
 *
 * @type {(env: _Env, out: _Out, name: string, result: Type, call: string) => _Code}
 */
const called = (env, out, name, result, call) => {
    // C is told that no path runs past it, so that it reads no local there that the path did not set.
    if (isNever(result)) { return [line(env, line(env, out, `${call};`), '__builtin_unreachable();'), null] }
    const [c] = ctypes(env.module.sealed, result)
    if (c === undefined) { return [line(env, out, `${call};`), []] }
    const local = `v${out.next}_${name}`
    return [bind(env, out, local, c, call), [local]]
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

/** What an operator of one operand answers, of that operand's value. @type {(type: Type, name: OpName, x: string) => string} */
const unary = (type, name, x) => {
    switch (name) {
        case 'trunc_sat': {
            // The checker types `trunc_sat` as the range that it saturates to.
            assert(type[0] === 'int', type)
            return truncSat(type, x)
        }
        case 'canon': { return `fjsh_canon(${x})` }
        case 'from_bits': { return `fjsh_from_bits(${x})` }
        case 'to_bits': { return `fjsh_to_bits(${x})` }
        case 'float': { return `(double)${x}` }
        case 'neg': { return `(-${x})` }
        case 'abs': { return `__builtin_fabs(${x})` }
        // the only operator left: `sqrt`
        default: { return `__builtin_sqrt(${x})` }
    }
}

/** What an integer operator of two operands runs in: the unsigned word of all its ranges, or 64 bits for a shift whose count may reach 32, as WASM's does. @type {(name: OpName, type: Int, a: Int, b: Int) => 'uint32_t' | 'uint64_t'} */
const wordOf = (name, type, a, b) =>
    fits(32)(type) && fits(32)(a) && fits(32)(b) && !((name === 'shl' || name === 'shr') && b[2] >= 32n) ? 'uint32_t' : 'uint64_t'

/**
 * An operator: its operands, each a value of the type that it runs in, then
 * the C expression, cast to the result's type.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, out: _Out, type: Type, name: OpName, args: readonly Typed[]) => _Code}
 */
const operator = (emitTerm, env, out, type, name, given) => {
    if (given.length === 1) {
        const [x] = given
        switch (name) {
            // A closed brand is its width's integer; `as` is a value of its result's type.
            case 'code_unit_of': case 'unit7_of': case 'id6_of': case 'as': { return valueOf(emitTerm, env, out, x, type) }
            // A sealed value and the bits of its carrier are one C value, and a code value and its index in the table are one `uint32_t`.
            case 'unseal': case 'release': case 'code_bits': case 'code_at': { return valueOf(emitTerm, env, out, x, x[0]) }
            case 'seal': { return valueOf(emitTerm, env, out, x, ctype(env.module.sealed, type) === 'uint64_t' ? words.u64 : words.u32) }
            default: {
                const [last, vals] = valueOf(emitTerm, env, out, x, name === 'from_bits' ? words.u64 : x[0])
                return [last, [unary(type, name, live(vals)[0])]]
            }
        }
    }
    const [x, y] = name === 'eq' ? fieldTest(given) : given
    /** The operands as values of `to` and `as`. @type {(to: Type, as: Type) => readonly [_Out, string, string]} */
    const both = (to, as) => {
        const [middle, a] = valueOf(emitTerm, env, out, x, to)
        const [last, b] = valueOf(emitTerm, env, middle, y, as)
        return [last, live(a)[0], live(b)[0]]
    }
    const p = asInt(x[0])
    const q = asInt(y[0])
    const compares = name === 'eq' || name === 'lt' || name === 'le'
    if (p === null || q === null) {
        const [last, a, b] = both(x[0], y[0])
        const text = `(${a} ${binary(name)} ${b})`
        return [last, [compares ? `(uint32_t)${text}` : text]]
    }
    if (compares) {
        // Both operands are of the word's type, so that C compares them as that word: signed where either may be negative.
        const { bits, signed } = assertNotNullish(compareIn(p, q))
        const w = bits === 32 ? (signed ? words.i32 : words.u32) : signed ? words.i64 : words.u64
        const [last, a, b] = both(w, w)
        return [last, [`(uint32_t)(${a} ${binary(name)} ${b})`]]
    }
    // Integer operators answer an integer: the checker typed the result as one.
    const result = /** @type {Int} */ (type)
    const uw = wordOf(name, result, p, q)
    const w = uw === 'uint32_t' ? words.u32 : words.u64
    // A C conversion to an unsigned word is modulo the word, so each operand is cast to it from its own type, and a literal is written in it.
    const to = x[1][0] === 'lit' ? w : p
    const as = y[1][0] === 'lit' ? w : q
    const [last, a, b] = both(to, as)
    return [last, [cast(uw, wordType(result), `(${cast(wordType(to), uw, a)} ${binary(name)} ${cast(wordType(as), uw, b)})`)]]
}

// terms

/** The lines of an arm after `stmts`: its own, a block of them, then, where a path runs past it, its values into the locals `names`. @type {(env: _Env, stmts: _Lines, names: readonly string[], arm: _Code) => _Lines} */
const armAfter = (env, stmts, names, [{ stmts: own }, vals]) => {
    const all = own === null ? stmts : { first: own, tail: stmts }
    return vals === null ? all : assigned(env, all, names, vals)
}

/**
 * The value of a `match` of a `bool`, or of one arm: the operand's
 * statements, then a `?:` where neither arm has a statement, else an `if`
 * whose arms set the match's locals, named `match`.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, out: _Out, type: Type, operand: Typed, arms: readonly TypedArm[]) => _Code}
 */
const match = (emitTerm, env, out, type, operand, arms) => {
    const [head, tested] = emitTerm(env, out, operand)
    if (arms.length === 1) { return valueOf(emitTerm, env, head, arms[0][2], type) }
    const [[, , yes], [, , no]] = arms[0][0].includes('true') ? arms : [arms[1], arms[0]]
    const cond = live(tested)[0]
    const inner = deeper(env)
    const a = valueOf(emitTerm, inner, opened(head), yes, type)
    const b = valueOf(emitTerm, inner, opened(a[0]), no, type)
    const [{ stmts: first }, p] = a
    const [{ stmts: second, decls, next }, q] = b
    if (first === null && second === null && p !== null && q !== null) {
        return [{ stmts: head.stmts, decls, next }, p.map((x, k) => `(${cond} ? ${x} : ${q[Number(k)]})`)]
    }
    const results = localsOf(env.module.sealed, next, 'match', type)
    const names = namesOf(results)
    const { indent } = env
    const then = armAfter(inner, { first: `${indent}if (${cond}) {`, tail: head.stmts }, names, a)
    const both = armAfter(inner, { first: `${indent}} else {`, tail: then }, names, b)
    return [declare({ stmts: { first: `${indent}}`, tail: both }, decls, next }, results), p === null && q === null ? null : names]
}

/** A function that a term calls: of the module, `self` or the name it defines, or of an interface that it imports. @type {(env: _Env, module: string, name: string) => _Callee} */
const calleeOf = (env, module, name) =>
    assertNotNullish(lookup(name, module === 'self' ? env.module.own : assertNotNullish(lookup(module, env.module.modules))))

/** The env of the terms where `name` reads `local`. @type {(env: _Env, name: string, local: _Local) => _Env} */
const scoped = (env, name, local) => ({ locals: bindName(name, local, env.locals), labels: env.labels, module: env.module, indent: env.indent })

/** Whether the word `x` passes a test that its type declares. @type {(x: string) => (t: WordTest) => string} */
const wordTest = x => ([, mask, value, equal]) => `(${x} & ${intLiteral('uint64_t', mask)}) ${equal ? '==' : '!='} ${intLiteral('uint64_t', value)}`

/**
 * The value of a `match` of a sealed type: the operand in a local, named
 * `match`, where it is no `get`, which each arm's name reads, then its tag,
 * which the type's `kind` answers, in a local named for the operand,
 * `v.kind`, where an arm tests it, and an `if` chain whose last arm is the
 * `else`, each arm setting the match's locals. Where the arms test one
 * variant, and the type declares tests of its word for it, those tell it,
 * and no tag is read.
 *
 * @type {(emitTerm: _EmitTerm, env: _Env, out: _Out, type: Type, operand: Typed, arms: readonly TypedArm[]) => _Code}
 */
const sealedMatch = (emitTerm, env, out, type, operand, arms) => {
    const [of, x] = operand
    // `term` hands this a `match` of a sealed type alone.
    assert(of[0] === 'sealed', of)
    const { variants, kind, tests = [] } = definitionOf(env.module.sealed, of)
    const [head, vals] = emitTerm(env, out, operand)
    const [value] = live(vals)
    const named = x[0] === 'get' ? x[1] : 'match'
    const slot = x[0] === 'get' ? value : localName(head.next, named)
    const kept = x[0] === 'get' ? head : bind(env, head, slot, ctype(env.module.sealed, of), value)
    /** The env of an arm, where its name reads the operand. @type {(e: _Env, binder: string | null) => _Env} */
    const within = (e, binder) => binder === null ? e : scoped(e, binder, [[slot], of])
    if (arms.length === 1) { return valueOf(emitTerm, within(env, arms[0][1]), kept, arms[0][2], type) }
    // The checker takes a `match` only of a sealed type that names its kind.
    const reader = calleeOf(env, of[1], assertNotNullish(kind))
    const [tagType] = ctypes(env.module.sealed, reader.result)
    const tag = localName(kept.next, `${named}.kind`)
    const asked = arms.slice(0, -1).flatMap(([vs]) => vs)
    const words = asked.length > 1 ? [] : tests.filter(([v]) => v === asked[0])
    const read = words.length > 0 ? kept : bind(env, kept, tag, tagType, `${reader.symbol}(${slot})`)
    const inner = deeper(env)
    // The arms' codes, the last first: each declares after the one before it.
    const bodies = arms.reduce(
        ({ last, list }, [, binder, body]) => {
            const code = valueOf(emitTerm, within(inner, binder), opened(last), body, type)
            return { last: code[0], list: { first: code, tail: list } }
        },
        { last: read, list: /** @type {Cells<_Code>} */ (null) })
    const codes = toArray(bodies.list).toReversed()
    const { decls, next } = bodies.last
    const results = localsOf(env.module.sealed, next, 'match', type)
    const names = namesOf(results)
    const tags = fromEntries(variants.map((v, j) => /** @type {const} */ ([v, j])))
    /** The test of an arm: its tag is one of the arm's variants. @type {(vs: readonly string[]) => string} */
    const test = vs => words.length > 0 ? words.map(wordTest(slot)).join(' || ') : vs.map(v => `${tag} == ${intLiteral(tagType, BigInt(assertNotNullish(lookup(v, tags))))}`).join(' || ')
    const { indent } = env
    const chain = codes.reduce((/** @type {_Lines} */ stmts, code, k) => {
        const opens = k === 0 ? `if (${test(arms[0][0])}) {` : k === codes.length - 1 ? '} else {' : `} else if (${test(arms[Number(k)][0])}) {`
        return armAfter(inner, { first: `${indent}${opens}`, tail: stmts }, names, code)
    }, read.stmts)
    return [declare({ stmts: { first: `${indent}}`, tail: chain }, decls, next }, results), codes.every(([, v]) => v === null) ? null : names]
}

/** A `return` of a function's value, or of none. @type {(vals: readonly string[]) => string} */
const returned = vals => vals.length === 0 ? 'return;' : `return ${vals[0]};`

/** A `br`: its value into the target's locals, then a jump, or a `return`. @type {(emitTerm: _EmitTerm, env: _Env, out: _Out, target: _Target, value: Typed) => _Code} */
const br = (emitTerm, env, out, target, value) => {
    switch (target[0]) {
        case 'block': {
            const [, label, results, type] = target
            const [v, vals] = valueOf(emitTerm, env, out, value, type)
            return [line(env, assign(env, v, results, live(vals)), `goto ${label};`), null]
        }
        case 'return': {
            const [, type] = target
            const [v, vals] = valueOf(emitTerm, env, out, value, type)
            return [line(env, v, returned(live(vals))), null]
        }
        default: {
            const [, label, params] = target
            // The checker takes a `br` to a loop only with a `make` of the loop's parameters.
            const [, t] = value
            assert(t[0] === 'make', t)
            const [code, each] = sequence(emitTerm, env, out, t[1].map(([, x]) => x), params.map(([, x]) => x))
            const names = params.flatMap(([ns]) => ns)
            const vals = each.flat()
            // A value that is its parameter's own needs no local; every other one is computed before any parameter is set.
            const changed = names.flatMap((x, k) => vals[Number(k)] === x ? [] : [/** @type {const} */ ([x, vals[Number(k)], k])])
            const ctypesOf = params.flatMap(([, x]) => ctypes(env.module.sealed, x))
            const temps = changed.map(([x, , k], j) => /** @type {_Decl} */ ([localName(code.next + j, `next.${x}`), ctypesOf[Number(k)]]))
            const slots = namesOf(temps)
            const computed = assign(env, declare(code, temps), slots, changed.map(([, v]) => v))
            return [line(env, assign(env, computed, changed.map(([x]) => x), slots), `goto ${label};`), null]
        }
    }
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
 * @type {(emitTerm: _EmitTerm, env: _Env, out: _Out, type: Type, callee: Typed, args: readonly Typed[]) => _Code}
 */
const callRef = (emitTerm, env, out, type, callee, args) => {
    const [of] = callee
    // The checker takes a `call_ref` of a code value alone.
    assert(of[0] === 'code', of)
    const [head, vals] = emitTerm(env, out, callee)
    const slot = localName(head.next, 'code')
    const kept = bind(env, head, slot, 'uint32_t', live(vals)[0])
    const types = of[1].map(([, x]) => x)
    const [code, listed] = argumentsOf(emitTerm, env, kept, args, types)
    const pointer = pointerType(env.module.sealed, types, of[2])
    const signature = lookup(pointer, env.module.signatures)
    const wrong = stringLiteral(`${env.module.where}: call_ref of no function of its type`)
    if (signature === null || env.module.tableSize === 0) {
        // The checker takes the call as one that answers, so what follows it reads a value, which no run reaches.
        return [line(env, code, `fjsh_trap(${wrong});`), isNever(type) ? null : ctypes(env.module.sealed, type).map(() => '0')]
    }
    const checked = line(env, code, `if (${slot} >= UINT32_C(${env.module.tableSize}) || fjst_signature[${slot}] != UINT32_C(${signature})) { fjsh_trap(${wrong}); }`)
    return called(env, checked, 'call_ref', type, `((${pointer})fjst_code[${slot}])(${listed})`)
}

/** String literals by their types, then by their spellings, so that a lookup compares no type with each literal. @type {(list: readonly _Literal[]) => _Literals} */
const literalsByType = list => list.reduce((/** @type {_Literals} */ all, x) => {
    const { type, spelling } = x
    // The checker gives a string literal to a sealed type alone.
    assert(type[0] === 'sealed', type)
    const [, module, name] = type
    const names = lookup(module, all)
    return replace(module, replace(name, replace(spelling, x, lookup(name, names)), names), all)
}, null)

/** The string literal of a type and a spelling, or `null`. @type {(literals: _Literals, type: Type, spelling: string) => _Literal | null} */
const literalOf = (literals, type, spelling) => {
    // The checker gives a string literal to a sealed type alone.
    assert(type[0] === 'sealed', type)
    const [, module, name] = type
    return lookup(spelling, lookup(name, lookup(module, literals)))
}

/** @type {_EmitTerm} */
const term = (env, out, [type, t]) => {
    switch (t[0]) {
        case 'lit': {
            const v = t[2]
            // A string literal is a static of its own.
            return [out, [typeof v === 'string' ? assertNotNullish(literalOf(env.module.literals, type, v)).symbol : literal(type, v)]]
        }
        case 'get': {
            const [names, bound] = assertNotNullish(find(t[1], env.locals))
            return [out, convert(env.module.sealed, names, bound, type)]
        }
        case 'let': {
            const [, name, value, body] = t
            const [of] = value
            const [v, vals] = term(env, out, value)
            if (isOneScalar(of)) {
                const local = localName(v.next, name)
                return term(scoped(env, name, [[local], of]), bind(env, v, local, ctype(env.module.sealed, of), live(vals)[0]), body)
            }
            const holds = localsOf(env.module.sealed, v.next, name, of)
            const names = namesOf(holds)
            return term(scoped(env, name, [names, of]), assign(env, declare(v, holds), names, live(vals)), body)
        }
        case 'op': { return operator(term, env, out, type, t[1], t[2]) }
        case 'call': {
            const [, module, name, args] = t
            const callee = calleeOf(env, module, name)
            if (callee.returns === null) {
                const [code, listed] = argumentsOf(term, env, out, args, callee.params)
                return called(env, code, callee.local, callee.result, `${callee.symbol}(${listed})`)
            }
            // A function that gives back its argument answers nothing, and the call's value is that argument's.
            const [code, each] = sequence(term, env, out, args, callee.params)
            return [line(env, code, `${callee.symbol}(${each.flat().join(', ')});`), each[Number(callee.returns)]]
        }
        case 'make': {
            const xs = t[1].map(([, x]) => x)
            const [code, each] = sequence(term, env, out, xs, xs.map(([x]) => x))
            return [code, each.flat()]
        }
        case 'field': {
            const [, e, name] = t
            const [of] = e
            // The checker reads a field of a product only.
            assert(of[0] === 'product', of)
            const k = of[1].findIndex(([f]) => f === name)
            const start = of[1].slice(0, k).flatMap(([, f]) => ctypes(env.module.sealed, f)).length
            const [code, vals] = term(env, out, e)
            return [code, live(vals).slice(start, start + ctypes(env.module.sealed, type).length)]
        }
        case 'variant': {
            const [, sum, name, payload] = t
            const [code] = term(env, out, payload)
            return [code, [intLiteral('uint32_t', BigInt(sum[1].findIndex(([k]) => k === name)))]]
        }
        case 'match': { return t[1][0][0] === 'sealed' ? sealedMatch(term, env, out, type, t[1], t[2]) : match(term, env, out, type, t[1], t[2]) }
        case 'block': {
            const [, label, , body] = t
            const results = localsOf(env.module.sealed, out.next, label, type)
            const names = namesOf(results)
            const cLabel = `L${out.next + results.length}_${sanitize(label)}`
            const inner = { ...env, labels: replace(label, /** @type {_Target} */ (['block', cLabel, names, type]), env.labels) }
            const [b, vals] = valueOf(term, inner, numbered(declare(out, results)), body, type)
            return [line(env, vals === null ? b : assign(env, b, names, vals), `${cLabel}:;`), isNever(type) ? null : names]
        }
        case 'loop': {
            const [, label, params, body] = t
            const [firsts, each] = sequence(term, env, out, params.map(([, , first]) => first), params.map(([, x]) => x))
            const groups = params.map(([k, x]) => scalars(k, x))
            const firstOf = offsets(firsts.next, groups.map(g => g.length))
            const own = params.map(([k, x], j) => localsOf(env.module.sealed, firstOf[Number(j)], k, x))
            const slots = params.map(([, x], j) => /** @type {_Local} */ ([namesOf(own[Number(j)]), x]))
            const declared = own.flat()
            const cLabel = `L${firsts.next + declared.length}_${sanitize(label)}`
            const locals = params.reduce((ls, [k], j) => bindName(k, slots[Number(j)], ls), env.locals)
            const inner = { ...env, locals, labels: replace(label, /** @type {_Target} */ (['loop', cLabel, slots]), env.labels) }
            const set = assign(env, numbered(declare(firsts, declared)), namesOf(declared), each.flat())
            return valueOf(term, inner, line(env, set, `${cLabel}:;`), body, type)
        }
        case 'br': { return br(term, env, out, assertNotNullish(lookup(t[1], env.labels)), t[2]) }
        case 'code': { return [out, [intLiteral('uint32_t', BigInt(assertNotNullish(lookup(t[1], env.module.codes))))]] }
        case 'call_ref': { return callRef(term, env, out, type, t[1], t[2]) }
        case 'constant': {
            const [, module, name] = t
            const [names, bound, ready] = assertNotNullish(lookup(name, module === 'self' ? env.module.ownConstants : assertNotNullish(lookup(module, env.module.constants))))
            const read = convert(env.module.sealed, names, bound, type)
            return [ready === null ? out : line(env, out, `if (!${ready}) { fjsh_trap(${stringLiteral(`${env.module.where}: ${name} read before init`)}); }`), read]
        }
        // the only term left: a `trap`
        default: {
            // `refusal` took no other term.
            assert(t[0] === 'trap', t)
            return [line(env, out, `fjsh_trap(${stringLiteral(`${env.module.where}: ${t[1]}`)});`), null]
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
    // gcc has no such attribute; a build with a profile defines it as nothing, since the profile tells what runs
    '#ifndef FJSH_LARGE',
    '#ifdef __clang__',
    '#define FJSH_LARGE __attribute__((minsize))',
    '#else',
    '#define FJSH_LARGE',
    '#endif',
    '#endif',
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
 * Where the memory begins: the variable that `variable` declares, or, in a
 * build that gives it, a constant.
 *
 * @type {(variable: string) => readonly string[]}
 */
const placeOf = variable => ['#ifdef FJSM_BASE', '#define fjsm_memory ((uint8_t *)(uintptr_t)FJSM_BASE)', '#else', variable, '#endif']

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
        ...(part === 'owner' ? ['#ifndef FJSM_BASE', 'uint8_t *fjsm_memory = 0;', '#endif'] : placeOf(`${linkage}uint8_t *fjsm_memory = 0;`)),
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
        '#ifdef FJSM_BASE',
        '    // at the address that the build gives, and nowhere else: a mapping that is there already is no memory of ours',
        `    void *p = mmap(fjsm_memory, ((size_t)${maxPages} + 1) * ${pageBytes}, PROT_NONE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE | MAP_FIXED_NOREPLACE, -1, 0);`,
        '    if (p != (void *)fjsm_memory) { fjsh_trap("memory: no addresses to reserve"); }',
        '#else',
        `    void *p = mmap(0, ((size_t)${maxPages} + 1) * ${pageBytes}, PROT_NONE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);`,
        '    if (p == MAP_FAILED) { fjsh_trap("memory: no addresses to reserve"); }',
        '    fjsm_memory = (uint8_t *)p;',
        '#endif',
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
        : [...placeOf('extern uint8_t *fjsm_memory;'), 'extern uint32_t fjsm_pages;', 'int32_t fjsm_grow(uint32_t n);', size, ...accesses]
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

/** @type {RecentMap<_Local>} */
const noLocals = null

/** @type {OrderedMap<_Target>} */
const noLabels = empty

/** A function of C: its head, then the locals of `out`, its statements and `last`. @type {(head: string, out: _Out, last: readonly string[]) => string} */
const blockText = (head, { stmts, decls }, last) =>
    toArray({ first: [`${head} {`], tail: forward(decls, forward(stmts, { first: last, tail: null })) }).flat().join('\n')

/** The characters of C past which a function is a large one. @type {number} */
const largeFunction = 100_000

/** A function's C text: its head, after `FJSH_LARGE` where it is a large one, then its locals, its statements and its return. @type {(env: _Env, f: CheckedFn, head: string) => string} */
const functionText = (env, f, head) => {
    const params = paramsOf(env.module.sealed, f)
    const locals = f.params.reduce((/** @type {RecentMap<_Local>} */ ls, [k, x], j) => bindName(k, [namesOf(params[Number(j)]), x], ls), noLocals)
    const [body, vals] = valueOf(term, { ...env, locals, labels: replace('return', /** @type {_Target} */ (['return', f.result]), noLabels) }, blank(0), f.body, f.result)
    // A `void` function ends with no `return`, and one whose body ends on no path tells C so.
    const text = blockText(head, body, ctypes(env.module.sealed, f.result).length === 0 ? ['}']
        : [`    ${vals === null ? '__builtin_unreachable();' : returned(vals)}`, '}'])
    return text.length > largeFunction ? `FJSH_LARGE ${text}` : text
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

/**
 * The string literals of a module as C names them, from those that the
 * pipeline prepared: the static that holds each, the C function of the
 * host that makes it from its units in the data segment, or its bits
 * where its type's encoding packs it short or points at a block of the
 * segment, and its address in the memory, past `dataBase`.
 *
 * @type {(prepared: Literals) => { readonly literals: readonly _Literal[], readonly bytes: readonly number[] }}
 */
const literalsIn = ({ list, bytes }) => ({
    literals: list.map(({ type, spelling, units, maker, bits, block, offset }, j) => ({
        spelling,
        type,
        symbol: `fjsl_${j}`,
        maker: bits === null ? importName(maker.abi, maker.member) : null,
        units,
        address: dataBase + offset,
        bits,
        block,
    })),
    bytes,
})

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

/**
 * The function `symbol` of external linkage that calls `target`, of the type
 * of `f`: what the host links to where each unit has its own `target`.
 *
 * @type {(sealed: _Sealed, target: string, symbol: string, f: CheckedFn) => string}
 */
const forwardText = (sealed, target, symbol, f) => {
    const answers = ctypes(sealed, f.result).length !== 0
    return `${headOf(sealed, symbol, f)} {\n    ${answers ? 'return ' : ''}${target}(${paramsOf(sealed, f).flat().map(([x]) => x).join(', ')});\n}`
}

/** The names of the scalars of a constant, after `prefix`: one for each. @type {(prefix: string, name: string, t: Type) => readonly string[]} */
const constantNames = (prefix, name, t) => scalars(name, t).map(([x]) => `${prefix}${sanitize(x)}`)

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
    /** The code `before` of a function, then the statements that evaluate a constant. @type {(before: _Out, constant: Checked['constants'][number]) => _Out} */
    const evaluated = (before, [name, c]) => {
        const [names, , ready] = assertNotNullish(lookup(name, env.module.ownConstants))
        const [v, vals] = valueOf(term, { ...env, module: { ...env.module, where: name } }, before, c.value, c.type)
        // The checker takes no constant whose term gives no value.
        const set = assign(env, v, names, live(vals))
        return ready === null ? set : line(env, set, `${ready} = 1;`)
    }
    const { done, out: last } = constants.filter(([name]) => lookup(name, known) === null).reduce(
        ({ done, out, size }, c) => {
            const full = size >= initSize
            const next = evaluated(full ? blank(0) : opened(out), c)
            const count = countOf(next.stmts)
            const stmts = full ? next.stmts : { first: next.stmts, tail: out.stmts }
            return { done: full ? { first: out, tail: done } : done, out: { ...next, stmts }, size: full ? count : size + count }
        },
        { done: /** @type {Cells<_Out>} */ (null), out: blank(0), size: 0 })
    if (done === null) { return blockText('void fjs_init(void)', last, ['}']) }
    const parts = toArray({ first: last, tail: done }).toReversed()
    return [
        ...parts.map((out, k) => blockText(`static __attribute__((noinline)) void fjsp_${k}(void)`, out, ['}'])),
        ['void fjs_init(void) {', ...parts.map((_, k) => `    fjsp_${k}();`), '}'].join('\n'),
    ].join('\n\n')
}

/** The heads of the functions of {@link imageText}. */
const imageHeads = /** @type {const} */ (['uint32_t fjss_size(void)', 'uint32_t fjss_save(uint8_t *to)', 'void fjss_load(uint32_t pages, const uint8_t *from)'])

/**
 * The functions by which a host keeps what the program holds between two
 * processes, beside the memory itself: `fjss_size`, the bytes of its
 * statics together; `fjss_save`, which writes them and answers the pages of
 * the memory; and `fjss_load`, which stands in place of `fjs_start` and
 * `fjs_init`: it reserves a memory of so many pages, all zeros, which the
 * host then fills, and sets the statics. Each static is copied by its value:
 * no code takes its address, so a C compiler still knows that no write to
 * the memory changes it.
 *
 * @type {(state: readonly string[]) => string}
 */
const imageText = state => {
    const names = state.map(x => x.slice(x.lastIndexOf(' ') + 1))
    const [size, save, load] = imageHeads
    return [
        ['struct fjss_state {', ...state.map(x => `    ${x};`), '};'].join('\n'),
        `${size} {\n    return sizeof(struct fjss_state);\n}`,
        [
            `${save} {`,
            '    struct fjss_state s;',
            '    memset(&s, 0, sizeof s);',
            ...names.map(x => `    s.${x} = ${x};`),
            '    memcpy(to, &s, sizeof s);',
            '    return fjsm_pages;',
            '}',
        ].join('\n'),
        [
            `${load} {`,
            '    fjsm_reserve(pages);',
            '    struct fjss_state s;',
            '    memcpy(&s, from, sizeof s);',
            ...names.map(x => `    ${x} = s.${x};`),
            '}',
        ].join('\n'),
    ].join('\n\n')
}

/**
 * The pieces of the C of a module that the checker took, which `emit` and
 * `emitUnits` lay out: whether it has a memory, the declarations of what
 * the host gives, the constants and literals whose value is known, its
 * state, as `type name` each, the data segment, the
 * prototype of each function, with `linkage` before one that is not exported,
 * the table's declarations and values, each function's text by its name,
 * `fjs_start`, `fjs_init` and the functions of an image. Or why the C emitter takes not the module.
 *
 * @type {(ready: Ready, debug: boolean, linkage: string) => Split<Result<_Pieces, string>>}
 */
const piecesOf = (ready, debug, linkage) => {
    const { module: m } = ready
    const why = refusal(ready)
    if (why !== null) { return done(error(`${why}: not in the C emitter`)) }
    const interfaces = interfacesOf(m)
    /** @type {_Sealed} */
    const sealed = fromEntries(interfaces.map(([name, x]) => /** @type {const} */ ([name, fromEntries(x.types)])))
    const exported = fromEntries(m.exports.map(x => /** @type {const} */ ([x, true])))
    // Whether each unit has the function: where there are units, those hinted so.
    /** @type {(f: CheckedFn) => boolean} */
    const everywhere = f => linkage === '' && f.inline === 'units'
    const own = fromEntries(m.functions.map(([name, f], k) => /** @type {const} */ ([name, /** @type {_Callee} */ ({
        symbol: at(name)(exported) !== null && !everywhere(f) ? exportName(name) : `f${k}_${sanitize(name)}`,
        params: f.params.map(([, x]) => x),
        local: sanitize(name),
        result: f.result,
        returns: null,
    })])))
    // A function of one ABI and one name is one of the host, which interfaces that share the ABI declare alike.
    const hosted = m.imports.filter(([, x]) => x.instructions !== true)
    const literals = literalsIn(ready.literals)
    // A function that makes a literal of the data segment is the host's too, of the address and the count of its units.
    const makers = literals.literals.flatMap(({ maker, type }) => maker === null ? [] : [/** @type {const} */ ([maker, { params: [/** @type {Param} */ (['p', u(32)]), /** @type {Param} */ (['n', u(32)])], result: type }])])
    const declared = [...hosted.flatMap(([, x]) => x.functions.map(([name, f]) => /** @type {const} */ ([importName(x.abi, name), f]))), ...makers]
    const firsts = fromEntries(declared.toReversed())
    const clash = declared.find(([symbol, f]) => {
        const first = assertNotNullish(at(symbol)(firsts))
        return pointerType(sealed, first.params.map(([, y]) => y), first.result) !== pointerType(sealed, f.params.map(([, y]) => y), f.result)
    })
    if (clash !== undefined) { return done(error(`the module imports ${clash[0]} of two types: not in the C emitter`)) }
    const externs = [
        ...declared.filter(([symbol, f]) => at(symbol)(firsts) === f).map(([symbol, f]) => `extern ${headOf(sealed, symbol, f)};`),
        ...hosted.flatMap(([, x]) => (x.constants ?? []).flatMap(([name, t]) => scalars(name, t).map(([y]) => importName(x.abi, y)).map((y, k) => `extern const ${ctypes(sealed, t)[Number(k)]} ${y};`))),
    ]
    const defined = definedBy(m)
    /** @type {OrderedMap<OrderedMap<_Callee>>} */
    const modules = fromEntries([
        ...(defined === null ? [] : [/** @type {const} */ ([defined, own])]),
        ...m.imports.map(([module, x]) => /** @type {const} */ ([module, fromEntries(x.functions.map(([name, f]) => /** @type {const} */ ([name, /** @type {_Callee} */ ({
            symbol: x.instructions === true ? `fjsm_${name}` : importName(x.abi, name),
            params: f.params.map(([, y]) => y),
            local: sanitize(name),
            result: f.result,
            returns: f.returns === undefined ? null : f.params.findIndex(([k]) => k === f.returns),
        })])))])),
    ])
    /** @type {OrderedMap<_Constant>} */
    const ownConstants = fromEntries(m.constants.map(([name, c], k) => /** @type {const} */ ([name, [
        constantNames(`fjsc_${k}_`, name, c.type),
        c.type,
        c.guarded === true ? `fjsr_${k}_${sanitize(name)}` : null,
    ]])))
    /** @type {OrderedMap<OrderedMap<_Constant>>} */
    const constants = fromEntries(m.imports.map(([module, x]) => /** @type {const} */ ([module, fromEntries((x.constants ?? []).map(([name, t]) => /** @type {const} */ ([name, [
        scalars(name, t).map(([y]) => importName(x.abi, y)),
        t,
        null,
    ]])))])))
    // What no code sets, defined; then each static of the state, as `type name`: the scalars of each constant, its `ready` flag, each literal's.
    const known = knownOf(m)
    /** @type {readonly string[]} */
    const fixed = [
        ...m.constants.flatMap(([name, c]) => {
            const v = at(name)(known)
            if (v === null) { return [] }
            // A known value is one scalar.
            const [[x]] = assertNotNullish(lookup(name, ownConstants))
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
            if (lookup(name, known) !== null) { return [] }
            const [names, , ready] = assertNotNullish(lookup(name, ownConstants))
            const ts = ctypes(sealed, c.type)
            return [...names.map((x, k) => `${ts[Number(k)]} ${x}`), ...(ready === null ? [] : [`uint32_t ${ready}`])]
        }),
        ...literals.literals.flatMap(({ type, symbol, bits }) => bits === null ? [`${ctype(sealed, type)} ${symbol}`] : []),
    ]
    // The functions whose code a term takes, in the module's order, each once, as the pipeline's table of codes names them.
    const referenced = m.functions.filter(([name]) => at(name)(ready.codes.slots) !== null)
    const pointers = referenced.map(([, f]) => pointerType(sealed, f.params.map(([, x]) => x), f.result))
    // Each pointer type of the table's functions, numbered from 0 in the order that it first stands.
    const { numbered: signatures } = pointers.reduce(
        ({ numbered, count }, x) => at(x)(numbered) === null ? { numbered: setReplace(x)(count)(numbered), count: count + 1 } : { numbered, count },
        { numbered: /** @type {OrderedMap<number>} */ (empty), count: 0 })
    const byType = literalsByType(literals.literals)
    const effects = effectsOf(m, debug, name => lookup(name, known) !== null, ([type, t]) => t[0] === 'lit' && typeof t[2] === 'string' && assertNotNullish(literalOf(byType, type, t[2])).bits !== null)
    const heads = m.functions.map(([name, f]) => `${everywhere(f) ? 'static inline ' : lookup(name, exported) !== null ? '' : linkage}${headOf(sealed, assertNotNullish(lookup(name, own)).symbol, f)}`)
    const prototypes = m.functions.map(([name, { inline }], k) => {
        const effect = at(name)(effects)
        /** @type {readonly string[]} */
        const attributes = [...(effect === null ? [] : [effect]), ...(inline === 'never' ? ['noinline'] : [])]
        return `${attributes.length === 0 ? '' : `__attribute__((${attributes.join(', ')})) `}${heads[Number(k)]};`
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
        locals: noLocals, labels: noLabels, indent: '    ',
        module: {
            own, modules, sealed, ownConstants, constants, where: '', codes: ready.codes.slots, signatures, tableSize: referenced.length,
            literals: byType,
        },
    }
    return splitMap(([name, f], k) => /** @type {const} */ ([name, functionText({ ...env, module: { ...env.module, where: name } }, f, heads[Number(k)])]), m.functions, bodies => done(ok({
        shared: m.functions.flatMap(([name, f]) => everywhere(f) ? [/** @type {const} */ ([name, lookup(name, exported) === null ? [] : [forwardText(sealed, assertNotNullish(lookup(name, own)).symbol, exportName(name), f)]])] : []),
        memory, externs, known: fixed, state, data, prototypes, tableDecls, tableValues, bodies,
        start: memory ? startText(made, bytes) : 'void fjs_start(void) {\n}',
        init: m.constants.length === 0 ? [] : [initText(env, m.constants, known)],
        image: memory ? [imageText(state)] : [],
    })))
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
    const r = settleSplit(piecesOf(ready, debug, 'static '))
    if (r[0] === 'error') { return r }
    const { memory, externs, known, state, data, prototypes, tableDecls, tableValues, bodies, start, init, image } = r[1]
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
        ...[...init, ...image].flatMap(x => ['', x]),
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

/** The files of {@link emitUnits} and the size of each function, of a module's pieces. @type {(pieces: _Pieces, debug: boolean, count: number) => { readonly files: readonly (readonly [string, string])[], readonly sizes: readonly (readonly [string, number])[] }} */
const unitsOf = ({ memory, externs, known, state, data, prototypes, tableDecls, tableValues, bodies, shared: inlined, start, init, image }, debug, count) => {
    // A function that every unit has is `static inline` in the header, since it calls the header's other `static`
    // functions, which C lets no inline function of external linkage do. Its own unit has what the host links to,
    // where the module exports it.
    const everywhere = fromEntries(inlined)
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
        ...bodies.flatMap(([name, x]) => at(name)(everywhere) !== null ? ['', x] : []),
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
        ...[...init, ...image].flatMap(x => ['', x]),
        '',
    ].join('\n')
    const sizes = bodies.map(([name, x]) => /** @type {const} */ ([name, x.length]))
    const ends = runsOf(sizes.map(([, n]) => n), count)
    const units = ends.map((end, k) => /** @type {const} */ ([
        `program.${k + 1}.c`,
        [`#include "${sharedHeader}"`, '', bodies.slice(k === 0 ? 0 : ends[Number(k - 1)], end).flatMap(([name, x]) => at(name)(everywhere) ?? [x]).join('\n\n'), ''].join('\n'),
    ]))
    return { files: [[sharedHeader, shared], ['program.c', owner], ...units], sizes }
}

/** {@link emitUnits} in parts, a run of functions each. @type {(ready: Ready, debug: boolean, count: number) => Split<Result<{ readonly files: readonly (readonly [string, string])[], readonly sizes: readonly (readonly [string, number])[] }, string>>} */
export const emitUnitsSplit = (ready, debug, count) => splitOk(pieces => done(ok(unitsOf(pieces, debug, count))), piecesOf(ready, debug, ''))

/**
 * A module that the checker took as the text of several C translation
 * units, so that a C compiler compiles them at once: the shared header,
 * `program.internal.h`, which declares the state, the table, each
 * function, `fjs_start` and `fjs_init`, and has the helpers, which each unit
 * gets a copy of, and the bodies of the functions hinted `units`;
 * `program.c`, which owns the state: the statics, the table, the data segment, `fjs_start` and `fjs_init`; and up to `count` units of the functions, `program.1.c` and
 * on, in the module's order, of about the same bytes of C each. Each file
 * comes as its name and its text, and each function with the length of its
 * C, by its name, so that a driver can tell which ones a C compiler takes
 * long on. Or why the C emitter takes not the module.
 *
 * @type {(ready: Ready, debug: boolean, count: number) => Result<{ readonly files: readonly (readonly [string, string])[], readonly sizes: readonly (readonly [string, number])[] }, string>}
 */
export const emitUnits = (ready, debug, count) => settleSplit(emitUnitsSplit(ready, debug, count))

/**
 * The header of a module's C, `program.h`, that a host includes: the catch
 * point of traps, `fjs_trap_reason` and `fjs_fail`; `fjs_start`, which
 * every module has; `fjs_memory_base`, and the functions that save and
 * load the program's state ({@link imageText}), where the module has a memory;
 * `fjs_init`, where it has constants; the head of each function that it
 * exports; and what the host gives: each function and constant of an
 * interface that it imports, but the memory's, and each maker of a literal.
 * For each pair of `codes`, a macro's name and a function's, it defines the
 * macro as the function's index in the table of codes, which a function
 * value of the IR heap keeps, so that a host can tell such a value by its
 * code; a function that the table has not is `UINT32_MAX`, which no code is.
 * Or why the C emitter takes not the module.
 *
 * @type {(ready: Ready, codes?: readonly (readonly [macro: string, name: string])[]) => Result<string, string>}
 */
export const header = (ready, codes = []) => {
    const { module: m } = ready
    const why = refusal(ready)
    if (why !== null) { return error(`${why}: not in the C emitter`) }
    const interfaces = interfacesOf(m)
    /** @type {_Sealed} */
    const sealed = fromEntries(interfaces.map(([name, x]) => /** @type {const} */ ([name, fromEntries(x.types)])))
    const exported = fromEntries(m.exports.map(x => /** @type {const} */ ([x, true])))
    const { literals } = literalsIn(ready.literals)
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
        ...(memory ? ['uint8_t *fjs_memory_base(void);', ...imageHeads.map(x => `${x};`)] : []),
        ...(m.constants.length === 0 ? [] : ['void fjs_init(void);']),
        ...m.functions.flatMap(([name, f]) => at(name)(exported) === null ? [] : [`${headOf(sealed, exportName(name), f)};`]),
        ...codes.map(([macro, name]) => {
            const slot = at(name)(ready.codes.slots)
            return `#define ${macro} ${slot === null ? 'UINT32_MAX' : `UINT32_C(${slot})`}`
        }),
        ...(given.length === 0 ? [] : ['', '/* What the host gives. */', ...given.filter((x, k) => at(x)(firsts) === k)]),
        '',
        '#endif',
        '',
    ].join('\n'))
}
