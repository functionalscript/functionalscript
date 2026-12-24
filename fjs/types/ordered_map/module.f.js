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

import { set } from '../btree/set/module.f.js'
import { remove as btreeRemove } from '../btree/remove/module.f.js'
import { values } from '../btree/module.f.js'
import { cmp } from '../string/module.f.js'
import { fold } from '../list/module.f.js'

/** @type {(a: string) => <T>(b: Entry<T>) => Sign} */
const keyCmp = a => {
    const c = cmp(a)
    return ([b]) => c(b)
}

/**
 * What `node` has for `name`, or `null`. It is `findValue` of
 * {@link keyCmp}, written for a string: it makes no function per lookup, and
 * at each key asks first whether it is `name`, so two keys are ordered once
 * and not twice.
 *
 * @type {<T>(name: string, node: Tree<Entry<T>>) => T | null}
 */
const valueAt = (name, node) => {
    if (node === null) { return null }
    switch (node.length) {
        case 1: {
            const e = node[0]
            return e[0] === name ? e[1] : null
        }
        case 2: {
            const e = node[0]
            if (e[0] === name) { return e[1] }
            const f = node[1]
            return f[0] === name ? f[1] : null
        }
        case 3: {
            const e = node[1]
            if (e[0] === name) { return e[1] }
            return valueAt(name, name < e[0] ? node[0] : node[2])
        }
        case 5: {
            const e = node[1]
            if (e[0] === name) { return e[1] }
            if (name < e[0]) { return valueAt(name, node[0]) }
            const f = node[3]
            if (f[0] === name) { return f[1] }
            return valueAt(name, name < f[0] ? node[2] : node[4])
        }
        default: { throw ['not a B-tree node', node] }
    }
}

/** @type {(name: string) => <T>(map: OrderedMap<T>) => T | null} */
export const at = name => map => valueAt(name, map)

/** @type {<T>(reduce: Reduce<T>) => (entry: Entry<T>) => (map: OrderedMap<T>) => OrderedMap<T>} */
const setReduceEntry = reduce => entry =>
    set(keyCmp(entry[0]))(old => old === null ? entry : [old[0], reduce(old[1])(entry[1])])

/** @type {<T>(reduce: Reduce<T>) => (name: string) => (value: T) => (map: OrderedMap<T>) => OrderedMap<T>} */
export const setReduce =
    reduce => name => value => setReduceEntry(reduce)([name, value])

/** @type {<T>(a: T) => (b: T) => T} */
const replace = () => b => b

/** @type {(name: string) => <T>(value: T) => (map: OrderedMap<T>) => OrderedMap<T>} */
export const setReplace =
    name => value => setReduceEntry(replace)([name, value])

/** @type {<T>(map: OrderedMap<T>) => List<Entry<T>>} */
export const entries = values

/** @type {<T>(entries: List<Entry<T>>) => OrderedMap<T>} */
export const fromEntries =
    fold(setReduceEntry(replace))(null)

/** @type {(name: string) => <T>(map: OrderedMap<T>) => OrderedMap<T>} */
export const remove =
    name => btreeRemove(keyCmp(name))

export const empty = null
