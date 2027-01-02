/**
 * The code IR's constructors, the way a person writes a module by hand, and
 * the facts about types that the [checker](./check/module.f.js) and the
 * [emitter](./wasm/module.f.js) share. The data is
 * [`types.ts`](./types.ts)'s, and the [README](./README.md) says what a
 * module may hold so far.
 *
 * @module
 *
 * @import { ArmLike, ArmOf, BlockLayout, Brand, BrandName, Code, CodeParam, Defines, F64, F64c, Fn, Hints, Int, Interface, LoopParamOf, NodeOf, OpName, Param, Parts, Product, Root, Sealed, SealedDef, Signature, Slot, StaticBlock, Sum, Table, Term, Type, Typed, TypedArm, TypedTerm } from './types.ts'
 * @import { Cells } from '../types/list/types.ts'
 * @import { StringSet } from '../types/string_set/types.ts'
 */

import { assertNotNullish } from '../asserts/module.f.js'
import { toArray } from '../types/list/alt/module.f.js'
import { prepend } from '../types/list/module.f.js'
import { entry } from '../types/object/entry/module.f.js'
import { contains, set } from '../types/string_set/module.f.js'

// types

/** The integers from `lo` to `hi`. @type {(lo: bigint, hi: bigint) => Int} */
export const int = (lo, hi) => ['int', lo, hi]

/** The unsigned integers of `n` bits. @type {(n: number) => Int} */
export const u = n => int(0n, (1n << BigInt(n)) - 1n)

/** The two's-complement integers of `n` bits. @type {(n: number) => Int} */
export const i = n => int(-(1n << BigInt(n - 1)), (1n << BigInt(n - 1)) - 1n)

/**
 * The fixed unsigned width under a closed provenance brand
 * ([addressless.md](../../doc/sasha-gil/ir/addressless.md)).
 *
 * @type {(b: Brand | BrandName) => Int}
 */
export const brandWidth = b => {
    const name = typeof b === 'string' ? b : b[1]
    return assertNotNullish(name === 'CodeUnit' ? u(16) : name === 'Unit7' ? u(7) : name === 'Id6' ? u(6) : null)
}

/**
 * The integer under a closed brand, or the type itself where it is already
 * an int, else `null`.
 *
 * @type {(t: Type) => Int | null}
 */
export const asInt = t => t[0] === 'brand' ? brandWidth(t) : t[0] === 'int' ? t : null

/**
 * The trusted intro that brands into `b`: `code_unit_of`, `unit7_of`, or
 * `id6_of`.
 *
 * @type {(b: Brand | BrandName) => 'code_unit_of' | 'unit7_of' | 'id6_of'}
 */
export const brandOfName = b => {
    const name = typeof b === 'string' ? b : b[1]
    return assertNotNullish(name === 'CodeUnit' ? 'code_unit_of' : name === 'Unit7' ? 'unit7_of' : name === 'Id6' ? 'id6_of' : null)
}

/** UTF-16 code unit brand: closed over `u(16)`. @type {Brand} */
export const codeUnit = ['brand', 'CodeUnit']

/** Short-string 7-bit pack leaf brand: closed over `u(7)`. @type {Brand} */
export const unit7 = ['brand', 'Unit7']

/** Short-string 6-bit alphabet brand: closed over `u(6)`. @type {Brand} */
export const id6 = ['brand', 'Id6']

/** @type {F64} */
export const f64 = ['f64']

/** @type {F64c} */
export const f64c = ['f64c']

/** A product of fields in their order. @type {(fields: Parts) => Product} */
export const product = fields => ['product', fields]

/** The product with no field. @type {Product} */
export const unit = product([])

/** The sum with no variant, the type of a term that gives no value. @type {Sum} */
export const never = ['sum', []]

/** `false`, then `true`, each holding nothing. @type {Sum} */
export const bool = ['sum', [['false', unit], ['true', unit]]]

/** The sealed type `name` of the interface `module`, all its variants. @type {(module: string, name: string) => Sealed} */
export const sealed = (module, name) => ['sealed', module, name, null]

/** The values of some variants of a sealed type: `only(any, 'number')`. @type {(t: Sealed, ...variants: readonly string[]) => Sealed} */
export const only = ([, module, name], ...variants) => ['sealed', module, name, variants]

/**
 * Whether a value of a sealed type is copy: every variant that it may hold
 * is one that its interface names as copy, so it needs no `dup` and no
 * `drop`
 * ([definition.md: Ownership](../../doc/sasha-gil/ir/definition.md#ownership-is-two-capabilities)).
 *
 * @type {(def: SealedDef, t: Sealed) => boolean}
 */
