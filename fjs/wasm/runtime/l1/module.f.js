/**
 * The L1 operations of the WASM runtime interface with a FunctionalScript
 * body ([`l1-design.md`](../../../../doc/sasha-gil/wasm/l1-design.md)), written
 * over the [L0 view](../l0/module.f.js) and the [native rows](./native/module.f.js).
 * Only the WASM backend will compile this module. On a JavaScript host the
 * bodies run over the views' JavaScript bodies, and each is proved against
 * JavaScript's own operator.
 *
 * A body keeps the closure rule
 * ([`l1-design.md` §2](../../../../doc/sasha-gil/wasm/l1-design.md#2-the-closure-rule)):
 * every operator has typed operands, known from a cast or an L0 function,
 * so the compiler lowers it to a WASM instruction or an L0 import and never
 * back to L1. In particular `===` and `<` on two strings lower to
 * {@link stringEquals} and {@link stringLess}, so those two compare units,
 * not strings.
 *
 * The operations join a slice at a time. So far: `typeof`, `ToBoolean`,
 * `===`, the string comparisons, the coercions `ToPrimitive`,
 * `ToString`, `ToNumber`, `ToNumeric` and `ToPropertyKey`, the arithmetic
 * operators `+ - * /` and unary `-`, the relations `< <= > >=`, the
 * member read `a[k]`, a call of an unknown value, and the iterations:
 * array spread, `for...of` and array destructuring of an unknown value
 * through `toIterable`, and object spread through `objectSpread`; and the
 * method calls `charCodeAt`, `at`, `every` and `filter`, which a program
 * calls with the receiver, since NaNVM reads no prototype member; and the
 * member functions of the specification, `<name>Method(o, args)`, so far
 * the array callbacks, the other array members, the string reads, and
 * the string members that build a string but the case conversions.
 *
 * A thrown value is one of [`error`](./error/module.f.js), each the text
 * NaNVM throws for the same case, so a native substitution and its body
 * throw the same value.
 *
 * @module
 *
 * @import { StringMap } from '../../../types/object/types.ts'
 */

import {
    ARRAY, BIGINT, BOOLEAN, FUNCTION, NULL, NUMBER, OBJECT, STRING, UNDEFINED,
    address, asArray, asBoolean, asFunction, asNumber, asObject, asString, buildArray, buildObject, concat, find,
    fromUnit, item, join, key, kind, length, same, substring, text, unit,
} from '../l0/module.f.js'
import {
    bigintAdd, bigintAnd, bigintDivide, bigintEquals, bigintLess, bigintMultiply, bigintNegate, bigintNot, bigintOr, bigintRemainder,
    bigintShiftRight, bigintSubtract, bigintToNumber, bigintToString, bigintXor, numberAnd, numberOr, numberRemainder,
    numberShiftLeft, numberShiftRight, numberSqrt, numberToBigInt, stringParseBigInt, numberToString, numberUnsignedShiftRight, numberXor, stringToNumber,
} from './native/module.f.js'
import { error } from './error/module.f.js'
import { caseIgnorable, cased, lowerRuns, lowerSpecialMaps, lowerSpecialPoints, upperRuns, upperSpecialMaps, upperSpecialPoints } from './case/gen.module.f.js'

/** The answer of `typeof` for each kind tag, in tag order. */
const typeNames = /** @type {const} */ (['undefined', 'object', 'boolean', 'number', 'string', 'bigint', 'object', 'object', 'function'])

/**
 * The `typeof` operator: the name of a value's type, `'object'` for `null`
 * and an array as well as an object.
 *
 * @type {(v: unknown) => string}
 */
export const typeOf = v => typeNames[Number(kind(v))]

/**
 * [`ToBoolean`](https://tc39.es/ecma262/#sec-toboolean), the operation a
 * condition, `!` and `&&` apply to a value of unknown type: `false` for
 * `undefined`, `null`, `false`, both zeros, `NaN`, `''` and `0n`, `true`
 * for everything else. A bigint is canonical, so it is zero exactly when it
 * has no words.
 *
 * @type {(v: unknown) => boolean}
 */
export const toBoolean = v => {
    const k = kind(v)
    if (k === BOOLEAN) { return asBoolean(v) }
    if (k === NUMBER) {
        const n = asNumber(v)
        return n === n && n !== 0
    }
    if (k === STRING || k === BIGINT) { return length(v) !== 0 }
    return k === ARRAY || k === OBJECT || k === FUNCTION
}

/**
 * Whether two strings hold the same units: `===` on two strings. Each
 * operand must be a string, as for `unit`: `length` alone would answer for
 * two arrays too.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const stringEquals = (a, b) => {
    const n = length(asString(a))
    asString(b)
    if (n !== length(b)) { return false }
    let i = 0
    while (i < n && unit(a, i) === unit(b, i)) {
        i = i + 1
    }
    return i === n
}

/**
 * Whether string `a` sorts before string `b`: `<` on two strings, unit by
 * unit, a proper prefix first. Each operand must be a string.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const stringLess = (a, b) => {
    const na = length(asString(a))
    const nb = length(asString(b))
    let i = 0
    while (i < na && i < nb && unit(a, i) === unit(b, i)) {
        i = i + 1
    }
    return i < na && i < nb ? unit(a, i) < unit(b, i) : na < nb
}

/**
 * [`IsStrictlyEqual`](https://tc39.es/ecma262/#sec-isstrictlyequal), the
 * `===` operator on values of unknown type: values of two kinds differ;
 * numbers compare as numbers, so `NaN` is not equal to itself and the two
 * zeros are equal; strings by units, bigints by value through the native
 * row, and arrays, objects and functions by identity. `!==` is its
 * negation.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const strictEquals = (a, b) => {
    const k = kind(a)
    if (k !== kind(b)) { return false }
    if (k === BOOLEAN) { return asBoolean(a) === asBoolean(b) }
    if (k === NUMBER) { return asNumber(a) === asNumber(b) }
    if (k === STRING) { return stringEquals(a, b) }
    if (k === BIGINT) { return bigintEquals(a, b) }
    if (k === ARRAY || k === OBJECT || k === FUNCTION) { return same(a, b) }
    return true
}

/**
 * Whether a value is a primitive: `undefined`, `null`, a boolean, a
 * number, a string or a bigint, the kinds whose tags come before an
 * array's.
 *
 * @type {(v: unknown) => boolean}
 */
const isPrimitive = v => kind(v) < ARRAY

/**
 * The text of a function, which `ToPrimitive` answers for it. A WASM
 * runtime may hold a function without text, a host function, and then
 * this throws, as NaNVM does. A JavaScript host always has the text, so
 * the check is proved on the text alone.
 *
 * @type {(t: unknown) => string}
 */
export const functionText = t => {
    if (kind(t) !== STRING) { throw error.functionText }
    return /** @type {string} */ (t)
}

/**
 * The result of one of an object's conversion methods, `valueOf` or
 * `toString`: `[p]` for a primitive `p`, or `[]` to try the next method.
 * An own property that is a function is called with no arguments, and its
 * result counts only when it is a primitive. An own property of another
 * kind is skipped. Without the property, `stock` is the answer of the
 * method an object inherits: `[]` for `valueOf`, which answers the object
 * itself, and `['[object Object]']` for `toString`.
 *
 * @type {(o: unknown, name: string, stock: readonly unknown[]) => readonly unknown[]}
 */
const method = (o, name, stock) => {
    const i = find(o, name)
    if (i < 0) { return stock }
    const m = item(o, i)
    if (kind(m) !== FUNCTION) { return [] }
    const r = asFunction(m)()
    return isPrimitive(r) ? [r] : []
}

/**
 * [`OrdinaryToPrimitive`](https://tc39.es/ecma262/#sec-ordinarytoprimitive)
 * of an object: its `valueOf`, then its `toString`, or the other way
 * round when a string is preferred, the first primitive either answers.
 *
 * @type {(o: unknown, preferString: boolean) => unknown}
 */
const objectToPrimitive = (o, preferString) => {
    const valueOf = () => method(o, 'valueOf', [])
    const toString = () => method(o, 'toString', ['[object Object]'])
    const first = preferString ? toString() : valueOf()
    if (length(first) !== 0) { return item(first, 0) }
    const second = preferString ? valueOf() : toString()
    if (length(second) === 0) { throw error.cannotConvertToPrimitive }
    return item(second, 0)
}

/**
 * [`ToString`](https://tc39.es/ecma262/#sec-tostring): a number and a
 * bigint through the native rows; an array as its `toString` answers it,
 * [`join`](https://tc39.es/ecma262/#sec-array.prototype.join) with `,`,
 * each item through `ToString` and `undefined` and `null` as nothing; a
 * function's text; and an object through its own `toString` and
 * `valueOf`, in that order. Arrays are joined here, not through
 * {@link toPrimitive}, because a body may call itself but not a function
 * that calls it back.
 *
 * @type {(v: unknown) => string}
 */
export const toString = v => {
    const k = kind(v)
    if (k === UNDEFINED) { return 'undefined' }
    if (k === NULL) { return 'null' }
    if (k === BOOLEAN) { return asBoolean(v) ? 'true' : 'false' }
    if (k === NUMBER) { return numberToString(asNumber(v)) }
    if (k === STRING) { return /** @type {string} */ (v) }
    if (k === BIGINT) { return bigintToString(v) }
    if (k === FUNCTION) { return functionText(text(v)) }
    if (k === OBJECT) { return toString(objectToPrimitive(v, true)) }
    return join(buildArray(length(v), 0, i => i + 1, i => {
        const x = item(v, i)
        const kx = kind(x)
        return kx === UNDEFINED || kx === NULL ? '' : toString(x)
    }), ',')
}

/**
 * [`ToPrimitive`](https://tc39.es/ecma262/#sec-toprimitive): a primitive
 * as it is; an array's string, since its `valueOf` answers the array
 * itself; a function's text; and an object through its own `valueOf` and
 * `toString`, in the order `preferString` picks.
 *
 * @type {(v: unknown, preferString: boolean) => unknown}
 */
export const toPrimitive = (v, preferString) => {
    const k = kind(v)
    if (k === ARRAY || k === FUNCTION) { return toString(v) }
    if (k === OBJECT) { return objectToPrimitive(v, preferString) }
    return v
}

/**
 * [`ToNumber`](https://tc39.es/ecma262/#sec-tonumber): a string through
 * the native row, a bigint throws, and an array or an object through its
 * primitive, a number preferred. A function is `NaN` without its text, as
 * in NaNVM: no function's text spells a number.
 *
 * @type {(v: unknown) => number}
 */
export const toNumber = v => {
    const k = kind(v)
    if (k === UNDEFINED || k === FUNCTION) { return NaN }
    if (k === NULL) { return 0 }
    if (k === BOOLEAN) { return asBoolean(v) ? 1 : 0 }
    if (k === NUMBER) { return asNumber(v) }
    if (k === STRING) { return stringToNumber(v) }
    if (k === BIGINT) { throw error.bigintToNumber }
    return toNumber(toPrimitive(v, false))
}

/**
 * [`ToNumeric`](https://tc39.es/ecma262/#sec-tonumeric): the primitive, a
 * number preferred, as it is when it is a bigint, else its number. A
 * function is `NaN` without its text, as in {@link toNumber}, so a
 * function without text converts too.
 *
 * @type {(v: unknown) => unknown}
 */
export const toNumeric = v => {
    if (kind(v) === FUNCTION) { return NaN }
    const p = toPrimitive(v, false)
    return kind(p) === BIGINT ? p : toNumber(p)
}

/**
 * [`Number(value)`](https://tc39.es/ecma262/#sec-number-constructor-number-value),
 * the conversion `Number(...)`: {@link toNumeric}, and a bigint's nearest
 * number, where {@link toNumber}, unary `+`, throws on a bigint.
 *
 * @type {(v: unknown) => number}
 */
export const number = v => {
    if (kind(v) === NUMBER) { return asNumber(v) }
    const x = toNumeric(v)
    return kind(x) === BIGINT ? bigintToNumber(x) : asNumber(x)
}

