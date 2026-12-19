/**
 * L1's operators: the arithmetic, bitwise and relational operators over
 * numbers and bigints, `BigInt`, the member read `a[k]`, a call of an
 * unknown value, and the iterations `toIterable` and `objectSpread`, over
 * the [abstract operations](../abstract/module.f.js).
 *
 * @module
 */

import {
    ARRAY, BIGINT, BOOLEAN, FUNCTION, NULL, NUMBER, OBJECT, STRING, UNDEFINED, asArray, asBoolean, asFunction, asNumber,
    asObject, buildArray, buildObject, concat, find, fromUnit, item, kind, length, substring, unit,
} from '../../l0/module.f.js'
import {
    bigintAdd, bigintAnd, bigintDivide, bigintEquals, bigintLess, bigintMultiply, bigintNegate, bigintNot, bigintOr,
    bigintRemainder, bigintShiftRight, bigintSubtract, bigintXor, numberAnd, numberOr, numberRemainder, numberShiftLeft,
    numberShiftRight, numberSqrt, numberToBigInt, numberToString, numberUnsignedShiftRight, numberXor,
    stringParseBigInt,
} from '../native/module.f.js'
import { error } from '../error/module.f.js'
import {
    _numberIndex, stringEquals, stringIndex, stringLess, toNumber, toNumeric, toPrimitive, toString,
} from '../abstract/module.f.js'

/**
 * Whether two numeric values, each a number or a bigint, are bigints: an
 * arithmetic operator's choice between the native bigint row and the WASM
 * instruction. A number and a bigint together throw, as JavaScript does.
 *
 * @type {(x: unknown, y: unknown) => boolean}
 */
const bigintPair = (x, y) => {
    const kx = kind(x)
    if (kx !== kind(y)) { throw error.mixedNumericOperands }
    return kx === BIGINT
}

/**
 * Whether both operands are numbers: the fast path of each arithmetic and
 * relational operator, which then answers what its general path would,
 * since a number is its own primitive and its own numeric, with two
 * `kind` reads in place of the conversions.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
const numbers = (a, b) => kind(a) === NUMBER && kind(b) === NUMBER

/**
 * The `+` operator: a string when either primitive is a string, else a
 * sum of two numbers or two bigints. Both primitives are taken before
 * either is converted, the left first.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const add = (a, b) => {
    if (numbers(a, b)) { return asNumber(a) + asNumber(b) }
    const pa = toPrimitive(a, false)
    const pb = toPrimitive(b, false)
    if (kind(pa) === STRING || kind(pb) === STRING) { return concat(toString(pa), toString(pb)) }
    const x = toNumeric(pa)
    const y = toNumeric(pb)
    return bigintPair(x, y) ? bigintAdd(x, y) : asNumber(x) + asNumber(y)
}

/**
 * The `-` operator on values of unknown type.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const subtract = (a, b) => {
    if (numbers(a, b)) { return asNumber(a) - asNumber(b) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    return bigintPair(x, y) ? bigintSubtract(x, y) : asNumber(x) - asNumber(y)
}

/**
 * The `*` operator on values of unknown type.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const multiply = (a, b) => {
    if (numbers(a, b)) { return asNumber(a) * asNumber(b) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    return bigintPair(x, y) ? bigintMultiply(x, y) : asNumber(x) * asNumber(y)
}

/**
 * The `/` operator on values of unknown type. A bigint divided by `0n`
 * throws in the native row.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const divide = (a, b) => {
    if (numbers(a, b)) { return asNumber(a) / asNumber(b) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    return bigintPair(x, y) ? bigintDivide(x, y) : asNumber(x) / asNumber(y)
}

/**
 * The `%` operator on values of unknown type: the dividend's sign. A
 * bigint divided by `0n` throws in the native row.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const remainder = (a, b) => {
    if (numbers(a, b)) { return numberRemainder(asNumber(a), asNumber(b)) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    return bigintPair(x, y) ? bigintRemainder(x, y) : numberRemainder(asNumber(x), asNumber(y))
}

/**
 * [`BigInt::exponentiate`](https://tc39.es/ecma262/#sec-numeric-types-bigint-exponentiate)
 * from `r`, the power so far, by square and multiply: `b` the base squared
 * once for each bit of the exponent read, `k` the bits not read yet, and
 * `one` the bigint `1n`, which L1's rows take as a value of `any`. A call
 * of itself last, so that it is a loop, of bigints, which no record of a
 * loop holds. A power past the size limit throws where `*` does.
 *
 * @type {(r: unknown, b: unknown, k: unknown, one: unknown) => unknown}
 */
