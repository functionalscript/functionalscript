/** @import { StringSet } from './types.ts' */

import { contains, fromValues, remove, set, values } from './module.f.js'
import { toArray } from '../list/alt/module.f.js'
import { assert, assertEq } from '../../asserts/module.f.js'

export const proof = {
    example: () => {
        let mySet = fromValues(['apple', 'banana', 'cherry']);
        assert(contains('banana')(mySet), '1')
        assert(!(contains('date')(mySet)), '2')

        mySet = set('date')(mySet);
        assert(contains('date')(mySet), '3')

        mySet = remove('banana')(mySet);
        assert(!(contains('banana')(mySet)), '4')
    },
    contains: () => {
        const r = set('hello')(null)
        assert(contains('hello')(r), r)
        assert(!(contains('hello1')(r)), r)
    },
    remove: () => {
        let r = set('hello')(null)
        r = set('world')(r)
        r = set('HELLO')(r)
        r = set('WORLD!')(r)
        assert(contains('hello')(r), r)
        assert(!(contains('hello1')(r)), r)
        assert(contains('HELLO')(r), r)
        assert(!(contains('WORLD')(r)), r)
        assert(contains('world')(r), r)
        assert(!(contains('world!')(r)), r)
        assert(contains('WORLD!')(r), r)
        //
        r = remove('hello')(r)
        assert(!(contains('hello')(r)), r)
        assert(contains('world')(r), r)
        r = remove('world')(r)
        assert(!(contains('world')(r)), r)
        assert(contains('HELLO')(r), r)
        r = remove('HELLO')(r)
        assert(!(contains('HELLO')(r)), r)
        assert(contains('WORLD!')(r), r)
        r = remove('WORLD!')(r)
        assertEq(r, null)
    },
    // Trees of every size up to a few levels, so each kind of node is asked for a value before, at and after each of its own.
    containsInEveryNode: () => {
        /** @type {(i: number) => string} */
        const name = i => String(100 + i)
        /** @type {StringSet} */
        let all = null
        for (let n = 0; n < 40; n += 1) {
            for (let i = 0; i <= n * 2; i += 1) { assertEq(contains(name(i))(all), i % 2 === 1) }
            all = set(name(n * 2 + 1))(all)
            // a value the set already holds leaves it as it was
            assertEq(toArray(values(set(name(n * 2 + 1))(all))).length, n + 1)
        }
    },
    // A node of no B-tree width is refused, not searched into `undefined`.
    throw: { node: () => { contains('a')(/** @type {any} */ ([])) } },
}