/**
 * [`ToPropertyKey`](https://tc39.es/ecma262/#sec-topropertykey): the
 * language has no symbols, so a key is always a string, and the key is
 * {@link toString} of the value, which already prefers a string.
 *
 * @type {(v: unknown) => string}
 */
export const toPropertyKey = v => toString(v)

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
 * A number as an array or string index, the `canonical_index` of NaNVM:
 * an integer from `0` to `0xffff_ffff`, `-0` read as `0`, or `-1` for any
 * other number, which no index matches.
 *
 * @type {(n: number) => number}
 */
const numberIndex = n => n % 1 === 0 && n >= 0 && n <= 0xffff_ffff ? n : -1

/**
 * The digit a UTF-16 unit spells, or `-1`.
 *
 * @type {(u: number) => number}
 */
const digit = u => u >= 0x30 && u <= 0x39 ? u - 0x30 : -1

/**
 * A string as an array or string index: the decimal spelling of an
 * integer up to `0xffff_ffff`, with no sign and no leading zero, or `-1`.
 *
 * @type {(s: unknown) => number}
 */
export const stringIndex = s => {
    const n = length(s)
    if (n === 0 || n > 1 && unit(s, 0) === 0x30) { return -1 }
    let r = { i: 0, value: 0 }
    while (r.i < n && r.value >= 0) {
        const d = digit(unit(s, r.i))
        const value = d < 0 ? -1 : r.value * 10 + d
        r = { i: r.i + 1, value: value > 0xffff_ffff ? -1 : value }
    }
    return r.value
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
    const i = kk === NUMBER ? numberIndex(asNumber(k)) : stringIndex(k)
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
 * [`ToIntegerOrInfinity`](https://tc39.es/ecma262/#sec-tointegerorinfinity)
 * of a number: `0` for `NaN`, an infinity as it is, anything else
 * truncated toward zero.
 *
 * @type {(x: number) => number}
 */
export const toIntegerOrInfinity = x => x !== x ? 0 : x === Infinity || x === -Infinity ? x : x - x % 1

/**
 * [`RequireObjectCoercible`](https://tc39.es/ecma262/#sec-requireobjectcoercible):
 * the value itself, or NaNVM's `TypeError` for `undefined` and `null`. A
 * method call `o.name(x)` whose argument may throw checks its receiver with
 * it first, since JavaScript reads `o.name`, which throws for those two,
 * before it evaluates `x`.
 *
 * @type {(v: unknown) => unknown}
 */
export const requireObjectCoercible = v => {
    const k = kind(v)
    if (k === UNDEFINED || k === NULL) { throw error.nullishToObject }
    return v
}

/**
 * The member `name` of a receiver that has no method body here, as a
 * function: NaNVM's `TypeError` where it is none, before any argument
 * array is made for it.
 *
 * @type {(o: unknown, name: string) => (x: unknown) => unknown}
 */
const memberFunction = (o, name) => {
    const m = get(o, name)
    if (kind(m) !== FUNCTION) { throw error.unexpectedType }
    return asFunction(m)
}

/**
 * The method call `o.charCodeAt(pos)`: for a string, the UTF-16 unit at the
 * position `pos` converts to, or `NaN` outside the string, as
 * [`String.prototype.charCodeAt`](https://tc39.es/ecma262/#sec-string.prototype.charcodeat)
 * answers; for any other kind, the call of its member `charCodeAt`.
 *
 * @type {(o: unknown, pos: unknown) => unknown}
 */
export const charCodeAt = (o, pos) => {
    if (kind(o) !== STRING) { return memberFunction(o, 'charCodeAt')(pos) }
    const p = toIntegerOrInfinity(toNumber(pos))
    return p >= 0 && p < length(o) ? unit(o, p) : NaN
}

/**
 * The entry `entry` and `hasEntry` read: `[v]` for the value `v` of the
 * enumerable own property `k` names, or `[]`. The key is converted first.
 * An object's property is found by `find`; an array's item and a string's
 * unit by a canonical index below the length. Any other kind owns nothing
 * enumerable. `undefined` and `null` throw.
 *
 * @type {(o: unknown, k: unknown) => readonly unknown[]}
 */
const own = (o, k) => {
    const ko = kind(o)
    if (ko === UNDEFINED || ko === NULL) { throw error.nullishToObject }
    const name = toPropertyKey(k)
    if (ko === OBJECT) {
        const i = find(o, name)
        return i < 0 ? [] : [item(o, i)]
    }
    if (ko !== ARRAY && ko !== STRING) { return [] }
    const i = stringIndex(name)
    if (i < 0 || i >= length(o)) { return [] }
    return [ko === ARRAY ? item(o, i) : fromUnit(unit(o, i))]
}

/**
 * The `entry` helper of [`fjs/types/object/entry`](../../../types/object/entry/module.f.js):
 * the value of the enumerable own property `k` names, or `undefined`. A
 * program binds the helper, called or read as a value, to this body.
 *
 * @type {(o: unknown, k: unknown) => unknown}
 */
export const entry = (o, k) => {
    const e = own(o, k)
    return length(e) === 0 ? undefined : item(e, 0)
}

/**
 * The `hasEntry` helper: whether there is an enumerable own property `k`
 * names, one holding `undefined` included.
 *
 * @type {(o: unknown, k: unknown) => boolean}
 */
export const hasEntry = (o, k) => length(own(o, k)) !== 0

/**
 * The `in` operator, as the common runtime's `in` body
 * ([`fjs/js/runtime`](../../../js/runtime/module.f.js)) answers it: `k`, a
 * key the parser admits, names an enumerable own property of `o`, or is
 * `length` of an array or a function. A value that is not an object, an
 * array or a function throws.
 *
 * @type {(k: unknown, o: unknown) => boolean}
 */
export const inOperator = (k, o) => {
    const ko = kind(o)
    if (ko !== OBJECT && ko !== ARRAY && ko !== FUNCTION) { throw error.inNotAnObject }
    return hasEntry(o, k) || (ko !== OBJECT && strictEquals(k, 'length'))
}

/**
 * The bit of a key's path that a reference map's trie takes at the depth
 * whose `step` is `2 ** depth`: the path is the key's `address`, read from
 * its lowest bit up.
 *
 * @type {(path: number, step: number) => number}
 */
const pathBit = (path, step) => path % (step + step) < step ? 0 : 1

/** Whether `v` may be a reference map's key: an array, an object or a function. @type {(v: unknown) => boolean} */
const isRefKey = v => {
    const k = kind(v)
    return k === ARRAY || k === OBJECT || k === FUNCTION
}

/**
 * The value `key` has in a reference map's trie under `node`, or
 * `undefined`. A node is `[key, value, zero, one]`, as NaNVM's `ref_map`
 * has it, and `undefined` where the trie ends; `path` is the key's
 * `address`, and `step` the depth's, as {@link pathBit} reads it.
 *
 * @type {(node: unknown, key: unknown, path: number, step: number) => unknown}
 */
const refFind = (node, key, path, step) => {
    if (kind(node) === UNDEFINED) { return undefined }
    if (same(item(node, 0), key)) { return item(node, 1) }
    return refFind(item(node, 2 + pathBit(path, step)), key, path, step + step)
}

/**
 * The trie that `made` ends, with each node of `trail` above it made anew:
 * `trail` is `[node, bit, rest]` for the node a set passed last, the child
 * it took and the trail above it, or `[]` at the root.
 *
 * @type {(trail: unknown, made: unknown) => unknown}
 */
const refUp = (trail, made) => {
    if (length(trail) === 0) { return made }
    const node = item(trail, 0)
    const next = asNumber(item(trail, 1)) === 0 ? [item(node, 0), item(node, 1), made, item(node, 3)]
        : [item(node, 0), item(node, 1), item(node, 2), made]
    return refUp(item(trail, 2), next)
}

/**
 * The trie under `node` with `key` set to `value`: the nodes on the key's
 * path made anew, the rest shared, so a map that holds `node` keeps what
 * it has. It walks down to the key's node, or to where the trie ends,
 * keeping the `trail` of the nodes it passes, and makes them anew on the
 * way up, so neither walk calls itself other than last.
 *
 * @type {(node: unknown, key: unknown, value: unknown, path: number, step: number, trail: unknown) => unknown}
 */
const refDown = (node, key, value, path, step, trail) => {
    if (kind(node) === UNDEFINED) { return refUp(trail, [key, value, undefined, undefined]) }
    if (same(item(node, 0), key)) { return refUp(trail, [key, value, item(node, 2), item(node, 3)]) }
    const bit = pathBit(path, step)
    return refDown(item(node, 2 + bit), key, value, path, step + step, [node, bit, trail])
}

/**
 * A read of a reference map whose entries are the trie under `root`, as
 * [`fjs/types/ref_map`](../../../types/ref_map/module.f.js) reads one: the
 * value `key` has, or `undefined`, which a primitive always has. A key is
 * found by `same` on the path of its L0 `address`, so the answer is right
 * whatever number `address` gives, and the trie is shallow where it gives
 * two keys two numbers, as WASM's block addresses do. A program's
 * `refMap` is a function value whose frame holds `root`, and whose call
 * reads through this, and sets through {@link refMapWrite}
 * ([callable-representation.md](../../../../doc/sasha-gil/ir/callable-representation.md)).
 *
 * @type {(root: unknown, key: unknown) => unknown}
 */
export const refMapRead = (root, key) => isRefKey(key) ? refFind(root, key, address(key), 1) : undefined

/**
 * A set of a reference map whose entries are the trie under `root`: the
 * trie of a new map with `key` set to `value`, the old one unchanged. The
 * trie holds each key, so no other key takes its address while a map
 * holds it (Sasha, 2026-12-15). A primitive is never a key: setting one
 * throws.
 *
 * @type {(root: unknown, key: unknown, value: unknown) => unknown}
 */
export const refMapWrite = (root, key, value) => {
    if (!isRefKey(key)) { throw error.referenceMapKey }
    return refDown(root, key, value, address(key), 1, [])
}

/**
 * The method call `o.at(i)`: for an array or a string, the item or the
 * one-unit string at the position `i` converts to, a negative one counting
 * from the end, or `undefined` outside it, as
 * [`Array.prototype.at`](https://tc39.es/ecma262/#sec-array.prototype.at)
 * and `String.prototype.at` answer; for any other kind, the call of its
 * member `at`.
 *
 * @type {(o: unknown, i: unknown) => unknown}
 */
export const at = (o, i) => {
    const k = kind(o)
    if (k !== ARRAY && k !== STRING) { return memberFunction(o, 'at')(i) }
    const n = length(o)
    const p = toIntegerOrInfinity(toNumber(i))
    const j = p < 0 ? n + p : p
    if (j < 0 || j >= n) { return undefined }
    return k === ARRAY ? item(o, j) : fromUnit(unit(o, j))
}

/**
 * The method call `o.every(f)`: for an array, whether `f` of each item, its
 * index and the array is truthy, calling `f` in order up to the first that
 * is not, as [`Array.prototype.every`](https://tc39.es/ecma262/#sec-array.prototype.every)
 * does; for any other kind, the call of its member `every`. A callback that
 * is no function throws NaNVM's `TypeError`, even for an empty array.
 *
 * @type {(o: unknown, f: unknown) => unknown}
 */
export const every = (o, f) => {
    if (kind(o) !== ARRAY) { return memberFunction(o, 'every')(f) }
    if (kind(f) !== FUNCTION) { throw error.unexpectedType }
    const g = asFunction(f)
    const n = length(o)
    let r = { i: 0, all: true }
    while (r.all && r.i < n) {
        r = { i: r.i + 1, all: toBoolean(g(item(o, r.i), r.i, o)) }
    }
    return r.all
}

/**
 * The first index from `i` whose item of `kept` is `true`: there is one,
 * since {@link filter} asks only for as many as it counted, and asks for
 * the first only where it counted one.
 *
 * @type {(kept: unknown, i: number) => number}
 */
const nextKept = (kept, i) => {
    let r = { i }
    while (!asBoolean(item(kept, r.i))) {
        r = { i: r.i + 1 }
    }
    return r.i
}

/**
 * The method call `o.filter(f)`: for an array, the items for which `f` of
 * the item, its index and the array is truthy, in order, as
 * [`Array.prototype.filter`](https://tc39.es/ecma262/#sec-array.prototype.filter)
 * answers; for any other kind, the call of its member `filter`. `f` is
 * called once for each item, in order, and what it answers is kept in an
 * array of booleans; a count of those, then one pass that builds the
 * answer from them, follow. A callback that is no function throws NaNVM's
 * `TypeError`, even for an empty array.
 *
 * @type {(o: unknown, f: unknown) => unknown}
 */
export const filter = (o, f) => {
    if (kind(o) !== ARRAY) { return memberFunction(o, 'filter')(f) }
    if (kind(f) !== FUNCTION) { throw error.unexpectedType }
    const g = asFunction(f)
    const n = length(o)
    const kept = buildArray(n, 0, i => i + 1, i => toBoolean(g(item(o, i), i, o)))
    let r = { i: 0, count: 0 }
    while (r.i < n) {
        r = { i: r.i + 1, count: asBoolean(item(kept, r.i)) ? r.count + 1 : r.count }
    }
    // The first state is found before any item is asked for, so none kept builds none.
    return r.count === 0 ? [] : buildArray(r.count, nextKept(kept, 0), i => nextKept(kept, i + 1), i => item(o, i))
}

/**
 * Whether a UTF-16 unit is in a range, `low` to `high` inclusive.
 *
 * @type {(u: number, low: number, high: number) => boolean}
 */
const inRange = (u, low, high) => u >= low && u <= high

/**
 * The end of the code point that starts at unit `o` of string `s` of `n`
 * units: a surrogate pair is two units, anything else one.
 *
 * @type {(s: unknown, n: number, o: number) => number}
 */
const pointEnd = (s, n, o) =>
    o + 1 < n && inRange(unit(s, o), 0xd800, 0xdbff) && inRange(unit(s, o + 1), 0xdc00, 0xdfff) ? o + 2 : o + 1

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

/** Whether a number is neither `NaN` nor infinite. @type {(x: number) => boolean} */
const finite = x => x - x === 0

/** [`Number.isFinite`](https://tc39.es/ecma262/#sec-number.isfinite): a finite number; no other kind converts. @type {(v: unknown) => boolean} */
export const numberIsFinite = v => kind(v) === NUMBER && finite(asNumber(v))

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
    return finite(x) && x % 1 === 0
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
const truncated = x => {
    if (!finite(x)) { return x }
    const r = x - x % 1
    return r === 0 ? x * 0 : r
}

/** [`Math.trunc`](https://tc39.es/ecma262/#sec-math.trunc) of the number a value converts to. @type {(v: unknown) => number} */
export const mathTrunc = v => truncated(toNumber(v))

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

/** `2 ** 64`, a step of {@link exponentOf} and {@link timesPowerOfTwo}. @type {number} */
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
const exponentOf = x => {
    let r = { m: x, e: 0 }
    while (r.m >= up64) { r = { m: r.m * down64, e: r.e + 64 } }
    while (r.m >= 2) { r = { m: r.m / 2, e: r.e + 1 } }
    while (r.m < down64) { r = { m: r.m * up64, e: r.e - 64 } }
    while (r.m < 1) { r = { m: r.m * 2, e: r.e - 1 } }
    return r.e
}

/** `x * 2 ** e`, a step at a time, each exact where the result is normal. @type {(x: number, e: number) => number} */
const timesPowerOfTwo = (x, e) => {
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
    const e = exponentOf(a)
    const t = timesPowerOfTwo(a, 20 - e)
    const h = timesPowerOfTwo(t - t % 1, e - 20)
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
    const e = exponentOf(x)
    const m = timesPowerOfTwo(x, -e)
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
    const t = truncated(x)
    return x < t ? t - 1 : t
}

/** [`Math.ceil`](https://tc39.es/ecma262/#sec-math.ceil) of the number a value converts to; `-0` for a fraction above `-1`. @type {(v: unknown) => number} */
export const mathCeil = v => {
    const x = toNumber(v)
    const t = truncated(x)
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

/**
 * The rest of a fold from item `i` of `items`, of which there are `n`,
 * with `state` so far: {@link tryFold}'s loop, a call of itself last, so
 * that it is one, and its state a value of `any`, which no record of a
 * loop holds.
 *
 * @type {(step: unknown, complete: unknown, items: readonly unknown[], n: number, i: number, state: unknown) => unknown}
 */
const foldFrom = (step, complete, items, n, i, state) => {
    if (i >= n) { return call(complete, [state]) }
    const iteration = call(step, [item(items, i), state])
    const next = get(iteration, '1')
    if (toBoolean(get(iteration, '0'))) { return next }
    return foldFrom(step, complete, items, n, i + 1, next)
}

/**
 * The common runtime's `tryFold`
 * ([`fjs/js/runtime`](../../../js/runtime/module.f.js)), the fold that a
 * source `for...of` the compiler does not recover as a loop is: `state`
 * from `initial` threaded through each item of `source`, an array or a
 * string's code points, by `step`, which answers `[false, state]` to go on
 * or `[true, result]` to answer `result` at once; `complete` of the last
 * state where no step stops. A source of any other kind throws, as its
 * spread does.
 *
 * @type {(step: unknown, complete: unknown, source: unknown, initial: unknown) => unknown}
 */
export const tryFold = (step, complete, source, initial) => {
    const items = toIterable(source)
    return foldFrom(step, complete, items, length(items), 0, initial)
}

// member functions of the FJS specification (spec/built-ins/member-functions), each `<name>Method(o, args)`:
// the receiver and the array of the arguments as the call passed them, so a missing one differs from `undefined`

/**
 * The call of `o`'s own member `name` with `args`, where `o` is no receiver
 * that the body of the member function answers: JavaScript calls what `o`
 * holds there, and a value that is no function throws NaNVM's `TypeError`.
 *
 * @type {(o: unknown, name: string, args: unknown) => unknown}
 */
const ownCall = (o, name, args) => call(get(o, name), args)

/**
 * The callback that an array's member function takes first: a value that is
 * no function throws NaNVM's `TypeError`, even for an empty array.
 *
 * @type {(args: unknown) => (...xs: readonly unknown[]) => unknown}
 */
const callbackOf = args => {
    const f = length(args) > 0 ? item(args, 0) : undefined
    if (kind(f) !== FUNCTION) { throw error.unexpectedType }
    return asFunction(f)
}

/**
 * `o.map(f)`: for an array, `f` of each item, its index and the array, in
 * order, as [`Array.prototype.map`](https://tc39.es/ecma262/#sec-array.prototype.map)
 * answers; for any other kind, the call of its own member `map`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const mapMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return ownCall(o, 'map', args) }
    const g = callbackOf(args)
    return buildArray(length(o), 0, i => i + 1, i => g(item(o, i), i, o))
}

/**
 * The first part from `i` on that holds an item: an array that is not
 * empty, or a value that is no array, which is its own one item; `n` where
 * none does.
 *
 * @type {(parts: unknown, n: number, i: number) => number}
 */
const nextPart = (parts, n, i) => {
    let r = { i }
    while (r.i < n && kind(item(parts, r.i)) === ARRAY && length(item(parts, r.i)) === 0) {
        r = { i: r.i + 1 }
    }
    return r.i
}

/**
 * The items of `parts`, flattened one level: the items of a part that is an
 * array, and any other part itself.
 *
 * @type {(parts: unknown) => unknown}
 */
const flatOnce = parts => {
    const n = length(parts)
    let r = { i: 0, total: 0 }
    while (r.i < n) {
        const p = item(parts, r.i)
        r = { i: r.i + 1, total: r.total + (kind(p) === ARRAY ? length(p) : 1) }
    }
    return r.total === 0 ? [] : buildArray(
        r.total,
        { i: nextPart(parts, n, 0), j: 0 },
        s => {
            const p = item(parts, s.i)
            return kind(p) === ARRAY && s.j + 1 < length(p) ? { i: s.i, j: s.j + 1 } : { i: nextPart(parts, n, s.i + 1), j: 0 }
        },
        s => {
            const p = item(parts, s.i)
            return kind(p) === ARRAY ? item(p, s.j) : p
        },
    )
}

/**
 * `o.flatMap(f)`: for an array, the answers of `f` of each item, its index
 * and the array, in order, each that is an array spread one level, as
 * [`Array.prototype.flatMap`](https://tc39.es/ecma262/#sec-array.prototype.flatmap)
 * answers; for any other kind, the call of its own member `flatMap`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const flatMapMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return ownCall(o, 'flatMap', args) }
    const g = callbackOf(args)
    return flatOnce(buildArray(length(o), 0, i => i + 1, i => g(item(o, i), i, o)))
}

/**
 * The first index from `from` on, stepping by `step`, whose item `f` finds,
 * called in that order up to it: -1 where none.
 *
 * @type {(o: unknown, f: (...xs: readonly unknown[]) => unknown, from: number, step: number) => number}
 */
const found = (o, f, from, step) => {
    const n = length(o)
    let r = { i: from, hit: false }
    while (!r.hit && r.i >= 0 && r.i < n) {
        r = toBoolean(f(item(o, r.i), r.i, o)) ? { i: r.i, hit: true } : { i: r.i + step, hit: false }
    }
    return r.hit ? r.i : -1
}

/**
 * `o.some(f)`: for an array, whether `f` of an item, its index and the
 * array is truthy, called in order up to the first that is, as
 * [`Array.prototype.some`](https://tc39.es/ecma262/#sec-array.prototype.some)
 * answers; for any other kind, the call of its own member `some`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const someMethod = (o, args) => kind(o) !== ARRAY ? ownCall(o, 'some', args) : found(o, callbackOf(args), 0, 1) >= 0

/**
 * `o.find(f)`: for an array, the first item for which `f` of it, its index
 * and the array is truthy, else `undefined`, as
 * [`Array.prototype.find`](https://tc39.es/ecma262/#sec-array.prototype.find)
 * answers; for any other kind, the call of its own member `find`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const findMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return ownCall(o, 'find', args) }
    const i = found(o, callbackOf(args), 0, 1)
    return i < 0 ? undefined : item(o, i)
}

/**
 * `o.findIndex(f)`: for an array, the index of the first item for which `f`
 * is truthy, else -1, as
 * [`Array.prototype.findIndex`](https://tc39.es/ecma262/#sec-array.prototype.findindex)
 * answers; for any other kind, the call of its own member `findIndex`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const findIndexMethod = (o, args) => kind(o) !== ARRAY ? ownCall(o, 'findIndex', args) : found(o, callbackOf(args), 0, 1)

/**
 * `o.findLast(f)`: {@link findMethod} from the last item back, as
 * [`Array.prototype.findLast`](https://tc39.es/ecma262/#sec-array.prototype.findlast)
 * answers.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const findLastMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return ownCall(o, 'findLast', args) }
    const i = found(o, callbackOf(args), length(o) - 1, -1)
    return i < 0 ? undefined : item(o, i)
}

/**
 * `o.findLastIndex(f)`: {@link findIndexMethod} from the last item back, as
 * [`Array.prototype.findLastIndex`](https://tc39.es/ecma262/#sec-array.prototype.findlastindex)
 * answers.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const findLastIndexMethod = (o, args) => kind(o) !== ARRAY ? ownCall(o, 'findLastIndex', args) : found(o, callbackOf(args), length(o) - 1, -1)

/**
 * The fold of `reduce` and `reduceRight`: `f` of the state, the item, its
 * index and the array, for each index from `from`, stepping by `step`. The
 * first state is the second argument where the call gives one, even
 * `undefined`; else the first item that the fold reaches, and an empty
 * array then throws NaNVM's `TypeError`, as JavaScript throws one.
 *
 * @type {(o: unknown, args: unknown, from: number, step: number) => unknown}
 */
const reduced = (o, args, from, step) => {
    const f = callbackOf(args)
    const n = length(o)
    const given = length(args) > 1
    if (!given && n === 0) { throw error.unexpectedType }
    let i = given ? from : from + step
    let state = given ? item(args, 1) : item(o, from)
    while (i >= 0 && i < n) {
        state = f(state, item(o, i), i, o)
        i = i + step
    }
    return state
}

/**
 * `o.reduce(f, initial)`: for an array, the fold of `f` from the first item
 * on, as [`Array.prototype.reduce`](https://tc39.es/ecma262/#sec-array.prototype.reduce)
 * answers; for any other kind, the call of its own member `reduce`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const reduceMethod = (o, args) => kind(o) !== ARRAY ? ownCall(o, 'reduce', args) : reduced(o, args, 0, 1)

/**
 * `o.reduceRight(f, initial)`: for an array, the fold of `f` from the last
 * item back, as [`Array.prototype.reduceRight`](https://tc39.es/ecma262/#sec-array.prototype.reduceright)
 * answers; for any other kind, the call of its own member `reduceRight`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const reduceRightMethod = (o, args) => kind(o) !== ARRAY ? ownCall(o, 'reduceRight', args) : reduced(o, args, length(o) - 1, -1)

/**
 * The argument `i` of a call, `undefined` where the call passed none.
 *
 * @type {(args: unknown, i: number) => unknown}
 */
const argumentOf = (args, i) => length(args) > i ? item(args, i) : undefined

/**
 * The argument `i` as a position:
 * [`ToIntegerOrInfinity`](https://tc39.es/ecma262/#sec-tointegerorinfinity)
 * of its number, `0` where the call passed none.
 *
 * @type {(args: unknown, i: number) => number}
 */
const positionOf = (args, i) => toIntegerOrInfinity(toNumber(argumentOf(args, i)))

/**
 * A relative position in a sequence of `n`: a negative one counts from the
 * end, and either is clamped to `0` to `n`, as `slice` takes its bounds.
 *
 * @type {(p: number, n: number) => number}
 */
const relative = (p, n) => p < 0 ? (n + p < 0 ? 0 : n + p) : (p > n ? n : p)

/**
 * A position clamped to `0` to `n`, as the string searches take theirs.
 *
 * @type {(p: number, n: number) => number}
 */
const bounded = (p, n) => p < 0 ? 0 : (p > n ? n : p)

/**
 * [`SameValueZero`](https://tc39.es/ecma262/#sec-samevaluezero), the
 * equality `includes` finds an item by: `===`, and `NaN` equal to itself.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
const sameValueZero = (a, b) => strictEquals(a, b) || (kind(a) === NUMBER && kind(b) === NUMBER && asNumber(a) !== asNumber(a) && asNumber(b) !== asNumber(b))

/**
 * The first index from `from`, stepping by `step`, whose item of the array
 * `o` equals `x`, by {@link sameValueZero} where `zero`, else by `===`:
 * -1 where none.
 *
 * @type {(o: unknown, x: unknown, from: number, step: number, zero: boolean) => number}
 */
const itemIndex = (o, x, from, step, zero) => {
    const n = length(o)
    let r = { i: from, hit: false }
    while (!r.hit && r.i >= 0 && r.i < n) {
        r = (zero ? sameValueZero(item(o, r.i), x) : strictEquals(item(o, r.i), x)) ? { i: r.i, hit: true } : { i: r.i + step, hit: false }
    }
    return r.hit ? r.i : -1
}

/**
 * Whether the units of the string `t` are those of the string `s` from
 * `at` on, where `at + length(t) <= length(s)`.
 *
 * @type {(s: unknown, t: unknown, at: number) => boolean}
 */
const unitsAt = (s, t, at) => {
    const m = length(t)
    let r = { i: 0 }
    while (r.i < m && unit(s, at + r.i) === unit(t, r.i)) {
        r = { i: r.i + 1 }
    }
    return r.i === m
}

/**
 * The first position from `from`, stepping by `step`, where the string `t`
 * is found in the string `s`: -1 where none. An empty `t` is found at
 * `from` itself, where `from` is at most the length of `s`.
 *
 * @type {(s: unknown, t: unknown, from: number, step: number) => number}
 */
const unitsIndex = (s, t, from, step) => {
    const last = length(s) - length(t)
    let r = { i: from, hit: false }
    while (!r.hit && r.i >= 0 && r.i <= last) {
        r = unitsAt(s, t, r.i) ? { i: r.i, hit: true } : { i: r.i + step, hit: false }
    }
    return r.hit ? r.i : -1
}

/**
 * The search of a string's `includes` and `indexOf`: its first argument
 * as a string, found from the position that the second converts to.
 *
 * @type {(s: unknown, args: unknown) => number}
 */
const stringIndexOf = (s, args) => {
    const t = toString(argumentOf(args, 0))
    return unitsIndex(s, t, bounded(positionOf(args, 1), length(s)), 1)
}

/**
 * `o.includes(x, from)`: for an array, whether an item from `from` on is
 * `x`, by {@link sameValueZero}, as
 * [`Array.prototype.includes`](https://tc39.es/ecma262/#sec-array.prototype.includes)
 * answers; for a string, whether the string of `x` is in it from `from` on,
 * as [`String.prototype.includes`](https://tc39.es/ecma262/#sec-string.prototype.includes)
 * answers; for any other kind, the call of its own member `includes`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const includesMethod = (o, args) => {
    const k = kind(o)
    if (k === STRING) { return stringIndexOf(o, args) >= 0 }
    if (k !== ARRAY) { return ownCall(o, 'includes', args) }
    const n = length(o)
    return n !== 0 && itemIndex(o, argumentOf(args, 0), relative(positionOf(args, 1), n), 1, true) >= 0
}

/**
 * `o.indexOf(x, from)`: for an array, the first index from `from` on whose
 * item is `x`, by `===`, as
 * [`Array.prototype.indexOf`](https://tc39.es/ecma262/#sec-array.prototype.indexof)
 * answers; for a string, where the string of `x` is first found from
 * `from` on, as [`String.prototype.indexOf`](https://tc39.es/ecma262/#sec-string.prototype.indexof)
 * answers; -1 where none; for any other kind, the call of its own member
 * `indexOf`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const indexOfMethod = (o, args) => {
    const k = kind(o)
    if (k === STRING) { return stringIndexOf(o, args) }
    if (k !== ARRAY) { return ownCall(o, 'indexOf', args) }
    const n = length(o)
    return n === 0 ? -1 : itemIndex(o, argumentOf(args, 0), relative(positionOf(args, 1), n), 1, false)
}

/**
 * `o.lastIndexOf(x, from)`: the search of {@link indexOfMethod} from
 * `from` back, as
 * [`Array.prototype.lastIndexOf`](https://tc39.es/ecma262/#sec-array.prototype.lastindexof)
 * and [`String.prototype.lastIndexOf`](https://tc39.es/ecma262/#sec-string.prototype.lastindexof)
 * answer. For an array, a missing `from` is the last index, and an
 * explicit `undefined` is `0`; for a string, a `from` whose number is
 * `NaN` is the end.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const lastIndexOfMethod = (o, args) => {
    const k = kind(o)
    if (k === STRING) {
        const t = toString(argumentOf(args, 0))
        const p = toNumber(argumentOf(args, 1))
        const last = length(o) - length(t)
        const start = bounded(p !== p ? Infinity : toIntegerOrInfinity(p), length(o))
        return unitsIndex(o, t, start < last ? start : last, -1)
    }
    if (k !== ARRAY) { return ownCall(o, 'lastIndexOf', args) }
    const n = length(o)
    if (n === 0) { return -1 }
    const p = length(args) > 1 ? positionOf(args, 1) : n - 1
    return itemIndex(o, argumentOf(args, 0), p < 0 ? n + p : (p > n - 1 ? n - 1 : p), -1, false)
}

/**
 * The end of a `slice`: the end of the sequence where the argument is
 * `undefined`, missing or not, else its relative position.
 *
 * @type {(args: unknown, n: number) => number}
 */
const endOf = (args, n) => kind(argumentOf(args, 1)) === UNDEFINED ? n : relative(positionOf(args, 1), n)

/**
 * `o.slice(start, end)`: for an array, the items, and for a string, the
 * units, from `start` up to `end`, each relative, as
 * [`Array.prototype.slice`](https://tc39.es/ecma262/#sec-array.prototype.slice)
 * and [`String.prototype.slice`](https://tc39.es/ecma262/#sec-string.prototype.slice)
 * answer; for any other kind, the call of its own member `slice`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const sliceMethod = (o, args) => {
    const k = kind(o)
    if (k !== ARRAY && k !== STRING) { return ownCall(o, 'slice', args) }
    const n = length(o)
    const from = relative(positionOf(args, 0), n)
    const to = endOf(args, n)
    const end = to < from ? from : to
    return k === STRING ? substring(o, from, end) : buildArray(end - from, from, i => i + 1, i => item(o, i))
}

/**
 * `o.concat(...xs)`: for an array, its items, then each argument's items
 * where it is an array, else the argument itself, as
 * [`Array.prototype.concat`](https://tc39.es/ecma262/#sec-array.prototype.concat)
 * answers; for a string, the string and the string of each argument, as
 * [`String.prototype.concat`](https://tc39.es/ecma262/#sec-string.prototype.concat)
 * answers; for any other kind, the call of its own member `concat`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const concatMethod = (o, args) => {
    const k = kind(o)
    const n = length(args)
    if (k === ARRAY) { return flatOnce(buildArray(n + 1, 0, i => i + 1, i => i === 0 ? o : item(args, i - 1))) }
    if (k !== STRING) { return ownCall(o, 'concat', args) }
    return join(buildArray(n + 1, 0, i => i + 1, i => i === 0 ? /** @type {string} */ (o) : toString(item(args, i - 1))), '')
}

