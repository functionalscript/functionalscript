/**
 * Ordered map operations with deterministic key traversal.
 *
 * @module
 *
 * @import { Sign } from '../function/compare/types.ts'
 * @import { List } from '../list/types.ts'
 * @import { Tree } from '../btree/types/types.ts'
 * @import { Reduce } from '../function/operator/types.ts'
 * @import { Entry, OrderedMap } from './types.ts'
 */

import { insert, put } from '../btree/set/module.f.js'
import { remove as btreeRemove } from '../btree/remove/module.f.js'
import { values } from '../btree/module.f.js'
import { fold } from '../list/module.f.js'

/** @type {(a: string, b: string) => Sign} */
const nameCmp = (a, b) => a === b ? 0 : a < b ? -1 : 1

/** @type {(a: string) => <T>(b: Entry<T>) => Sign} */
const keyCmp = a => ([b]) => nameCmp(a, b)

/** Order by the names of two entries. @type {<T>(a: Entry<T>, b: Entry<T>) => Sign} */
const entryCmp = ([a], [b]) => nameCmp(a, b)

/**
 * What `node` has for `name`, or `null`: {@link at} with both at once.
 * It is `findValue` of {@link keyCmp}, written for a string: it makes no
 * function per lookup, and
 * at each key asks first whether it is `name`, so two keys are ordered once
 * and not twice.
 *
 * @type {<T>(name: string, node: Tree<Entry<T>>) => T | null}
 */
export const lookup = (name, node) => {
    if (node === null) { return null }
    switch (node.length) {
        case 1: {
            const [[k, v]] = node
            return k === name ? v : null
        }
        case 2: {
            const [[k0, v0], [k1, v1]] = node
            return k0 === name ? v0 : k1 === name ? v1 : null
        }
        case 3: {
            const [left, [k, v], right] = node
            return k === name ? v : lookup(name, name < k ? left : right)
        }
        case 5: {
            const [left, [k0, v0], middle, [k1, v1], right] = node
            return k0 === name ? v0
                : name < k0 ? lookup(name, left)
                : k1 === name ? v1
                : lookup(name, name < k1 ? middle : right)
        }
        default: { throw ['not a B-tree node', node] }
    }
}

/** @type {(name: string) => <T>(map: OrderedMap<T>) => T | null} */
export const at = name => map => lookup(name, map)

/** @type {<T>(reduce: Reduce<T>) => (name: string) => (value: T) => (map: OrderedMap<T>) => OrderedMap<T>} */
export const setReduce = reduce => name => value => map =>
    insert(entryCmp, (entry, old) => {
        if (old === null) { return entry }
        const [k, v] = old
        return [k, reduce(v)(value)]
    }, /** @type {const} */ ([name, value]), map)

/** {@link setReplace} with all it takes at once. @type {<T>(name: string, value: T, map: OrderedMap<T>) => OrderedMap<T>} */
export const replace = (name, value, map) => put(entryCmp, /** @type {const} */ ([name, value]), map)

/** @type {(name: string) => <T>(value: T) => (map: OrderedMap<T>) => OrderedMap<T>} */
export const setReplace = name => value => map => replace(name, value, map)

/** @type {<T>(map: OrderedMap<T>) => List<Entry<T>>} */
export const entries = values

/** @type {<T>(entries: List<Entry<T>>) => OrderedMap<T>} */
export const fromEntries = fold(entry => map => put(entryCmp, entry, map))(null)

/** @type {(name: string) => <T>(map: OrderedMap<T>) => OrderedMap<T>} */
export const remove =
    name => btreeRemove(keyCmp(name))

export const empty = null
