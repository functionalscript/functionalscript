import { assertEq } from '../../../asserts/module.f.js'
import { fromString } from './module.f.js'

/** @type {(text: string, expected: number) => void} */
const check = (text, expected) => { assertEq(Object.is(fromString(text), expected), true, [text, fromString(text), expected]) }

export const proof = /** @type {const} */ ({
    // The first of each radix is one that Bun's own conversion misrounds.
    radix: () => {
        for (const [text, expected] of /** @type {const} */ ([
            ['0x2fef107a27529ad0', 3_453_997_556_048_239_000], ['0X2FEF107A27529AD0', 3_453_997_556_048_239_000],
            ['0b110011110000000100000011010011010010001100001000100010100110', 932_262_941_916_432_500],
            ['0o246753000506247372503', 3_007_665_723_068_511_700],
            ['0x20000000000001', 9_007_199_254_740_992], ['0x20000000000003', 9_007_199_254_740_996],
            ['0B101', 5], ['0O17', 15], [' \n0xff\t', 255], ['0x0', 0],
        ])) { check(text, expected) }
        check(`0x1${'0'.repeat(256)}`, Infinity)
    },
    decimal: () => {
        check('', 0)
        check('-0', -0)
        check(' 1.5e3 ', 1500)
        check('010', 10)
        check('-Infinity', -Infinity)
        check('12345678901234567890123', 1.234_567_890_123_456_8e22)
    },
    invalid: () => { for (const text of ['0x', '-0x10', '0xg', '0b2', '0o8', '0x1.5', '0xfn', 'x', '0 x1']) { check(text, NaN) } },
})
