/**
 * A persistent map of names for a walk of nested scopes, as a compiler's pass
 * over a term is: most names are read soon after they are bound, so the last
 * {@link most} names bound are a list, which a lookup walks first, and only
 * the ones before them are in an ordered map. A scope of a few names makes
 * one object for each, and no tree; a lookup of any name takes at most
 * {@link most} steps more than one of the ordered map.
 *
 * @module
 *
 * @import { OrderedMap } from '../ordered_map/types.ts'
 * @import { RecentMap } from './types.ts'
 */

import { empty, lookup, replace } from '../ordered_map/module.f.js'

/** The most names that the list holds. @type {number} */
export const most = 16

/** `rest` with the names of a list, the last of them put last. @type {<T>(list: RecentMap<T>, rest: OrderedMap<T>) => OrderedMap<T>} */
const settled = (list, rest) => list === null ? rest : replace(list.key, list.value, settled(list.older, rest))

/** `map` with `value` for `key`, in place of any that it has. @type {<T>(key: string, value: T, map: RecentMap<T>) => RecentMap<T>} */
export const bind = (key, value, map) =>
    map === null ? { key, value, older: null, count: 1, rest: empty }
    : map.count < most ? { key, value, older: map, count: map.count + 1, rest: map.rest }
    : { key, value, older: null, count: 1, rest: settled(map, map.rest) }

/** What `map` has for `key`, or `null`. @type {<T>(key: string, map: RecentMap<T>) => T | null} */
export const find = (key, map) => {
    if (map === null) { return null }
    let node = map
    while (true) {
        if (node.key === key) { return node.value }
        const { older } = node
        if (older === null) { return lookup(key, node.rest) }
        node = older
    }
}
