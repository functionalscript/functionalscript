/**
 * A function group needs paths in both directions within its declaration interval.
 * @import { List } from '../../types/list/types.ts'
 */

import { assertEq } from '../../asserts/module.f.js'
import { isFunctionGroup } from './module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'

export const proof = {
    mutual: () => {
        const ab = { from: 1, to: 2 }
        const bc = { from: 2, to: 3 }
        const ca = { from: 3, to: 1 }
        assertEq(isFunctionGroup(1, 3, [ab, bc, ca]), true)
        assertEq(isFunctionGroup(1, 3, [ab, bc]), false)
        assertEq(isFunctionGroup(1, 3, [ca]), false)
        assertEq(isFunctionGroup(1, 2, [ab, bc, ca]), false)
        assertEq(isFunctionGroup(2, 3, [ab, bc, ca]), false)
    },
    /** A long cycle is walked once, not once per member: the old walk took
     * seconds here. */
    longCycle: () => {
        /** @type {number} */
        const n = 10_000
        /** @type {List<{ readonly from: number, readonly to: number }>} */
        let cycle = null
        for (let i = n - 1; i >= 0; i -= 1) { cycle = { first: { from: i, to: (i + 1) % n }, tail: cycle } }
        const edges = toArray(cycle)
        assertEq(isFunctionGroup(0, n - 1, edges), true)
        assertEq(isFunctionGroup(0, n - 1, edges.slice(1)), false)
    },
}
