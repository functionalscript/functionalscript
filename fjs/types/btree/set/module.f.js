/**
 * Insertion and update operations for persistent B-tree structures.
 *
 * @module
 *
 * @import { Branch3, Branch5, Split, TNode, Tree } from '../types/types.ts'
 * @import { Compare, KeyCompare } from '../../function/compare/types.ts'
 */

import { identity } from '../../function/module.f.js'
import { sign } from '../find/module.f.js'

/**
 * The parent `x` rebuilt around `a`, which replaces its child `i`: a node of
 * the same height, or a {@link Split} when the child was split.
 *
 * @type {<T>(i: 0 | 2, x: Branch3<T>, a: TNode<T> | Split<T>) => TNode<T>}
 */
const up3 = (i, [left, x, right], a) => {
    if (a instanceof Array) { return i === 0 ? [a, x, right] : [left, x, a] }
    const { left: l, value: v, right: r } = a
    return i === 0 ? [l, v, r, x, right] : [left, x, l, v, r]
}

/** @type {<T>(i: 0 | 2 | 4, x: Branch5<T>, a: TNode<T> | Split<T>) => TNode<T> | Split<T>} */
const up5 = (i, [left, x, middle, y, right], a) => {
    if (a instanceof Array) {
        switch (i) {
            case 0: { return [a, x, middle, y, right] }
            case 2: { return [left, x, a, y, right] }
            default: { return [left, x, middle, y, a] }
        }
    }
    // the child was split, so the parent is split too
    const { left: l, value: v, right: r } = a
    switch (i) {
        case 0: { return { left: [l, v, r], value: x, right: [middle, y, right] } }
        case 2: { return { left: [left, x, l], value: v, right: [r, y, right] } }
        default: { return { left: [left, x, middle], value: y, right: [l, v, r] } }
    }
}

/**
 * Walks down to the place of `key` and rebuilds the branches on the way
 * back. It keeps no path: the calls themselves hold the way back, where `find`
 * builds a list that `remove` folds. A node that was not split comes back as
 * it is, so a level makes one array.
 *
 * @type {<K, T>(
 *  c: KeyCompare<K, T>,
 *  g: (key: K, value: T | null) => T,
 *  key: K,
 *  node: TNode<T>
 * ) => TNode<T> | Split<T>}
 */
const walk = (c, g, key, node) => {
    switch (node.length) {
        case 1: {
            const [x] = node
            const s = sign(c(key, x))
            return s === 0 ? [g(key, x)] : s < 0 ? [g(key, null), x] : [x, g(key, null)]
        }
        case 2: {
            const [x, y] = node
            const s = sign(c(key, x))
            if (s === 0) { return [g(key, x), y] }
            if (s < 0) { return { left: [g(key, null)], value: x, right: [y] } }
            const r = sign(c(key, y))
            return r === 0 ? [x, g(key, y)]
                : r < 0 ? { left: [x], value: g(key, null), right: [y] }
                : { left: [x], value: y, right: [g(key, null)] }
        }
        case 3: {
            const [left, x, right] = node
            const s = sign(c(key, x))
            return s === 0 ? [left, g(key, x), right]
                : s < 0 ? up3(0, node, walk(c, g, key, left))
                : up3(2, node, walk(c, g, key, right))
        }
        case 5: {
            const [left, x, middle, y, right] = node
            const s = sign(c(key, x))
            if (s === 0) { return [left, g(key, x), middle, y, right] }
            if (s < 0) { return up5(0, node, walk(c, g, key, left)) }
            const r = sign(c(key, y))
            return r === 0 ? [left, x, middle, g(key, y), right]
                : r < 0 ? up5(2, node, walk(c, g, key, middle))
                : up5(4, node, walk(c, g, key, right))
        }
        default: { throw ['not a B-tree node', node] }
    }
}

/**
 * `tree` with `g` of `key` and the value that `c` places it at, or `null`
 * where there is none. The key goes beside both, so neither is a function
 * made for this one insertion.
 *
 * @type {<K, T>(c: KeyCompare<K, T>, g: (key: K, value: T | null) => T, key: K, tree: Tree<T>) => TNode<T>}
 */
export const insert = (c, g, key, tree) => {
    if (tree === null) { return [g(key, null)] }
    const root = walk(c, g, key, tree)
    if (root instanceof Array) { return root }
    const { left, value, right } = root
    return [left, value, right]
}

/** {@link insert} of a value that takes the place of the one there. @type {<T>(c: KeyCompare<T, T>, value: T, tree: Tree<T>) => TNode<T>} */
export const put = (c, value, tree) => insert(c, identity, value, tree)

/** @type {<T>(c: Compare<T>) => (f: (value: T|null) => T) => (tree: Tree<T>) => TNode<T>} */
export const set = c => f => tree => insert((_, x) => c(x), (_, old) => f(old), null, tree)
