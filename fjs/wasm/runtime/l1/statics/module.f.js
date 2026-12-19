/**
 * L1's bodies of the statics a program binds: `Object.keys`, `values`,
 * `entries`, `fromEntries` and `is`, the `Number` tests, the `Math` rows,
 * and `String.fromCharCode`.
 *
 * @module
 *
 * @import { StringMap } from '../../../../types/object/types.ts'
 */

import {
    ARRAY, FUNCTION, NULL, NUMBER, OBJECT, STRING, UNDEFINED, asArray, asNumber, asString, buildArray, buildObject,
    find, fromUnit, item, join, key, kind, length, unit,
} from '../../l0/module.f.js'
import { numberOr, numberSqrt, numberToString, numberUnsignedShiftRight } from '../native/module.f.js'
import { error } from '../error/module.f.js'
import { _finite, strictEquals, toIntegerOrInfinity, toNumber, toPropertyKey } from '../abstract/module.f.js'

/**
 * What `Object.keys`, `Object.values` and `Object.entries` answer, by
 * `which`, `0`, `1` or `2`, of a property's key `k` and value `v`: the
 * key, the value, or the pair.
 *
 * @type {(which: number, k: unknown, v: unknown) => unknown}
 */
const property = (which, k, v) => which === 0 ? k : which === 1 ? v : [k, v]

/**
 * The own enumerable properties that `Object.keys`, `Object.values` and
 * `Object.entries` read, each as {@link property} gives it by `which`: an
 * object's in order, an array's items and a string's units under their
 * index keys, a `TypeError` for `undefined` and `null`, and `[]` for any
 * other kind, which owns nothing enumerable.
 *
 * @type {(o: unknown, which: number) => readonly unknown[]}
 */
const ownProperties = (o, which) => {
    const k = kind(o)
    if (k === UNDEFINED || k === NULL) { throw error.nullishToObject }
    if (k === OBJECT) { return buildArray(length(o), 0, i => i + 1, i => property(which, key(o, i), item(o, i))) }
    if (k !== ARRAY && k !== STRING) { return [] }
    return buildArray(length(o), 0, i => i + 1, i => property(which, numberToString(i), k === ARRAY ? item(o, i) : fromUnit(unit(o, i))))
}

/** [`Object.keys`](https://tc39.es/ecma262/#sec-object.keys). @type {(o: unknown) => readonly unknown[]} */
export const objectKeys = o => ownProperties(o, 0)

/** [`Object.values`](https://tc39.es/ecma262/#sec-object.values). @type {(o: unknown) => readonly unknown[]} */
export const objectValues = o => ownProperties(o, 1)

/** [`Object.entries`](https://tc39.es/ecma262/#sec-object.entries). @type {(o: unknown) => readonly unknown[]} */
export const objectEntries = o => ownProperties(o, 2)

/**
 * Item `i` of an entry of `Object.fromEntries`, an array, an object or a
 * function, as `e[i]` reads it, `undefined` where it has none; `i` is `0`
 * or `1`. A function has no such item.
 *
 * @type {(e: unknown, i: number) => unknown}
 */
const entryPart = (e, i) => {
    const k = kind(e)
    if (k === ARRAY) { return i < length(e) ? item(e, i) : undefined }
    if (k !== OBJECT) { return undefined }
    const j = find(e, i === 0 ? '0' : '1')
    return j < 0 ? undefined : item(e, j)
}

/**
 * The language's `Object.fromEntries`, the common runtime's `fromEntries`
 * ([`fjs/js/runtime`](../../../js/runtime/module.f.js)) as a substitution
 * of its body ([DESIGN.md §13](../../../../doc/DESIGN.md#13-one-source-of-truth-optimize-by-substitution)):
 * a value that is not an array throws, as does an entry that is not an
 * array, an object or a function, each with the runtime's text; each
 * entry's `0` is the key, as `ToPropertyKey` makes it, and its `1` the
 * value, a later entry of a key keeping the first one's place. Every key
 * is made, in order, before the object is built, so nothing in that pass
 * throws.
 *
 * @type {(v: unknown) => StringMap<unknown>}
 */
