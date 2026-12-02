/**
 * A spread contributes an iterable's elements to an array and a value's
 * own enumerable properties to an object.
 *
 * @import { Value, Function as HostFunction } from '../types.ts'
 */

import { assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { elements, properties } from './module.f.js'

/** @type {HostFunction} */
const closure = () => ['=>', 0, [], 0]

/** @type {readonly Value[]} */
const primitives = [null, undefined, false, true, 0, NaN, 1n]

export const proof = /** @type {const} */ ({
    arrayElements: () => {
        const inner = /** @type {const} */ ([1])
        const source = /** @type {const} */ ([inner, undefined, closure])
        // the elements as they are: the array itself, nothing copied
        assertEq(assertOk(elements(source)), source)
        assertStructurallySame(assertOk(elements([])), [])
    },
    stringCodePoints: () => {
        assertStructurallySame(assertOk(elements('')), [])
        assertStructurallySame(assertOk(elements('a😀𝄞b')), ['a', '😀', '𝄞', 'b'])
        assertStructurallySame(assertOk(elements('\ud800x\udc00')), ['\ud800', 'x', '\udc00'])
    },
    nonIterable: () => {
        for (const value of [...primitives, {}, { length: 0 }, closure]) {
            assertEq(assertError(elements(value)), undefined)
        }
    },
    objectProperties: () => {
        const inner = /** @type {const} */ ([1])
        const source = Object.fromEntries([['b', inner], ['__proto__', 2], ['1', undefined], ['0', closure]])
        const spread = properties(source)
        assertStructurallySame(spread.map(([key]) => key), ['0', '1', 'b', '__proto__'])
        assertEq(spread[0][1], closure)
        assertEq(spread[1][1], undefined)
        assertEq(spread[2][1], inner)
        // built again by the host, `__proto__` is still a data key
        assertStructurallySame(Object.entries(Object.fromEntries(spread)), spread)
        assertStructurallySame(properties({}), [])
    },
    indexedProperties: () => {
        assertStructurallySame(properties(['a', undefined]), [['0', 'a'], ['1', undefined]])
        // a string by UTF-16 code unit, unlike its elements
        assertStructurallySame(properties('a😀'), [['0', 'a'], ['1', '\ud83d'], ['2', '\ude00']])
        assertStructurallySame(properties(''), [])
    },
    nothing: () => {
        for (const value of [...primitives, closure]) {
            assertStructurallySame(properties(value), [])
        }
    },
})