export const isCopy = ({ variants, copy = [] }, t) => (t[3] ?? variants).every(v => copy.includes(v))

/**
 * A code type: a pointer to a top-level function of these parameters and
 * this result. Each parameter is `['borrow', T]` or `['own', T]`.
 *
 * @type {(params: readonly CodeParam[], result: Type) => Code}
 */
export const code = (params, result) => ['code', params, result]

/**
 * Whether two values of the IR's data are the same: equal strings, numbers
 * and bigints, and tuples of the same parts. A type is recognized by this,
 * never by the names in it.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const equal = (a, b) => a instanceof Array && b instanceof Array
    ? a.length === b.length && a.every((x, k) => equal(x, b[Number(k)]))
    : a === b

/** Whether a type is {@link never}: a term of it gives no value. @type {(t: Type) => boolean} */
export const isNever = t => equal(t, never)

/**
 * Whether a range fits a word of `n` bits read as two's complement.
 *
 * @type {(n: number) => (t: Int) => boolean}
 */
const twos = n => ([, lo, hi]) => {
    const half = n === 32 ? 0x8000_0000n : n === 64 ? 0x8000_0000_0000_0000n : 1n << BigInt(n - 1)
    return -half <= lo && hi < half
}

/**
 * Whether a range fits a word of `n` bits: read as unsigned when it holds no
 * negative integer, else as two's complement. A range in a word is read the
 * way it fits.
 *
 * @type {(n: number) => (t: Int) => boolean}
 */
export const fits = n => t => t[1] < 0n ? twos(n)(t)
    : t[2] < (n === 32 ? 0x1_0000_0000n : n === 64 ? 0x1_0000_0000_0000_0000n : 1n << BigInt(n))

/**
 * The word in which two ranges compare exactly: unsigned when neither holds
 * a negative integer, else signed, and 32 bits wide where both fit there.
 * `null` where no word of 64 bits holds both, as for `u(64)` and `i(64)`.
 *
 * @type {(a: Int, b: Int) => { readonly bits: 32 | 64, readonly signed: boolean } | null}
 */
export const compareIn = (a, b) => {
    const signed = a[1] < 0n || b[1] < 0n
    const fit = signed ? twos : fits
    return fit(32)(a) && fit(32)(b) ? { bits: 32, signed }
        : fit(64)(a) && fit(64)(b) ? { bits: 64, signed }
        : null
}

// terms

/** A literal: a `bigint` of an integer range, a `number` of a float, or a `string` of a sealed type that has string literals. @type {(type: Type, value: bigint | number | string) => Term} */
export const lit = (type, value) => ['lit', type, value]

/** An integer literal whose type holds its value alone. @type {(value: bigint) => Term} */
export const n = value => lit(int(value, value), value)

/** @type {(name: string) => Term} */
export const get = name => ['get', name]

/**
 * `e` bound to `name` in `body`, which is a term or a function of the local.
 *
 * @type {(name: string, e: Term, body: Term | ((x: Term) => Term)) => Term}
 */
export const let_ = (name, e, body) => ['let', name, e, typeof body === 'function' ? body(get(name)) : body]

/** @type {(name: OpName) => (...args: readonly Term[]) => Term} */
const op = name => (...args) => ['op', name, args]

export const add = op('add')
export const sub = op('sub')
export const mul = op('mul')
export const div = op('div')
/**
 * The remainder of two unsigned integers, whose divisor is never 0, as
 * `div` of two such integers is their quotient rounded down: neither
 * traps, since the checker refuses a divisor whose range holds 0.
 */
export const rem = op('rem')
export const neg = op('neg')
export const abs = op('abs')
export const sqrt = op('sqrt')
export const eq = op('eq')
export const lt = op('lt')
export const le = op('le')

/**
 * The bit operators of two unsigned integers: `and`, `or`, `xor`, and the
 * shifts, `shl` and `shr`, by a count below 64. A shift is exact, as `mul`
 * is: `shl` is refused where its result needs more than one word.
 */
export const and = op('and')
export const or = op('or')
export const xor = op('xor')
export const shl = op('shl')
export const shr = op('shr')

/**
 * A float with any NaN replaced by the one NaN, `0x7FF8_0000_0000_0000`:
 * an `f64c`, whose bits `to_bits` may read.
 */
export const canon = op('canon')

