/**
 * Proofs of the map from small whole numbers.
 *
 * @import { IndexMap } from './types.ts'
 */

import { assertEq } from '../../asserts/module.f.js'
import { generate } from '../array/module.f.js'
import { at, empty, set } from './module.f.js'

export const proof = {
    empty: () => {
        assertEq(at(0, empty), null)
        assertEq(at(1000, empty), null)
    },
    // A map that grows by one index at a time, and one that starts at a large one.
    set: () => {
        /** @type {IndexMap<number>} */
        const all = generate(100, i => i).reduce((m, i) => set(i, i * 2, m), /** @type {IndexMap<number>} */ (empty))
        assertEq(generate(100, i => i).every(i => at(i, all) === i * 2), true)
        assertEq(at(100, all), null)
        assertEq(at(1_000_000, all), null)
        const far = set(5, 'b', set(2 ** 31 - 1, 'a', empty))
        assertEq(at(2 ** 31 - 1, far), 'a')
        assertEq(at(5, far), 'b')
        assertEq(at(6, far), null)
        assertEq(at(2 ** 30, far), null)
    },
    // A write leaves the map it was given as it was; a value may be an array.
    persistent: () => {
        /** @type {IndexMap<readonly number[]>} */
        const one = set(3, [1], empty)
        const two = set(3, [2, 3], one)
        assertEq(at(3, one)?.length, 1)
        assertEq(at(3, two)?.length, 2)
    },
}
