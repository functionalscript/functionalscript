/**
 * Persistent maps with SameValueZero keys and first-insertion order.
 * Reference keys use RefMap; numbers use a B-tree that compares them, and the
 * other primitive keys the existing string-keyed ordered map. The indexes
 * name slots in an insertion-ordered B-tree.
 * Undefined values are stored inside slots, independently of absence.
 *
 * @module
 * @import { Tree } from '../btree/types/types.ts'
 * @import { Sign } from '../function/compare/types.ts'
 * @import { RefMapKey } from '../ref_map/types.ts'
 * @import { MapEntry, PersistentMap } from './types.ts'
 */

import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { remove as removeSlot } from '../btree/remove/module.f.js'
import { insert } from '../btree/set/module.f.js'
import { values as slots } from '../btree/module.f.js'
import { toArray } from '../list/alt/module.f.js'
import { empty as noPrimitives, lookup, remove, setReplace } from '../ordered_map/module.f.js'
import { empty as noReferences } from '../ref_map/module.f.js'

/** The map with no entries. @type {PersistentMap<never, never>} */
export const empty = { references: noReferences, numbers: null, primitives: noPrimitives, ordered: null, count: 0, next: 0 }

/**
 * Primitive types occupy separate namespaces. String conversion merges all
 * NaNs, exactly as SameValueZero does; no other number comes here.
 * @type {(key: unknown) => string}
 */
const primitiveKey = key => `${key === null ? 'null' : typeof key}:${String(key)}`

/**
 * Order by the number an entry starts with: a slot by its id, and an entry
 * of the numbers' index by its key. The two zeros are one number here.
 *
 * @type {(id: number) => (entry: readonly [number, ...any]) => Sign}
 */
const byNumber = id => ([other]) => id < other ? -1 : id > other ? 1 : 0

/**
 * The entry of `node` that starts with the number `id`, or `null`: what
 * `findValue` of {@link byNumber} answers, with no function for a lookup.
 *
 * @type {<E extends readonly [number, ...any]>(id: number, node: Tree<E>) => E | null}
 */
const entryAt = (id, node) => {
    if (node === null) { return null }
    switch (node.length) {
        case 1: {
            const [x] = node
            const [k] = x
            return k === id ? x : null
        }
        case 2: {
            const [x, y] = node
            const [k] = x
            const [l] = y
            return k === id ? x : l === id ? y : null
        }
        case 3: {
            const [left, x, right] = node
            const [k] = x
            return k === id ? x : entryAt(id, id < k ? left : right)
        }
        case 5: {
            const [left, x, middle, y, right] = node
            const [k] = x
            const [l] = y
            return k === id ? x
                : id < k ? entryAt(id, left)
                : l === id ? y
                : entryAt(id, id < l ? middle : right)
        }
        default: { throw ['not a B-tree node', node] }
    }
}

/** Whether a key is in the reference index. @type {(key: unknown) => key is RefMapKey} */
const isReference = key => key !== null && (typeof key === 'object' || typeof key === 'function')

/** A key of the numbers' index: every number an order places, or null. @type {(key: unknown) => number | null} */
const numberOf = key => typeof key === 'number' && !Number.isNaN(key) ? key : null

/**
 * The id of the slot of a key, or null for an absent key. Only this module
 * writes the reference index, whose non-null values are insertion ids.
 *
 * @type {<K, V>(map: PersistentMap<K, V>, key: K) => number | null}
 */
const idOf = (map, key) => {
    if (isReference(key)) {
        const id = map.references(key)[0]
        if (id === undefined || id === null) { return null }
        assert(typeof id === 'number')
        return id
    }
    const number = numberOf(key)
    if (number !== null) {
        const found = entryAt(number, map.numbers)
        return found === null ? null : found[1]
    }
    return lookup(primitiveKey(key), map.primitives)
}

/** @type {<K, V>(map: PersistentMap<K, V>, key: K) => V | undefined} */
export const mapGet = (map, key) => {
    const id = idOf(map, key)
    if (id === null) { return undefined }
    return assertNotNullish(entryAt(id, map.ordered))[2]
}

/** Whether the key is present, including where its value is undefined. @type {<K, V>(map: PersistentMap<K, V>, key: K) => boolean} */
export const mapHas = (map, key) => idOf(map, key) !== null

/**
 * A map stores either zero as positive zero. This preserves K: TypeScript
 * gives -0 and +0 the same literal type, but cannot prove that for generic K.
 * @template K
 * @param {K} key
 * @returns {K}
 */
const canonicalKey = key => key === 0 ? /** @type {K} */ (0) : key

/**
 * Replace a value without moving its key; a new key is appended.
 * @template K, V
 * @param {PersistentMap<K, V>} map
 * @param {K} key
 * @param {V} value
 * @returns {PersistentMap<K, V>}
 */
export const mapSet = (map, key, value) => {
    const old = idOf(map, key)
    const id = old ?? map.next
    /** @type {(slot: readonly [number, K, V] | null) => readonly [number, K, V]} */
    const slot = slot => [id, slot === null ? canonicalKey(key) : slot[1], value]
    /** @type {(slot: readonly [number, K, V]) => Sign} */
    const compare = byNumber(id)
    const ordered = insert(compare, slot, map.ordered)
    if (old !== null) { return { ...map, ordered } }
    /** @type {PersistentMap<K, V>} */
    const added = { ...map, ordered, count: map.count + 1, next: id + 1 }
    if (isReference(key)) { return { ...added, references: map.references(key, id)[1] } }
    const number = numberOf(key)
    if (number !== null) {
        /** @type {(entry: readonly [number, number]) => Sign} */
        const compareKey = byNumber(number)
        return { ...added, numbers: insert(compareKey, () => [number, id], map.numbers) }
    }
    return { ...added, primitives: setReplace(primitiveKey(key))(id)(map.primitives) }
}

/**
 * Remove a key; reinserting it later appends it to the order.
 * @template K, V
 * @param {PersistentMap<K, V>} map
 * @param {K} key
 * @returns {PersistentMap<K, V>}
 */
export const mapDelete = (map, key) => {
    const old = idOf(map, key)
    if (old === null) { return map }
    /** @type {(slot: readonly [number, K, V]) => Sign} */
    const compare = byNumber(old)
    /** @type {PersistentMap<K, V>} */
    const next = { ...map, ordered: removeSlot(compare)(map.ordered), count: map.count - 1 }
    if (isReference(key)) { return { ...next, references: map.references(key, null)[1] } }
    const number = numberOf(key)
    if (number !== null) {
        /** @type {(entry: readonly [number, number]) => Sign} */
        const compareKey = byNumber(number)
        return { ...next, numbers: removeSlot(compareKey)(map.numbers) }
    }
    return { ...next, primitives: remove(primitiveKey(key))(map.primitives) }
}

/** The entries, in first-insertion order. @type {<K, V>(map: PersistentMap<K, V>) => readonly MapEntry<K, V>[]} */
export const mapEntries = map => toArray(slots(map.ordered)).map(([, key, value]) => [key, value])

/**
 * Build a map in entry order. A repeated key replaces its value without
 * moving its first position, as `new Map(entries)` does.
 * @template K, V
 * @param {readonly MapEntry<K, V>[]} entries
 * @returns {PersistentMap<K, V>}
 */
export const fromEntries = entries => {
    /** @type {PersistentMap<K, V>} */
    let map = empty
    for (const [key, value] of entries) { map = mapSet(map, key, value) }
    return map
}

/** How many keys the map holds. @type {<K, V>(map: PersistentMap<K, V>) => number} */
export const size = map => map.count
