/**
 * Insertion and update operations for persistent B-tree structures.
 *
 * @module
 *
 * @import { Branch1, Branch3, Branch5, Branch7, Leaf1, Leaf2, TNode, Tree } from '../types/types.ts'
 * @import { Compare } from '../../function/compare/types.ts'
 * @import { FixedArray, Index } from '../../array/types.ts'
 */

import { collapseRoot } from '../types/module.f.js'
import { index3, index5 } from '../../function/compare/module.f.js'

/** @type {<T>(b: Branch5<T> | Branch7<T>) => Branch1<T> | Branch3<T>} */
const b57 = b => b.length === 5 ? [b] : [[b[0], b[1], b[2]], b[3], [b[4], b[5], b[6]]]

/**
 * The parent `x` rebuilt around `a`, which replaces its child `i`. `a` is one
 * node, or two nodes with a value between them when the child was split.
 *
 * @type {<T>(i: 0 | 2, x: Branch3<T>, a: Branch1<T> | Branch3<T>) => Branch1<T> | Branch3<T>}
 */
const up3 = (i, x, a) => i === 0 ? [[...a, x[1], x[2]]] : [[x[0], x[1], ...a]]

/** @type {<T>(i: 0 | 2 | 4, x: Branch5<T>, a: Branch1<T> | Branch3<T>) => Branch1<T> | Branch3<T>} */
const up5 = (i, x, a) => {
    switch (i) {
        case 0: { return b57([...a, x[1], x[2], x[3], x[4]]) }
        case 2: { return b57([x[0], x[1], ...a, x[3], x[4]]) }
        default: { return b57([x[0], x[1], x[2], x[3], ...a]) }
    }
}

/**
 * What replaces a leaf of one value: `g` gives the value to insert before it
 * (0), to put in its place (1) or to insert after it (2).
 *
 * @type {<T>(g: (value: T | null) => T, i: Index<3>, x: Leaf1<T>) => Branch1<T>}
 */
const leaf1 = (g, i, x) => {
    switch (i) {
        case 0: { return [[g(null), x[0]]] }
        case 1: { return [[g(x[0])]] }
        default: { return [[x[0], g(null)]] }
    }
}

/**
 * What replaces a leaf of two values. An insertion (0, 2, 4) splits it into
 * two leaves with a value between them.
 *
 * @type {<T>(g: (value: T | null) => T, i: Index<5>, x: Leaf2<T>) => Branch1<T> | Branch3<T>}
 */
const leaf2 = (g, i, x) => {
    switch (i) {
        case 0: { return [[g(null)], x[0], [x[1]]] }
        case 1: { return [[g(x[0]), x[1]]] }
        case 2: { return [[x[0]], g(null), [x[1]]] }
        case 3: { return [[x[0], g(x[1])]] }
        default: { return [[x[0]], x[1], [g(null)]] }
    }
}

/**
 * Walks down to the place of the value and rebuilds the branches on the way
 * back. It keeps no path: the calls themselves hold the way back, where `find`
 * builds a list that `remove` folds.
 *
 * `index3` and `index5` assert their answers, so every switch below meets only
 * the values its cases name.
 *
 * @type {<T>(
 *  i3: (value: T) => Index<3>,
 *  i5: (v2: FixedArray<2, T>) => Index<5>,
 *  g: (value: T | null) => T,
 *  node: TNode<T>
 * ) => Branch1<T> | Branch3<T>}
 */
const walk = (i3, i5, g, node) => {
    switch (node.length) {
        case 1: { return leaf1(g, i3(node[0]), node) }
        case 2: { return leaf2(g, i5(node), node) }
        case 3: {
            const i = i3(node[1])
            switch (i) {
                case 1: { return [[node[0], g(node[1]), node[2]]] }
                default: { return up3(i, node, walk(i3, i5, g, i === 0 ? node[0] : node[2])) }
            }
        }
        case 5: {
            const i = i5([node[1], node[3]])
            switch (i) {
                case 1: { return [[node[0], g(node[1]), node[2], node[3], node[4]]] }
                case 3: { return [[node[0], node[1], node[2], g(node[3]), node[4]]] }
                default: { return up5(i, node, walk(i3, i5, g, i === 0 ? node[0] : i === 2 ? node[2] : node[4])) }
            }
        }
        default: { throw ['not a B-tree node', node] }
    }
}

/** @type {<T>(c: Compare<T>) => (g: (value: T | null) => T) => (node: TNode<T>) => TNode<T>} */
const nodeSet = c => {
    const i3 = index3(c)
    const i5 = index5(c)
    return g => node => collapseRoot(walk(i3, i5, g, node))
}

/** @type {<T>(c: Compare<T>) => (f: (value: T|null) => T) => (tree: Tree<T>) => TNode<T>} */
export const set = c => f => tree => tree === null ? [f(null)] : nodeSet(c)(f)(tree)
