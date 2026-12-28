/**
 * Proofs of the map of names that finds the last ones bound first.
 *
 * @import { RecentMap } from './types.ts'
 */

import { assertEq } from '../../asserts/module.f.js'
import { generate } from '../array/generate/module.f.js'
import { bind, find, most } from './module.f.js'

/** The names `n0` on, `count` of them, each bound to its number. @type {(count: number) => RecentMap<number>} */
const bound = count => generate(count, k => k).reduce((/** @type {RecentMap<number>} */ map, k) => bind(`n${k}`, k, map), null)

export const proof = /** @type {const} */ ({
    none: () => { assertEq(find('n0', null), null) },
    // every name is found, in the list or past it, and no other
    all: () => {
        for (const count of [1, most - 1, most, most + 1, 2 * most, 2 * most + 1, 5 * most + 3]) {
            const map = bound(count)
            for (let k = 0; k < count; k += 1) { assertEq(find(`n${k}`, map), k) }
            assertEq(find(`n${count}`, map), null)
        }
    },
    // the last binding of a name is the one that is read, wherever each of them is
    shadowed: () => {
        for (const count of [1, most - 1, most, 3 * most]) {
            const map = bind('n0', -1, bound(count))
            assertEq(find('n0', map), -1)
            const deep = generate(count, k => k).reduce((/** @type {RecentMap<number>} */ m, k) => bind(`m${k}`, k, m), map)
            assertEq(find('n0', deep), -1)
        }
    },
    // the names of one map are not another's that started as the same
    apart: () => {
        const base = bound(most)
        const a = bind('a', 1, base)
        const b = bind('b', 2, base)
        assertEq(find('b', a), null)
        assertEq(find('a', b), null)
        assertEq(find('n0', a), 0)
        assertEq(find('n0', b), 0)
    },
})
