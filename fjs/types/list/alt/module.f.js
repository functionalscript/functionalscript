/**
 * Materialize immutable lists: the chunks a list is made of are gathered
 * first and joined once.
 *
 * Existing arrays are chunks of their own; cons items are singleton arrays.
 * What follows the head of a concatenation waits in a list, so nested
 * concatenations take no JavaScript calls.
 *
 * @module
 *
 * @import { List, NonEmpty } from '../types.ts'
 */

import { trampoline } from '../module.f.js'

/**
 * How many cells `list` has when it is a plain chain of cons cells, or `-1`
 * when it is anything else somewhere: an array, a thunk or a concatenation.
 *
 * @type {<T>(list: List<T>) => number}
 */
const plainLength = list => {
    let count = 0
    let rest = list
    while (rest !== null) {
        if (typeof rest === 'function' || rest instanceof Array || 'head' in rest) { return -1 }
        count += 1
        rest = rest.tail
    }
    return count
}

/** The first `n` items of a plain chain, one to three. @type {<T>(list: NonEmpty<T>, n: number) => readonly T[]} */
const few = ({ first, tail }, n) => {
    if (n === 1) { return [first] }
    const { first: second, tail: rest } = /** @type {NonEmpty<any>} */ (tail)
    if (n === 2) { return [first, second] }
    const { first: third } = /** @type {NonEmpty<any>} */ (rest)
    return [first, second, third]
}

/** The chain after its first `n` items. @type {<T>(list: List<T>, n: number) => List<T>} */
const after = (list, n) => n === 0 ? list : after(/** @type {NonEmpty<any>} */ (list).tail, n - 1)

/**
 * The first `n` items of a plain chain, `n` at least one, as an array, and
 * the cells after them: two halves, each made the same way, put together,
 * so an item is copied once for each of the `log n` levels. Up to three
 * items are one array at once.
 *
 * @type {<T>(list: NonEmpty<T>, n: number) => readonly [readonly T[], List<T>]}
 */
const halves = (list, n) => {
    if (n <= 3) { return [few(list, n), after(list, n)] }
    const half = n >> 1
    const [left, rest] = halves(list, half)
    const [right, last] = halves(/** @type {typeof list} */ (rest), n - half)
    return [[...left, ...right], last]
}

/** The `n` items of a plain chain, `n` at least one. @type {<T>(list: NonEmpty<T>, n: number) => readonly T[]} */
const items = (list, n) => n <= 3 ? few(list, n) : halves(list, n)[0]

/**
 * The items of `list` as one array. A sole array chunk comes back itself,
 * including behind thunks or null-only concatenations. No chunks produce a
 * fresh empty array; merging multiple chunks produces a fresh array.
 *
 * @type {<T>(list: List<T>) => readonly T[]}
 */
export const toArray = list => {
    // a plain chain of cons cells, the most common list built in a loop, is
    // read without its chunks
    const plain = plainLength(list)
    if (plain > 0) { return items(/** @type {NonEmpty<any>} */ (list), plain) }
    /** @typedef {typeof list extends List<infer T> ? T : never} T */
    /** The chunks, the last first. @type {List<readonly T[]>} */
    let found = null
    let count = 0
    let rest = list
    /** What follows `rest`, the nearest first. @type {List<List<T>>} */
    let pending = null
    while (true) {
        const value = trampoline(rest)
        if (value === null) {
            if (pending === null) { break }
            const n = /** @type {NonEmpty<List<T>>} */ (pending)
            rest = n.first
            pending = n.tail
            continue
        }
        if (value instanceof Array) {
            found = { first: value, tail: found }
            count += 1
            rest = null
            continue
        }
        if ('head' in value) {
            pending = { first: value.tail, tail: pending }
            rest = value.head
            continue
        }
        found = { first: [value.first], tail: found }
        count += 1
        rest = value.tail
    }
    if (found === null) { return [] }
    return count === 1 ? found.first : items(found, count).toReversed().flat()
}