export const objectFromEntries = v => {
    if (kind(v) !== ARRAY) { throw error.fromEntriesNotAnArray }
    const n = length(v)
    let i = 0
    while (i < n) {
        const e = item(v, i)
        const k = kind(e)
        if (k !== ARRAY && k !== OBJECT && k !== FUNCTION) { throw error.fromEntriesEntry }
        // made here only for what it may throw, in the runtime's order
        const key = toPropertyKey(entryPart(e, 0))
        i = i + 1
    }
    return buildObject(n, 0, j => j + 1, j => asString(toPropertyKey(entryPart(item(v, j), 0))), j => entryPart(item(v, j), 1))
}

/**
 * [`Object.is`](https://tc39.es/ecma262/#sec-object.is), `SameValue`: as
 * `===`, but `NaN` is itself, and `0` is not `-0`.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const objectIs = (a, b) => {
    const k = kind(a)
    if (k !== kind(b)) { return false }
    if (k !== NUMBER) { return strictEquals(a, b) }
    const x = asNumber(a)
    const y = asNumber(b)
    return x === y ? x !== 0 || 1 / x === 1 / y : x !== x && y !== y
}

/** [`Number.isFinite`](https://tc39.es/ecma262/#sec-number.isfinite): a finite number; no other kind converts. @type {(v: unknown) => boolean} */
export const numberIsFinite = v => kind(v) === NUMBER && _finite(asNumber(v))

/** [`Number.isNaN`](https://tc39.es/ecma262/#sec-number.isnan): `NaN`; no other kind converts. @type {(v: unknown) => boolean} */
export const numberIsNaN = v => {
    if (kind(v) !== NUMBER) { return false }
    const x = asNumber(v)
    return x !== x
}

/** [`Number.isInteger`](https://tc39.es/ecma262/#sec-number.isinteger): a finite number with no fraction. @type {(v: unknown) => boolean} */
export const numberIsInteger = v => {
    if (kind(v) !== NUMBER) { return false }
    const x = asNumber(v)
    return _finite(x) && x % 1 === 0
}

/** [`Number.isSafeInteger`](https://tc39.es/ecma262/#sec-number.issafeinteger): an integer of at most `2 ** 53 - 1` in size. @type {(v: unknown) => boolean} */
export const numberIsSafeInteger = v => {
    if (!numberIsInteger(v)) { return false }
    const x = asNumber(v)
    return (x < 0 ? -x : x) <= 9_007_199_254_740_991
}

/** [`Math.abs`](https://tc39.es/ecma262/#sec-math.abs) of the number a value converts to; `-0` is `0`. @type {(v: unknown) => number} */
export const mathAbs = v => {
    const x = toNumber(v)
    return x < 0 ? -x : x + 0
}

/** The integer part of a number, its sign kept, `-0` for a negative fraction; `NaN` and the infinities as they are. @type {(x: number) => number} */
export const _truncated = x => {
    if (!_finite(x)) { return x }
    const r = x - x % 1
    return r === 0 ? x * 0 : r
}

/** [`Math.trunc`](https://tc39.es/ecma262/#sec-math.trunc) of the number a value converts to. @type {(v: unknown) => number} */
export const mathTrunc = v => _truncated(toNumber(v))

/** [`Math.sqrt`](https://tc39.es/ecma262/#sec-math.sqrt) of the number a value converts to, rounded as IEEE 754 does. @type {(v: unknown) => number} */
export const mathSqrt = v => numberSqrt(toNumber(v))

/**
 * [`Math.clz32`](https://tc39.es/ecma262/#sec-math.clz32): the leading
 * zero bits of the unsigned 32-bit integer a value converts to, `32` of
 * `0`.
 *
 * @type {(v: unknown) => number}
 */
export const mathClz32 = v => {
    let r = { x: numberUnsignedShiftRight(toNumber(v), 0), n: 32 }
    while (r.x >= 1) { r = { x: (r.x - r.x % 2) / 2, n: r.n - 1 } }
    return r.n
}

/**
 * [`Math.imul`](https://tc39.es/ecma262/#sec-math.imul): the product of the
 * 32-bit integers two values convert to, wrapped to a signed 32-bit
 * integer. Each is split into 16-bit halves, so no partial product passes
 * `2^53` and each is exact.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
export const mathImul = (a, b) => {
    const x = numberUnsignedShiftRight(toNumber(a), 0)
    const y = numberUnsignedShiftRight(toNumber(b), 0)
    const xl = x % 0x1_0000
    const yl = y % 0x1_0000
    const mid = (((x - xl) / 0x1_0000) * yl + xl * ((y - yl) / 0x1_0000)) % 0x1_0000
    return numberOr((mid * 0x1_0000 + xl * yl) % 0x1_0000_0000, 0)
}

// Math.log2: fdlibm's, as V8 14.6 (Node 26) computes it

/** `2 ** 64`, a step of {@link _exponentOf} and {@link _timesPowerOfTwo}. @type {number} */
const up64 = 0x1_0000_0000_0000_0000