/**
 * `o.join(separator)`: for an array, the strings of its items, `undefined`
 * and `null` as nothing, with the string of `separator` between, `,` where
 * it is `undefined`, as
 * [`Array.prototype.join`](https://tc39.es/ecma262/#sec-array.prototype.join)
 * answers; for any other kind, the call of its own member `join`. The
 * separator converts before any item.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const joinMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return ownCall(o, 'join', args) }
    const s = argumentOf(args, 0)
    const separator = kind(s) === UNDEFINED ? ',' : toString(s)
    return join(buildArray(length(o), 0, i => i + 1, i => {
        const x = item(o, i)
        const kx = kind(x)
        return kx === UNDEFINED || kx === NULL ? '' : toString(x)
    }), separator)
}

/**
 * Whether an item of the array `a` is an array.
 *
 * @type {(a: unknown) => boolean}
 */
const nested = a => {
    const n = length(a)
    let r = { i: 0 }
    while (r.i < n && kind(item(a, r.i)) !== ARRAY) {
        r = { i: r.i + 1 }
    }
    return r.i < n
}

/**
 * The items of the array `a` with arrays among them flattened `depth`
 * more levels deep: one level at a time, as long as levels and arrays
 * among the items are left, a call of itself last, so that it is a loop.
 *
 * @type {(a: unknown, depth: number) => unknown}
 */
