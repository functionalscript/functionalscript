/**
 * The native rows of L1 that the bodies in [`..`](../module.f.js) call so
 * far, and `numberRemainder`, `numberPower`, `numberShiftRight`, `numberShiftLeft`,
 * `numberUnsignedShiftRight`, `numberAnd`, `numberOr` and `numberXor`, the
 * rows of their `%`, `**`, `>>`, `<<`, `>>>`, `&`, `|` and `^` on two numbers, and
 * `numberSqrt`, `Math.sqrt`'s, each
 * with a plain JavaScript body
 * ([`l1-design.md`](../../../../../doc/sasha-gil/wasm/l1-design.md#the-operations)).
 * A native row has no FunctionalScript body over the L0 view: the L0 view
 * cannot read a bigint's words, for example, and WASM has no instruction
 * for `%`. Every runtime implements the rows, and the WASM backend lowers
 * each function here to its `fjs:l1-native` import, as it lowers
 * [`../../l0`](../../l0/module.f.js), and those operators of two numbers
 * to their rows. On a
 * JavaScript host the bodies run as they are, so the L1 bodies are proved
 * before any WASM exists.
 *
 * A row joins with its first caller. Like the L0 view, a body checks its
 * preconditions and throws where WASM would trap, with the text
 * `l1.<name>: <reason>`.
 *
 * @module
 */

import { asArray, asBigInt, asNumber, asString } from '../../l0/module.f.js'
import { error } from '../error/module.f.js'

/**
 * Whether two bigints are equal, the bigint case of `===`.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const bigintEquals = (a, b) => asBigInt(a) === asBigInt(b)

/**
 * [`Number::remainder`](https://tc39.es/ecma262/#sec-numeric-types-number-remainder),
 * `%` on two numbers, which WASM has no instruction for: the sign is the
 * dividend's, and the answer is `NaN` where the divisor is zero or the
 * dividend is infinite.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
export const numberRemainder = (a, b) => asNumber(a) % asNumber(b)

/**
 * [`Number::exponentiate`](https://tc39.es/ecma262/#sec-numeric-types-number-exponentiate),
 * `**` on two numbers, which WASM has no instruction for: the platform's
 * `pow`, so the last bits of a power that is not exact are the platform's.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
export const numberPower = (a, b) => asNumber(a) ** asNumber(b)

/**
 * [`Number::signedRightShift`](https://tc39.es/ecma262/#sec-numeric-types-number-signedRightShift),
 * `>>` on two numbers: the first read as a 32-bit integer, shifted right
 * by the second's low five bits, with its sign.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
export const numberShiftRight = (a, b) => asNumber(a) >> asNumber(b)

/**
 * [`Number::bitwiseAND`](https://tc39.es/ecma262/#sec-numeric-types-number-bitwiseAND),
 * `&` on two numbers, each read as a 32-bit integer.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
export const numberAnd = (a, b) => asNumber(a) & asNumber(b)

/**
 * [`Number::bitwiseOR`](https://tc39.es/ecma262/#sec-numeric-types-number-bitwiseOR),
 * `|` on two numbers, each read as a 32-bit integer.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
export const numberOr = (a, b) => asNumber(a) | asNumber(b)

/**
 * [`Number::bitwiseXOR`](https://tc39.es/ecma262/#sec-numeric-types-number-bitwiseXOR),
 * `^` on two numbers, each read as a 32-bit integer; `~` is `^` of `-1`.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
export const numberXor = (a, b) => asNumber(a) ^ asNumber(b)

/**
 * [`Number::leftShift`](https://tc39.es/ecma262/#sec-numeric-types-number-leftShift),
 * `<<` on two numbers: the first read as a 32-bit integer, shifted left by
 * the second's low five bits, wrapped to a signed 32-bit integer.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
export const numberShiftLeft = (a, b) => asNumber(a) << asNumber(b)

/**
 * [`Number::unsignedRightShift`](https://tc39.es/ecma262/#sec-numeric-types-number-unsignedRightShift),
 * `>>>` on two numbers: the first read as an unsigned 32-bit integer,
 * shifted right by the second's low five bits, with zeros.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
export const numberUnsignedShiftRight = (a, b) => asNumber(a) >>> asNumber(b)

/**
 * [`Math.sqrt`](https://tc39.es/ecma262/#sec-math.sqrt) of a number,
 * correctly rounded, which WASM's `f64.sqrt` is too.
 *
 * @type {(a: unknown) => number}
 */