const bigintPowerFrom = (r, b, k, one) => {
    if (bigintLess(k, one) === 1) { return r }
    const next = bigintShiftRight(k, one)
    const power = bigintEquals(bigintAnd(k, one), one) ? bigintMultiply(r, b) : r
    return bigintPowerFrom(power, bigintLess(next, one) === 1 ? b : bigintMultiply(b, b), next, one)
}

/** The high half of a number's 53 bits, by Veltkamp's split, for a magnitude below `2 ** 996`. @type {(a: number) => number} */
const highHalf = a => {
    const c = 134217729 * a
    return c - (c - a)
}

/** `2 ** 300`, a step of {@link scaled}. @type {number} */
const above = 2.037035976334486e+90

/** `2 ** -300`, a step of {@link scaled} the other way. @type {number} */
const below = 4.909093465297727e-91

/**
 * How many steps of `2 ** 300` a nonzero finite number is from the range
 * `2 ** -300` to `2 ** 300`: positive above it, negative below.
 *
 * @type {(x: number) => number}
 */
const stepsOf = x => {
    let r = { m: x < 0 ? -x : x, n: 0 }
    while (r.m >= above) { r = { m: r.m * below, n: r.n + 1 } }
    while (r.m < below) { r = { m: r.m * above, n: r.n - 1 } }
    return r.n
}

/** `x` times `2 ** (-300 * n)`, a step at a time, each exact where no step underflows. @type {(x: number, n: number) => number} */
const scaled = (x, n) => {
    let r = { x, n }
    while (r.n > 0) { r = { x: r.x * below, n: r.n - 1 } }
    while (r.n < 0) { r = { x: r.x * above, n: r.n + 1 } }
    return r.x
}

/**
 * Whether `a * b` of two nonzero finite numbers is exact. Each factor is
 * scaled by powers of two into `2 ** -300` to `2 ** 300`, so that
 * Dekker's product of the two can
 * neither overflow nor underflow: its error is `0` where the scaled
 * product is exact. The product itself is then exact where it is finite
 * and scales back to the same, so that no bit was lost below the normal
 * range.
 *
 * @type {(a: number, b: number) => boolean}
 */
const exactProduct = (a, b) => {
    const p = a * b
    if (p === Infinity || p === -Infinity) { return false }
    const na = stepsOf(a)
    const nb = stepsOf(b)
    const x = scaled(a, na)
    const y = scaled(b, nb)
    const q = x * y
    const xh = highHalf(x)
    const xl = x - xh
    const yh = highHalf(y)
    const yl = y - yh
    return ((xh * yh - q) + xh * yl + xl * yh) + xl * yl === 0 && scaled(p, na + nb) === q
}

/**
 * `|x| ** k` of a positive integer `k`, by square and multiply, while each
 * product is exact; `NaN` where one is not.
 *
 * @type {(x: number, k: number) => number}
 */
const exactPowerOf = (x, k) => {
    let r = { p: 1, b: x < 0 ? -x : x, k }
    while (r.k > 0 && r.p === r.p) {
        const odd = r.k % 2 === 1
        const k2 = (r.k - r.k % 2) / 2
        const exact = (!odd || exactProduct(r.p, r.b)) && (k2 === 0 || exactProduct(r.b, r.b))
        r = { p: !exact ? NaN : odd ? r.p * r.b : r.p, b: k2 === 0 ? r.b : r.b * r.b, k: k2 }
    }
    return r.p
}

/**
 * [`Number::exponentiate`](https://tc39.es/ecma262/#sec-numeric-types-number-exponentiate)
 * where its result is exact, so that every correct `Math.pow` answers the
 * same: each case the specification fixes, a finite base to an integral
 * power whose every product is exact (of the reciprocal, for a negative
 * power, where it is exact itself),
 * and the square root of a square. Any other power is an approximation
 * that depends on the platform's `pow`, and throws.
 *
 * @type {(x: number, y: number) => number}
 */