/** The 64 bits of an `f64c`, as a `u(64)`. */
export const to_bits = op('to_bits')

/** The float of 64 bits: an `f64`, since the bits may be any NaN. */
export const from_bits = op('from_bits')

/** An integer, within ±2^53, as the float of its value. */
export const float = op('float')

/**
 * A float as an integer of `t`: truncated toward zero, then saturated to
 * `t`'s bounds, a NaN as `0` is. It never fails.
 *
 * @type {(t: Int, x: Term) => Term}
 */
export const trunc_sat = (t, x) => ['op', 'trunc_sat', [x], t]

/**
 * The bits that carry a value of a sealed type, `u(64)` for an `i64`
 * carrier and `u(32)` for an `i32`: only in the module that defines
 * the type. It borrows the value.
 *
 * @type {(x: Term) => Term}
 */
export const unseal = x => ['op', 'unseal', [x]]

/**
 * A value of the sealed type `t` from the bits that carry it: only in the
 * module that defines `t`.
 *
 * @type {(t: Sealed, x: Term) => Term}
 */
export const seal = (t, x) => ['op', 'seal', [x], t]

/**
 * Brand `e` as a `CodeUnit`: a literal in `u(16)`, or any subtype of
 * `u(16)` inside a function marked `extractsCodeUnits`. Emits nothing at
 * WASM ([addressless.md](../../doc/sasha-gil/ir/addressless.md)).
 *
 * @type {(e: Term) => Term}
 */
export const code_unit_of = e => ['op', 'code_unit_of', [e]]

/**
 * Brand `e` as a `Unit7`: a literal in `u(7)`, or any subtype of `u(7)`
 * inside a function marked `extractsCodeUnits`.
 *
 * @type {(e: Term) => Term}
 */
export const unit7_of = e => ['op', 'unit7_of', [e]]

/**
 * Brand `e` as an `Id6`: a literal in `u(6)`, or any subtype of `u(6)`
 * inside a function marked `extractsCodeUnits`.
 *
 * @type {(e: Term) => Term}
 */
export const id6_of = e => ['op', 'id6_of', [e]]

/**
 * Open a closed brand to its underlying int, or refuse branding into a
 * closed brand (use `code_unit_of` / `unit7_of` / `id6_of` instead). Emits
 * nothing at WASM.
 *
 * @type {(t: Brand | Int, e: Term) => Term}
 */
export const as = (t, e) => ['op', 'as', [e], t]

/**
 * The index of a code value in the module's table, a `u(31)`: only in a
 * module that defines a sealed type, which keeps it in its own memory, as
 * a function value of the IR heap keeps its code (no-Rust step 3).
 *
 * @type {(c: Term) => Term}
 */
export const code_bits = c => ['op', 'code_bits', [c]]

/**
 * The code value of the code type `t` at an index of the module's table,
 * as {@link code_bits} answers it: only in a module that defines a sealed
 * type, and only of a type `t` whose code the module keeps as its index
 * with `code_bits`. The caller passes an index that `code_bits` gave for a
 * code of `t`: WASM's `call_indirect` checks only the WASM signature, which
 * two IR code types may share (`f64` and `f64c`, owned and borrowed, two
 * sealed types of one carrier), so only a wrong WASM signature or an index
 * past the table traps.
 *
 * @type {(t: Code, x: Term) => Term}
 */
export const code_at = (t, x) => ['op', 'code_at', [x], t]

/**
 * The bits that carry an owned value of a sealed type, which the term takes
 * over: only in the module that defines the type. Of a counted type, only
 * as the argument of its `drop` or a slot's store, as the lifetime pass
 * writes it. Of a linear type, which has no `drop`, anywhere a value is
 * used: it is how the defining module ends an owner.
 *
 * @type {(x: Term) => Term}
 */
export const release = x => ['op', 'release', [x]]

/** The name of the sealed types that a module defines, or `null` where it defines none. @type {(m: { readonly defines?: Defines }) => string | null} */
export const definedBy = ({ defines }) => defines === undefined ? null : assertNotNullish(entry(defines, 'name'))

/**
 * The interfaces whose types a module's terms name: those it imports, then
 * the one it defines, if any, whose functions are those of the module that
 * its types' `kind` names.
 *
 * @type {(m: { readonly imports: readonly (readonly [string, Interface])[], readonly defines?: Defines, readonly functions: readonly (readonly [string, Signature])[] }) => readonly (readonly [string, Interface])[]}
 */
