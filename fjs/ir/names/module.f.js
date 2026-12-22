/**
 * Sets of names for the passes of ownership: a set of strings with its
 * size, so that a pass asks whether a name is in a set, adds and removes
 * one in a logarithm of the set's size, and joins two sets by adding the
 * smaller to the larger. A set is a value: every one made stays as it was.
 * A set of a few names is a plain list, which is faster while it is short,
 * and a larger one is a tree.
 *
 * A row is such a set that keeps its names in the order in which they came,
 * and notes each name taken from it, so that what was taken since an
 * earlier row is found without a walk of either.
 *
 * @module
 * @import { List } from '../../types/list/types.ts'
 * @import { Names, Row } from './types.ts'
 */

import { contains, fromValues, remove, set, values } from '../../types/string_set/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { concat } from '../../types/list/module.f.js'
import { empty as noMap, fromEntries, mapDelete, mapEntries, mapGet, mapHas, mapSet } from '../../types/map/module.f.js'

/** How many names a set holds as a plain list, where a search of the list is faster than of a tree. @type {number} */
const few = 16

/** The set of no name. @type {Names} */
export const none = { few: [], set: null, size: 0 }

/** Whether a set holds a name. @type {(names: Names, x: string) => boolean} */
export const has = (names, x) => names.few !== null ? names.few.includes(x) : contains(x)(names.set)

/** A set with one name more. @type {(names: Names, x: string) => Names} */
export const add = (names, x) => {
    if (has(names, x)) { return names }
    const size = names.size + 1
    if (names.few === null) { return { few: null, set: set(x)(names.set), size } }
    if (size <= few) { return { few: [...names.few, x], set: null, size } }
    return { few: null, set: set(x)(fromValues(names.few)), size }
}

/** A set without a name. @type {(names: Names, x: string) => Names} */
export const without = (names, x) => !has(names, x) ? names
    : names.few !== null ? { few: names.few.filter(y => y !== x), set: null, size: names.size - 1 }
    : { few: null, set: remove(x)(names.set), size: names.size - 1 }

/** The names of a set, in no order that a reader may lean on. @type {(names: Names) => readonly string[]} */
export const list = names => names.few !== null ? names.few : toArray(values(names.set))

/** The set of some names. @type {(xs: readonly string[]) => Names} */
export const of = xs => xs.reduce(add, none)

/** The names of either set: the smaller one's are added to the larger. @type {(a: Names, b: Names) => Names} */
export const either = (a, b) => a.size === 0 ? b : b.size === 0 ? a : a.size < b.size ? list(a).reduce(add, b) : list(b).reduce(add, a)

// rows

/** The row of no name. @type {Row} */
export const noRow = { few: [], places: noMap, size: 0, next: 0, gone: null }

/** Whether a row holds a name. @type {(row: Row, x: string) => boolean} */
export const holding = (row, x) => row.few !== null ? row.few.includes(x) : mapHas(row.places, x)

/** A row with one name more, after the others; a name that it holds stays where it is. @type {(row: Row, x: string) => Row} */
export const put = (row, x) => {
    if (holding(row, x)) { return row }
    const size = row.size + 1
    if (row.few !== null && size <= few) { return { ...row, few: [...row.few, x], size } }
    /** @type {readonly (readonly [string, number])[]} */
    const entries = row.few !== null ? row.few.map((y, k) => [y, k]) : []
    const map = row.few !== null ? fromEntries(entries) : row.places
    const next = row.few !== null ? row.few.length : row.next
    return { few: null, places: mapSet(map, x, next), size, next: next + 1, gone: row.gone }
}

/** A row without a name, which it notes as taken. @type {(row: Row, x: string) => Row} */
export const take = (row, x) => !holding(row, x) ? row
    : row.few !== null ? { ...row, few: row.few.filter(y => y !== x), size: row.size - 1, gone: [x, row.gone] }
    : { ...row, places: mapDelete(row.places, x), size: row.size - 1, gone: [x, row.gone] }

/** The names of a row, in the order in which they came. @type {(row: Row) => readonly string[]} */
export const inOrder = row => row.few !== null ? row.few : mapEntries(row.places).map(([x]) => x)

/** The row of some names, in their order. @type {(xs: readonly string[]) => Row} */
export const rowOf = xs => xs.reduce(put, noRow)

/** The names of a set that a row holds, in the row's order. @type {(row: Row, names: Names) => readonly string[]} */
export const among = (row, names) => {
    if (row.few !== null) { return row.few.filter(x => has(names, x)) }
    /** @type {readonly (readonly [number, string])[]} */
    const found = list(names).flatMap(x => {
        const k = mapGet(row.places, x)
        return k === undefined ? [] : [/** @type {const} */ ([k, x])]
    })
    return found.toSorted(([a], [b]) => a - b).map(([, x]) => x)
}

/**
 * The names taken from a row since it was the row `from`, which it was made
 * from, the last taken first. A name put and taken since is among them.
 *
 * @type {(row: Row, from: Row) => readonly string[]}
 */
export const takenSince = (row, from) => {
    /** @type {List<string>} */
    let names = null
    let gone = row.gone
    while (gone !== null && gone !== from.gone) {
        names = concat(names)([gone[0]])
        gone = gone[1]
    }
    return toArray(names)
}
