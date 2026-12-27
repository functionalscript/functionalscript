/**
 * A persistent map from small whole numbers, such as the numbers that a
 * module gives to the names it works with. It compares no keys: two bits of
 * the index choose the child at each level, so a read or a write takes
 * `O(log n)` steps for the largest index `n`, and a write copies one branch
 * of four at each.
 *
 * The operations take their arguments at once: they are the inner step of
 * loops, where a function made for each call would cost as much as the read.
 *
 * @module
 *
 * @import { IndexBranch, IndexMap, IndexNode } from './types.ts'
 */

/** The map that holds nothing. @type {IndexMap<never>} */
export const empty = { bits: 0, root: null }

/** What `map` holds for `i`, or `null`. @type {<T>(i: number, map: IndexMap<T>) => T | null} */
export const at = (i, map) => {
    /** @typedef {typeof map extends IndexMap<infer T> ? T : never} T */
    let shift = map.bits
    if (i >> shift > 3) { return null }
    let node = map.root
    while (node !== null && shift >= 0) {
        node = /** @type {IndexBranch<T>} */ (node)[Number(i >> shift & 3)]
        shift = shift - 2
    }
    return /** @type {T | null} */ (node)
}

/** `node`, whose children `shift` chooses, with `value` for `i`. @type {<T>(node: IndexNode<T>, shift: number, i: number, value: T) => IndexNode<T>} */
const setIn = (node, shift, i, value) => {
    if (shift < 0) { return value }
    const [a, b, c, d] = node === null ? /** @type {const} */ ([null, null, null, null]) : /** @type {IndexBranch<typeof value>} */ (node)
    switch (i >> shift & 3) {
        case 0: { return [setIn(a, shift - 2, i, value), b, c, d] }
        case 1: { return [a, setIn(b, shift - 2, i, value), c, d] }
        case 2: { return [a, b, setIn(c, shift - 2, i, value), d] }
        default: { return [a, b, c, setIn(d, shift - 2, i, value)] }
    }
}

/** `map` with `value` for `i`. @type {<T>(i: number, value: T, map: IndexMap<T>) => IndexMap<T>} */
export const set = (i, value, map) => {
    let { bits, root } = map
    while (i >> bits > 3) {
        root = root === null ? null : [root, null, null, null]
        bits = bits + 2
    }
    return { bits, root: setIn(root, bits, i, value) }
}
