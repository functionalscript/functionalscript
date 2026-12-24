/**
 * Sets of names for the passes of ownership: a set of strings with its
 * size, so that a pass asks whether a name is in a set, adds and removes
 * one in a logarithm of the set's size, and joins two sets by adding the
 * smaller to the larger. A set is a value: every one made stays as it was.
 * A set of a few names is a plain list, which is faster while it is short,
 * and a larger one is a tree.
 *
 * A row is such a set that keeps its names in the order in which they came,
 * and notes each name put in it or taken from it, so that what changed
 * since an earlier row is found without a walk of either.
 *
 * Counts say how many times each name is counted, so that the counts of a
 * part are taken from those of a whole as they are added to those of the
 * rest: either way costs the part, and a caller takes the smaller one.
 *
 * @module
 * @import { List } from '../../types/list/types.ts'
 * @import { Sign } from '../../types/function/compare/types.ts'
 * @import { TNode } from '../../types/btree/types/types.ts'
 * @import { Counts, Names, Row, Slot } from './types.ts'
 */

import { contains, fromValues, remove, set, values } from '../../types/string_set/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { concat } from '../../types/list/module.f.js'
import { values as slots } from '../../types/btree/module.f.js'
import { remove as removeSlot } from '../../types/btree/remove/module.f.js'
import { set as setSlot } from '../../types/btree/set/module.f.js'
import { cmp } from '../../types/function/compare/module.f.js'
import { at, entries, remove as removePlace, setReplace } from '../../types/ordered_map/module.f.js'
import { assert } from '../../asserts/module.f.js'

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

/**
 * The names of either set: the smaller one's are added to the larger. Two
 * sets of a few names give `a`'s, then those of `b` that `a` has not, where
 * that is a few too.
 *
 * @type {(a: Names, b: Names) => Names}
 */
export const either = (a, b) => {
    if (a.size === 0) { return b }
    if (b.size === 0) { return a }
    if (a.few !== null && b.few !== null) {
        const { few: mine } = a
        const more = b.few.filter(x => !mine.includes(x))
        if (more.length === 0) { return a }
        if (mine.length + more.length <= few) { return { few: [...mine, ...more], set: null, size: mine.length + more.length } }
    }
    return a.size < b.size ? list(a).reduce(add, b) : list(b).reduce(add, a)
}

// rows

/** The row of no name. @type {Row} */
export const noRow = { few: [], seqs: [], places: null, order: null, size: 0, next: 0, log: null, steps: 0 }

/** Where the slot of a place is, from a slot. @type {(place: number) => (slot: Slot) => Sign} */
const byPlace = place => ([other]) => cmp(place)(other)

/** Whether a row holds a name. @type {(row: Row, x: string) => boolean} */
export const holding = (row, x) => {
    if (row.few !== null) { return row.few.includes(x) }
    const place = at(x)(row.places)
    return place !== null && place !== undefined
}

/** A row with one name more, after the others; a name that it holds stays where it is. @type {(row: Row, x: string) => Row} */
export const put = (row, x) => {
    if (holding(row, x)) { return row }
    const size = row.size + 1
    const next = row.next + 1
    /** @type {Row['log']} */
    const log = [x, row.log]
    const steps = row.steps + 1
    if (row.few !== null && size <= few) { return { ...row, few: [...row.few, x], seqs: [...row.seqs, row.next], size, next, log, steps } }
    // past a few names, each goes to the trees with the place that it came at
    const { seqs } = row
    const places = row.few === null ? row.places : row.few.reduce((m, y, k) => setReplace(y)(seqs[Number(k)])(m), row.places)
    const order = row.few === null ? row.order : row.few.reduce(
        /** @type {(t: Row['order'], y: string, k: number) => Row['order']} */
        (t, y, k) => setSlot(byPlace(seqs[Number(k)]))(() => /** @type {const} */ ([seqs[Number(k)], y]))(t),
        row.order)
    /** @type {Slot} */
    const slot = [row.next, x]
    return { few: null, seqs: [], places: setReplace(x)(row.next)(places), order: setSlot(byPlace(row.next))(() => slot)(order), size, next, log, steps }
}

/** A row without a name. @type {(row: Row, x: string) => Row} */
export const take = (row, x) => {
    if (row.few !== null) {
        const k = row.few.indexOf(x)
        return k < 0 ? row : { ...row, few: row.few.filter((_, j) => j !== k), seqs: row.seqs.filter((_, j) => j !== k), size: row.size - 1, log: [x, row.log], steps: row.steps + 1 }
    }
    const place = at(x)(row.places)
    return place === null || place === undefined ? row
        : { ...row, places: removePlace(x)(row.places), order: removeSlot(byPlace(place))(row.order), size: row.size - 1, log: [x, row.log], steps: row.steps + 1 }
}

/** The names of a row, in the order in which they came. @type {(row: Row) => readonly string[]} */
export const inOrder = row => row.few !== null ? row.few : toArray(slots(row.order)).map(([, x]) => x)

/** The row of some names, in their order. @type {(xs: readonly string[]) => Row} */
export const rowOf = xs => xs.reduce(put, noRow)

/** The names of a set that a row holds, in the row's order. @type {(row: Row, names: Names) => readonly string[]} */
export const among = (row, names) => {
    if (row.few !== null) { return row.few.filter(x => has(names, x)) }
    /** @type {readonly Slot[]} */
    const found = list(names).flatMap(x => {
        const place = at(x)(row.places)
        return place === null || place === undefined ? [] : [/** @type {const} */ ([place, x])]
    })
    return found.toSorted(([a], [b]) => a - b).map(([, x]) => x)
}

/**
 * The names put in a row or taken from it since it was the row `from`,
 * which it was made from, the last one first. A name is there once for
 * each time.
 *
 * @type {(row: Row, from: Row) => readonly string[]}
 */