export const interfacesOf = ({ imports, defines, functions }) => {
    if (defines === undefined) { return imports }
    const hooks = defines.types.flatMap(([, { kind }]) => kind === undefined ? [] : [kind])
    const name = assertNotNullish(definedBy({ defines }))
    /** @type {Interface} */
    const own = { abi: name, types: defines.types, functions: functions.filter(([k], j) => hooks.includes(k) && functions.findIndex(([x]) => x === k) === j).map(([k, { params, result }]) => /** @type {const} */ ([k, { params, result }])) }
    return [...imports, [name, own]]
}

/** A function of a module, `self` for the module itself. @type {(module: string, name: string, args: readonly Term[]) => Term} */
export const call = (module, name, args) => ['call', module, name, args]

/** A top-level function of the module as a value. @type {(name: string) => Term} */
export const codeOf = name => ['code', name]

/** An indirect call of a code value. @type {(c: Term, args: readonly Term[]) => Term} */
export const call_ref = (c, args) => ['call_ref', c, args]

/** A product from its fields. @type {(fields: readonly (readonly [string, Term])[]) => Term} */
export const make = fields => ['make', fields]

/**
 * A constant, borrowed: one of the module's own, `self`, or one of an
 * interface that it imports, `constant('Any', 'undefined')`.
 *
 * @type {(module: string, name: string) => Term}
 */
export const constant = (module, name) => ['constant', module, name]

/** A field of a product, by its name. @type {(e: Term, name: string) => Term} */
export const field = (e, name) => ['field', e, name]

/** A value of a sum: a variant and its payload. @type {(type: Type, name: string, payload: Term) => Term} */
export const variant = (type, name, payload) => ['variant', type, name, payload]

export const true_ = variant(bool, 'true', make([]))

export const false_ = variant(bool, 'false', make([]))

/** @type {(e: Term, arms: readonly ArmOf<Term>[]) => Term} */
export const match = (e, arms) => ['match', e, arms]

/** @type {(label: string, type: Type, body: Term) => Term} */
export const block = (label, type, body) => ['block', label, type, body]

/**
 * A loop: `body`, which is a term or a function of the parameters' locals
 * in their order, repeated with the parameters that a `br` to `label`
 * gives.
 *
 * @type {(label: string, params: readonly LoopParamOf<Term>[], body: Term | ((...xs: readonly Term[]) => Term)) => Term}
 */
export const loop = (label, params, body) => ['loop', label, params, typeof body === 'function' ? body(...params.map(([name]) => get(name))) : body]

/** @type {(label: string, e: Term) => Term} */
export const br = (label, e) => ['br', label, e]

/** @type {(reason: string) => Term} */
export const trap = reason => ['trap', reason]

/**
 * A trap where only a bug of the caller leads, or memory that cannot grow:
 * a count of 0, bits that are no value. It traps as `trap` does, and the
 * checker does not count it as failing, as L0's traps on misuse declare
 * nothing ([L0 design §11](../../doc/sasha-gil/wasm/l0-design.md#11-misuse-traps-and-only-calls-fail)).
 *
 * @type {(reason: string) => Term}
 */
export const misuse = reason => ['trap', reason, 'misuse']

/**
 * A trap where only a bug of the module itself or of the compiler leads,
 * or memory that something else wrote over: an invariant of data that the
 * module alone writes. It traps as `misuse` does in a checked build, and
 * the [assume pass](./assume/module.f.js) takes away the test that leads
 * to it, so a release build pays nothing for it. Not for what a caller may
 * get wrong, or a host, or memory that cannot grow: those stay `misuse`.
 *
 * @type {(reason: string) => Term}
 */
export const assumed = reason => ['trap', reason, 'assumed']

/** A throw of `v`, which `Functions.throw` takes over: a term of type `never`. @type {(v: Term) => Term} */
export const throw_ = v => call('Functions', 'throw', [v])

// what a producer may write, and what it stands for

/** `match(c, { true: a, false: b })`. @type {(c: Term, a: Term, b: Term) => Term} */
export const if_ = (c, a, b) => match(c, [[['true'], null, a], [['false'], null, b]])

/** @type {(b: Term) => Term} */
export const not = b => if_(b, false_, true_)

/** @type {(a: Term, b: Term) => Term} */
export const ne = (a, b) => not(eq(a, b))

/** @type {(e: Term) => Term} */
export const return_ = e => br('return', e)

