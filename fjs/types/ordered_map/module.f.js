/**
 * Ordered map operations with deterministic key traversal.
 *
 * @module
 *
 * @import { Sign } from '../function/compare/types.ts'
 * @import { List } from '../list/types.ts'
 * @import { Reduce } from '../function/operator/types.ts'
 * @import { Entry, OrderedMap } from './types.ts'
 */

import { findValue } from '../btree/find/module.f.js'
import { set } from '../btree/set/module.f.js'
import { remove as btreeRemove } from '../btree/remove/module.f.js'
import { values } from '../btree/module.f.js'
import { cmp } from '../string/module.f.js'
import { fold } from '../list/module.f.js'
import { map as nullableMap } from '../nullable/module.f.js'

/** @type {(a: string) => <T>(b: Entry<T>) => Sign} */
const keyCmp = a => {
    const c = cmp(a)
    return ([b]) => c(b)
}

/**
 * Projects a found entry to its value, passing a miss through as `null`.
 *
 * @type {<T>(entry: Entry<T> | null) => T | null}
 */
const entryValue = nullableMap(([, v]) => v)

/** @type {(name: string) => <T>(map: OrderedMap<T>) => T | null} */
export const at = name => map => entryValue(findValue(keyCmp(name))(map))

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