const numberPower = (x, y) => {
    if (y !== y) { return NaN }
    if (y === 0) { return 1 }
    if (x !== x) { return NaN }
    const integral = y - y % 1 === y
    const odd = integral && y % 2 !== 0
    if (y === Infinity || y === -Infinity) {
        const m = x < 0 ? -x : x
        return m === 1 ? NaN : m > 1 ? (y > 0 ? Infinity : 0) : (y > 0 ? 0 : Infinity)
    }
    // `1` to any finite power is `1`, exact, whichever the power.
    if (x === 1) { return 1 }
    if (x === Infinity) { return y > 0 ? Infinity : 0 }
    if (x === -Infinity) { return y > 0 ? (odd ? -Infinity : Infinity) : (odd ? -0 : 0) }
    if (x === 0) {
        const negative = 1 / x < 0 && odd
        return y > 0 ? (negative ? -0 : 0) : (negative ? -Infinity : Infinity)
    }
    if (!integral) {
        if (x < 0) { return NaN }
        const s = numberSqrt(x)
        if (y === 0.5 && s * s === x && exactProduct(s, s)) { return s }
        throw error.inexactPower
    }
    // A negative power is exact only where the reciprocal is, since the base is a dyadic rational: it is then the
    // reciprocal's power.
    const inverse = 1 / x
    const base = y > 0 ? x : inverse * x === 1 && exactProduct(inverse, x) ? inverse : NaN
    const p = base === base ? exactPowerOf(base, y < 0 ? -y : y) : NaN
    if (p !== p) { throw error.inexactPower }
    return x < 0 && odd ? -p : p
}

/**
 * The `**` operator on values of unknown type: two numbers where the power
 * is exact ({@link numberPower}), or two bigints, a negative exponent
 * throwing NaNVM's `RangeError`.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const exponentiate = (a, b) => {
    if (numbers(a, b)) { return numberPower(asNumber(a), asNumber(b)) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    if (!bigintPair(x, y)) { return numberPower(asNumber(x), asNumber(y)) }
    const one = numberToBigInt(1)
    if (bigintLess(y, bigintSubtract(one, one)) === 1) { throw error.negativeExponent }
    return bigintPowerFrom(one, x, y, one)
}

/**
 * The `>>` operator on values of unknown type: two numbers as 32-bit
 * integers, or two bigints.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const shiftRight = (a, b) => {
    if (numbers(a, b)) { return numberShiftRight(asNumber(a), asNumber(b)) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    return bigintPair(x, y) ? bigintShiftRight(x, y) : numberShiftRight(asNumber(x), asNumber(y))
}

/**
 * The `&` operator on values of unknown type: two numbers as 32-bit
 * integers, or two bigints.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const bitwiseAnd = (a, b) => {
    if (numbers(a, b)) { return numberAnd(asNumber(a), asNumber(b)) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    return bigintPair(x, y) ? bigintAnd(x, y) : numberAnd(asNumber(x), asNumber(y))
}

/**
 * The [`BigInt`](https://tc39.es/ecma262/#sec-bigint-constructor-number-value)
 * conversion, as NaNVM's `into_bigint` makes it of the primitive a value
 * converts to, a number preferred: a bigint as it is, a boolean `0n` or
 * `1n`, an integral number exactly, a string by `StringToBigInt`. A
 * fraction and text that spells no bigint throw NaNVM's errors, and
 * `undefined` and `null` its `unexpectedType`.
 *
 * @type {(v: unknown) => unknown}
 */
export const bigInt = v => {
    const p = toPrimitive(v, false)
    const k = kind(p)
    if (k === BIGINT) { return p }
    if (k === NUMBER) { return numberToBigInt(asNumber(p)) }
    if (k === STRING) { return stringParseBigInt(p) }
    if (k === BOOLEAN) { return numberToBigInt(asBoolean(p) ? 1 : 0) }
    throw error.unexpectedType
}

