/**
 * Host values classify and compare as the host does.
 *
 * @import { Value, Function as HostFunction } from '../types.ts'
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { isNullish, unary, binary, instanceOf } from './module.f.js'

/** @type {HostFunction} */
const closure = () => ['=>', 0, [], 0]

export const proof = {
    nullish: () => {
        assertEq(isNullish(null), true)
        assertEq(isNullish(undefined), true)
        for (const value of /** @type {readonly Value[]} */ ([false, 0, NaN, '', 0n, [], {}, closure])) {
            assertEq(isNullish(value), false)
        }
    },
    equality: () => {
        const array = /** @type {const} */ ([1])
        /** @type {readonly (readonly [Value, Value, boolean])[]} */
        const cases = [
            [1, 1, true], ['a', 'a', true], [undefined, undefined, true], [null, undefined, false],
            [0, -0, true], [NaN, NaN, false], [1, 1n, false],
            [array, array, true], [array, [1], false], [{}, {}, false],
            [closure, closure, true], [closure, () => ['=>', 0, [], 0], false],
        ]
        for (const [a, b, equal] of cases) {
            assertEq(assertOk(binary['==='](a, b)), equal)
            assertEq(assertOk(binary['!=='](a, b)), !equal)
        }
    },
    unary: () => {
        /** @type {readonly (readonly [Value, boolean, string])[]} */
        const classifications = [
            [null, false, 'object'], [undefined, false, 'undefined'],
            [false, false, 'boolean'], [true, true, 'boolean'],
            [0, false, 'number'], [NaN, false, 'number'], [1, true, 'number'],
            ['', false, 'string'], ['undefined', true, 'string'],
            [0n, false, 'bigint'], [1n, true, 'bigint'],
            [[], true, 'object'], [{}, true, 'object'],
            [closure, true, 'function'], [() => ['entry'], true, 'function'],
        ]
        for (const [value, truthy, type] of classifications) {
            assertEq(assertOk(unary['!'](value)), !truthy)
            assertEq(assertOk(unary.typeof(value)), type)
        }
    },
    instanceOf: () => {
        assertEq(instanceOf.Array([]), true)
        assertEq(instanceOf.Array([1, [2]]), true)
        for (const value of /** @type {readonly Value[]} */ ([null, undefined, 'ab', {}, { length: 0 }, closure])) {
            assertEq(instanceOf.Array(value), false)
        }
    },
}
