/**
 * Sets of names for the passes of ownership: a set of strings with its
 * size, so that a pass asks whether a name is in a set, adds and removes
 * one in a logarithm of the set's size, and joins two sets by adding the
 * smaller to the larger. A set is a value: every one made stays as it was.
 * A set of a few names is a plain list, which is faster while it is short,
 * and a larger one is a tree.
 *
 * @module
 * @import { Names } from './types.ts'
 */

import { contains, fromValues, remove, set, values } from '../../types/string_set/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'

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