export const numberSqrt = a => Math.sqrt(asNumber(a))

/**
 * [`Number::toString`](https://tc39.es/ecma262/#sec-numeric-types-number-tostring)
 * in radix 10: the shortest text that reads back as the same number.
 *
 * @type {(n: unknown) => string}
 */
export const numberToString = n => String(asNumber(n))

/**
 * [`StringToNumber`](https://tc39.es/ecma262/#sec-stringtonumber): the
 * number a string's text spells, `NaN` where it spells none.
 *
 * @type {(s: unknown) => number}
 */
export const stringToNumber = s => Number(asString(s))

/**
 * `===` of two strings: whether they hold the same units.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const stringEqual = (a, b) => asString(a) === asString(b)

/**
 * `<` of two strings: whether `a` sorts before `b`, unit by unit, a proper
 * prefix first.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const stringBefore = (a, b) => asString(a) < asString(b)

/**
 * The first index from the index `from` on whose item of the array `a` is
 * `x` by `===`, or -1 where none is. `x` is neither a bigint nor a
 * function, whose equality the bits of their boxes do not tell.
 *
 * @type {(a: unknown, x: unknown, from: unknown) => number}
 */
export const arrayIndexOf = (a, x, from) => {
    if (typeof x === 'bigint' || typeof x === 'function') { throw 'l1.arrayIndexOf: a bigint or a function' }
    return asArray(a).indexOf(x, asNumber(from))
}

/**
 * The bigint that a decimal integer's text spells, an optional `-` and one
 * digit or more, which a program's bigint literal is made of: of
 * [`StringToBigInt`](https://tc39.es/ecma262/#sec-stringtobigint), only
 * the decimal integers, so that any other text traps without a `catch`.
 *
 * @type {(s: unknown) => bigint}
 */
export const stringToBigInt = s => {
    const t = asString(s)
    const digits = t.startsWith('-') ? t.slice(1) : t
    if (digits === '' || !digits.split('').every(c => c >= '0' && c <= '9')) { throw 'l1.stringToBigInt: no bigint' }
    return BigInt(t)
}

/**
 * The bigint of an integral number, as the `BigInt` conversion makes it,
 * `-0` giving `0n`; a fraction, `NaN` and the infinities throw NaNVM's
 * `RangeError`.
 *
 * @type {(a: unknown) => bigint}
 */
export const numberToBigInt = a => {
    const x = asNumber(a)
    if (!Number.isInteger(x)) { throw error.numberToBigint }
    return BigInt(x)
}

/**
 * [`StringToBigInt`](https://tc39.es/ecma262/#sec-stringtobigint) of a
 * string, as the `BigInt` conversion reads it: white space at either end,
 * `0x`, `0o` and `0b` without a sign, a decimal with one, and `0n` of no
 * digits; other text throws NaNVM's `SyntaxError`. A comparison with a
 * bigint holds either way exactly where the text spells one.
 *
 * @type {(s: unknown) => bigint}
 */
export const stringParseBigInt = s => {
    const t = /** @type {any} */ (asString(s))
    if (!(t >= 0n || t < 0n)) { throw error.stringToBigint }
    return BigInt(t)
}

/**
 * [`BigInt::toString`](https://tc39.es/ecma262/#sec-numeric-types-bigint-tostring)
 * in the radix `r`, an integer from 2 to 36.
 *
 * @type {(b: unknown, r: number) => string}
 */
export const bigintToString = (b, r) => asBigInt(b).toString(r)

/**
 * The bigint operands of an arithmetic row, or a throw where WASM traps.
 *
 * @type {(name: string, a: unknown, b: unknown) => readonly [bigint, bigint]}
 */
const bigints = (name, a, b) => {
    if (typeof a !== 'bigint' || typeof b !== 'bigint') { throw 'l1.' + name + ': not a bigint' }
    return [a, b]
}

