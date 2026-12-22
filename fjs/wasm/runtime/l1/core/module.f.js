/**
 * L1's core: the abstract operations (`typeof`, `ToBoolean`, `===` and the
 * string comparisons, the coercions, an array index of a string key,
 * `RequireObjectCoercible`), the operators (arithmetic, bitwise and
 * relational, `BigInt`, the member read, a call of an unknown value, the
 * iterations), the statics a program binds (`Object.*`, `Number.*`,
 * `Math.*`, `String.fromCharCode`), the method calls a program makes with
 * the receiver (`charCodeAt`, `at`, `every`, `filter`), and the readers of
 * a member function's receiver and arguments that the
 * [array](../array/module.f.js), [string](../string/module.f.js) and
 * [number](../number/module.f.js) members share. Each of those, and the
 * [hooks](../hooks/module.f.js), imports this module alone, since the
 * compiler's linker is slow on chains of imports between large modules.
 *
 * @module
 *
 * @import { StringMap } from '../../../../types/object/types.ts'
 */

import {
    ARRAY, BIGINT, BOOLEAN, FUNCTION, NULL, NUMBER, OBJECT, STRING, UNDEFINED, asArray, asBoolean, asFunction, asNumber,
    asObject, asString, buildArray, buildObject, concat, find, fromUnit, item, join, key, kind, length, same, substring,
    text, unit,
} from '../../l0/module.f.js'
import {
    bigintAdd, bigintAnd, bigintDivide, bigintEquals, bigintLess, bigintMultiply, bigintNegate, bigintNot, bigintOr,
    bigintRemainder, bigintShiftRight, bigintSubtract, bigintToNumber, bigintToString, bigintXor, numberAnd, numberOr,
    numberRemainder, numberShiftLeft, numberShiftRight, numberSqrt, numberToBigInt, numberToString,
    numberUnsignedShiftRight, numberXor, stringEqual, stringParseBigInt, stringToNumber,
} from '../native/module.f.js'
import { error } from '../error/module.f.js'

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
export const stringEquals = (a, b) => stringEqual(asString(a), asString(b))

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
    if (k === STRING) { return stringEqual(a, b) }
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
export const _truncated = x => {
    if (!finite(x)) { return x }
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
 * [`Math.round`](https://tc39.es/ecma262/#sec-math.round) of the number a
 * value converts to, as the common [runtime](../../../../js/runtime/module.f.js)
 * answers it: the floor, and one more where `x` is at least half past it, so
 * a tie rounds toward positive infinity. `x - floor` is exact wherever `x`
 * has a fraction. `NaN` and the infinities are the floor, the value itself;
 * a value from `-0.5` up to `0` rounds to `-0`.
 *
 * @type {(v: unknown) => number}
 */
export const mathRound = v => {
    const x = toNumber(v)
    const t = _truncated(x)
    const floor = x < t ? t - 1 : t
    const r = x - floor >= 0.5 ? floor + 1 : floor
    return r === 0 && x < 0 ? x * 0 : r
}

/** The binary32 midpoint above its largest finite value, `2 ** 128 - 2 ** 103`, from which `Math.fround` is an infinity. @type {number} */
const float32Overflow = 3.4028235677973366e38

/**
 * [`Math.fround`](https://tc39.es/ecma262/#sec-math.fround) of the number a
 * value converts to, as the common [runtime](../../../../js/runtime/module.f.js)
 * answers it: the magnitude rounded to the nearest multiple of the binary32
 * spacing at its exponent, from `2 ** -149` for a subnormal one, a tie to an
 * even multiple, and the sign applied last, so that an underflow of a
 * negative number is `-0`. `NaN`, the infinities and both zeros are as they
 * are. Each step is exact: the spacing is a power of two, and the multiple
 * an integer below `2 ** 24`.
 *
 * @type {(v: unknown) => number}
 */
export const mathFround = v => {
    const n = toNumber(v)
    if (n * 0 !== 0 || n === 0) { return n }
    const negative = n < 0
    const a = negative ? -n : n
    if (a >= float32Overflow) { return negative ? -Infinity : Infinity }
    const e = _exponentOf(a)
    const step = _timesPowerOfTwo(1, (e < -126 ? -126 : e) - 23)
    const units = a / step
    const lower = _truncated(units)
    const fraction = units - lower
    const rounded = fraction > 0.5 || fraction === 0.5 && lower % 2 !== 0 ? lower + 1 : lower
    const magnitude = rounded * step
    return negative ? -magnitude : magnitude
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

/** The unit of a hexadecimal digit from `0` to `15`, an uppercase letter from `10`, as a percent escape writes it. @type {(d: number) => number} */
const hexUnit = d => d < 10 ? 0x30 + d : 0x37 + d

/** A byte as its percent escape, `%` and two uppercase hexadecimal digits. @type {(b: number) => string} */
const percentByte = b => {
    const low = b % 16
    return concat(concat('%', fromUnit(hexUnit((b - low) / 16))), fromUnit(hexUnit(low)))
}

/** The escape of the UTF-8 continuation byte of a scalar `c` for its six bits at `place`: `0x80` and the six bits. @type {(c: number, place: number) => string} */
const percentNext = (c, place) => percentByte(0x80 + _truncated(c / place) % 64)

/**
 * A Unicode scalar as the percent escapes of its UTF-8 bytes: the first
 * its lead bits and the scalar's high bits, then a continuation byte for
 * each six bits below them.
 *
 * @type {(c: number) => string}
 */
const percentScalar = c => c < 0x80 ? percentByte(c)
    : c < 0x800 ? concat(percentByte(0xC0 + _truncated(c / 64)), percentNext(c, 1))
    : c < 0x1_0000 ? concat(concat(percentByte(0xE0 + _truncated(c / 4096)), percentNext(c, 64)), percentNext(c, 1))
    : concat(concat(concat(percentByte(0xF0 + _truncated(c / 262_144)), percentNext(c, 4096)), percentNext(c, 64)), percentNext(c, 1))

/** The ASCII letters, digits and marks `-_.!~*'()` that `encodeURIComponent` leaves as they are. @type {(u: number) => boolean} */
const uriUnreserved = u => _inRange(u, 0x41, 0x5A) || _inRange(u, 0x61, 0x7A) || _inRange(u, 0x30, 0x39) ||
    u === 0x2D || u === 0x5F || u === 0x2E || u === 0x21 || u === 0x7E || u === 0x2A || u === 0x27 || u === 0x28 || u === 0x29

/** Whether the unit `i` of the string `s` is a high surrogate with a low one after it. @type {(s: unknown, i: number) => boolean} */
const pairAt = (s, i) => _inRange(unit(s, i), 0xD800, 0xDBFF) && i + 1 < length(s) && _inRange(unit(s, i + 1), 0xDC00, 0xDFFF)

/**
 * Whether the unit `i` of the string `s` is a lone surrogate: a high one
 * with no low one after it, or a low one with no high one before it.
 *
 * @type {(s: unknown, i: number) => boolean}
 */
const loneAt = (s, i) => {
    const u = unit(s, i)
    if (_inRange(u, 0xD800, 0xDBFF)) { return !pairAt(s, i) }
    return _inRange(u, 0xDC00, 0xDFFF) && !(i > 0 && pairAt(s, i - 1))
}

/**
 * The piece of `encodeURIComponent` of the string `s`, which has no lone
 * surrogate, at its unit `i`: the unit as it is where it is unreserved,
 * the escapes of its scalar where it starts one, and `''` for the low half
 * of a pair, whose high half wrote the pair's scalar.
 *
 * @type {(s: unknown, i: number) => string}
 */
const uriPiece = (s, i) => {
    const u = unit(s, i)
    if (uriUnreserved(u)) { return fromUnit(u) }
    if (_inRange(u, 0xD800, 0xDBFF)) { return percentScalar(0x1_0000 + (u - 0xD800) * 0x400 + unit(s, i + 1) - 0xDC00) }
    return _inRange(u, 0xDC00, 0xDFFF) ? '' : percentScalar(u)
}

/**
 * [`encodeURIComponent`](https://tc39.es/ecma262/#sec-encodeuricomponent-uricomponent)
 * of the string a value converts to, as the common
 * [runtime](../../../../text/percent/encode_uri_component/module.f.js)
 * answers it: `A-Z a-z 0-9 -_.!~*'()` as they are and every other UTF-8 byte
 * as an uppercase percent escape. A surrogate pair is one scalar; a lone
 * surrogate throws the runtime's text, not JavaScript's `URIError`, before
 * any piece is built.
 *
 * @type {(v: unknown) => string}
 */
export const encodeUriComponent = v => {
    const s = toString(v)
    const n = length(s)
    let i = 0
    while (i < n) {
        if (loneAt(s, i)) { throw error.unpairedSurrogate }
        i = i + 1
    }
    return join(buildArray(length(s), 0, i => i + 1, i => uriPiece(s, i)), '')
}

// The common runtime's bodies, which a program binds

/**
 * The call of `o`'s own member `name` with `args`, where `o` is no receiver
 * that the body of the member function answers: JavaScript calls what `o`
 * holds there, and a value that is no function throws NaNVM's `TypeError`.
 *
 * @type {(o: unknown, name: string, args: unknown) => unknown}
 */
export const _ownCall = (o, name, args) => call(get(o, name), args)

/**
 * The callback that an array's member function takes first: a value that is
 * no function throws NaNVM's `TypeError`, even for an empty array.
 *
 * @type {(args: unknown) => (...xs: readonly unknown[]) => unknown}
 */
export const _callbackOf = args => {
    const f = length(args) > 0 ? item(args, 0) : undefined
    if (kind(f) !== FUNCTION) { throw error.unexpectedType }
    return asFunction(f)
}

/**
 * The argument `i` of a call, `undefined` where the call passed none.
 *
 * @type {(args: unknown, i: number) => unknown}
 */
export const _argumentOf = (args, i) => length(args) > i ? item(args, i) : undefined

/**
 * The argument `i` as a position:
 * [`ToIntegerOrInfinity`](https://tc39.es/ecma262/#sec-tointegerorinfinity)
 * of its number, `0` where the call passed none.
 *
 * @type {(args: unknown, i: number) => number}
 */
export const _positionOf = (args, i) => toIntegerOrInfinity(toNumber(_argumentOf(args, i)))

/**
 * A relative position in a sequence of `n`: a negative one counts from the
 * end, and either is clamped to `0` to `n`, as `slice` takes its bounds.
 *
 * @type {(p: number, n: number) => number}
 */
export const _relative = (p, n) => p < 0 ? (n + p < 0 ? 0 : n + p) : (p > n ? n : p)

/**
 * A position clamped to `0` to `n`, as the string searches take theirs.
 *
 * @type {(p: number, n: number) => number}
 */
export const _bounded = (p, n) => p < 0 ? 0 : (p > n ? n : p)

/**
 * Whether the units of the string `t` are those of the string `s` from
 * `at` on, where `at + length(t) <= length(s)`.
 *
 * @type {(s: unknown, t: unknown, at: number) => boolean}
 */
export const _unitsAt = (s, t, at) => {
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
export const _unitsIndex = (s, t, from, step) => {
    const last = length(s) - length(t)
    let r = { i: from, hit: false }
    while (!r.hit && r.i >= 0 && r.i <= last) {
        r = _unitsAt(s, t, r.i) ? { i: r.i, hit: true } : { i: r.i + step, hit: false }
    }
    return r.hit ? r.i : -1
}