const flatTo = (a, depth) => depth < 1 || !nested(a) ? a : flatTo(flatOnce(a), depth - 1)

/**
 * `o.flat(depth)`: for an array, its items with arrays among them
 * flattened `depth` levels deep, one where `depth` is `undefined`, as
 * [`Array.prototype.flat`](https://tc39.es/ecma262/#sec-array.prototype.flat)
 * answers; for any other kind, the call of its own member `flat`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const flatMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return ownCall(o, 'flat', args) }
    const depth = kind(argumentOf(args, 0)) === UNDEFINED ? 1 : positionOf(args, 0)
    return flatTo(buildArray(length(o), 0, i => i + 1, i => item(o, i)), depth)
}

/**
 * A copy of the array `o` with `skip` items from `from` replaced by the
 * items of `items` from `first` on: what `with` and `toSpliced` answer.
 *
 * @type {(o: unknown, from: number, skip: number, items: unknown, first: number) => unknown}
 */
const spliced = (o, from, skip, items, first) => {
    const m = length(items)
    const added = m > first ? m - first : 0
    return buildArray(length(o) - skip + added, 0, i => i + 1, i => i < from ? item(o, i) : i < from + added ? item(items, i - from + first) : item(o, i - added + skip))
}

/**
 * The index of a relative position in a sequence of `n`, a negative one
 * counting from the end: NaNVM's `RangeError` where it is outside.
 *
 * @type {(p: number, n: number) => number}
 */