/** The next round of a loop: `br` to its label with the next values of its parameters, by their names. @type {(label: string, fields: readonly (readonly [string, Term])[]) => Term} */
export const next = (label, fields) => br(label, make(fields))

/**
 * `body` of the integer of `t` that a float holds exactly, which is bound to
 * `name`, and `otherwise`, a trap unless it is given, where the float holds
 * none: a fraction, a NaN or an infinity, or a value outside `t`. `-0`
 * holds `0`. A float that is no local or literal is bound first, to
 * `name.float`. `t` is within ±2^53, as `float` needs.
 *
 * @type {(t: Int, x: Term, name: string, body: (k: Term) => Term, otherwise?: Term) => Term}
 */
export const exact = (t, x, name, body, otherwise = trap('inexact')) => {
    /** @type {(y: Term) => Term} */
    const test = y => let_(name, trunc_sat(t, y), k => if_(eq(float(k), y), body(k), otherwise))
    return x[0] === 'get' || x[0] === 'lit' ? test(x) : let_(`${name}.float`, x, test)
}

/**
 * A cast: `e`, as `name` in `body`, where it holds a value of `t`'s
 * variants, and a trap where it holds another. A cast to every variant is
 * no test, so it is a `let`. `body` is a term, or a function of the local.
 *
 * @type {(t: Sealed, e: Term, name: string, body: Term | ((x: Term) => Term)) => Term}
 */
export const cast = (t, e, name, body) => {
    const b = typeof body === 'function' ? body(get(name)) : body
    const variants = t[3]
    return variants === null ? let_(name, e, b) : match(e, [[variants, name, b], [null, null, trap(`not ${variants.join(' or ')}`)]])
}

/**
 * A function. `body` is a term, or a function of the parameters' locals in
 * their order.
 *
 * @type {(params: readonly Param[], result: Type, body: Term | ((...xs: readonly Term[]) => Term)) => Fn}
 */
export const fn = (params, result, body) => ({
    params,
    result,
    body: typeof body === 'function' ? body(...params.map(([name]) => get(name))) : body,
})

/**
 * A function with hints, each named by what it is about:
 * `hint({ inline: 'always' }, fn(...))` asks the
 * [inline pass](./inline/module.f.js) to write its body at every call, and
 * `hint({ inline: 'never' }, fn(...))` to keep each call, and
 * `hint({ inline: 'units' }, fn(...))` gives its body to each C translation unit.
 *
 * @type {(hints: Hints, f: Fn) => Fn}
 */
export const hint = ({ inline }, f) => ({ ...f, inline })

/**
 * A slot function of a module that defines a counted type
 * ([types.ts, `Slot`](./types.ts)): `slot('store', fn(...))` may move an
 * owned value into a word of memory, `slot('load', fn(...))` answer a new
 * owner of one, `slot('lend', lends(fn(...)))` lend one, and
 * `slot('drop', fn(...))` give one up.
 *
 * @type {(kind: Slot, f: Fn) => Fn}
 */
export const slot = (kind, f) => ({ ...f, slot: kind })

/**
 * A function whose result is borrowed from its borrowed arguments
 * ([types.ts, `Signature`](./types.ts)).
 *
 * @type {(f: Fn) => Fn}
 */
export const lends = f => ({ ...f, lends: true })

/**
 * A string-unit extractor: its body may use `code_unit_of` / `unit7_of` /
 * `id6_of` on any subtype of the brand's width
 * ([addressless.md](../../doc/sasha-gil/ir/addressless.md)). JS helpers that
 * build IR terms are not extractors; only IR functions carry the mark.
 *
 * @type {(f: Fn) => Fn}
 */
export const extractsCodeUnits = f => ({ ...f, extractsCodeUnits: true })

/**
 * What a call of a function needs, written apart from its body, and for a
 * function of an interface that gives back a parameter that it owns, the
 * parameter's name, `returns`.
 *
 * @type {(params: readonly Param[], result: Type, returns?: string) => Signature}
 */
export const signature = (params, result, returns) => returns === undefined ? { params, result } : { params, result, returns }

/**
 * A signature of an interface's function that may fail, by a throw or a
 * trap, as [definition.md](../../doc/sasha-gil/ir/definition.md#one-effect)
 * marks it: `mayFail(signature([own('v', any)], never))` is `Functions.throw`.
 *
 * @type {(s: Signature) => Signature}
 */
export const mayFail = s => ({ ...s, fails: true })