/**
 * The `|` operator on values of unknown type: two numbers as 32-bit
 * integers, or two bigints.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const bitwiseOr = (a, b) => {
    if (numbers(a, b)) { return numberOr(asNumber(a), asNumber(b)) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    return bigintPair(x, y) ? bigintOr(x, y) : numberOr(asNumber(x), asNumber(y))
}

/**
 * The `^` operator on values of unknown type: two numbers as 32-bit
 * integers, or two bigints.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const bitwiseXor = (a, b) => {
    if (numbers(a, b)) { return numberXor(asNumber(a), asNumber(b)) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    return bigintPair(x, y) ? bigintXor(x, y) : numberXor(asNumber(x), asNumber(y))
}

/**
 * The `<<` operator on values of unknown type: a number as a 32-bit
 * integer, or a bigint, whose shift left is a shift right by the negated
 * count.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const shiftLeft = (a, b) => {
    if (numbers(a, b)) { return numberShiftLeft(asNumber(a), asNumber(b)) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    return bigintPair(x, y) ? bigintShiftRight(x, bigintNegate(y)) : numberShiftLeft(asNumber(x), asNumber(y))
}

/**
 * The `>>>` operator on values of unknown type: two numbers, the first as
 * an unsigned 32-bit integer. Two bigints throw, as JavaScript's do.
 *
 * @type {(a: unknown, b: unknown) => unknown}
 */
export const unsignedShiftRight = (a, b) => {
    if (numbers(a, b)) { return numberUnsignedShiftRight(asNumber(a), asNumber(b)) }
    const x = toNumeric(a)
    const y = toNumeric(b)
    if (bigintPair(x, y)) { throw error.bigintUnsignedRightShift }
    return numberUnsignedShiftRight(asNumber(x), asNumber(y))
}

/**
 * The `~` operator on a value of unknown type: a number's 32-bit integer
 * with every bit flipped, `^` of `-1`, or a bigint's `-x - 1`.
 *
 * @type {(a: unknown) => unknown}
 */
export const bitwiseNot = a => {
    if (kind(a) === NUMBER) { return numberXor(asNumber(a), -1) }
    const x = toNumeric(a)
    return kind(x) === BIGINT ? bigintNot(x) : numberXor(asNumber(x), -1)
}

/**
 * The unary `-` operator on a value of unknown type.
 *
 * @type {(a: unknown) => unknown}
 */
export const negate = a => {
    if (kind(a) === NUMBER) { return -asNumber(a) }
    const x = toNumeric(a)
    return kind(x) === BIGINT ? bigintNegate(x) : -asNumber(x)
}

/**
 * [`IsLessThan`](https://tc39.es/ecma262/#sec-islessthan) of two
 * primitives: `1` for less, `0` for not less, `-1` for undefined, where a
 * `NaN` takes part. Two strings compare by units. A comparison with a
 * bigint goes to the native row, with a string kept as it is, since it is
 * read as a bigint there, and any other primitive made a number.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
const less = (a, b) => {
    const ka = kind(a)
    const kb = kind(b)
    if (ka === STRING && kb === STRING) { return stringLess(a, b) ? 1 : 0 }
    if (ka === BIGINT || kb === BIGINT) {
        return bigintLess(ka === BIGINT || ka === STRING ? a : toNumber(a), kb === BIGINT || kb === STRING ? b : toNumber(b))
    }
    const x = toNumber(a)
    const y = toNumber(b)
    if (x !== x || y !== y) { return -1 }
    return x < y ? 1 : 0
}

/**
 * The `<` operator on values of unknown type. The primitives, a number
 * preferred, are taken left first for every relation.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const lessThan = (a, b) => {
    if (numbers(a, b)) { return asNumber(a) < asNumber(b) }
    const pa = toPrimitive(a, false)
    return less(pa, toPrimitive(b, false)) === 1
}

/**
 * The `>` operator: `b < a`, with the primitives taken left first.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const greaterThan = (a, b) => {
    if (numbers(a, b)) { return asNumber(a) > asNumber(b) }
    const pa = toPrimitive(a, false)
    return less(toPrimitive(b, false), pa) === 1
}

/**
 * The `<=` operator: not `b < a`, and false where that is undefined.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const lessThanOrEqual = (a, b) => {
    if (numbers(a, b)) { return asNumber(a) <= asNumber(b) }
    const pa = toPrimitive(a, false)
    return less(toPrimitive(b, false), pa) === 0
}

/**
 * The `>=` operator: not `a < b`, and false where that is undefined.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const greaterThanOrEqual = (a, b) => {
    if (numbers(a, b)) { return asNumber(a) >= asNumber(b) }
    const pa = toPrimitive(a, false)
    return less(pa, toPrimitive(b, false)) === 0
}

/**
 * The member read `a[k]` and `a.k`, NaNVM's rules: a receiver's own
 * members only, no prototype. `undefined` and `null` throw. An object
 * reads its own property, a number key by its string. An array or a
 * string reads an index, by a number or by its canonical string, and its
 * `length`; a string's index is a one-unit string. A function reads its
 * `length`. Every other key, receiver or index out of bounds answers
 * `undefined`. The key is a number or a string, as the compiler emits it;
 * any other key answers `undefined`.
 *
 * @type {(a: unknown, k: unknown) => unknown}
 */
