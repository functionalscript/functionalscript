/**
 * Materialize immutable lists with the shared weighted monoid fold.
 *
 * Existing arrays enter the fold whole; cons items enter as singleton arrays.
 * Array length is the weight, so the common fold controls which chunks merge
 * without splitting a large source array into individual items. The lazy
 * chunk list leaves concatenations to the list driver's stack-safe traversal.
 *
 * @module
 *
 * @import { List, NonEmpty, Thunk } from '../types.ts'
 * @import { Monoid } from '../../../common/monoid/types.ts'
 */

import { concat, trampoline } from '../module.f.js'
import { fold } from '../../../common/monoid/module.f.js'

/**
 * Preserve array leaves as individual values of the chunk list, including
 * empty arrays. Child chunks stay behind thunks, so nested concatenations
 * are walked by `next` rather than recursive JavaScript calls.
 *
 * @type {<T>(list: List<T>) => Thunk<readonly T[]>}
 */
const chunks = list => () => {
    const value = trampoline(list)
    if (value === null) { return null }
    if (value instanceof Array) { return [value] }
    const tail = chunks(value.tail)
    return 'head' in value
        ? concat(chunks(value.head))(tail)
        : { first: [value.first], tail }
}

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

/**
 * The first `n` items of a plain chain, `n` at least one, as an array, and
 * the cells after them: two halves, each made the same way, put together,
 * so an item is copied once for each of the `log n` levels.
 *
 * @type {<T>(list: NonEmpty<T>, n: number) => readonly [readonly T[], List<T>]}
 */
const halves = (list, n) => {
    if (n === 1) { return [[list.first], list.tail] }
    const half = n >> 1
    const [left, rest] = halves(list, half)
    const [right, after] = halves(/** @type {typeof list} */ (rest), n - half)
    return [[...left, ...right], after]
}

/**
 * The items of `list` as one array. A sole array chunk comes back itself,
 * including behind thunks or null-only concatenations. No chunks produce a
 * fresh empty array; merging multiple chunks produces a fresh array.
 *
 * @type {<T>(list: List<T>) => readonly T[]}
 */
export const toArray = list => {
    // a plain chain of cons cells, the most common list built in a loop, is
    // read without the general fold's thunks
    const plain = plainLength(list)
    if (plain > 0) { return halves(/** @type {NonEmpty<any>} */ (list), plain)[0] }
    /** @typedef {typeof list extends List<infer T> ? T : never} T */
    /** @type {readonly T[]} */
    const empty = []
    /** @type {Monoid<readonly T[]>} */
    const monoid = {
        identity: empty,
        // collect seeds a lone run with identity; preserve that run's array.
        // Source empty arrays are ordinary chunks, distinct from this seed.
        operation: a => b => a === empty ? b : [...a, ...b],
        weight: chunk => chunk.length,
    }
    return fold(monoid)(chunks(list))
}
