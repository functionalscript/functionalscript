/**
 * Insertion and update operations for persistent B-tree structures.
 *
 * @module
 *
 * @import { Branch1, Branch3, Branch5, TNode, Tree } from '../types/types.ts'
 * @import { Compare } from '../../function/compare/types.ts'
 */

import { sign } from '../find/module.f.js'
import { collapseRoot } from '../types/module.f.js'

/**
 * The parent `x` rebuilt around `a`, which replaces its child `i`. `a` is one
 * node, or two nodes with a value between them when the child was split.
 *
 * @type {<T>(i: 0 | 2, x: Branch3<T>, a: Branch1<T> | Branch3<T>) => Branch1<T> | Branch3<T>}
 */
const up3 = (i, [left, x, right], a) => {
    if (a.length === 1) {
        const [n] = a
        return i === 0 ? [[n, x, right]] : [[left, x, n]]
    }
    const [l, v, r] = a
    return i === 0 ? [[l, v, r, x, right]] : [[left, x, l, v, r]]
}

/** @type {<T>(i: 0 | 2 | 4, x: Branch5<T>, a: Branch1<T> | Branch3<T>) => Branch1<T> | Branch3<T>} */
const up5 = (i, [left, x, middle, y, right], a) => {
    if (a.length === 1) {
        const [n] = a
        switch (i) {
            case 0: { return [[n, x, middle, y, right]] }
            case 2: { return [[left, x, n, y, right]] }
            default: { return [[left, x, middle, y, n]] }
        }
    }
    // the child was split, so the parent is split too
    const [l, v, r] = a
    switch (i) {
        case 0: { return [[l, v, r], x, [middle, y, right]] }
        case 2: { return [[left, x, l], v, [r, y, right]] }
        default: { return [[left, x, middle], y, [l, v, r]] }
    }
}

/**
 * Walks down to the place of the value and rebuilds the branches on the way
 * back. It keeps no path: the calls themselves hold the way back, where `find`
 * builds a list that `remove` folds.
 *
 * @type {<T>(
 *  c: Compare<T>,
 *  g: (value: T | null) => T,
 *  node: TNode<T>
 * ) => Branch1<T> | Branch3<T>}
 */
const walk = (c, g, node) => {
    switch (node.length) {
        case 1: {
            const [x] = node
            const s = sign(c(x))
            return s === 0 ? [[g(x)]] : s < 0 ? [[g(null), x]] : [[x, g(null)]]
        }
        case 2: {
            const [x, y] = node
            const s = sign(c(x))
            if (s === 0) { return [[g(x), y]] }
            if (s < 0) { return [[g(null)], x, [y]] }
            const r = sign(c(y))
            return r === 0 ? [[x, g(y)]] : r < 0 ? [[x], g(null), [y]] : [[x], y, [g(null)]]
        }
        case 3: {
            const [left, x, right] = node
            const s = sign(c(x))
            return s === 0 ? [[left, g(x), right]]
                : s < 0 ? up3(0, node, walk(c, g, left))
                : up3(2, node, walk(c, g, right))
        }
        case 5: {
            const [left, x, middle, y, right] = node
            const s = sign(c(x))
            if (s === 0) { return [[left, g(x), middle, y, right]] }
            if (s < 0) { return up5(0, node, walk(c, g, left)) }
            const r = sign(c(y))
            return r === 0 ? [[left, x, middle, g(y), right]]
                : r < 0 ? up5(2, node, walk(c, g, middle))
                : up5(4, node, walk(c, g, right))
        }
        default: { throw ['not a B-tree node', node] }
    }
}

/** @type {<T>(c: Compare<T>) => (f: (value: T|null) => T) => (tree: Tree<T>) => TNode<T>} */
export const set = c => f => tree => tree === null ? [f(null)] : collapseRoot(walk(c, f, tree))
