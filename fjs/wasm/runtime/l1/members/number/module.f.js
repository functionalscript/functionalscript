/**
 * L1's bodies of the number members of the specification,
 * `<name>Method(o, args)`: `toFixed`, `toExponential`, `toPrecision` and
 * `toString` with a radix, with the digits JavaScript writes.
 *
 * @module
 */

import {
    BIGINT, NULL, NUMBER, OBJECT, UNDEFINED, asNumber, asString, buildArray, concat, fromUnit, join, kind, length,
    substring, text, unit,
} from '../../../l0/module.f.js'
import {
    bigintAdd, bigintDivide, bigintEquals, bigintLess, bigintMultiply, bigintNegate, bigintRemainder, bigintSubtract,
    bigintToNumber, bigintToString, numberToBigInt, numberToString,
} from '../../native/module.f.js'
import { error } from '../../error/module.f.js'
import { toNumber, toString } from '../../abstract/module.f.js'
import { _exponentOf, _timesPowerOfTwo, _truncated } from '../../statics/module.f.js'
import { _argumentOf, _ownCall, _positionOf } from '../module.f.js'

/**
 * `p * b ** n` of bigints `p` and `b` and a count `n`, by squaring.
 *
 * @type {(p: unknown, b: unknown, n: number) => unknown}
 */
const powerFrom = (p, b, n) => {
    if (n === 0) { return p }
    return powerFrom(n % 2 === 1 ? bigintMultiply(p, b) : p, bigintMultiply(b, b), _truncated(n / 2))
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
    const e = _exponentOf(x) - 52
    const k = e < -1074 ? -1074 : e
    return [numberToBigInt(_timesPowerOfTwo(x, -k)), k]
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
    const mk = binaryOf(x)
    const m = mk[0]
    const k = asNumber(mk[1])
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
    const mk = binaryOf(x)
    const m = mk[0]
    const k = asNumber(mk[1])
    // `E * 0.30103`, of the binary exponent `E`, is at most `1` past `E * log10(2)` toward `+∞` for every `E` of a
    // number (`|E| <= 1074`), and truncation is at most `1` past the floor, so the estimate less `1` is at most `e`.
    return exponentUp(m, k, _truncated((_exponentOf(x) * 30_103) / 100_000) - 1)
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
    if (kind(o) !== NUMBER) { return _ownCall(o, 'toFixed', args) }
    const v = asNumber(o)
    const f = digitsIn(_positionOf(args, 0), 0, error.toFixedDigits)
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
    if (kind(o) !== NUMBER) { return _ownCall(o, 'toExponential', args) }
    const v = asNumber(o)
    const given = kind(_argumentOf(args, 0)) !== UNDEFINED
    const f = _positionOf(args, 0)
    if (v !== v || v === Infinity || v === -Infinity) { return numberToString(v) }
    digitsIn(f, 0, error.toExponentialDigits)
    const x = v < 0 ? -v : v
    const sign = v < 0 ? '-' : ''
    const de = exponential(x, given, f)
    return concat(concat(sign, pointAfter(asString(de[0]), 1)), exponentText(asNumber(de[1])))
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
    if (kind(o) !== NUMBER) { return _ownCall(o, 'toPrecision', args) }
    const v = asNumber(o)
    if (kind(_argumentOf(args, 0)) === UNDEFINED) { return numberToString(v) }
    const p = _positionOf(args, 0)
    if (v !== v || v === Infinity || v === -Infinity) { return numberToString(v) }
    digitsIn(p, 1, error.toPrecisionDigits)
    const x = v < 0 ? -v : v
    const sign = v < 0 ? '-' : ''
    const de = x === 0 ? zero(p) : significant(x, p)
    const ds = asString(de[0])
    const e = asNumber(de[1])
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
    const digit = _truncated(x)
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
    const s = concat(digitOf(_truncated(d)), acc)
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
    const e = x === 0 ? -1074 : _exponentOf(x) - 52
    // Half the distance to the next number up, and no less than the least one.
    const half = x === 1.7976931348623157e308 ? Infinity : _timesPowerOfTwo(0.5, e < -1074 ? -1074 : e)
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
    if (k === OBJECT || k === UNDEFINED || k === NULL) { return _ownCall(o, 'toString', args) }
    if (k !== NUMBER && k !== BIGINT) { return toString(o) }
    const r = kind(_argumentOf(args, 0)) === UNDEFINED ? 10 : _positionOf(args, 0)
    if (r < 2 || r > 36) { throw error.invalidRadix }
    if (r === 10) { return toString(o) }
    if (k === NUMBER) { return radixText(asNumber(o), r) }
    const zero = bigintSubtract(o, o)
    if (bigintEquals(o, zero)) { return '0' }
    const negative = bigintLess(o, zero) === 1
    const digits = bigintDigits(negative ? bigintNegate(o) : o, numberToBigInt(r), '')
    return negative ? concat('-', digits) : digits
}