/** `2 ** -64`, the same step the other way. @type {number} */
const down64 = 5.421010862427522e-20

/**
 * The exponent `e` of a positive finite number `x`, so that `x / 2 ** e` is
 * from `1` up to `2`, a subnormal number's too: each step a power of two,
 * exact.
 *
 * @type {(x: number) => number}
 */
export const _exponentOf = x => {
    let r = { m: x, e: 0 }
    while (r.m >= up64) { r = { m: r.m * down64, e: r.e + 64 } }
    while (r.m >= 2) { r = { m: r.m / 2, e: r.e + 1 } }
    while (r.m < down64) { r = { m: r.m * up64, e: r.e - 64 } }
    while (r.m < 1) { r = { m: r.m * 2, e: r.e - 1 } }
    return r.e
}

/** `x * 2 ** e`, a step at a time, each exact where the result is normal. @type {(x: number, e: number) => number} */
export const _timesPowerOfTwo = (x, e) => {
    let r = { x, e }
    while (r.e >= 64) { r = { x: r.x * up64, e: r.e - 64 } }
    while (r.e > 0) { r = { x: r.x * 2, e: r.e - 1 } }
    while (r.e <= -64) { r = { x: r.x * down64, e: r.e + 64 } }
    while (r.e < 0) { r = { x: r.x / 2, e: r.e + 1 } }
    return r.x
}

/**
 * A normal number or `0` with its low 32 bits cleared: its 21 high
 * significant bits, toward `0`, as fdlibm's `SET_LOW_WORD(x, 0)`. `0` is
 * `f - f * f / 2` of a power of two.
 *
 * @type {(v: number) => number}
 */
const high21 = v => {
    if (v === 0) { return v }
    const a = v < 0 ? -v : v
    const e = _exponentOf(a)
    const t = _timesPowerOfTwo(a, 20 - e)
    const h = _timesPowerOfTwo(t - t % 1, e - 20)
    return v < 0 ? -h : h
}

/** fdlibm's `Lg1`, a coefficient of `k_log1p`. @type {number} */
const lg1 = 6.666666666666735130e-01

/** fdlibm's `Lg2`, a coefficient of `k_log1p`. @type {number} */
const lg2 = 3.999999999940941908e-01

/** fdlibm's `Lg3`, a coefficient of `k_log1p`. @type {number} */
const lg3 = 2.857142874366239149e-01

/** fdlibm's `Lg4`, a coefficient of `k_log1p`. @type {number} */
const lg4 = 2.222219843214978396e-01

/** fdlibm's `Lg5`, a coefficient of `k_log1p`. @type {number} */
const lg5 = 1.818357216161805012e-01

/** fdlibm's `Lg6`, a coefficient of `k_log1p`. @type {number} */
const lg6 = 1.531383769920937332e-01

/** fdlibm's `Lg7`, a coefficient of `k_log1p`. @type {number} */
const lg7 = 1.479819860511658591e-01

/** fdlibm's `k_log1p(f)`: `log(1 + f) - f + f * f / 2`, for `f` from `sqrt(2) / 2 - 1` to `sqrt(2) - 1`. @type {(f: number) => number} */
const kLog1p = f => {
    const s = f / (2 + f)
    const z = s * s
    const w = z * z
    const t1 = w * (lg2 + w * (lg4 + w * lg6))
    const t2 = z * (lg1 + w * (lg3 + w * (lg5 + w * lg7)))
    return s * (0.5 * f * f + (t2 + t1))
}

/** The significand from which fdlibm halves it and adds one to the exponent: `0x6A09C` in its high 20 bits, near `sqrt(2)`. @type {number} */
const halving = 1 + 0x6A09C / 0x10_0000

/** `1 / ln 2`, its high part of 33 bits. @type {number} */
const ivln2hi = 1.44269504072144627571e+00

