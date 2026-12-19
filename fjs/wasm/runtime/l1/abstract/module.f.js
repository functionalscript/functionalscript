/**
 * L1's abstract operations: `typeof`, `ToBoolean`, `===` and the string
 * comparisons, the coercions `ToPrimitive`, `ToString`, `ToNumber`,
 * `ToNumeric`, `ToPropertyKey` and `ToIntegerOrInfinity`, an array index of
 * a string key, and `RequireObjectCoercible`, over the
 * [L0 view](../../l0/module.f.js) and the [native rows](../native/module.f.js),
 * as the [operations](../module.f.js) of L1 use them.
 *
 * @module
 */

import {
    ARRAY, BIGINT, BOOLEAN, FUNCTION, NULL, NUMBER, OBJECT, STRING, UNDEFINED, asBoolean, asFunction, asNumber,
    asString, buildArray, find, item, join, kind, length, same, text, unit,
} from '../../l0/module.f.js'
import { bigintEquals, bigintToNumber, bigintToString, numberToString, stringToNumber } from '../native/module.f.js'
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
 * A number as an array or string index, the `canonical_index` of NaNVM:
 * an integer from `0` to `0xffff_ffff`, `-0` read as `0`, or `-1` for any
 * other number, which no index matches.
 *
 * @type {(n: number) => number}
 */
export const _numberIndex = n => n % 1 === 0 && n >= 0 && n <= 0xffff_ffff ? n : -1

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

/** Whether a number is neither `NaN` nor infinite. @type {(x: number) => boolean} */
export const _finite = x => x - x === 0
