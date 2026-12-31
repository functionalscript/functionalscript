/**
 * `x ** y` of two numbers as FunctionalScript computes it itself, for a
 * result that must not depend on the engine. ECMAScript lets an engine
 * approximate a power, and engines do it differently: `1.1 ** 10` is
 * `2.5937424601000023` in Node and `2.593742460100002` in Bun.
 *
 * The result is the number nearest to the exact power, and of two equally
 * near the one with an even significand, as `+` and `*` round. It is
 * computed as `exp(y * ln(x))` in integers, which every engine computes
 * alike, with about 65 bits more than a number has. An inexact power closer
 * to the middle of two numbers than that rounds to one of the two, the same
 * one everywhere.
 *
 * @module
 */

import { bitLength } from '../../bigint/module.f.js'
import { bitsOf, fromBits } from '../module.f.js'

/**
 * The bits after the point of a fixed-point value. A logarithm is at least
 * `2 ** -53` and a power in range has `|y * ln(x)|` under 746, so `y`
 * magnifies the error of `ln(x)` by less than `2 ** 63`.
 */
const point = /** @type {const} */ (192n)

/** `1` in fixed point. @type {bigint} */
const one = 0x1_0000_0000_0000_0000_0000_0000_0000_0000_0000_0000_0000_0000n

/** `ln(2)` in fixed point. */
const ln2 = /** @type {const} */ (0xb172_17f7_d1cf_79ab_c9e3_b398_03f2_f6af_40f3_4326_7298_b62dn)

/** The low bits of a result that are error, dropped before its one rounding. */
const error = /** @type {const} */ (72n)

/** Half of the lowest bit above those. */
const halfError = /** @type {const} */ (0x80_0000_0000_0000_0000n)

/** The bits of a significand after its first one. */
const fraction = /** @type {const} */ (52n)

/** The bits that the rounding drops: those of `point` that are neither `error` nor `fraction`. */
const extra = /** @type {const} */ (68n)

/** The halvings of the argument of `exp`, each undone by a square. */
const halvings = /** @type {const} */ (8n)

/**
 * `ln(a / b)` in fixed point, for positive integers whose ratio is near 1:
 * twice the series of `atanh((a - b) / (a + b))`.
 *
 * @type {(a: bigint, b: bigint) => bigint}
 */
const lnRatio = (a, b) => {
    const z = ((a - b) << point) / (a + b)
    const z2 = z * z >> point
    let power = z
    let n = 1n
    let term = z
    let sum = 0n
    while (term !== 0n) {
        sum = sum + term
        power = power * z2 >> point
        n = n + 2n
        term = power / n
    }
    return 2n * sum
}

/** `exp(r)` in fixed point, for `r` from 0 to `ln(2)`, by its series. @type {(r: bigint) => bigint} */
const exp = r => {
    const part = r >> halvings
    let n = 1n
    let term = one
    let sum = 0n
    while (term !== 0n) {
        sum = sum + term
        term = (term * part >> point) / n
        n = n + 1n
    }
    let i = 0n
    while (i < halvings) {
        sum = sum * sum >> point
        i = i + 1n
    }
    return sum
}

/** `a / 2 ** shift` for a positive `shift`, rounded to the nearest integer, a tie to the even one. @type {(a: bigint, shift: bigint) => bigint} */
const round = (a, shift) => {
    const floor = a >> shift
    const rest = a - (floor << shift)
    const half = 1n << shift - 1n
    return rest > half || rest === half && (floor & 1n) === 1n ? floor + 1n : floor
}

/** A finite positive number as `[m, e]`, `m * 2 ** e`. @type {(a: number) => readonly [bigint, bigint]} */
const parts = a => {
    const bits = bitsOf(a)
    const exponent = bits >> fraction
    return exponent === 0n
        ? [bits, -1074n]
        : [bits - (exponent - 1n << fraction), exponent - 1075n]
}

/** `x ** y` for finite numbers, `x` positive and `y` not zero. @type {(x: number, y: number) => number} */
const positive = (x, y) => {
    const [m, e] = parts(x)
    // x is t * 2 ** k, with t = m / 2 ** width from 2 / 3 to 4 / 3
    const length = bitLength(m)
    const width = 3n * m < 2n << length ? length - 1n : length
    const lnX = (e + width) * ln2 + lnRatio(m, 1n << width)
    const [n, f] = parts(y < 0 ? -y : y)
    const size = lnX * n << f
    const ln = y < 0 ? -size : size
    // the power is exp(ln - q * ln2) * 2 ** q
    const q = ln / ln2 - (ln < 0n ? 1n : 0n)
    if (q >= 1024n) { return Infinity }
    if (q < -1080n) { return 0 }
    const significand = exp(ln - q * ln2) + halfError >> error
    // A result below the normal range has fewer bits. A carry of the rounding goes on to the exponent, up to Infinity.
    const normal = q + 1022n
    const inRange = normal > 0n
    const rounded = round(significand, inRange ? extra : extra - normal)
    return fromBits(inRange ? (normal << fraction) + rounded : rounded)
}

/**
 * [`Number::exponentiate`](https://tc39.es/ecma262/#sec-numeric-types-number-exponentiate),
 * `x ** y`: the cases that ECMAScript fixes, then the nearest number.
 *
 * @type {(x: number, y: number) => number}
 */
export const pow = (x, y) => {
    if (y === 0) { return 1 }
    if (Number.isNaN(x) || Number.isNaN(y)) { return NaN }
    const size = Math.abs(x)
    if (Math.abs(y) === Infinity) { return size === 1 ? NaN : size > 1 === y > 0 ? Infinity : 0 }
    // `1 / x` tells `-0` from `0`
    const negative = x < 0 || 1 / x < 0
    if (negative && size !== 0 && size !== Infinity && !Number.isInteger(y)) { return NaN }
    const power = size === 0 || size === Infinity
        ? size === 0 === y > 0 ? 0 : Infinity
        : positive(size, y)
    return negative && Math.abs(y % 2) === 1 ? -power : power
}
