/**
 * Host values compare by reference, except the two kinds of function that
 * are one function under two references.
 *
 * @import { Value, Function as HostFunction, Group } from '../types.ts'
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { isNullish, strictEqual, is, unary, binary, instanceOf } from './module.f.js'

/** @type {(a: Value, b: Value, equal: boolean, same: boolean) => void} */
const compare = (a, b, equal, same) => {
    assertEq(strictEqual(a, b), equal)
    assertEq(strictEqual(b, a), equal)
    assertEq(is(a, b), same)
    assertEq(is(b, a), same)
    assertEq(assertOk(binary['==='](a, b)), equal)
    assertEq(assertOk(binary['!=='](a, b)), !equal)
}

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
    primitives: () => {
        compare(1, 1, true, true)
        compare('a', 'a', true, true)
        compare(undefined, undefined, true, true)
        compare(null, undefined, false, false)
        compare(0, -0, true, false)
        compare(NaN, NaN, false, true)
        compare(1, 1n, false, false)
    },
    // a container and a closure are their reference
    references: () => {
        const array = /** @type {const} */ ([1])
        const object = /** @type {const} */ ({ a: 1 })
        compare(array, array, true, true)
        compare(array, [1], false, false)
        compare(object, object, true, true)
        compare(object, { a: 1 }, false, false)
        compare(closure, closure, true, true)
        compare(closure, () => ['=>', 0, [], 0], false, false)
        compare(closure, array, false, false)
    },
    // a static function is one by its name, however it is read
    staticFunctions: () => {
        compare(() => ['Object.is'], () => ['Object.is'], true, true)
        compare(() => ['Object.is'], () => ['Object.entries'], false, false)
        compare(() => ['Object.is'], closure, false, false)
        compare(() => ['Object.is'], () => ['entry'], false, false)
        // a helper is the function it was read as
        compare(() => ['entry'], () => ['entry'], false, false)
    },
    // a member of a group is one by its group and index
    groupMembers: () => {
        /** @type {Group} */
        const group = ['group', [], [[0, ['self', 1]], [0, ['self', 0]]]]
        /** @type {Group} */
        const twin = ['group', [], [[0, ['self', 1]], [0, ['self', 0]]]]
        compare(() => ['fn', group, 0], () => ['fn', group, 0], true, true)
        compare(() => ['fn', group, 0], () => ['fn', group, 1], false, false)
        compare(() => ['fn', group, 0], () => ['fn', twin, 0], false, false)
        compare(() => ['fn', group, 0], closure, false, false)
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
