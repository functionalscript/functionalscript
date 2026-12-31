/**
 * The operators on host primitives, with the host's `undefined` as an
 * operand and as the payload of a failure.
 *
 * @import { Primitive } from '../types.ts'
 */

import { assertEq, assertError, assertOk } from '../../../asserts/module.f.js'
import { unary, binary, relational } from './module.f.js'

/** @type {(actual: unknown, expected: unknown) => void} */
const same = (actual, expected) => { assertEq(Object.is(actual, expected), true) }

export const proof = /** @type {const} */ ({
    unary: () => {
        same(assertOk(unary['+']('2')), 2)
        same(assertOk(unary['+'](undefined)), NaN)
        // Bun's own conversion of this one answers 3453997556048239600
        same(assertOk(unary['+']('0x2fef107a27529ad0')), 3_453_997_556_048_239_000)
        same(assertOk(unary['+'](null)), 0)
        same(assertError(unary['+'](1n)), undefined)
        same(assertOk(unary['-'](0)), -0)
        same(assertOk(unary['-'](2n)), -2n)
        same(assertOk(unary['-'](undefined)), NaN)
        same(assertOk(unary['~'](5)), -6)
        same(assertOk(unary['~'](undefined)), -1)
        same(assertOk(unary.Number(7n)), 7)
        same(assertOk(unary.Number(undefined)), NaN)
        same(assertOk(unary.BigInt('12')), 12n)
        same(assertOk(unary.BigInt(true)), 1n)
        same(assertError(unary.BigInt(undefined)), undefined)
        same(assertError(unary.BigInt(1.5)), undefined)
        same(assertOk(unary.BigInt(3n)), 3n)
        same(assertOk(unary.BigInt(false)), 0n)
        same(assertOk(unary.BigInt(4)), 4n)
        same(assertOk(unary.BigInt(' 0x10 ')), 16n)
        same(assertError(unary.BigInt('1.5')), undefined)
        same(assertError(unary.BigInt(null)), undefined)
    },
    binary: () => {
        same(assertOk(binary['+'](1, 2)), 3)
        same(assertOk(binary['+']('a', undefined)), 'aundefined')
        same(assertOk(binary['+'](null, 'b')), 'nullb')
        same(assertOk(binary['+'](undefined, 1)), NaN)
        same(assertOk(binary['+'](1n, 2n)), 3n)
        same(assertOk(binary['-'](5, '2')), 3)
        same(assertOk(binary['*'](3n, 4n)), 12n)
        same(assertOk(binary['/'](1, 0)), Infinity)
        same(assertOk(binary['/'](7n, 2n)), 3n)
        same(assertOk(binary['%'](7, 4)), 3)
        same(assertOk(binary['%'](7n, 4n)), 3n)
        same(assertOk(binary['**'](2, 10)), 1024)
        // the nearest number on every engine, where Bun's own `**` answers 2.593742460100002
        same(assertOk(binary['**'](1.1, 10)), 2.5937424601000023)
        same(assertOk(binary['**'](2n, 3n)), 8n)
        same(assertOk(binary['&'](6, 3)), 2)
        same(assertOk(binary['|'](6n, 3n)), 7n)
        same(assertOk(binary['^'](6, 3)), 5)
        same(assertOk(binary['<<'](1, 33)), 2)
        same(assertOk(binary['>>'](-8, 1)), -4)
        same(assertOk(binary['>>>'](-1, 0)), 0xffff_ffff)
        same(assertOk(binary['-'](5n, 2n)), 3n)
        same(assertOk(binary['*'](3, 4)), 12)
        same(assertOk(binary['&'](6n, 3n)), 2n)
        same(assertOk(binary['|'](6, 3)), 7)
        same(assertOk(binary['^'](6n, 3n)), 5n)
        same(assertOk(binary['<<'](1n, 4n)), 16n)
        same(assertOk(binary['<<'](16n, -2n)), 4n)
        same(assertOk(binary['>>'](16n, 2n)), 4n)
        // an operator's own failure carries the host's `undefined`
        same(assertError(binary['+'](1, 1n)), undefined)
        same(assertError(binary['-'](1n, undefined)), undefined)
        same(assertError(binary['*'](1n, 1)), undefined)
        same(assertError(binary['/'](1n, 0n)), undefined)
        same(assertError(binary['%'](1n, 0n)), undefined)
        same(assertError(binary['**'](2n, -1n)), undefined)
        same(assertError(binary['&'](1, 1n)), undefined)
        same(assertError(binary['|'](1n, 1)), undefined)
        same(assertError(binary['^'](1, 1n)), undefined)
        same(assertError(binary['<<'](1n, 1)), undefined)
        same(assertError(binary['>>'](1, 1n)), undefined)
        same(assertError(binary['>>>'](1n, 1n)), undefined)
    },
    relational: () => {
        /** @type {readonly (readonly [Primitive, Primitive, boolean, boolean, boolean, boolean])[]} */
        const cases = [
            [1, 2, true, true, false, false],
            [2, 2, false, true, false, true],
            ['a', 'b', true, true, false, false],
            ['10', '9', true, true, false, false],
            [10n, '9', false, false, true, true],
            [1n, 1, false, true, false, true],
            [null, 1, true, true, false, false],
            [undefined, 1, false, false, false, false],
            [undefined, undefined, false, false, false, false],
            [NaN, NaN, false, false, false, false],
            [1n, 'x', false, false, false, false],
            ['0x2fef107a27529ad0', 3_453_997_556_048_239_000, false, true, false, true],
            [3_453_997_556_048_239_000, '0x2fef107a27529ad0', false, true, false, true],
        ]
        for (const [a, b, lt, le, gt, ge] of cases) {
            assertEq(assertOk(relational['<'](a, b)), lt)
            assertEq(assertOk(relational['<='](a, b)), le)
            assertEq(assertOk(relational['>'](a, b)), gt)
            assertEq(assertOk(relational['>='](a, b)), ge)
        }
    },
})