const indexIn = (p, n) => {
    const i = p < 0 ? n + p : p
    if (i < 0 || i >= n) { throw error.invalidIndex }
    return i
}

/**
 * `o.with(i, x)`: for an array, a copy with `x` at the position `i`, a
 * negative one counting from the end, as
 * [`Array.prototype.with`](https://tc39.es/ecma262/#sec-array.prototype.with)
 * answers, and NaNVM's `RangeError` for a position outside it; for any
 * other kind, the call of its own member `with`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const withMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return ownCall(o, 'with', args) }
    return spliced(o, indexIn(positionOf(args, 0), length(o)), 1, [argumentOf(args, 1)], 0)
}

/**
 * `o.toReversed()`: for an array, its items from the last back, as
 * [`Array.prototype.toReversed`](https://tc39.es/ecma262/#sec-array.prototype.toreversed)
 * answers; for any other kind, the call of its own member `toReversed`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toReversedMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return ownCall(o, 'toReversed', args) }
    const n = length(o)
    return buildArray(n, n - 1, i => i - 1, i => item(o, i))
}

/**
 * `o.toSpliced(start, count, ...xs)`: for an array, a copy with `count`
 * items from `start`, relative, replaced by `xs`, as
 * [`Array.prototype.toSpliced`](https://tc39.es/ecma262/#sec-array.prototype.tospliced)
 * answers: none replaced where the call passes no `start`, and all from
 * `start` on where it passes no `count`; for any other kind, the call of
 * its own member `toSpliced`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toSplicedMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return ownCall(o, 'toSpliced', args) }
    const n = length(o)
    const given = length(args)
    const from = relative(positionOf(args, 0), n)
    const skip = given === 0 ? 0 : given === 1 ? n - from : bounded(positionOf(args, 1), n - from)
    return spliced(o, from, skip, args, 2)
}

/**
 * `o.charAt(i)`: for a string, the one-unit string at the position `i`
 * converts to, or `''` outside it, as
 * [`String.prototype.charAt`](https://tc39.es/ecma262/#sec-string.prototype.charat)
 * answers; for any other kind, the call of its own member `charAt`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const charAtMethod = (o, args) => {
    if (kind(o) !== STRING) { return ownCall(o, 'charAt', args) }
    const p = positionOf(args, 0)
    return p >= 0 && p < length(o) ? fromUnit(unit(o, p)) : ''
}

/**
 * `o.codePointAt(i)`: for a string, the code point that starts at the
 * position `i` converts to, a surrogate pair's whole and a lone surrogate
 * itself, or `undefined` outside it, as
 * [`String.prototype.codePointAt`](https://tc39.es/ecma262/#sec-string.prototype.codepointat)
 * answers; for any other kind, the call of its own member `codePointAt`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const codePointAtMethod = (o, args) => {
    if (kind(o) !== STRING) { return ownCall(o, 'codePointAt', args) }
    const n = length(o)
    const p = positionOf(args, 0)
    if (p < 0 || p >= n) { return undefined }
    const u = unit(o, p)
    if (!inRange(u, 0xD800, 0xDBFF) || p + 1 >= n) { return u }
    const low = unit(o, p + 1)
    return inRange(low, 0xDC00, 0xDFFF) ? (u - 0xD800) * 0x400 + (low - 0xDC00) + 0x1_0000 : u
}

/**
 * `o.substring(start, end)`: for a string, the units between `start` and
 * `end`, each clamped to the string and in either order, `end` the end
 * where it is `undefined`, as
 * [`String.prototype.substring`](https://tc39.es/ecma262/#sec-string.prototype.substring)
 * answers; for any other kind, the call of its own member `substring`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const substringMethod = (o, args) => {
    if (kind(o) !== STRING) { return ownCall(o, 'substring', args) }
    const n = length(o)
    const a = bounded(positionOf(args, 0), n)
    const b = kind(argumentOf(args, 1)) === UNDEFINED ? n : bounded(positionOf(args, 1), n)
    return a < b ? substring(o, a, b) : substring(o, b, a)
}

/**
 * `o.startsWith(t, from)`: for a string, whether the string of `t` is its
 * units from the position `from` on, as
 * [`String.prototype.startsWith`](https://tc39.es/ecma262/#sec-string.prototype.startswith)
 * answers; for any other kind, the call of its own member `startsWith`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const startsWithMethod = (o, args) => {
    if (kind(o) !== STRING) { return ownCall(o, 'startsWith', args) }
    const t = toString(argumentOf(args, 0))
    const start = bounded(positionOf(args, 1), length(o))
    return start + length(t) <= length(o) && unitsAt(o, t, start)
}

/**
 * `o.endsWith(t, end)`: for a string, whether the string of `t` is its
 * units up to the position `end`, its end where `end` is `undefined`, as
 * [`String.prototype.endsWith`](https://tc39.es/ecma262/#sec-string.prototype.endswith)
 * answers; for any other kind, the call of its own member `endsWith`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const endsWithMethod = (o, args) => {
    if (kind(o) !== STRING) { return ownCall(o, 'endsWith', args) }
    const t = toString(argumentOf(args, 0))
    const n = length(o)
    const end = kind(argumentOf(args, 1)) === UNDEFINED ? n : bounded(positionOf(args, 1), n)
    const start = end - length(t)
    return start >= 0 && unitsAt(o, t, start)
}

// The string members that build a string: G5 of the L1 methods

/**
 * The longest string NaNVM holds, `2³² − 1` units: a longer one throws
 * NaNVM's `RangeError`, as V8 throws its own for far shorter ones.
 *
 * @type {number}
 */
const longestString = 0xffff_ffff

/**
 * The positions of the string `t` in the string `s` from `from` on, each
 * the next one at least `step` after the last, `step` at least 1, as an
 * array, at most `most` of them.
 *
 * @type {(s: unknown, t: unknown, from: number, step: number, most: number) => unknown}
 */
const positionsOf = (s, t, from, step, most) => {
    let r = { i: unitsIndex(s, t, from, 1), count: 0 }
    while (r.i >= 0 && r.count < most) {
        r = { i: unitsIndex(s, t, r.i + step, 1), count: r.count + 1 }
    }
    return buildArray(r.count, unitsIndex(s, t, from, 1), p => unitsIndex(s, t, p + step, 1), p => p)
}

/**
 * How many units of the template `t` from `i` on make one piece of
 * [`GetSubstitution`](https://tc39.es/ecma262/#sec-getsubstitution) for a
 * string pattern: 2 for `$$`, `$&`, `` $` `` and `$'`, else 1. A string
 * pattern has no captures and no named groups, so `$1` and `$<name>` stay
 * as written, as JavaScript answers.
 *
 * @type {(t: unknown, i: number) => number}
 */
const pieceWidth = (t, i) => {
    if (unit(t, i) !== 0x24 || i + 1 >= length(t)) { return 1 }
    const c = unit(t, i + 1)
    return c === 0x24 || c === 0x26 || c === 0x60 || c === 0x27 ? 2 : 1
}

/**
 * The text that replaces the match of `m` units at `p` in `s` by the
 * template `t`, as [`GetSubstitution`](https://tc39.es/ecma262/#sec-getsubstitution)
 * answers for a string pattern: `$$` is `$`, `$&` the match, `` $` `` what
 * precedes it and `$'` what follows it.
 *
 * @type {(t: unknown, s: unknown, p: number, m: number) => unknown}
 */
const substitution = (t, s, p, m) => {
    const n = length(t)
    let r = { i: 0, count: 0 }
    while (r.i < n) {
        r = { i: r.i + pieceWidth(t, r.i), count: r.count + 1 }
    }
    return join(buildArray(r.count, 0, i => i + pieceWidth(t, i), i => {
        if (pieceWidth(t, i) === 1) { return fromUnit(unit(t, i)) }
        const c = unit(t, i + 1)
        return c === 0x24 ? '$' : c === 0x26 ? substring(s, p, p + m) : c === 0x60 ? substring(s, 0, p) : substring(s, p + m, length(s))
    }), '')
}

/**
 * Whether the string `t` holds a `$`, so that a template must be read for
 * its substitutions.
 *
 * @type {(t: unknown) => boolean}
 */
const hasDollar = t => unitsIndex(t, '$', 0, 1) >= 0

/**
 * The text that replaces each match at the positions `ps` of the string `t`
 * in `s`: the answer of the function `v`, called with the match, its
 * position and `s`, in order, where `f`, else the
 * substitutions of `template`, which is all of it where it holds no `$`.
 *
 * @type {(s: unknown, ps: unknown, t: unknown, v: unknown, f: boolean, template: unknown) => unknown}
 */
const answersAt = (s, ps, t, v, f, template) => {
    const plain = !hasDollar(template)
    return buildArray(length(ps), 0, i => i + 1, i => {
        const p = asNumber(item(ps, i))
        return f ? toString(call(v, [t, p, s])) : plain ? template : substitution(template, s, p, length(t))
    })
}

/**
 * The string `s` with the match of `m` units at each of the positions `ps`
 * replaced by the answer of the same index.
 *
 * @type {(s: unknown, ps: unknown, m: number, answers: unknown) => unknown}
 */
const joinedAt = (s, ps, m, answers) => {
    const k = length(ps)
    return join(buildArray(k + k + 1, 0, i => i + 1, i => {
        if (i % 2 === 1) { return item(answers, (i - 1) / 2) }
        const j = i / 2
        return substring(s, j === 0 ? 0 : asNumber(item(ps, j - 1)) + m, j < k ? asNumber(item(ps, j)) : length(s))
    }), '')
}

/**
 * The string `s` with the string of `args[0]` replaced, at its first
 * position or, where `all`, at each, the next one searched from past the
 * last, by `args[1]`: a function's answer, called with the match, its
 * position and `s`, in order, after every position is found, else the
 * substitutions of its string, as
 * [`String.prototype.replace`](https://tc39.es/ecma262/#sec-string.prototype.replace)
 * and [`replaceAll`](https://tc39.es/ecma262/#sec-string.prototype.replaceall)
 * answer for a pattern that is no regular expression, which FunctionalScript
 * has none of.
 *
 * @type {(s: unknown, args: unknown, all: boolean) => unknown}
 */
const replaced = (s, args, all) => {
    const t = toString(argumentOf(args, 0))
    const v = argumentOf(args, 1)
    const f = kind(v) === FUNCTION
    const template = f ? '' : toString(v)
    const m = length(t)
    const ps = positionsOf(s, t, 0, m > 0 ? m : 1, all ? longestString : 1)
    if (length(ps) === 0) { return s }
    return joinedAt(s, ps, m, answersAt(s, ps, t, v, f, template))
}

/**
 * `o.replace(pattern, replacement)`: for a string, {@link replaced} at the
 * first position; for any other kind, the call of its own member `replace`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const replaceMethod = (o, args) => kind(o) !== STRING ? ownCall(o, 'replace', args) : replaced(o, args, false)

/**
 * `o.replaceAll(pattern, replacement)`: for a string, {@link replaced} at
 * each position; for any other kind, the call of its own member
 * `replaceAll`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const replaceAllMethod = (o, args) => kind(o) !== STRING ? ownCall(o, 'replaceAll', args) : replaced(o, args, true)

/**
 * A one-item array of `x`.
 *
 * @type {(x: unknown) => unknown}
 */
const single = x => [x]

