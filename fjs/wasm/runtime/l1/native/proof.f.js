import { assert, assertEq } from '../../../../asserts/module.f.js'
import {
    bigintAdd, bigintDivide, bigintEquals, bigintLess, bigintMultiply, bigintNegate, bigintSubtract,
    arrayIndexOf, bigintToString, numberPower, numberRemainder, numberToString, stringBefore, stringEqual, stringToNumber,
    numberShiftRight, numberAnd, numberOr, numberXor, numberShiftLeft, numberUnsignedShiftRight, bigintRemainder, bigintShiftRight, bigintAnd, bigintOr, bigintXor, bigintNot, numberToBigInt, stringParseBigInt, bigintToNumber, stringToBigInt,
    numberSqrt,
} from './module.f.js'

export const proof = {
    // `bigintEquals` is `===` on two bigints.
    bigintEquals: () => {
        assert(bigintEquals(0n, 0n))
        assert(bigintEquals(0x1_0000_0000_0000_0000n, 0x1_0000_0000_0000_0000n))
        assert(!bigintEquals(1n, -1n))
    },
    // `numberRemainder` is `%` on two numbers: the dividend's sign, and `NaN`
    // for a zero divisor or an infinite dividend.
    numberRemainder: () => {
        assertEq(numberRemainder(5.5, 2), 1.5)
        assertEq(numberRemainder(-5, 3), -2)
        assert(Object.is(numberRemainder(-4, 2), -0))
        assertEq(numberRemainder(3, -Infinity), 3)
        assert(Number.isNaN(numberRemainder(1, 0)))
        assert(Number.isNaN(numberRemainder(-Infinity, 1)))
    },
    // `numberPower` is `**` on two numbers, with the cases that the specification fixes.
    numberPower: () => {
        assertEq(numberPower(-2, 3), -8)
        assertEq(numberPower(NaN, 0), 1)
        assert(Number.isNaN(numberPower(1, Infinity)))
        assert(Object.is(numberPower(-0, 3), -0))
    },
    // The bit rows read each number as a 32-bit integer (`>>>` unsigned),
    // the shift by its low five bits.
    bits: () => {
        assertEq(numberShiftRight(-9, 1), -5)
        assertEq(numberShiftRight(2 ** 32 + 8, 33), 4)
        assertEq(numberShiftRight(NaN, 1), 0)
        assertEq(numberAnd(0b1100, 0b1010), 0b1000)
        assertEq(numberAnd(-1, 2 ** 32 + 5), 5)
        assertEq(numberAnd(1.9, Infinity), 0)
        assertEq(numberOr(0b1100, 0b1010), 0b1110)
        assertEq(numberOr(2 ** 31, 0), -(2 ** 31))
        assertEq(numberXor(0b1100, 0b1010), 0b0110)
        assertEq(numberXor(5, -1), -6)
        assertEq(numberShiftLeft(1, 31), -(2 ** 31))
        assertEq(numberShiftLeft(3, 33), 6)
        assertEq(numberUnsignedShiftRight(-1, 0), 2 ** 32 - 1)
        assertEq(numberUnsignedShiftRight(-8, 1), 2 ** 31 - 4)
    },
    // `numberSqrt` is `Math.sqrt` of a number.
    numberSqrt: () => {
        for (const x of [0, -0, 2, 0.5, 1e300, Infinity, -1, NaN]) { assertEq(Object.is(numberSqrt(x), Math.sqrt(x)), true) }
    },
    // `numberToString` is `String` of a number, the shortest round trip.
    numberToString: () => {
        assertEq(numberToString(-0), '0')
        assertEq(numberToString(0.1 + 0.2), '0.30000000000000004')
        assertEq(numberToString(1e21), '1e+21')
        assertEq(numberToString(NaN), 'NaN')
        assertEq(numberToString(-Infinity), '-Infinity')
    },
    // `stringEqual` is `===` of two strings; any other kind throws.
    stringEqual: () => {
        assertEq(stringEqual('ab', 'ab'), true)
        assertEq(stringEqual('ab', 'a'), false)
        assertEq(stringEqual('', ''), true)
    },
    // `stringBefore` is `<` of two strings: by the first unit that differs, a proper prefix first.
    stringBefore: () => {
        assertEq(stringBefore('ab', 'ac'), true)
        assertEq(stringBefore('ac', 'ab'), false)
        assertEq(stringBefore('a', 'ab'), true)
        assertEq(stringBefore('ab', 'a'), false)
        assertEq(stringBefore('ab', 'ab'), false)
        assertEq(stringBefore('', 'a'), true)
        assertEq(stringBefore('\uFFFF', '\u{10000}'), false)
    },
    // `arrayIndexOf` is `indexOf` of an array from an index on: by `===`, so no `NaN` is found and the zeros are one.
    arrayIndexOf: () => {
        const o = /** @type {const} */ ({})
        assertEq(arrayIndexOf([1, 'a', o, 'a'], 'a', 0), 1)
        assertEq(arrayIndexOf([1, 'a', o, 'a'], 'a', 2), 3)
        assertEq(arrayIndexOf([1, {}, o], o, 0), 2)
        assertEq(arrayIndexOf([1, -0], 0, 0), 1)
        assertEq(arrayIndexOf([NaN], NaN, 0), -1)
        assertEq(arrayIndexOf([1], 1, 1), -1)
    },
    // `stringToNumber` is `Number` of a string.
    stringToNumber: () => {
        assertEq(stringToNumber(' 12 '), 12)
        assertEq(stringToNumber(''), 0)
        assertEq(stringToNumber('0x10'), 0x10)
        assertEq(stringToNumber('-Infinity'), -Infinity)
        assert(Number.isNaN(stringToNumber('1n')))
    },
    // `stringToBigInt` is `BigInt` of a decimal integer's text.
    stringToBigInt: () => {
        assertEq(stringToBigInt('-18412322765356148968355179291658'), -18412322765356148968355179291658n)
        assertEq(stringToBigInt('0'), 0n)
        assertEq(stringToBigInt('-007'), -7n)
    },
    // `bigintToString` is `toString` of a bigint in a radix.
    bigintToString: () => {
        assertEq(bigintToString(0n, 10), '0')
        assertEq(bigintToString(-0x1_0000_0000_0000_0000n, 10), '-18446744073709551616')
        assertEq(bigintToString(-0x1_0000_0000_0000_0000n, 16), '-10000000000000000')
    },
    // The arithmetic rows are JavaScript's bigint operators, `/` truncated
    // toward zero.
    arithmetic: () => {
        assertEq(bigintAdd(0xffff_ffff_ffff_ffffn, 1n), 0x1_0000_0000_0000_0000n)
        assertEq(bigintSubtract(1n, 3n), -2n)
        assertEq(bigintMultiply(-3n, 4n), -12n)
        assertEq(bigintDivide(-7n, 2n), -3n)
        assertEq(bigintNegate(5n), -5n)
        assertEq(bigintNegate(0n), 0n)
        assertEq(bigintRemainder(-7n, 2n), -1n)
        assertEq(bigintShiftRight(-1n, 100n), -1n)
        assertEq(bigintShiftRight(-9n, 1n), -5n)
        assertEq(bigintShiftRight(1n, -70n), 0x40_0000_0000_0000_0000n)
        assertEq(bigintAnd(-1n, 0x1_0000_0000_0000_0005n), 0x1_0000_0000_0000_0005n)
        assertEq(bigintAnd(-4n, -6n), -8n)
        assertEq(bigintOr(-4n, 0x1_0000_0000_0000_0003n), -1n)
        assertEq(bigintOr(4n, 3n), 7n)
        assertEq(bigintXor(-4n, -6n), 6n)
        assertEq(bigintXor(0x1_0000_0000_0000_0005n, 1n), 0x1_0000_0000_0000_0004n)
        assertEq(numberToBigInt(-0), 0n)
        assertEq(numberToBigInt(2 ** 60), 2n ** 60n)
        assertEq(stringParseBigInt(' 0xff '), 255n)
        assertEq(stringParseBigInt(''), 0n)
        assertEq(bigintNot(0n), -1n)
        assertEq(bigintNot(-0x1_0000_0000_0000_0000n), 0xFFFF_FFFF_FFFF_FFFFn)
        assertEq(bigintToNumber(-(2n ** 64n) - 1n), -18446744073709552000)
        assertEq(bigintToNumber(2n ** 1024n), Infinity)
    },
    // `bigintLess` answers `1`, `0` or `-1`, a string read as a bigint and
    // undefined where it spells none, or against `NaN`.
    bigintLess: () => {
        assertEq(bigintLess(1n, 2n), 1)
        assertEq(bigintLess(2n, 1n), 0)
        assertEq(bigintLess(1n, 1.5), 1)
        assertEq(bigintLess(2, 1n), 0)
        assertEq(bigintLess(1n, '2'), 1)
        assertEq(bigintLess(' 3 ', 1n), 0)
        assertEq(bigintLess(1n, '1.5'), -1)
        assertEq(bigintLess(NaN, 1n), -1)
        assertEq(bigintLess(1n, Infinity), 1)
    },
    throw: {
        // a non-string operand of `stringEqual`
        stringEqual: () => { stringEqual('a', 1) },
        // a non-string operand of `stringBefore`
        stringBefore: () => { stringBefore('a', 1) },
        // a value that the row does not take, and no array
        arrayIndexOfBigint: () => { arrayIndexOf([], 1n, 0) },
        arrayIndexOfFunction: () => { arrayIndexOf([], () => 1, 0) },
        arrayIndexOf: () => { arrayIndexOf('a', 'a', 0) },
        bigintAddFirst: () => { bigintAdd(1, 1n) },
        bigintSubtractSecond: () => { bigintSubtract(1n, 1) },
        bigintMultiply: () => { bigintMultiply(1, 1) },
        bigintDivideZero: () => { bigintDivide(1n, 0n) },
        bigintDivide: () => { bigintDivide('1', 1n) },
        bigintNegate: () => { bigintNegate(1) },
        bigintRemainderZero: () => { bigintRemainder(1n, 0n) },
        bigintRemainder: () => { bigintRemainder(1, 1n) },
        bigintShiftRight: () => { bigintShiftRight(1n, 1) },
        bigintAnd: () => { bigintAnd(1n, 1) },
        bigintOr: () => { bigintOr(1, 1n) },
        bigintXor: () => { bigintXor(1n, 1) },
        bigintNot: () => { bigintNot(1) },
        numberToBigIntFraction: () => { numberToBigInt(0.5) },
        stringParseBigIntNone: () => { stringParseBigInt('x') },
        bigintToNumber: () => { bigintToNumber(1) },
        stringToBigIntNone: () => { stringToBigInt('1.5') },
        stringToBigIntHex: () => { stringToBigInt('0x10') },
        stringToBigIntEmpty: () => { stringToBigInt('') },
        stringToBigIntSign: () => { stringToBigInt('-') },
        stringToBigInt: () => { stringToBigInt(1) },
        numberShiftRight: () => { numberShiftRight('1', 1) },
        numberAnd: () => { numberAnd(1, 1n) },
        numberOr: () => { numberOr(1n, 1) },
        numberXor: () => { numberXor(1, 1n) },
        numberShiftLeft: () => { numberShiftLeft(1n, 1) },
        numberUnsignedShiftRight: () => { numberUnsignedShiftRight(1, 1n) },
        numberSqrt: () => { numberSqrt(1n) },
        bigintLessNoBigint: () => { bigintLess(1, '1') },
        bigintLessFirst: () => { bigintLess(true, 1n) },
        bigintLessSecond: () => { bigintLess(1n, null) },
        numberPowerFirst: () => { numberPower('1', 1) },
        numberPowerSecond: () => { numberPower(1, 1n) },
        numberRemainderFirst: () => { numberRemainder('1', 1) },
        numberRemainderSecond: () => { numberRemainder(1, 1n) },
        numberToString: () => { numberToString('1') },
        stringToNumber: () => { stringToNumber(1) },
        bigintToString: () => { bigintToString(1, 10) },
        // either operand that is no bigint traps
        first: () => { bigintEquals(1, 1n) },
        second: () => { bigintEquals(1n, 1) },
    },
}