/**
 * `+` on two bigints.
 *
 * @type {(a: unknown, b: unknown) => bigint}
 */
export const bigintAdd = (a, b) => {
    const [x, y] = bigints('bigintAdd', a, b)
    return x + y
}

/**
 * `-` on two bigints.
 *
 * @type {(a: unknown, b: unknown) => bigint}
 */
export const bigintSubtract = (a, b) => {
    const [x, y] = bigints('bigintSubtract', a, b)
    return x - y
}

/**
 * `*` on two bigints.
 *
 * @type {(a: unknown, b: unknown) => bigint}
 */
export const bigintMultiply = (a, b) => {
    const [x, y] = bigints('bigintMultiply', a, b)
    return x * y
}

/**
 * `/` on two bigints, truncated toward zero. A zero divisor throws NaNVM's
 * `RangeError`.
 *
 * @type {(a: unknown, b: unknown) => bigint}
 */
export const bigintDivide = (a, b) => {
    const [x, y] = bigints('bigintDivide', a, b)
    if (y === 0n) { throw error.divisionByZero }
    return x / y
}

/**
 * `%` on two bigints, the dividend's sign. A zero divisor throws NaNVM's
 * `RangeError`.
 *
 * @type {(a: unknown, b: unknown) => bigint}
 */
export const bigintRemainder = (a, b) => {
    const [x, y] = bigints('bigintRemainder', a, b)
    if (y === 0n) { throw error.divisionByZero }
    return x % y
}

/**
 * `>>` on two bigints: a floor division by a power of two, and a negative
 * shift a left shift.
 *
 * @type {(a: unknown, b: unknown) => bigint}
 */
export const bigintShiftRight = (a, b) => {
    const [x, y] = bigints('bigintShiftRight', a, b)
    return x >> y
}

/**
 * `&` on two bigints, as two's complement of infinite width.
 *
 * @type {(a: unknown, b: unknown) => bigint}
 */
export const bigintAnd = (a, b) => {
    const [x, y] = bigints('bigintAnd', a, b)
    return x & y
}

/**
 * `|` on two bigints, as two's complement of infinite width.
 *
 * @type {(a: unknown, b: unknown) => bigint}
 */
export const bigintOr = (a, b) => {
    const [x, y] = bigints('bigintOr', a, b)
    return x | y
}

/**
 * `^` on two bigints, as two's complement of infinite width.
 *
 * @type {(a: unknown, b: unknown) => bigint}
 */
export const bigintXor = (a, b) => {
    const [x, y] = bigints('bigintXor', a, b)
    return x ^ y
}

/**
 * `~` on a bigint, `-a - 1`.
 *
 * @type {(a: unknown) => bigint}
 */
export const bigintNot = a => ~asBigInt(a)

/**
 * [`Number(bigint)`](https://tc39.es/ecma262/#sec-number-constructor-number-value):
 * the nearest number, a tie to the even significand, and an infinity past
 * the range.
 *
 * @type {(b: unknown) => number}
 */
export const bigintToNumber = b => Number(asBigInt(b))

/**
 * Unary `-` on a bigint.
 *
 * @type {(a: unknown) => bigint}
 */
export const bigintNegate = a => -asBigInt(a)

/**
 * [`IsLessThan`](https://tc39.es/ecma262/#sec-islessthan) of two
 * primitives where at least one is a bigint and each is a bigint, a
 * number or a string, the mixed comparisons: `1` for less, `0` for not
 * less, and `-1` for undefined, which a `NaN` or a string that spells no
 * integer gives.
 *
 * @type {(a: unknown, b: unknown) => number}
 */
export const bigintLess = (a, b) => {
    const ka = typeof a
    const kb = typeof b
    if (ka !== 'bigint' && kb !== 'bigint') { throw 'l1.bigintLess: not a bigint' }
    if (ka !== 'bigint' && ka !== 'number' && ka !== 'string') { throw 'l1.bigintLess: not a numeric' }
    if (kb !== 'bigint' && kb !== 'number' && kb !== 'string') { throw 'l1.bigintLess: not a numeric' }
    const x = /** @type {bigint} */ (a)
    const y = /** @type {bigint} */ (b)
    return x < y ? 1 : x >= y ? 0 : -1
}