/**
 * `o.split(separator, limit)`: for a string, its pieces between the
 * positions of the string of `separator`, at most `ToUint32(limit)` of
 * them, each unit where the separator is empty, the string itself where it
 * is `undefined`, as
 * [`String.prototype.split`](https://tc39.es/ecma262/#sec-string.prototype.split)
 * answers for a separator that is no regular expression; for any other
 * kind, the call of its own member `split`. The limit converts before the
 * separator.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const splitMethod = (o, args) => {
    if (kind(o) !== STRING) { return ownCall(o, 'split', args) }
    const x = argumentOf(args, 0)
    const limit = argumentOf(args, 1)
    const most = kind(limit) === UNDEFINED ? longestString : numberUnsignedShiftRight(toNumber(limit), 0)
    const undefinedSeparator = kind(x) === UNDEFINED
    const t = undefinedSeparator ? '' : toString(x)
    const n = length(o)
    if (most === 0) { return [] }
    if (undefinedSeparator) { return single(o) }
    const m = length(t)
    if (m === 0) { return buildArray(n < most ? n : most, 0, i => i + 1, i => fromUnit(unit(o, i))) }
    if (n === 0) { return single(o) }
    const ps = positionsOf(o, t, 0, m, most)
    const k = length(ps)
    return buildArray(k < most ? k + 1 : k, 0, i => i + 1, i => substring(o, i === 0 ? 0 : asNumber(item(ps, i - 1)) + m, i < k ? asNumber(item(ps, i)) : n))
}

/**
 * The string `s`, not empty, `n` times, `n` at least 1, by doubling: a
 * call of itself last, so that it is a loop.
 *
 * @type {(acc: unknown, s: unknown, n: number) => unknown}
 */
const repeated = (acc, s, n) => {
    const odd = n % 2 === 1
    const next = odd ? concat(acc, s) : acc
    return n === 1 ? next : repeated(next, concat(s, s), (odd ? n - 1 : n) / 2)
}

/**
 * `o.repeat(count)`: for a string, the string `count` times, as
 * [`String.prototype.repeat`](https://tc39.es/ecma262/#sec-string.prototype.repeat)
 * answers; for any other kind, the call of its own member `repeat`. A
 * negative or infinite count throws NaNVM's `RangeError`, even for `''`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const repeatMethod = (o, args) => {
    if (kind(o) !== STRING) { return ownCall(o, 'repeat', args) }
    const n = positionOf(args, 0)
    if (n < 0 || n === Infinity) { throw error.invalidCount }
    const m = length(o)
    if (n === 0 || m === 0) { return '' }
    if (m * n > longestString) { throw error.stringTooLong }
    return repeated('', o, n)
}

/**
 * The string `s` padded at its start, where `start`, else at its end, to
 * `ToLength(args[0])` units by the string of `args[1]`, `' '` where it is
 * `undefined`, repeated and cut to fit, as
 * [`StringPaddingBuiltinsImpl`](https://tc39.es/ecma262/#sec-stringpaddingbuiltinsimpl)
 * answers: no padding where the length is not above the string's, and then
 * the filler does not even convert, nor where it is empty.
 *
 * @type {(s: unknown, args: unknown, start: boolean) => unknown}
 */
const padded = (s, args, start) => {
    const p = positionOf(args, 0)
    const target = p > 0x1f_ffff_ffff_ffff ? 0x1f_ffff_ffff_ffff : p
    const n = length(s)
    if (target <= n) { return s }
    const x = argumentOf(args, 1)
    const fill = kind(x) === UNDEFINED ? ' ' : toString(x)
    const m = length(fill)
    if (m === 0) { return s }
    if (target > longestString) { throw error.stringTooLong }
    const gap = target - n
    const rest = gap % m
    const whole = (gap - rest) / m
    const padding = join(buildArray(rest > 0 ? whole + 1 : whole, 0, i => i + 1, i => i < whole ? fill : substring(fill, 0, rest)), '')
    return start ? concat(padding, s) : concat(s, padding)
}

/**
 * `o.padStart(length, filler)`: for a string, {@link padded} at its start;
 * for any other kind, the call of its own member `padStart`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const padStartMethod = (o, args) => kind(o) !== STRING ? ownCall(o, 'padStart', args) : padded(o, args, true)

/**
 * `o.padEnd(length, filler)`: for a string, {@link padded} at its end; for
 * any other kind, the call of its own member `padEnd`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const padEndMethod = (o, args) => kind(o) !== STRING ? ownCall(o, 'padEnd', args) : padded(o, args, false)

/**
 * Whether the unit `u` is ECMAScript
 * [`WhiteSpace`](https://tc39.es/ecma262/#sec-white-space) or
 * [`LineTerminator`](https://tc39.es/ecma262/#sec-line-terminators), each
 * of which is one unit: the set NaNVM's `is_ecma_whitespace` holds.
 *
 * @type {(u: number) => boolean}
 */
const isSpace = u => inRange(u, 0x09, 0x0D) || u === 0x20 || u === 0xA0 || u === 0x1680 || inRange(u, 0x2000, 0x200A) ||
    u === 0x2028 || u === 0x2029 || u === 0x202F || u === 0x205F || u === 0x3000 || u === 0xFEFF

/**
 * The string `s` without the white space and line terminators at its start,
 * where `start`, and at its end, where `end`, as
 * [`TrimString`](https://tc39.es/ecma262/#sec-trimstring) answers.
 *
 * @type {(s: unknown, start: boolean, end: boolean) => unknown}
 */
const trimmed = (s, start, end) => {
    const n = length(s)
    let a = { i: 0 }
    while (start && a.i < n && isSpace(unit(s, a.i))) {
        a = { i: a.i + 1 }
    }
    let b = { i: n }
    while (end && b.i > a.i && isSpace(unit(s, b.i - 1))) {
        b = { i: b.i - 1 }
    }
    return substring(s, a.i, b.i)
}

/**
 * `o.trim()`: for a string, {@link trimmed} at both ends; for any other
 * kind, the call of its own member `trim`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const trimMethod = (o, args) => kind(o) !== STRING ? ownCall(o, 'trim', args) : trimmed(o, true, true)

/**
 * `o.trimStart()`: for a string, {@link trimmed} at its start; for any
 * other kind, the call of its own member `trimStart`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const trimStartMethod = (o, args) => kind(o) !== STRING ? ownCall(o, 'trimStart', args) : trimmed(o, true, false)

/**
 * `o.trimEnd()`: for a string, {@link trimmed} at its end; for any other
 * kind, the call of its own member `trimEnd`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const trimEndMethod = (o, args) => kind(o) !== STRING ? ownCall(o, 'trimEnd', args) : trimmed(o, false, true)

/**
 * Whether the unit of the string `s` at `i` is a surrogate with no pair:
 * a high one with no low one after it, or a low one with no high one
 * before it.
 *
 * @type {(s: unknown, i: number) => boolean}
 */
const loneSurrogate = (s, i) => {
    const u = unit(s, i)
    if (inRange(u, 0xD800, 0xDBFF)) { return i + 1 >= length(s) || !inRange(unit(s, i + 1), 0xDC00, 0xDFFF) }
    return inRange(u, 0xDC00, 0xDFFF) && (i === 0 || !inRange(unit(s, i - 1), 0xD800, 0xDBFF))
}

/**
 * The first position from `i` of a lone surrogate of the string `s`, its
 * length where none.
 *
 * @type {(s: unknown, i: number) => number}
 */
const nextLone = (s, i) => {
    const n = length(s)
    let r = { i }
    while (r.i < n && !loneSurrogate(s, r.i)) {
        r = { i: r.i + 1 }
    }
    return r.i
}

/**
 * `o.isWellFormed()`: for a string, whether it has no lone surrogate, as
 * [`String.prototype.isWellFormed`](https://tc39.es/ecma262/#sec-string.prototype.iswellformed)
 * answers; for any other kind, the call of its own member `isWellFormed`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const isWellFormedMethod = (o, args) => kind(o) !== STRING ? ownCall(o, 'isWellFormed', args) : nextLone(o, 0) === length(o)

/**
 * `o.toWellFormed()`: for a string, each lone surrogate replaced by
 * U+FFFD, as
 * [`String.prototype.toWellFormed`](https://tc39.es/ecma262/#sec-string.prototype.towellformed)
 * answers; for any other kind, the call of its own member `toWellFormed`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toWellFormedMethod = (o, args) => {
    if (kind(o) !== STRING) { return ownCall(o, 'toWellFormed', args) }
    const n = length(o)
    if (nextLone(o, 0) === n) { return o }
    return join(buildArray(n, 0, i => i + 1, i => loneSurrogate(o, i) ? '\uFFFD' : fromUnit(unit(o, i))), '')
}

/**
 * The item `i` of a table of the [case tables](./case/gen.module.f.js), whose
 * items are in rows of 64.
 *
 * @type {(xs: readonly (readonly unknown[])[], i: number) => unknown}
 */
const tableItem = (xs, i) => item(item(xs, truncated(i / 64)), i % 64)

/**
 * The count of the items of a table in rows of 64: every row but the
 * last is full, and no table is empty.
 *
 * @type {(xs: readonly (readonly unknown[])[]) => number}
 */
const tableLength = xs => {
    const n = length(xs)
    return (n - 1) * 64 + length(item(xs, n - 1))
}

/**
 * The position of the last entry of the table `xs` whose first number is
 * at most `c`, `-1` where none: the table is entries of `w` numbers each,
 * sorted by their first.
 *
 * @type {(xs: readonly (readonly number[])[], w: number, c: number) => number}
 */
const lastAtMost = (xs, w, c) => {
    let r = { low: 0, high: tableLength(xs) / w }
    while (r.low < r.high) {
        const m = truncated((r.low + r.high) / 2)
        r = asNumber(tableItem(xs, m * w)) <= c ? { low: m + 1, high: r.high } : { low: r.low, high: m }
    }
    return r.low - 1
}

/**
 * Whether the code point `c` is in one of the ranges of the table `xs`:
 * pairs of the first and the last code point, sorted.
 *
 * @type {(xs: readonly (readonly number[])[], c: number) => boolean}
 */
const inRanges = (xs, c) => {
    const k = lastAtMost(xs, 2, c)
    return k >= 0 && c <= asNumber(tableItem(xs, 2 * k + 1))
}

/**
 * The code point `c` mapped by the runs `runs` of the
 * [case tables](./case/gen.module.f.js), each `start, end, delta, step`: `c`
 * itself where no run holds it.
 *
 * @type {(runs: readonly (readonly number[])[], c: number) => number}
 */
const runMapped = (runs, c) => {
    const k = lastAtMost(runs, 4, c)
    if (k < 0 || c > asNumber(tableItem(runs, 4 * k + 1))) { return c }
    return (c - asNumber(tableItem(runs, 4 * k))) % asNumber(tableItem(runs, 4 * k + 3)) === 0 ? c + asNumber(tableItem(runs, 4 * k + 2)) : c
}

/**
 * Whether the unit of the string `s` at `i` is the low half of a surrogate
 * pair.
 *
 * @type {(s: unknown, i: number) => boolean}
 */
const pairLow = (s, i) => i > 0 && inRange(unit(s, i), 0xDC00, 0xDFFF) && inRange(unit(s, i - 1), 0xD800, 0xDBFF)

/**
 * The code point of the string `s` that starts at `i`: a surrogate pair's
 * whole, else the unit.
 *
 * @type {(s: unknown, i: number) => number}
 */
const pointAt = (s, i) => {
    const u = unit(s, i)
    return i + 1 < length(s) && pairLow(s, i + 1) ? (u - 0xD800) * 0x400 + (unit(s, i + 1) - 0xDC00) + 0x1_0000 : u
}

/**
 * The string of the code point `c`: a surrogate pair past U+FFFF.
 *
 * @type {(c: number) => string}
 */
const ofPoint = c => {
    if (c < 0x1_0000) { return fromUnit(c) }
    const d = c - 0x1_0000
    return concat(fromUnit(0xD800 + truncated(d / 0x400)), fromUnit(0xDC00 + d % 0x400))
}

/**
 * Whether the code point `c` is cased in the case rules, as the final
 * sigma rule reads it from `s` at `i` going in the direction `step`:
 * `true` at a cased one, `false` at the edge or at one neither cased nor
 * case-ignorable, the next one past a case-ignorable one.
 *
 * @type {(s: unknown, i: number, step: number) => boolean}
 */
const casedNext = (s, i, step) => {
    let r = { i }
    while (r.i >= 0 && r.i < length(s)) {
        const at = step < 0 && pairLow(s, r.i) ? r.i - 1 : r.i
        const c = pointAt(s, at)
        // A letter that is both cased and case-ignorable is skipped, as Unicode's Final_Sigma context reads it.
        if (!inRanges(caseIgnorable, c)) { return inRanges(cased, c) }
        r = { i: step < 0 ? at - 1 : at + (c < 0x1_0000 ? 1 : 2) }
    }
    return false
}