/**
 * A signature of an interface's function that counts a value on its bits:
 * `dup` or `drop`, which only that hook of a counted type that the module
 * defines calls, or `new`, whose bits only a `seal` of such a type takes.
 *
 * @type {(counts: 'dup' | 'drop' | 'new', s: Signature) => Signature}
 */
export const countsBits = (counts, s) => ({ ...s, counts })

/**
 * A signature or a function of the Heap's root table, marked by what it
 * does with an owner's bits ([types.ts, `Root`](./types.ts)), which a slot
 * function's forms take in place of a word of memory.
 *
 * @type {<T extends Signature | Fn>(root: Root, s: T) => T}
 */
export const rootMark = (root, s) => ({ ...s, root })

/** Whether two layouts of a block are the same. @type {(a: BlockLayout, b: BlockLayout) => boolean} */
const sameLayout = (a, b) => a.header === b.header && a.length === b.length && a.unit === b.unit

/**
 * Whether two layouts of the static blocks of an encoding are the same: the block's with its most count, and
 * the wide one's where either has one.
 *
 * @type {(a: StaticBlock, b: StaticBlock) => boolean}
 */
export const sameBlock = (a, b) => {
    const { wide: x } = a
    const { wide: y } = b
    return sameLayout(a, b) && a.most === b.most
        && (x === undefined || y === undefined ? x === y : sameLayout(x, y) && x.mark === y.mark)
}

/**
 * A parameter the callee owns: `own('v', any)`. A plain `[name, type]` still
 * borrows.
 *
 * @type {(name: string, type: Type) => Param}
 */
export const own = (name, type) => [name, type, 'own']

/** Whether a parameter is owned. @type {(p: Param) => boolean} */
export const isOwn = ([, , mode]) => mode === 'own'

// the parts of a term

/**
 * The parts of a node, in their order: the one table of what each kind of
 * term holds, for the terms of a term and the typed terms of a typed one.
 *
 * @type {<T, A extends ArmLike<T>>(t: NodeOf<T, A>) => readonly T[]}
 */
const partsOf = t => {
    switch (t[0]) {
        case 'let': { return [t[2], t[3]] }
        case 'op': { return t[2] }
        case 'call': { return t[3] }
        case 'call_ref': { return [t[1], ...t[2]] }
        case 'make': { return t[1].map(([, x]) => x) }
        case 'field': { return [t[1]] }
        case 'variant': case 'block': { return [t[3]] }
        case 'match': { return [t[1], ...t[2].map(([, , x]) => x)] }
        case 'loop': { return [...t[2].map(([, , x]) => x), t[3]] }
        case 'br': { return [t[2]] }
        default: { return [] }
    }
}

/**
 * A node with other parts, as {@link partsOf} orders them, and all else as
 * it is: an operator's target, an arm's variants as the term wrote them.
 *
 * @template T
 * @template {ArmLike<T>} A
 * @param {NodeOf<T, A>} t
 * @param {readonly T[]} xs
 * @returns {NodeOf<T, A>}
 */
const withPartsOf = (t, xs) => {
    switch (t[0]) {
        case 'let': { return ['let', t[1], xs[0], xs[1]] }
        case 'op': { return t[3] === undefined ? ['op', t[1], xs] : ['op', t[1], xs, t[3]] }
        case 'call': { return ['call', t[1], t[2], xs] }
        case 'call_ref': { return ['call_ref', xs[0], xs.slice(1)] }
        case 'make': { return ['make', t[1].map(([k], j) => /** @type {const} */ ([k, xs[Number(j)]]))] }
        case 'field': { return ['field', xs[0], t[2]] }
        case 'variant': { return ['variant', t[1], t[2], xs[0]] }
        case 'match': {
            /** @type {(arm: A, j: number) => A} */
            const armOf = (arm, j) => /** @type {A} */ (/** @type {unknown} */ ([arm[0], arm[1], xs[Number(j + 1)], ...arm.slice(3)]))
            return ['match', xs[0], t[2].map(armOf)]
        }
        case 'block': { return ['block', t[1], t[2], xs[0]] }
        case 'loop': { return ['loop', t[1], t[2].map(([k, type], j) => /** @type {const} */ ([k, type, xs[Number(j)]])), xs[Number(t[2].length)]] }
        case 'br': { return ['br', t[1], xs[0]] }
        default: { return t }
    }
}

/**
 * A node with `f` of each part, in their order, or the node itself where
 * `f` answers each part itself: so a pass answers the very term that it did
 * not change, and what is known of a term by reference stays known.
 *
 * @type {<T, A extends ArmLike<T>>(f: (x: T) => T, t: NodeOf<T, A>) => NodeOf<T, A>}
 */