export const changedSince = (row, from) => {
    /** @type {List<string>} */
    let names = null
    let { log } = row
    while (log !== null && log !== from.log) {
        names = concat(names)([log[0]])
        log = log[1]
    }
    return toArray(names)
}

/**
 * The names put in either of two rows or taken from it since the two
 * parted, where both were made from one row: every name that one may hold
 * and the other not. `null` where they are more than `most`, which a
 * caller that can walk the rows instead then does.
 *
 * @type {(a: Row, b: Row, most: number) => Names | null}
 */
export const changedBetween = (a, b, most) => {
    let names = none
    let seen = 0
    let { log: la, steps: sa } = a
    let { log: lb, steps: sb } = b
    while (la !== lb) {
        if (seen >= most) { return null }
        seen = seen + 1
        // the log with more steps is the one further from where they parted
        if (sa >= sb && la !== null) {
            names = add(names, la[0])
            la = la[1]
            sa = sa - 1
        } else if (lb !== null) {
            names = add(names, lb[0])
            lb = lb[1]
            sb = sb - 1
        }
    }
    return names
}

/** The slot of the last place in a tree of slots. @type {(node: TNode<Slot>) => Slot} */
const newest = node => {
    switch (node.length) {
        case 1: { return node[0] }
        case 2: { return node[1] }
        case 3: { return newest(node[2]) }
        default: { return newest(node[4]) }
    }
}

/**
 * The names of a row that `from`, which it was made from, does not hold,
 * in the row's order: they came since, so only the names that came since
 * are looked at.
 *
 * @type {(row: Row, from: Row) => readonly string[]}
 */
export const newSince = (row, from) => {
    if (row.few !== null) { return row.few.filter(x => !holding(from, x)) }
    /** @type {List<string>} */
    let names = null
    let { order } = row
    while (order !== null) {
        const [place, x] = newest(order)
        if (place < from.next) { break }
        if (!holding(from, x)) { names = concat([x])(names) }
        order = removeSlot(byPlace(place))(order)
    }
    return toArray(names)
}

// counts

/** The counts of no name. @type {Counts} */
export const noCounts = { few: [], nums: [], table: null, size: 0 }

/** The counts of one name, counted once. @type {(x: string) => Counts} */
export const once = x => ({ few: [x], nums: [1], table: null, size: 1 })

/** How many times a name is counted, 0 for one that is not there. @type {(counts: Counts, x: string) => number} */
export const countOf = (counts, x) => {
    if (counts.few === null) { return at(x)(counts.table) ?? 0 }
    const k = counts.few.indexOf(x)
    return k < 0 ? 0 : counts.nums[Number(k)]
}

/**
 * Counts with a name counted `by` times more, or fewer where `by` is less
 * than 0, which is no more than it is counted: a name that comes to 0 is
 * there no more.
 *
 * @type {(counts: Counts, x: string, by: number) => Counts}
 */
export const more = (counts, x, by) => {
    if (by === 0) { return counts }
    if (counts.few === null) {
        const old = at(x)(counts.table) ?? 0
        const now = old + by
        assert(now >= 0)
        return now === 0 ? { ...counts, table: removePlace(x)(counts.table), size: counts.size - 1 }
            : { ...counts, table: setReplace(x)(now)(counts.table), size: old === 0 ? counts.size + 1 : counts.size }
    }
    const { nums } = counts
    const k = counts.few.indexOf(x)
    const now = (k < 0 ? 0 : nums[Number(k)]) + by
    assert(now >= 0)
    if (k < 0) {
        if (counts.size < few) { return { few: [...counts.few, x], nums: [...nums, now], table: null, size: counts.size + 1 } }
        // past a few names, each goes to the map with its number
        return { few: null, nums: [], table: setReplace(x)(now)(counts.few.reduce((m, y, j) => setReplace(y)(nums[Number(j)])(m), counts.table)), size: counts.size + 1 }
    }
    return now === 0 ? { few: counts.few.filter((_, j) => j !== k), nums: nums.filter((_, j) => j !== k), table: null, size: counts.size - 1 }
        : { ...counts, nums: nums.map((v, j) => j === k ? now : v) }
}

/** The names that are counted, each with its number, in no order that a reader may lean on. @type {(counts: Counts) => readonly (readonly [string, number])[]} */
export const numbers = counts => {
    if (counts.few === null) { return toArray(entries(counts.table)) }
    const { nums } = counts
    return counts.few.map((x, k) => [x, nums[Number(k)]])
}

/** The names that are counted. @type {(counts: Counts) => readonly string[]} */
export const namesIn = counts => counts.few !== null ? counts.few : numbers(counts).map(([x]) => x)

/** Counts with those of `part` added: each of its names is looked at once. @type {(counts: Counts, part: Counts) => Counts} */
const added = (counts, part) => numbers(part).reduce((r, [x, k]) => more(r, x, k), counts)

/** The counts of two together: those of the one of fewer names are added to the other's. @type {(a: Counts, b: Counts) => Counts} */
export const plus = (a, b) => a.size === 0 ? b : b.size === 0 ? a : a.size < b.size ? added(b, a) : added(a, b)

/** Counts without those of a part of them: each of the part's names is looked at once. @type {(counts: Counts, part: Counts) => Counts} */
export const minus = (counts, part) => numbers(part).reduce((r, [x, k]) => more(r, x, -k), counts)

/** Counts without a name, however many times it is counted. @type {(counts: Counts, x: string) => Counts} */
export const less = (counts, x) => {
    if (counts.few !== null) { return more(counts, x, -countOf(counts, x)) }
    return at(x)(counts.table) === null ? counts : { ...counts, table: removePlace(x)(counts.table), size: counts.size - 1 }
}
