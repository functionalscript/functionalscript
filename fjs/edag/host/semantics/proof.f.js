/**
 * Host values classify and compare as the host does, and a member of a
 * function group by its group and index.
 *
 * @import { Value, Function as HostFunction, Group } from '../types.ts'
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { is, isNullish, same, structEq, unary, binary, instanceOf } from './module.f.js'

/** @type {HostFunction} */
const closure = () => ['=>', 0, [], 0]

/** @type {(group: Group, index: number) => HostFunction} */
const member = (group, index) => () => ['fn', group, index]

export const proof = /** @type {const} */ ({
    nullish: () => {
        assertEq(isNullish(null), true)
        assertEq(isNullish(undefined), true)
        /** @type {readonly Value[]} */
        const values = [false, 0, NaN, '', 0n, [], {}, closure]
        for (const value of values) {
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
    // Two host functions answering one group and index are one member;
    // another index, or an equal group that is another group, is another.
    members: () => {
        /** @type {Group} */
        const group = ['group', [], [[0, ['self', 1]], [0, ['self', 0]]]]
        /** @type {Group} */
        const other = ['group', [], [[0, ['self', 1]], [0, ['self', 0]]]]
        const first = member(group, 0)
        /** @type {readonly (readonly [Value, Value, boolean])[]} */
        const cases = [
            [first, first, true], [first, member(group, 0), true],
            [first, member(group, 1), false], [first, member(other, 0), false],
            [first, closure, false], [closure, first, false], [first, 0, false], [0, first, false],
        ]
        for (const [a, b, equal] of cases) {
            assertEq(same(a, b), equal)
            assertEq(is(a, b), equal)
            assertEq(assertOk(binary['==='](a, b)), equal)
            assertEq(assertOk(binary['!=='](a, b)), !equal)
            assertEq(structEq([a, { x: a }], [b, { x: b }]), equal)
        }
    },
    sameValue: () => {
        assertEq(same(NaN, NaN), false)
        assertEq(is(NaN, NaN), true)
        assertEq(same(0, -0), true)
        assertEq(is(0, -0), false)
        assertEq(is(closure, closure), true)
        assertEq(is(closure, () => ['=>', 0, [], 0]), false)
    },
    // Ordered content: arrays and objects by their entries in order, leaves by SameValue.
    structEq: () => {
        assertEq(structEq([1, { a: [NaN], b: 'x' }], [1, { a: [NaN], b: 'x' }]), true)
        assertEq(structEq({ a: 1, b: 2 }, { b: 2, a: 1 }), false)
        assertEq(structEq([0], [-0]), false)
        assertEq(structEq([1], [1, 2]), false)
        assertEq(structEq([], {}), false)
        assertEq(structEq({}, []), false)
        assertEq(structEq({ a: 1 }, { a: 1, b: 2 }), false)
        assertEq(structEq({ a: 1 }, { b: 1 }), false)
        assertEq(structEq(null, {}), false)
        assertEq(structEq([closure], [closure]), true)
        assertEq(structEq([closure], [() => ['=>', 0, [], 0]]), false)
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
        /** @type {readonly Value[]} */
        const values = [null, undefined, 'ab', {}, { length: 0 }, closure]
        for (const value of values) {
            assertEq(instanceOf.Array(value), false)
        }
    },
})