/**
 * The string `s`'s code point at `i` in upper case, or, where `lower`, in
 * lower case, with the final sigma rule: a capital sigma after a cased
 * code point, and before none, is a final small sigma. The low half of a
 * surrogate pair is the empty string, since the pair maps at its high
 * half.
 *
 * @type {(s: unknown, i: number, lower: boolean) => string}
 */
const caseAt = (s, i, lower) => {
    if (pairLow(s, i)) { return '' }
    const c = pointAt(s, i)
    const points = lower ? lowerSpecialPoints : upperSpecialPoints
    const k = lastAtMost(points, 1, c)
    if (k >= 0 && asNumber(tableItem(points, k)) === c) { return asString(tableItem(lower ? lowerSpecialMaps : upperSpecialMaps, k)) }
    if (lower && c === 0x3A3 && casedNext(s, i - 1, -1) && !casedNext(s, i + 1, 1)) { return '\u03C2' }
    return ofPoint(runMapped(lower ? lowerRuns : upperRuns, c))
}

/**
 * `o.toUpperCase()`: for a string, each code point in upper case, with the
 * maps of [Unicode](./case/gen.module.f.js) to more than one code point, as
 * [`String.prototype.toUpperCase`](https://tc39.es/ecma262/#sec-string.prototype.touppercase)
 * answers; for any other kind, the call of its own member `toUpperCase`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toUpperCaseMethod = (o, args) =>
    kind(o) !== STRING ? ownCall(o, 'toUpperCase', args) : join(buildArray(length(o), 0, i => i + 1, i => caseAt(o, i, false)), '')

/**
 * `o.toLowerCase()`: for a string, each code point in lower case, with the
 * final sigma rule, as
 * [`String.prototype.toLowerCase`](https://tc39.es/ecma262/#sec-string.prototype.tolowercase)
 * answers; for any other kind, the call of its own member `toLowerCase`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toLowerCaseMethod = (o, args) =>
    kind(o) !== STRING ? ownCall(o, 'toLowerCase', args) : join(buildArray(length(o), 0, i => i + 1, i => caseAt(o, i, true)), '')

// Number.prototype.toFixed, toExponential and toPrecision: exact, by bigints

/**
 * `p * b ** n` of bigints `p` and `b` and a count `n`, by squaring.
 *
 * @type {(p: unknown, b: unknown, n: number) => unknown}
 */
const powerFrom = (p, b, n) => {
    if (n === 0) { return p }
    return powerFrom(n % 2 === 1 ? bigintMultiply(p, b) : p, bigintMultiply(b, b), truncated(n / 2))
}

/**
 * `b ** n` of a bigint `b` and a count `n`, by squaring.
 *
 * @type {(b: unknown, n: number) => unknown}
 */
const bigintPower = (b, n) => powerFrom(numberToBigInt(1), b, n)

/**
 * A positive finite number `x` as `[m, k]`, a bigint `m` and an integer
 * `k`, so that `x` is `m * 2 ** k` exactly: `k` is the exponent of the
 * last bit of its significand, `-1074` for a subnormal number.
 *
 * @type {(x: number) => readonly [unknown, number]}
 */
const binaryOf = x => {
    const e = exponentOf(x) - 52
    const k = e < -1074 ? -1074 : e
    return [numberToBigInt(timesPowerOfTwo(x, -k)), k]
}

/** The bigints `10` and `2` of the exact roundings. */
const ten = numberToBigInt(10)
const two = numberToBigInt(2)

/**
 * The integer `n` nearest to `x * 10 ** d`, of a positive finite number
 * `x`, the larger of two that are as near, as a bigint: exact, as the
 * quotient of two bigints.
 *
 * @type {(x: number, d: number) => unknown}
 */
const roundedTimesTen = (x, d) => {
    const [m, binaryK] = binaryOf(x)
    const k = asNumber(binaryK)
    const num = bigintMultiply(bigintMultiply(m, bigintPower(ten, d > 0 ? d : 0)), bigintPower(two, k > 0 ? k : 0))
    const den = bigintMultiply(bigintPower(ten, d < 0 ? -d : 0), bigintPower(two, k < 0 ? -k : 0))
    return bigintDivide(bigintAdd(bigintMultiply(two, num), den), bigintMultiply(two, den))
}

/**
 * Whether `10 ** e <= m * 2 ** k`, exactly: `10 ** e * 2 ** -k <= m`,
 * for `e` and `k` of either sign.
 *
 * @type {(m: unknown, k: number, e: number) => boolean}
 */
const atLeast = (m, k, e) => {
    const left = bigintMultiply(bigintPower(ten, e > 0 ? e : 0), bigintPower(two, k < 0 ? -k : 0))
    const right = bigintMultiply(bigintMultiply(m, bigintPower(ten, e < 0 ? -e : 0)), bigintPower(two, k > 0 ? k : 0))
    return bigintLess(right, left) !== 1
}

/** The largest `e` from `e` up that `10 ** e <= m * 2 ** k`, where `e` is one. @type {(m: unknown, k: number, e: number) => number} */
const exponentUp = (m, k, e) => {
    if (!atLeast(m, k, e + 1)) { return e }
    return exponentUp(m, k, e + 1)
}

/**
 * The decimal exponent of a positive finite number `x`: the `e` that
 * `10 ** e <= x < 10 ** (e + 1)`, up from an estimate below it by the
 * binary exponent, checked exactly.
 *
 * @type {(x: number) => number}
 */
const decimalExponent = x => {
    const [m, binaryK] = binaryOf(x)
    const k = asNumber(binaryK)
    // `E * 0.30103`, of the binary exponent `E`, is at most `1` past `E * log10(2)` toward `+∞` for every `E` of a
    // number (`|E| <= 1074`), and truncation is at most `1` past the floor, so the estimate less `1` is at most `e`.
    return exponentUp(m, k, truncated((exponentOf(x) * 30_103) / 100_000) - 1)
}

/**
 * `n` zeros.
 *
 * @type {(n: number) => string}
 */
const zeros = n => join(buildArray(n, 0, i => i + 1, () => '0'), '')

/**
 * The digits `ds` with a point after the first `i`, none where no digit is
 * after it.
 *
 * @type {(ds: string, i: number) => string}
 */
const pointAfter = (ds, i) => i >= length(ds) ? ds : concat(concat(substring(ds, 0, i), '.'), substring(ds, i, length(ds)))

/**
 * `e+k` or `e-k` of an exponent `e`.
 *
 * @type {(e: number) => string}
 */
const exponentText = e => concat(e < 0 ? 'e-' : 'e+', numberToString(e < 0 ? -e : e))

/**
 * The `p` digits and the decimal exponent of a positive finite number `x`
 * rounded to `p` significant digits, the larger of two as near: `[n, e]`,
 * where `n * 10 ** (e - p + 1)` is the rounded value.
 *
 * @type {(x: number, p: number) => readonly [string, number]}
 */
const significant = (x, p) => {
    const e = decimalExponent(x)
    const n = bigintToString(roundedTimesTen(x, p - 1 - e))
    // Rounding up to `10 ** p` adds a digit: that is `10 ** (e + 1)` to `p` digits.
    return length(n) > p ? [substring(n, 0, p), e + 1] : [n, e]
}

/**
 * The first position from `i` of the unit `u` in the string `s`, `-1`
 * where none.
 *
 * @type {(s: string, u: number, i: number) => number}
 */
const indexOfUnit = (s, u, i) => {
    if (i >= length(s)) { return -1 }
    if (unit(s, i) === u) { return i }
    return indexOfUnit(s, u, i + 1)
}

/** The count of the `0` units at the start of the string `s`, from `i`. @type {(s: string, i: number) => number} */
const leadingZeros = (s, i) => {
    if (i >= length(s) || unit(s, i) !== 0x30) { return i }
    return leadingZeros(s, i + 1)
}

/** The count of the `0` units at the end of the string `s`, from `i`. @type {(s: string, i: number) => number} */
const trailingZeros = (s, i) => {
    if (i >= length(s) || unit(s, length(s) - 1 - i) !== 0x30) { return i }
    return trailingZeros(s, i + 1)
}

/**
 * The digits of a positive finite number `x` as `ToString` writes it, the
 * fewest that read back as `x`, and its decimal exponent: `[ds, e]`, `ds`
 * with no zero at either end.
 *
 * @type {(x: number) => readonly [string, number]}
 */
const shortest = x => {
    const t = numberToString(x)
    const ei = indexOfUnit(t, 0x65, 0)
    const mantissa = ei < 0 ? t : substring(t, 0, ei)
    const pi = indexOfUnit(mantissa, 0x2E, 0)
    const whole = pi < 0 ? mantissa : substring(mantissa, 0, pi)
    const all = pi < 0 ? whole : concat(whole, substring(mantissa, pi + 1, length(mantissa)))
    const lead = leadingZeros(all, 0)
    const ds = substring(all, lead, length(all) - trailingZeros(all, 0))
    return [ds, length(whole) - 1 - lead + (ei < 0 ? 0 : toNumber(substring(t, ei + 1, length(t))))]
}

/**
 * The digits argument of `toFixed`, `toExponential` or `toPrecision`, as
 * an integer, or the `RangeError` of each where it is out of `low` to
 * `100`.
 *
 * @type {(f: number, low: number, thrown: string) => number}
 */
const digitsIn = (f, low, thrown) => {
    if (f < low || f > 100) { throw thrown }
    return f
}

/**
 * `o.toFixed(f)`: for a number, its text with `f` digits after the point,
 * rounded exactly, the larger of two as near, as
 * [`Number.prototype.toFixed`](https://tc39.es/ecma262/#sec-number.prototype.tofixed)
 * answers; for any other kind, the call of its own member `toFixed`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toFixedMethod = (o, args) => {
    if (kind(o) !== NUMBER) { return ownCall(o, 'toFixed', args) }
    const v = asNumber(o)
    const f = digitsIn(positionOf(args, 0), 0, error.toFixedDigits)
    if (v !== v || v === Infinity || v === -Infinity) { return numberToString(v) }
    const x = v < 0 ? -v : v
    const sign = v < 0 ? '-' : ''
    if (x >= 1e21) { return concat(sign, numberToString(x)) }
    const n = x === 0 ? '0' : bigintToString(roundedTimesTen(x, f))
    const m = length(n) <= f ? concat(zeros(f + 1 - length(n)), n) : n
    return concat(sign, pointAfter(m, length(m) - f))
}

/**
 * The digits and the exponent of `0` to `p` digits.
 *
 * @type {(p: number) => readonly [string, number]}
 */
const zero = p => [zeros(p), 0]

/**
 * The digits and the decimal exponent of a positive finite number or `0`,
 * `x`, as `toExponential` writes it: `f + 1` digits where they are
 * `given`, else as many as tell it apart.
 *
 * @type {(x: number, given: boolean, f: number) => readonly [string, number]}
 */
const exponential = (x, given, f) => {
    if (x === 0) { return zero(f + 1) }
    return given ? significant(x, f + 1) : shortest(x)
}

