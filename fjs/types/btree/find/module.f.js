/**
 * Lookup operations for persistent B-tree structures.
 *
 * @module
 *
 * @import { TNode, Tree } from '../types/types.ts'
 * @import { Compare, KeyCompare, Sign } from '../../function/compare/types.ts'
 * @import { First, Path, PathItem, Result } from './types.ts'
 */

import { identity } from '../../function/module.f.js'
import { index3, index5 } from '../../function/compare/module.f.js'
import { assert } from '../../../asserts/module.f.js'

/** @type {<T>(c: Compare<T>) => (node: TNode<T>) => Result<T>} */
export const find = c => {
    /** @typedef {typeof c extends Compare<infer T> ? T : never} T */
    const i3 = index3(c)
    const i5 = index5(c)
    /** @type {(tail: Path<T>) => (node: TNode<T>) => Result<T>} */
    const f = tail => node => {
        /** @type {(first: PathItem<T>) => (child: TNode<T>) => Result<T>} */
        const append = first => f({ first, tail })
        /** @type {(first: First<T>) => Result<T>} */
        const done = first => ({ first, tail })
        switch (node.length) {
            case 1: { return done([i3(node[0]), node]) }
            case 2: { return done([i5(node), node]) }
            case 3: {
                const i = i3(node[1])
                // `index3` asserts `i` is 0, 1 or 2
                switch (i) {
                    case 0: case 2: { return append([i, node])(i === 0 ? node[0] : node[2]) }
                    default: { return done([i, node]) }
                }
            }
            case 5: {
                const i = i5([node[1], node[3]])
                // `index5` asserts `i` is 0 to 4
                switch (i) {
                    case 0: case 2: case 4: { return append([i, node])(i === 0 ? node[0] : i === 2 ? node[2] : node[4]) }
                    default: { return done([i, node]) }
                }
            }
            default: { throw ['not a B-tree node', node] }
        }
    }
    return f(null)
}

/** @type {<T>(first: First<T>) => boolean} */
export const isFound = ([i]) => {
    switch (i) {
        case 1: case 3: { return true }
        default: { return false }
    }
}

/** @type {<T>(first: First<T>) => T | null} */
export const value = ([i, r]) => {
    switch (i) {
        case 1: {
            switch (r.length) {
                case 1: case 2: { return r[0] }
                default: { return r[1] }
            }
        }
        case 3: {
            return r.length === 2 ? r[1] : r[3]
        }
        default: {
            return null
        }
    }
}

/**
 * Asserts that `s` is a sign, as `index3` and `index5` do for `find`; `set` asks
 * it of each comparison too.
 *
 * @type {(s: Sign) => Sign}
 */
export const sign = s => {
    assert(s === -1 || s === 0 || s === 1, s)
    return s
}

/**
 * Walks from the root down to the value `c` matches, building no path: it
 * answers `found(value)` on a hit and `missing` on a miss. `find` builds the
 * path, which only `remove` needs; a plain lookup skips it.
 *
 * It calls itself for the child instead of looping over a variable: the IR
 * lowering keeps the state of a `while (true)` that holds a `switch` in heap
 * arrays, two per step, and a call keeps it in its parameters.
 *
 * @type {<T, R>(found: (value: T) => R, missing: R, c: Compare<T>, tree: Tree<T>) => R}
 */
const lookup = (found, missing, c, node) => {
    if (node === null) { return missing }
    switch (node.length) {
        case 1: { return sign(c(node[0])) === 0 ? found(node[0]) : missing }
        case 2: {
            const s = sign(c(node[0]))
            if (s < 0) { return missing }
            if (s === 0) { return found(node[0]) }
            return sign(c(node[1])) === 0 ? found(node[1]) : missing
        }
        case 3: {
            const s = sign(c(node[1]))
            if (s === 0) { return found(node[1]) }
            return lookup(found, missing, c, s < 0 ? node[0] : node[2])
        }
        case 5: {
            const s = sign(c(node[1]))
            if (s < 0) { return lookup(found, missing, c, node[0]) }
            if (s === 0) { return found(node[1]) }
            const s3 = sign(c(node[3]))
            if (s3 === 0) { return found(node[3]) }
            return lookup(found, missing, c, s3 < 0 ? node[2] : node[4])
        }
        default: { throw ['not a B-tree node', node] }
    }
}

/** @type {() => true} */
const yes = () => true

/**
 * The stored value `c` matches in a possibly empty tree, or `null` when there
 * is none.
 *
 * @type {<T>(c: Compare<T>) => (tree: Tree<T>) => T | null}
 */
export const findValue = c => tree => lookup(identity, null, c, tree)

/**
 * Whether a possibly empty tree holds a value `c` matches.
 *
 * @type {<T>(c: Compare<T>) => (tree: Tree<T>) => boolean}
 */
export const contains = c => tree => lookup(yes, false, c, tree)

/**
 * The stored value that `c` places `key` at, or `null`: {@link findValue}
 * with the key beside the comparison, so no function is made for a lookup.
 *
 * @type {<K, T>(c: KeyCompare<K, T>, key: K, tree: Tree<T>) => T | null}
 */
export const search = (c, key, node) => {
    if (node === null) { return null }
    switch (node.length) {
        case 1: {
            const [x] = node
            return sign(c(key, x)) === 0 ? x : null
        }
        case 2: {
            const [x, y] = node
            const s = sign(c(key, x))
            return s === 0 ? x : s > 0 && sign(c(key, y)) === 0 ? y : null
        }
        case 3: {
            const [left, x, right] = node
            const s = sign(c(key, x))
            return s === 0 ? x : search(c, key, s < 0 ? left : right)
        }
        case 5: {
            const [left, x, middle, y, right] = node
            const s = sign(c(key, x))
            if (s === 0) { return x }
            if (s < 0) { return search(c, key, left) }
            const r = sign(c(key, y))
            return r === 0 ? y : search(c, key, r < 0 ? middle : right)
        }
        default: { throw ['not a B-tree node', node] }
    }
}