const mapPartsOf = (f, t) => {
    const xs = partsOf(t)
    if (xs.length === 0) { return t }
    const ys = xs.map(f)
    return ys.every((y, j) => y === xs[Number(j)]) ? t : withPartsOf(t, ys)
}

/** The table of the nodes of a stage. @type {<T, A extends ArmLike<T>>() => Table<T, A>} */
const table = () => ({ parts: partsOf, withParts: withPartsOf, mapParts: mapPartsOf })

/** @type {Table<Term, ArmOf<Term>>} */
const plain = table()

/** @type {Table<Typed, TypedArm>} */
const typed = table()

/** The terms that a term holds, in their order. @type {(t: Term) => readonly Term[]} */
export const terms = plain.parts

/** A term with other terms in it, as {@link terms} orders them, and all else as it is. @type {(t: Term, xs: readonly Term[]) => Term} */
export const withTerms = plain.withParts

/** A term with `f` of each term that it holds, or the term itself where `f` changes none. @type {(f: (x: Term) => Term, t: Term) => Term} */
export const mapTerms = plain.mapParts

/** The typed terms that a typed term holds, in their order, as `terms` reads a term. @type {(t: TypedTerm) => readonly Typed[]} */
export const inside = typed.parts

// a typed `op` has no target, and the type of a typed `variant` is a sum, and both stay as they are
const mapInside = /** @type {(f: (x: Typed) => Typed, t: TypedTerm) => TypedTerm} */ (/** @type {unknown} */ (typed.mapParts))

/**
 * A typed term with `f` of each typed term that it holds, and its type as it
 * is, or the typed term itself where `f` changes none.
 *
 * @type {(f: (x: Typed) => Typed, x: Typed) => Typed}
 */
export const mapTyped = (f, x) => {
    const t = mapInside(f, x[1])
    return t === x[1] ? x : [x[0], t]
}

/** A typed term with other typed terms in it, as {@link inside} orders them, and all else as it is. @type {(t: TypedTerm, xs: readonly Typed[]) => TypedTerm} */
export const withInside = /** @type {(t: TypedTerm, xs: readonly Typed[]) => TypedTerm} */ (/** @type {unknown} */ (typed.withParts))

/** The operators that a term writes with a type, which the typed term has as its own. @type {readonly OpName[]} */
const targeted = ['trunc_sat', 'seal', 'code_at', 'as']

/**
 * The plain stage's form of a typed term: with no types but those that the
 * term writes, an operator's target among them, and each arm of a `match`
 * with the variants that the term names in place of those that reach it.
 *
 * @type {(x: Typed) => Term}
 */
export const plainOf = ([type, t]) => {
    switch (t[0]) {
        case 'op': {
            const xs = t[2].map(plainOf)
            return targeted.includes(t[1]) ? ['op', t[1], xs, /** @type {Int | Sealed | Code | Brand} */ (type)] : ['op', t[1], xs]
        }
        case 'match': { return ['match', plainOf(t[1]), t[2].map(([, binder, body, written]) => [written, binder, plainOf(body)])] }
        // Any other node is of one shape in both stages.
        default: { return withTerms(/** @type {Term} */ (/** @type {unknown} */ (t)), inside(t).map(plainOf)) }
    }
}

/**
 * The names of the locals that a node binds itself, in their order: a
 * `let`'s, those of a `match`'s arms and a loop's parameters.
 *
 * @type {(t: Term | TypedTerm) => readonly string[]}
 */
export const binders = t => t[0] === 'let' ? [t[1]]
    : t[0] === 'match' ? t[2].flatMap(([, binder]) => binder === null ? [] : [binder])
    : t[0] === 'loop' ? t[2].map(([k]) => k)
    : []

/**
 * Whether `p` holds of a term or of a term inside it, read depth first, in
 * their order, up to the first that it holds of: what {@link terms} would
 * give is read where it is, so a walk that finds nothing makes no list.
 *
 * @type {(p: (t: Term) => boolean) => (t: Term) => boolean}
 */