/** `1 / ln 2` less {@link ivln2hi}. @type {number} */
const ivln2lo = 1.67517131648865118353e-10

/**
 * fdlibm's `log2` (FreeBSD `e_log2.c`), which V8 14.6 answers `Math.log2`
 * with: `x` split into `2 ** k * (1 + f)` and the kernel's terms added in
 * extra precision. Each bit operation of the C is an exact operation on
 * numbers here, so that it answers what Node 26 answers, bit for bit.
 * Newer V8 answers LLVM libc's, correctly rounded, which may differ in the
 * last bit.
 *
 * @type {(x: number) => number}
 */
const numberLog2 = x => {
    if (x !== x || x === Infinity) { return x + x }
    if (x === 0) { return -Infinity }
    if (x < 0) { return NaN }
    if (x === 1) { return 0 }
    const e = _exponentOf(x)
    const m = _timesPowerOfTwo(x, -e)
    const halved = m >= halving
    const k = halved ? e + 1 : e
    const f = (halved ? m / 2 : m) - 1
    const hfsq = 0.5 * f * f
    const r = kLog1p(f)
    const hi = high21(f - hfsq)
    const lo = (f - hi) - hfsq + r
    const valHi = hi * ivln2hi
    const valLo = (lo + hi) * ivln2lo + lo * ivln2hi
    const w = k + valHi
    return (valLo + ((k - w) + valHi)) + w
}

/** [`Math.log2`](https://tc39.es/ecma262/#sec-math.log2) of the number a value converts to, as {@link numberLog2}. @type {(v: unknown) => number} */
export const mathLog2 = v => numberLog2(toNumber(v))

/** [`Math.floor`](https://tc39.es/ecma262/#sec-math.floor) of the number a value converts to. @type {(v: unknown) => number} */
export const mathFloor = v => {
    const x = toNumber(v)
    const t = _truncated(x)
    return x < t ? t - 1 : t
}

/** [`Math.ceil`](https://tc39.es/ecma262/#sec-math.ceil) of the number a value converts to; `-0` for a fraction above `-1`. @type {(v: unknown) => number} */
export const mathCeil = v => {
    const x = toNumber(v)
    const t = _truncated(x)
    return x > t ? t + 1 : t
}

/**
 * [`Math.max`](https://tc39.es/ecma262/#sec-math.max) or, where `less`,
 * [`Math.min`](https://tc39.es/ecma262/#sec-math.min), with its arguments
 * as an array, as every variadic L1 operation takes them: each converted
 * to a number in order, `NaN` if any is, `0` above `-0`, and `-Infinity`,
 * or `Infinity`, of none.
 *
 * @type {(args: unknown, less: boolean) => number}
 */
const extremum = (args, less) => {
    const a = asArray(args)
    const n = length(a)
    let r = { i: 0, x: less ? Infinity : -Infinity }
    while (r.i < n) {
        const y = toNumber(item(a, r.i))
        const x = r.x
        const takes = y !== y || x !== x ? y !== y
            : y === x ? y === 0 && (less ? 1 / y < 0 : 1 / y > 0)
            : less ? y < x : y > x
        r = { i: r.i + 1, x: takes ? y : x }
    }
    return r.x
}

/** `Math.max` of its arguments as an array. @type {(args: unknown) => number} */
export const mathMax = args => extremum(args, false)

/** `Math.min` of its arguments as an array. @type {(args: unknown) => number} */
export const mathMin = args => extremum(args, true)

/**
 * [`ToUint16`](https://tc39.es/ecma262/#sec-touint16) of a number.
 *
 * @type {(x: number) => number}
 */
const uint16 = x => {
    const m = x === Infinity || x === -Infinity ? 0 : toIntegerOrInfinity(x) % 0x1_0000
    return m < 0 ? m + 0x1_0000 : m + 0
}

/**
 * [`String.fromCharCode`](https://tc39.es/ecma262/#sec-string.fromcharcode),
 * with its arguments as an array, as every variadic L1 operation takes
 * them: a string of one unit per argument, each `ToUint16` of its number.
 *
 * @type {(args: unknown) => string}
 */
export const fromCharCode = args => {
    const a = asArray(args)
    return join(buildArray(length(a), 0, i => i + 1, i => fromUnit(uint16(toNumber(item(a, i))))), '')
}

// The common runtime's bodies, which a program binds