/**
 * `o.toExponential(f)`: for a number, its text as one digit, a point, `f`
 * digits and its exponent, rounded exactly, the larger of two as near, or
 * with as many digits as tell it apart where `f` is `undefined`, as
 * [`Number.prototype.toExponential`](https://tc39.es/ecma262/#sec-number.prototype.toexponential)
 * answers; for any other kind, the call of its own member `toExponential`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toExponentialMethod = (o, args) => {
    if (kind(o) !== NUMBER) { return ownCall(o, 'toExponential', args) }
    const v = asNumber(o)
    const given = kind(argumentOf(args, 0)) !== UNDEFINED
    const f = positionOf(args, 0)
    if (v !== v || v === Infinity || v === -Infinity) { return numberToString(v) }
    digitsIn(f, 0, error.toExponentialDigits)
    const x = v < 0 ? -v : v
    const sign = v < 0 ? '-' : ''
    const [ds, e] = exponential(x, given, f)
    return concat(concat(sign, pointAfter(asString(ds), 1)), exponentText(asNumber(e)))
}

/**
 * `o.toPrecision(p)`: for a number, its text with `p` significant digits,
 * rounded exactly, the larger of two as near, in exponent notation where
 * its exponent is below `-6` or `p` or more, and `ToString` of it where
 * `p` is `undefined`, as
 * [`Number.prototype.toPrecision`](https://tc39.es/ecma262/#sec-number.prototype.toprecision)
 * answers; for any other kind, the call of its own member `toPrecision`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toPrecisionMethod = (o, args) => {
    if (kind(o) !== NUMBER) { return ownCall(o, 'toPrecision', args) }
    const v = asNumber(o)
    if (kind(argumentOf(args, 0)) === UNDEFINED) { return numberToString(v) }
    const p = positionOf(args, 0)
    if (v !== v || v === Infinity || v === -Infinity) { return numberToString(v) }
    digitsIn(p, 1, error.toPrecisionDigits)
    const x = v < 0 ? -v : v
    const sign = v < 0 ? '-' : ''
    const [digits, exponent] = x === 0 ? zero(p) : significant(x, p)
    const ds = asString(digits)
    const e = asNumber(exponent)
    const m = e < -6 || e >= p ? concat(pointAfter(ds, 1), exponentText(e))
        : e >= 0 ? pointAfter(ds, e + 1)
        : concat(concat('0.', zeros(-(e + 1))), ds)
    return concat(sign, m)
}

// Number.prototype.toString and BigInt.prototype.toString in a radix

/** The digits of the radixes up to 36. @type {string} */
const radixDigits = '0123456789abcdefghijklmnopqrstuvwxyz'

/** The digit `d` of a radix. @type {(d: number) => string} */
const digitOf = d => fromUnit(unit(radixDigits, d))

/** The value of the digit at the end of `s`. @type {(s: string) => number} */
const lastDigit = s => {
    const u = unit(s, length(s) - 1)
    return u > 0x39 ? u - 0x61 + 10 : u - 0x30
}

/**
 * The fraction digits `s` rounded up by one in its last digit, in radix
 * `r`: each last digit `r - 1` dropped, and the one before it one more.
 * The first digit is `0` or less than `r - 1` (`radixText` gives a
 * leading `0`), so the carry stops there.
 *
 * @type {(s: string, r: number) => string}
 */
const carried = (s, r) => {
    const d = lastDigit(s)
    const before = substring(s, 0, length(s) - 1)
    return d + 1 < r ? concat(before, digitOf(d + 1)) : carried(before, r)
}

/**
 * The fraction digits after `acc` of a fraction `f` in radix `r`, as many
 * as tell it apart at the precision `delta`, rounded to even: V8's
 * `DoubleToRadixCString`. `acc` begins with a `0` that takes a rounding
 * carried past every digit.
 *
 * @type {(f: number, delta: number, r: number, acc: string) => string}
 */
const fractionDigits = (f, delta, r, acc) => {
    const x = f * r
    const d = delta * r
    const digit = truncated(x)
    const rest = x - digit
    const s = concat(acc, digitOf(digit))
    if ((rest > 0.5 || (rest === 0.5 && digit % 2 === 1)) && rest + d > 1) { return carried(s, r) }
    return rest >= d ? fractionDigits(rest, d, r, s) : s
}

/**
 * The digits of a number `n`, `0` or more, integral or a quotient of one,
 * in radix `r`, before `acc`: those past the precision of a number `0`.
 *
 * @type {(n: number, r: number, acc: string) => string}
 */
const integerDigits = (n, r, acc) => {
    if (n / r >= 0x20_0000_0000_0000) { return integerDigits(n / r, r, concat('0', acc)) }
    // Past the zeros, `n` may have a fraction: its digit is the remainder's integer part, as V8's cast takes it.
    const d = n % r
    const s = concat(digitOf(truncated(d)), acc)
    const next = (n - d) / r
    return next > 0 ? integerDigits(next, r, s) : s
}

/**
 * A number's text in radix `r`, `2` to `36` and not `10`, as V8's
 * `DoubleToRadixCString` writes it: the integer digits, and the fraction
 * digits that tell it apart from its neighbours.
 *
 * @type {(v: number, r: number) => string}
 */
const radixText = (v, r) => {
    if (v !== v || v === Infinity || v === -Infinity) { return numberToString(v) }
    const x = v < 0 ? -v : v
    const whole = x - x % 1
    const e = x === 0 ? -1074 : exponentOf(x) - 52
    // Half the distance to the next number up, and no less than the least one.
    const half = x === 1.7976931348623157e308 ? Infinity : timesPowerOfTwo(0.5, e < -1074 ? -1074 : e)
    const delta = half < 5e-324 ? 5e-324 : half
    const f = x - whole
    const fraction = f >= delta
    // A leading `0` takes a rounding that carries past every fraction digit: it adds to the integer part.
    const carry = fraction ? fractionDigits(f, delta, r, '0') : '0'
    const integer = whole + lastDigit(substring(carry, 0, 1))
    const digits = substring(carry, 1, length(carry))
    const text = length(digits) === 0 ? integerDigits(integer, r, '') : concat(concat(integerDigits(integer, r, ''), '.'), digits)
    return v < 0 ? concat('-', text) : text
}

/**
 * A bigint's digits in radix `r`, before `acc`, of a positive one.
 *
 * @type {(b: unknown, r: unknown, acc: string) => string}
 */
const bigintDigits = (b, r, acc) => {
    const s = concat(digitOf(bigintToNumber(bigintRemainder(b, r))), acc)
    const next = bigintDivide(b, r)
    return bigintLess(bigintSubtract(r, r), next) === 1 ? bigintDigits(next, r, s) : s
}

/**
 * `o.toString(radix)`: a number's or a bigint's text in the radix, `10`
 * where it is `undefined`, or the `RangeError` of a radix out of `2` to
 * `36`; a string itself; a boolean's, an array's and a function's text,
 * as `ToString` writes them; an object's own `toString` called.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toStringMethod = (o, args) => {
    const k = kind(o)
    if (k === OBJECT || k === UNDEFINED || k === NULL) { return ownCall(o, 'toString', args) }
    if (k !== NUMBER && k !== BIGINT) { return toString(o) }
    const r = kind(argumentOf(args, 0)) === UNDEFINED ? 10 : positionOf(args, 0)
    if (r < 2 || r > 36) { throw error.invalidRadix }
    if (r === 10) { return toString(o) }
    if (k === NUMBER) { return radixText(asNumber(o), r) }
    const zero = bigintSubtract(o, o)
    if (bigintEquals(o, zero)) { return '0' }
    const negative = bigintLess(o, zero) === 1
    const digits = bigintDigits(negative ? bigintNegate(o) : o, numberToBigInt(r), '')
    return negative ? concat('-', digits) : digits
}

/**
 * Whether the entry `x`, before `y` in the array being sorted, goes after
 * it, each entry the string of an item and the item: by the comparison `c`
 * of the two items, above zero, where it is a function, else by the
 * strings, as [`SortCompare`](https://tc39.es/ecma262/#sec-sortcompare)
 * orders two items that are not `undefined`. `NaN` is no answer above
 * zero, so the two keep their order.
 *
 * @type {(c: unknown, x: unknown, y: unknown) => boolean}
 */
const sortsAfter = (c, x, y) => kind(c) === UNDEFINED ? stringLess(item(y, 0), item(x, 0)) : toNumber(call(c, [item(x, 1), item(y, 1)])) > 0

/**
 * The state of a merge from the left run's `l` up to `lEnd` and the right
 * run's `r` up to `rEnd`, of which at least one is left, and whether the
 * next entry comes from the left: it does unless the left run is done or
 * its entry goes after the right one's, so equal entries keep their order.
 *
 * @type {(a: unknown, c: unknown, l: number, lEnd: number, r: number, rEnd: number) => { readonly l: number, readonly lEnd: number, readonly r: number, readonly rEnd: number, readonly left: boolean }}
 */
const merging = (a, c, l, lEnd, r, rEnd) => ({ l, lEnd, r, rEnd, left: r >= rEnd || (l < lEnd && !sortsAfter(c, item(a, l), item(a, r))) })

/**
 * The state after `s`, in a pass of runs of `w` over `n` entries: the next
 * of the same two runs, else the first of the next two.
 *
 * @type {(a: unknown, c: unknown, w: number, n: number, s: { readonly l: number, readonly lEnd: number, readonly r: number, readonly rEnd: number, readonly left: boolean }) => { readonly l: number, readonly lEnd: number, readonly r: number, readonly rEnd: number, readonly left: boolean }}
 */
const merged = (a, c, w, n, s) => {
    const l = s.left ? s.l + 1 : s.l
    const r = s.left ? s.r : s.r + 1
    if (l < s.lEnd || r < s.rEnd) { return merging(a, c, l, s.lEnd, r, s.rEnd) }
    const lEnd = s.rEnd + w > n ? n : s.rEnd + w
    return merging(a, c, s.rEnd, lEnd, lEnd, lEnd + w > n ? n : lEnd + w)
}

/**
 * The entries of `a`, more than `w`, with each two runs of `w` merged into
 * one of `2w`.
 *
 * @type {(a: unknown, c: unknown, w: number) => unknown}
 */
const mergePass = (a, c, w) => {
    const n = length(a)
    // {@link sortedFrom} makes a pass only where `w` is below `n`, so the first left run is whole.
    return buildArray(n, merging(a, c, 0, w, w, w + w > n ? n : w + w), s => merged(a, c, w, n, s), s => item(a, s.left ? s.l : s.r))
}

/**
 * The entries of `a`, whose runs of `w` are each in order, sorted: a pass
 * that doubles the runs at a time, a call of itself last, so that it is a
 * loop. A merge sort keeps equal entries in their order, as `toSorted`
 * must.
 *
 * @type {(a: unknown, c: unknown, w: number) => unknown}
 */
const sortedFrom = (a, c, w) => w >= length(a) ? a : sortedFrom(mergePass(a, c, w), c, w * 2)

/**
 * The first index from `i` whose item of the array `o` is not `undefined`:
 * there is one, since {@link toSortedMethod} asks only for as many as it
 * counted.
 *
 * @type {(o: unknown, i: number) => number}
 */
const nextDefined = (o, i) => {
    let r = { i }
    while (kind(item(o, r.i)) === UNDEFINED) {
        r = { i: r.i + 1 }
    }
    return r.i
}

/**
 * The items of sorted entries, then `undefined` up to `n` items.
 *
 * @type {(sorted: unknown, n: number) => unknown}
 */
const itemsThenUndefined = (sorted, n) => {
    return buildArray(n, 0, i => i + 1, i => i < length(sorted) ? item(item(sorted, i), 1) : undefined)
}

/**
 * `o.toSorted(c)`: for an array, its items in order, by the comparison `c`
 * where it is a function, else by their strings, each made once (none for a
 * lone item, which nothing compares), with `undefined` items last and equal ones in their order, as
 * [`Array.prototype.toSorted`](https://tc39.es/ecma262/#sec-array.prototype.tosorted)
 * answers; NaNVM's `TypeError` where `c` is neither `undefined` nor a
 * function; for any other kind, the call of its own member `toSorted`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toSortedMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return ownCall(o, 'toSorted', args) }
    const c = argumentOf(args, 0)
    const kc = kind(c)
    if (kc !== UNDEFINED && kc !== FUNCTION) { throw error.invalidComparisonFunction }
    const n = length(o)
    let r = { i: 0, count: 0 }
    while (r.i < n) {
        r = { i: r.i + 1, count: kind(item(o, r.i)) === UNDEFINED ? r.count : r.count + 1 }
    }
    const count = r.count
    const entries = count === 0 ? [] : buildArray(count, nextDefined(o, 0), i => nextDefined(o, i + 1), i => {
        const x = item(o, i)
        return [kc === UNDEFINED && count > 1 ? toString(x) : '', x]
    })
    return itemsThenUndefined(sortedFrom(entries, c, 1), n)
}