export const someTerm = p => {
    /** @type {(t: Term) => boolean} */
    const go = t => {
        if (p(t)) { return true }
        switch (t[0]) {
            case 'let': { return go(t[2]) || go(t[3]) }
            case 'op': { return t[2].some(go) }
            case 'call': { return t[3].some(go) }
            case 'call_ref': { return go(t[1]) || t[2].some(go) }
            case 'make': { return t[1].some(([, x]) => go(x)) }
            case 'field': { return go(t[1]) }
            case 'variant': case 'block': { return go(t[3]) }
            case 'match': { return go(t[1]) || t[2].some(([, , x]) => go(x)) }
            case 'loop': { return t[2].some(([, , x]) => go(x)) || go(t[3]) }
            case 'br': { return go(t[2]) }
            default: { return false }
        }
    }
    return go
}

/**
 * What `f` answers of a node and of every node inside it, as `parts` gives
 * them, depth first, in their order. Each answer is put once before what
 * follows it, from the last node to the first, so no list is copied at
 * each node above it.
 *
 * @type {<N>(parts: (x: N) => readonly N[]) => <T>(f: (x: N) => readonly T[]) => (x: N) => readonly T[]}
 */
const collected = parts => f => {
    /** @typedef {typeof parts extends (x: infer N) => unknown ? N : never} N */
    /** @typedef {typeof f extends (x: N) => readonly (infer T)[] ? T : never} T */
    /** @type {(x: N, after: Cells<T>) => Cells<T>} */
    const go = (x, after) => prepend(f(x), parts(x).reduceRight((/** @type {Cells<T>} */ r, y) => go(y, r), after))
    return x => toArray(go(x, null))
}

/**
 * What `f` answers of a term and of every term inside it, depth first, in
 * their order: the one walker of the passes that collect names of a term.
 *
 * @type {<T>(f: (t: Term) => readonly T[]) => (t: Term) => readonly T[]}
 */
export const collect = collected(terms)

/**
 * A term with `post` applied to each of its terms, the inner ones first:
 * `post` takes the term made of the parts it already answered, and the term
 * that it was.
 *
 * @type {(post: (t: Term, was: Term) => Term) => (t: Term) => Term}
 */
export const walked = post => {
    /** @type {(t: Term) => Term} */
    const go = t => post(mapTerms(go, t), t)
    return go
}

/**
 * Whether a name may be a local's in the passes of ownership: it holds no
 * `[`, which the name of a field of a local starts its key with.
 *
 * @type {(name: string) => boolean}
 */
export const isLocalName = name => !name.includes('[')

/**
 * The name of the field `key` of what `p` names, a local or a field of one:
 * `p[key]`, and `p[\n:key]` with the key's length where the key holds a
 * bracket or a backslash, so no two paths of fields of locals share a name.
 *
 * @type {(p: string, key: string) => string}
 */
export const fieldName = (p, key) => key.includes('[') || key.includes(']') || key.includes('\\')
    ? `${p}[\\${key.length}:${key}]`
    : `${p}[${key}]`

/**
 * Whether a name is `x`'s or that of a field of what `x` names, at any depth.
 *
 * @type {(x: string) => (y: string) => boolean}
 */
export const isWithin = x => y => y === x || y.startsWith(`${x}[`)

/**
 * The first name, from `nameAt(k)` on, that `free` admits, and the number
 * after it: the one search of the passes that make new names.
 *
 * @type {(free: (name: string) => boolean, nameAt: (k: number) => string, k: number) => readonly [string, number]}
 */
export const freshName = (free, nameAt, k) => {
    const x = nameAt(k)
    return free(x) ? [x, k + 1] : freshName(free, nameAt, k + 1)
}

/**
 * What `f` answers of a typed term and of every typed term inside it, as
 * {@link collect} gathers it of a term.
 *
 * @type {<T>(f: (t: Typed) => readonly T[]) => (t: Typed) => readonly T[]}
 */
export const collectTyped = collected(([, t]) => inside(t))

/**
 * The labels that a typed term may leave to, by a `br` that no `block` or
 * `loop` inside it binds the label of: `return`, or a region around it.
 *
 * @type {(t: Typed) => readonly string[]}
 */
export const leaves = t => {
    /** The labels of `x`, whose regions around it inside `t` are `within`, before `after`. @type {(x: Typed, within: StringSet, after: Cells<string>) => Cells<string>} */
    const go = ([, x], within, after) => {
        const inner = x[0] === 'block' || x[0] === 'loop' ? set(x[1])(within) : within
        const rest = inside(x).reduceRight((/** @type {Cells<string>} */ r, y) => go(y, inner, r), after)
        return x[0] === 'br' && !contains(x[1])(within) ? { first: x[1], tail: rest } : rest
    }
    return toArray(go(t, null, null))
}
