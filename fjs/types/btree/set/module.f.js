/**
 * Insertion and update operations for persistent B-tree structures.
 *
 * @module
 *
 * @import { Branch3, Branch5, Split, TNode, Tree } from '../types/types.ts'
 * @import { Compare } from '../../function/compare/types.ts'
 */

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
 * Walks down to the place of the value and rebuilds the branches on the way
 * back. It keeps no path: the calls themselves hold the way back, where `find`
 * builds a list that `remove` folds. A node that was not split comes back as
 * it is, so a level makes one array.
 *
 * @type {<T>(
 *  c: Compare<T>,
 *  g: (value: T | null) => T,
 *  node: TNode<T>
 * ) => TNode<T> | Split<T>}
 */
const walk = (c, g, node) => {
    switch (node.length) {
        case 1: {
            const [x] = node
            const s = sign(c(x))
            return s === 0 ? [g(x)] : s < 0 ? [g(null), x] : [x, g(null)]
        }
        case 2: {
            const [x, y] = node
            const s = sign(c(x))
            if (s === 0) { return [g(x), y] }
            if (s < 0) { return { left: [g(null)], value: x, right: [y] } }
            const r = sign(c(y))
            return r === 0 ? [x, g(y)]
                : r < 0 ? { left: [x], value: g(null), right: [y] }
                : { left: [x], value: y, right: [g(null)] }
        }
        case 3: {
            const [left, x, right] = node
            const s = sign(c(x))
            return s === 0 ? [left, g(x), right]
                : s < 0 ? up3(0, node, walk(c, g, left))
                : up3(2, node, walk(c, g, right))
        }
        case 5: {
            const [left, x, middle, y, right] = node
            const s = sign(c(x))
            if (s === 0) { return [left, g(x), middle, y, right] }
            if (s < 0) { return up5(0, node, walk(c, g, left)) }
            const r = sign(c(y))
            return r === 0 ? [left, x, middle, g(y), right]
                : r < 0 ? up5(2, node, walk(c, g, middle))
                : up5(4, node, walk(c, g, right))
        }
        default: { throw ['not a B-tree node', node] }
    }
}

/**
 * `tree` with `f` of the value that `c` finds, or of `null` where it finds
 * none: {@link set} with all it takes at once.
 *
 * @type {<T>(c: Compare<T>, f: (value: T | null) => T, tree: Tree<T>) => TNode<T>}
 */
export const insert = (c, f, tree) => {
    if (tree === null) { return [f(null)] }
    const root = walk(c, f, tree)
    if (root instanceof Array) { return root }
    const { left, value, right } = root
    return [left, value, right]
}

/** @type {<T>(c: Compare<T>) => (f: (value: T|null) => T) => (tree: Tree<T>) => TNode<T>} */
export const set = c => f => tree => insert(c, f, tree)