export const get = (a, k) => {
    const ka = kind(a)
    if (ka === UNDEFINED || ka === NULL) { throw error.nullishToObject }
    const kk = kind(k)
    if (kk !== NUMBER && kk !== STRING) { return undefined }
    if (ka === OBJECT) {
        const i = find(a, kk === NUMBER ? numberToString(asNumber(k)) : k)
        return i < 0 ? undefined : item(a, i)
    }
    const isLength = kk === STRING && stringEquals(k, 'length')
    if (ka === FUNCTION) { return isLength ? length(a) : undefined }
    if (ka !== ARRAY && ka !== STRING) { return undefined }
    if (isLength) { return length(a) }
    const i = kk === NUMBER ? _numberIndex(asNumber(k)) : stringIndex(k)
    if (i < 0 || i >= length(a)) { return undefined }
    return ka === ARRAY ? item(a, i) : fromUnit(unit(a, i))
}

/**
 * A call of a value of unknown type with an array of arguments. A value
 * that is not a function throws NaNVM's `TypeError`.
 *
 * @type {(f: unknown, args: unknown) => unknown}
 */
export const call = (f, args) => {
    if (kind(f) !== FUNCTION) { throw error.unexpectedType }
    return asFunction(f)(...asArray(args))
}

// methods

/**
 * Whether a UTF-16 unit is in a range, `low` to `high` inclusive.
 *
 * @type {(u: number, low: number, high: number) => boolean}
 */
export const _inRange = (u, low, high) => u >= low && u <= high

/**
 * The end of the code point that starts at unit `o` of string `s` of `n`
 * units: a surrogate pair is two units, anything else one.
 *
 * @type {(s: unknown, n: number, o: number) => number}
 */
const pointEnd = (s, n, o) =>
    o + 1 < n && _inRange(unit(s, o), 0xd800, 0xdbff) && _inRange(unit(s, o + 1), 0xdc00, 0xdfff) ? o + 2 : o + 1

/**
 * `GetIterator` of a value of unknown type, as the array it walks: an
 * array as it is, and a string as its code points, a surrogate pair as one
 * string and a lone surrogate as itself. Any other value throws NaNVM's
 * `TypeError`. Spread, `for...of` and array destructuring walk the answer
 * with L0 `length` and `item`. A string takes two passes: one counts its
 * code points, and one builds the array.
 *
 * @type {(v: unknown) => readonly unknown[]}
 */
export const toIterable = v => {
    const k = kind(v)
    if (k === ARRAY) { return asArray(v) }
    if (k !== STRING) { throw error.notIterable }
    const n = length(v)
    let r = { o: 0, count: 0 }
    while (r.o < n) {
        r = { o: pointEnd(v, n, r.o), count: r.count + 1 }
    }
    return buildArray(r.count, 0, o => pointEnd(v, n, o), o => substring(v, o, pointEnd(v, n, o)))
}

/**
 * The properties `{ ...v }` copies from a value of unknown type, as an
 * object: an object's own properties, an array's items and a string's
 * units under their index keys, and nothing from any other value,
 * `undefined` and `null` included, built in one pass.
 *
 * @type {(v: unknown) => { readonly [k in string]: unknown }}
 */
export const objectSpread = v => {
    const k = kind(v)
    if (k === OBJECT) { return asObject(v) }
    if (k !== ARRAY && k !== STRING) { return {} }
    return buildObject(length(v), 0, i => i + 1, i => numberToString(i), i => k === ARRAY ? item(v, i) : fromUnit(unit(v, i)))
}

// The statics, which a program binds, called or read as values, as it binds the helpers
