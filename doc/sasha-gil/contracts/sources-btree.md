# Sources: contracts of the B-tree

The specs, the enumerated inputs and the tags that [btree.md](./btree.md)
describes, as they stood on 2026-12-28 on a local branch over main
`e373b9e0`. They are not on `main`. The code of the functions is
unchanged: only their JSDoc comments differ.

## Specs and inputs

### `fjs/types/btree/spec.f.js`

````js
/**
 * What the specs of the B-tree modules say. A tree is held to the plain list
 * of its values: each operation is said on the list, and the tree has to
 * answer the same and stay a B-tree.
 *
 * @module
 *
 * @import { Compare } from '../function/compare/types.ts'
 * @import { List } from '../list/types.ts'
 * @import { Path, PathItem } from './find/types.ts'
 * @import { _Branch } from './remove/private.ts'
 * @import { Split, TNode, Tree } from './types/types.ts'
 */

import { toArray } from '../list/alt/module.f.js'

/**
 * How many levels a node has, or 0 when it is no B-tree node: it has a wrong
 * width, or its children are not all of one height.
 *
 * @type {<T>(node: TNode<T>) => number}
 */
export const height = node => {
    if (!(node instanceof Array)) { return 0 }
    switch (node.length) {
        case 1: case 2: { return 1 }
        case 3: {
            const h = height(node[0])
            return h !== 0 && h === height(node[2]) ? h + 1 : 0
        }
        case 5: {
            const h = height(node[0])
            return h !== 0 && h === height(node[2]) && h === height(node[4]) ? h + 1 : 0
        }
        default: { return 0 }
    }
}

/** Whether every path from the root to a leaf has one length, and every node a B-tree width. @type {<T>(tree: Tree<T>) => boolean} */
export const isTree = tree => tree === null || height(tree) !== 0

/** The values of a tree in order, read with no list of ours. @type {<T>(tree: Tree<T>) => readonly T[]} */
export const contents = tree => {
    if (tree === null) { return [] }
    switch (tree.length) {
        case 1: case 2: { return tree }
        case 3: { return [...contents(tree[0]), tree[1], ...contents(tree[2])] }
        default: { return [...contents(tree[0]), tree[1], ...contents(tree[2]), tree[3], ...contents(tree[4])] }
    }
}

/** Whether two lists hold the very same values. @type {<T>(a: readonly T[], b: readonly T[]) => boolean} */
export const same = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v, b[Number(i)]))

/**
 * Whether `c` has one place in the ordered `values`: it answers 1 for those
 * before it, 0 for at most one, and -1 for those after. That is all a tree
 * needs of its order, and what a comparison that disagrees with it breaks.
 *
 * @type {<T>(c: Compare<T>) => (values: readonly T[]) => boolean}
 */
export const hasPlace = c => values => {
    /** @type {readonly number[]} */
    const signs = values.map(v => c(v))
    return signs.every((s, i) =>
        (s === -1 || s === 0 || s === 1) && (i === 0 || s < signs[Number(i - 1)] || s === signs[Number(i - 1)] && s !== 0))
}

/** The value `c` matches, or `null`. @type {<T>(c: Compare<T>) => (values: readonly T[]) => T | null} */
export const match = c => values => {
    const found = values.filter(v => c(v) === 0)
    return found.length === 0 ? null : found[0]
}

/**
 * Whether `after` is `before` with what `make` answers at the place of `c`,
 * instead of the value there, which `make` is given, or `null`. Every other
 * value is the very same one. A `make` that builds its answer builds another
 * one here, so the stored one is held to it only when `make` answers the
 * same value twice.
 *
 * @type {<T>(c: Compare<T>, make: (old: T | null) => T) => (before: readonly T[], after: readonly T[]) => boolean}
 */
export const isSet = (c, make) => (before, after) => {
    const lows = before.filter(x => c(x) > 0)
    const highs = before.filter(x => c(x) < 0)
    const old = match(c)(before)
    const made = make(old)
    return after.length === lows.length + 1 + highs.length
        && same(after.slice(0, lows.length), lows)
        && same(after.slice(lows.length + 1), highs)
        && (!Object.is(made, make(old)) || Object.is(after[Number(lows.length)], made))
}

/** The values but the one `c` matches. @type {<T>(c: Compare<T>) => (values: readonly T[]) => readonly T[]} */
export const without = c => values => values.filter(x => c(x) !== 0)

/** The values of a node or of the two that it was split into. @type {<T>(a: TNode<T> | Split<T>) => readonly T[]} */
export const splitContents = a => a instanceof Array ? contents(a) : [...contents(a.left), a.value, ...contents(a.right)]

/** The levels of a node, or of both nodes of a split when they agree. @type {<T>(a: TNode<T> | Split<T>) => number} */
export const splitHeight = a => {
    if (a instanceof Array) { return height(a) }
    const h = height(a.left)
    return h === height(a.right) ? h : 0
}

/** The values of a branch that may be down to one child. @type {<T>(b: _Branch<T>) => readonly T[]} */
export const branchContents = b => b.length === 1 ? contents(b[0]) : contents(b)

/** The levels of a branch that may be down to one child, that one's included. @type {<T>(b: _Branch<T>) => number} */
export const branchHeight = b => {
    if (b.length !== 1) { return height(b) }
    const h = height(b[0])
    return h === 0 ? 0 : h + 1
}

/** The values of the item's branch when the child it goes to holds `inner`. @type {<T>(item: PathItem<T>, inner: readonly T[]) => readonly T[]} */
export const around = ([i, n], inner) => {
    /** @typedef {(typeof inner)[number]} T */
    /** @type {(at: number, child: TNode<T>) => readonly T[]} */
    const child = (at, node) => at === i ? inner : contents(node)
    return n.length === 3
        ? [...child(0, n[0]), n[1], ...child(2, n[2])]
        : [...child(0, n[0]), n[1], ...child(2, n[2]), n[3], ...child(4, n[4])]
}

/** The values of the root a path starts at, when the node it ends at holds `inner`. @type {<T>(path: Path<T>, inner: readonly T[]) => readonly T[]} */
export const rootContents = (path, inner) => {
    /** @typedef {(typeof inner)[number]} T */
    /** @type {readonly PathItem<T>[]} */
    const items = toArray(path)
    return items.reduce((/** @type {readonly T[]} */ values, item) => around(item, values), inner)
}

/**
 * Whether a path climbs one level at a time from a node of `from` levels:
 * each branch is a B-tree node one level higher than the one before.
 *
 * @type {<T>(path: Path<T>, from: number) => boolean}
 */
export const climbs = (path, from) => toArray(path).every(([, n], i) => height(n) === from + i + 1)

/** The values that a node holds itself, not its children. @type {<T>(node: TNode<T>) => readonly T[]} */
export const own = node => {
    switch (node.length) {
        case 1: case 2: { return node }
        case 3: { return [node[1]] }
        default: { return [node[1], node[3]] }
    }
}

/** The index at which `c` meets a node: `0 1 2` around one value, `0` to `4` around two; odd is a match. @type {<T>(c: Compare<T>) => (node: TNode<T>) => number} */
export const indexIn = c => node => 2 * own(node).filter(v => c(v) > 0).length + (own(node).some(v => c(v) === 0) ? 1 : 0)
````

### `fjs/types/btree/shapes.f.js`

````js
/**
 * Every B-tree there is up to a height, for the inputs the contracts are
 * checked on. What an operation does depends on a tree's shape and on the
 * place of the key alone, so the values are the odd numbers in order: each
 * whole number from 0 up is then a value or the gap between two.
 *
 * @module
 *
 * @import { TNode, Tree } from './types/types.ts'
 */

import { cmp as numberCmp } from '../number/module.f.js'
import { generate } from '../array/module.f.js'
import { contents } from './spec.f.js'

/** The nodes of `height` levels, their values numbered in order from `from`. @type {(height: number) => (from: number) => readonly TNode<number>[]} */
const nodes = height => from => {
    if (height === 1) { return [[from], [from, from + 2]] }
    const child = nodes(height - 1)
    /** The number after the last of a node. @type {(node: TNode<number>) => number} */
    const after = node => from + 2 * contents(node).length
    return child(from).flatMap(a => {
        const x = after(a)
        return child(x + 2).flatMap(b => {
            const y = x + 2 + 2 * contents(b).length
            /** @type {TNode<number>} */
            const three = [a, x, b]
            return [three, ...child(y + 2).map(c => /** @type {TNode<number>} */ ([a, x, b, y, c]))]
        })
    })
}

/** Every node of up to three levels: 2, then 12, then 1,872. @type {readonly TNode<number>[]} */
export const allNodes = [1, 2, 3].flatMap(height => nodes(height)(1))

/** {@link allNodes} and the empty tree. @type {readonly Tree<number>[]} */
export const allTrees = [null, ...allNodes]

/** Each value and each gap of the largest of them. @type {readonly number[]} */
export const keys = generate(53, i => i)

/** The keys that are a value or a gap of `tree`. @type {(tree: Tree<number>) => readonly number[]} */
export const keysOf = tree => keys.slice(0, 2 * contents(tree).length + 1)

/** The order of the values. */
export const cmp = numberCmp
````

### `fjs/types/btree/inputs.f.js`

````js
/** The inputs the contracts of `./module.f.js` are checked on. */

import { allTrees } from './shapes.f.js'

export const inputs = {
    values: [allTrees.map(tree => [tree])],
}
````

### `fjs/types/btree/types/inputs.f.js`

````js
/** The inputs the contracts of `./module.f.js` are checked on. */

import { allNodes } from '../shapes.f.js'

export const inputs = {
    collapseRoot: [[...allNodes.filter(({ length }) => length > 2), ...allNodes.map(node => [node])].map(branch => [branch])],
}
````

### `fjs/types/btree/find/inputs.f.js`

````js
/** The inputs the contracts of `./module.f.js` are checked on: every tree of up to three levels, with a key at each place. */

import { allNodes, allTrees, cmp, keys, keysOf } from '../shapes.f.js'

const compares = keys.map(key => [cmp(key)])
const trees = allTrees.map(tree => [tree])

/** @type {(key: number, value: number) => ReturnType<ReturnType<typeof cmp>>} */
const keyCmp = (key, value) => cmp(key)(value)

/** Every index `find` can meet each kind of node at. */
const firsts = [
    ...[0, 1, 2].map(i => [[i, [10]]]),
    ...[0, 1, 2, 3, 4].map(i => [[i, [10, 20]]]),
    [[1, [[5], 10, [15]]]],
    ...[1, 3].map(i => [[i, [[5], 10, [15], 20, [25]]]]),
]

export const inputs = {
    find: [compares, allNodes.map(node => [node])],
    isFound: [firsts],
    value: [firsts],
    sign: [[[-1], [0], [1], [2], [NaN]]],
    findValue: [compares, trees],
    contains: [compares, trees],
    search: [allTrees.flatMap(tree => keysOf(tree).map(key => [keyCmp, key, tree]))],
}
````

### `fjs/types/btree/set/inputs.f.js`

````js
/** The inputs the contracts of `./module.f.js` are checked on: every tree of up to three levels, with a key at each place. */

import { allTrees, cmp, keys, keysOf } from '../shapes.f.js'

/** @type {(key: number, value: number) => ReturnType<ReturnType<typeof cmp>>} */
const keyCmp = (key, value) => cmp(key)(value)

const places = allTrees.flatMap(tree => keysOf(tree).map(key => ({ key, tree })))

export const inputs = {
    // what is stored says whether there was a value to replace
    insert: [places.map(({ key, tree }) => [keyCmp, (/** @type {number} */ k, /** @type {number | null} */ old) => old === null ? k : k + 0.5, key, tree])],
    put: [places.map(({ key, tree }) => [keyCmp, key, tree])],
    set: [keys.map(key => [cmp(key)]), [[(/** @type {number | null} */ old) => old === null ? 'new' : `was ${old}`]], allTrees.map(tree => [tree])],
}
````

### `fjs/types/btree/remove/inputs.f.js`

````js
/** The inputs the contracts of `./module.f.js` are checked on: every tree of up to three levels, with a key at each place. */

import { allNodes, allTrees, cmp, keys } from '../shapes.f.js'

const compares = keys.map(key => [cmp(key)])

export const inputs = {
    nodeRemove: [compares, allNodes.map(node => [node])],
    remove: [compares, allTrees.map(tree => [tree])],
}
````

## The tags

Each module's difference from main `e373b9e0`.

### `fjs/types/btree/module.f.js`

````diff
@@ -3,6 +3,8 @@
  *
  * @module
  *
+ * @spec { contents, height, isTree, same } from './spec.f.js'
+ * @spec { toArray } from '../list/alt/module.f.js'
  * @import { List, Thunk } from '../list/types.ts'
  * @import { TNode, Tree } from './types/types.ts'
  */
@@ -10,7 +12,11 @@
 import { flat } from '../list/module.f.js'
 import { map } from '../nullable/module.f.js'
 
-/** @type {<T>(node: TNode<T>) => Thunk<T>} */
+/**
+ * @type {<T>(node: TNode<T>) => Thunk<T>}
+ * @requires {node => height(node) !== 0}
+ * @ensures {node => r => same(toArray(r), contents(node))}
+ */
 const nodeValues
     = node => () => {
         switch (node.length) {
@@ -36,5 +42,9 @@ const nodeValues
 
 export const empty = null
 
-/** @type {<T>(tree: Tree<T>) => List<T>} */
+/**
+ * @type {<T>(tree: Tree<T>) => List<T>}
+ * @requires {tree => isTree(tree)}
+ * @ensures {tree => r => same(toArray(r), contents(tree))}
+ */
 export const values = map(nodeValues)
````

### `fjs/types/btree/types/module.f.js`

````diff
@@ -4,6 +4,7 @@
  *
  * @module
  *
+ * @spec { branchContents, branchHeight, contents, height, same } from '../spec.f.js'
  * @import { Branch1, Branch3, Branch5, TNode } from './types.ts'
  */
 
@@ -16,5 +17,7 @@
  * more than one child it is returned unchanged.
  *
  * @type {<T>(b: Branch1<T> | Branch3<T> | Branch5<T>) => TNode<T>}
+ * @requires {b => branchHeight(b) !== 0}
+ * @ensures {b => r => height(r) === branchHeight(b) - (b.length === 1 ? 1 : 0) && same(contents(r), branchContents(b))}
  */
 export const collapseRoot = b => b.length === 1 ? b[0] : b
````

### `fjs/types/btree/find/module.f.js`

````diff
@@ -3,6 +3,7 @@
  *
  * @module
  *
+ * @spec { climbs, contents, hasPlace, height, indexIn, isTree, match, own, rootContents, same } from '../spec.f.js'
  * @import { TNode, Tree } from '../types/types.ts'
  * @import { Compare, KeyCompare, Sign } from '../../function/compare/types.ts'
  * @import { First, Path, PathItem, Result } from './types.ts'
@@ -12,7 +13,15 @@ import { identity } from '../../function/module.f.js'
 import { index3, index5 } from '../../function/compare/module.f.js'
 import { assert } from '../../../asserts/module.f.js'
 
-/** @type {<T>(c: Compare<T>) => (node: TNode<T>) => Result<T>} */
+/**
+ * @type {<T>(c: Compare<T>) => (node: TNode<T>) => Result<T>}
+ * @requires {c => node => height(node) !== 0 && hasPlace(c)(contents(node))}
+ * @ensures {c => _ => r => r.first[0] === indexIn(c)(r.first[1])}
+ * @ensures {c => node => r => value(r.first) === match(c)(contents(node))}
+ * @ensures {_ => node => r => same(rootContents(r.tail, contents(r.first[1])), contents(node))}
+ * @ensures {_ => __ => r => climbs(r.tail, height(r.first[1]))}
+ * @ensures {_ => __ => r => isFound(r.first) || r.first[1].length < 3}
+ */
 export const find = c => {
     /** @typedef {typeof c extends Compare<infer T> ? T : never} T */
     const i3 = index3(c)
@@ -48,7 +57,10 @@ export const find = c => {
     return f(null)
 }
 
-/** @type {<T>(first: First<T>) => boolean} */
+/**
+ * @type {<T>(first: First<T>) => boolean}
+ * @ensures {([i]) => r => r === (i % 2 === 1)}
+ */
 export const isFound = ([i]) => {
     switch (i) {
         case 1: case 3: { return true }
@@ -56,7 +68,10 @@ export const isFound = ([i]) => {
     }
 }
 
-/** @type {<T>(first: First<T>) => T | null} */
+/**
+ * @type {<T>(first: First<T>) => T | null}
+ * @ensures {([i, n]) => r => r === (i % 2 === 1 ? own(n)[Number((i - 1) / 2)] : null)}
+ */
 export const value = ([i, r]) => {
     switch (i) {
         case 1: {
@@ -79,6 +94,8 @@ export const value = ([i, r]) => {
  * it of each comparison too.
  *
  * @type {(s: Sign) => Sign}
+ * @requires {s => s === -1 || s === 0 || s === 1}
+ * @ensures {s => r => r === s}
  */
 export const sign = s => {
     assert(s === -1 || s === 0 || s === 1, s)
@@ -95,6 +112,8 @@ export const sign = s => {
  * arrays, two per step, and a call keeps it in its parameters.
  *
  * @type {<T, R>(found: (value: T) => R, missing: R, c: Compare<T>, tree: Tree<T>) => R}
+ * @requires {(_, __, c, tree) => isTree(tree) && hasPlace(c)(contents(tree))}
+ * @ensures {(found, missing, c, tree) => r => r === (contents(tree).some(v => c(v) === 0) ? contents(tree).filter(v => c(v) === 0).map(found)[0] : missing)}
  */
 const lookup = (found, missing, c, node) => {
     if (node === null) { return missing }
@@ -131,6 +150,8 @@ const yes = () => true
  * is none.
  *
  * @type {<T>(c: Compare<T>) => (tree: Tree<T>) => T | null}
+ * @requires {c => tree => isTree(tree) && hasPlace(c)(contents(tree))}
+ * @ensures {c => tree => r => r === match(c)(contents(tree))}
  */
 export const findValue = c => tree => lookup(identity, null, c, tree)
 
@@ -138,6 +159,8 @@ export const findValue = c => tree => lookup(identity, null, c, tree)
  * Whether a possibly empty tree holds a value `c` matches.
  *
  * @type {<T>(c: Compare<T>) => (tree: Tree<T>) => boolean}
+ * @requires {c => tree => isTree(tree) && hasPlace(c)(contents(tree))}
+ * @ensures {c => tree => r => r === contents(tree).some(v => c(v) === 0)}
  */
 export const contains = c => tree => lookup(yes, false, c, tree)
 
@@ -146,6 +169,8 @@ export const contains = c => tree => lookup(yes, false, c, tree)
  * with the key beside the comparison, so no function is made for a lookup.
  *
  * @type {<K, T>(c: KeyCompare<K, T>, key: K, tree: Tree<T>) => T | null}
+ * @requires {(c, key, tree) => isTree(tree) && hasPlace(v => c(key, v))(contents(tree))}
+ * @ensures {(c, key, tree) => r => r === match(v => c(key, v))(contents(tree))}
  */
 export const search = (c, key, node) => {
     if (node === null) { return null }
````

### `fjs/types/btree/set/module.f.js`

````diff
@@ -3,6 +3,7 @@
  *
  * @module
  *
+ * @spec { around, contents, hasPlace, height, isTree, isSet, same, splitContents, splitHeight } from '../spec.f.js'
  * @import { Branch3, Branch5, Split, TNode, Tree } from '../types/types.ts'
  * @import { Compare, KeyCompare } from '../../function/compare/types.ts'
  */
@@ -15,6 +16,9 @@ import { sign } from '../find/module.f.js'
  * the same height, or a {@link Split} when the child was split.
  *
  * @type {<T>(i: 0 | 2, x: Branch3<T>, a: TNode<T> | Split<T>) => TNode<T>}
+ * @requires {(i, x, a) => height(x) !== 0 && splitHeight(a) === height(x) - 1}
+ * @ensures {(i, x, a) => r => same(contents(r), around([i, x], splitContents(a)))}
+ * @ensures {(_, x) => r => height(r) === height(x)}
  */
 const up3 = (i, [left, x, right], a) => {
     if (a instanceof Array) { return i === 0 ? [a, x, right] : [left, x, a] }
@@ -22,7 +26,12 @@ const up3 = (i, [left, x, right], a) => {
     return i === 0 ? [l, v, r, x, right] : [left, x, l, v, r]
 }
 
-/** @type {<T>(i: 0 | 2 | 4, x: Branch5<T>, a: TNode<T> | Split<T>) => TNode<T> | Split<T>} */
+/**
+ * @type {<T>(i: 0 | 2 | 4, x: Branch5<T>, a: TNode<T> | Split<T>) => TNode<T> | Split<T>}
+ * @requires {(i, x, a) => height(x) !== 0 && splitHeight(a) === height(x) - 1}
+ * @ensures {(i, x, a) => r => same(splitContents(r), around([i, x], splitContents(a)))}
+ * @ensures {(_, x) => r => splitHeight(r) === height(x)}
+ */
 const up5 = (i, [left, x, middle, y, right], a) => {
     if (a instanceof Array) {
         switch (i) {
@@ -52,6 +61,9 @@ const up5 = (i, [left, x, middle, y, right], a) => {
  *  key: K,
  *  node: TNode<T>
  * ) => TNode<T> | Split<T>}
+ * @requires {(c, _, key, node) => height(node) !== 0 && hasPlace(v => c(key, v))(contents(node))}
+ * @ensures {(_, __, ___, node) => r => splitHeight(r) === height(node)}
+ * @ensures {(c, g, key, node) => r => isSet(v => c(key, v), old => g(key, old))(contents(node), splitContents(r))}
  */
 const walk = (c, g, key, node) => {
     switch (node.length) {
@@ -97,6 +109,9 @@ const walk = (c, g, key, node) => {
  * made for this one insertion.
  *
  * @type {<K, T>(c: KeyCompare<K, T>, g: (key: K, value: T | null) => T, key: K, tree: Tree<T>) => TNode<T>}
+ * @requires {(c, _, key, tree) => isTree(tree) && hasPlace(v => c(key, v))(contents(tree))}
+ * @ensures {(_, __, ___, tree) => r => height(r) !== 0 && (tree === null || height(r) - height(tree) <= 1)}
+ * @ensures {(c, g, key, tree) => r => isSet(v => c(key, v), old => g(key, old))(contents(tree), contents(r))}
  */
 export const insert = (c, g, key, tree) => {
     if (tree === null) { return [g(key, null)] }
@@ -106,8 +121,18 @@ export const insert = (c, g, key, tree) => {
     return [left, value, right]
 }
 
-/** {@link insert} of a value that takes the place of the one there. @type {<T>(c: KeyCompare<T, T>, value: T, tree: Tree<T>) => TNode<T>} */
+/**
+ * {@link insert} of a value that takes the place of the one there.
+ *
+ * @type {<T>(c: KeyCompare<T, T>, value: T, tree: Tree<T>) => TNode<T>}
+ * @requires {(c, value, tree) => isTree(tree) && hasPlace(v => c(value, v))(contents(tree))}
+ * @ensures {(c, value, tree) => r => height(r) !== 0 && isSet(v => c(value, v), () => value)(contents(tree), contents(r))}
+ */
 export const put = (c, value, tree) => insert(c, identity, value, tree)
 
-/** @type {<T>(c: Compare<T>) => (f: (value: T|null) => T) => (tree: Tree<T>) => TNode<T>} */
+/**
+ * @type {<T>(c: Compare<T>) => (f: (value: T|null) => T) => (tree: Tree<T>) => TNode<T>}
+ * @requires {c => _ => tree => isTree(tree) && hasPlace(c)(contents(tree))}
+ * @ensures {c => f => tree => r => height(r) !== 0 && isSet(c, f)(contents(tree), contents(r))}
+ */
 export const set = c => f => tree => insert((_, x) => c(x), (_, old) => f(old), null, tree)
````

### `fjs/types/btree/remove/module.f.js`

````diff
@@ -3,6 +3,8 @@
  *
  * @module
  *
+ * @spec { around, branchContents, branchHeight, climbs, contents, hasPlace, height, isTree, rootContents, same, without } from '../spec.f.js'
+ * @spec { toArray } from '../../list/alt/module.f.js'
  * @import { Leaf1, TNode, Branch1, Branch3, Branch5, Tree } from '../types/types.ts'
  * @import { Compare } from '../../function/compare/types.ts'
  * @import { Path, PathItem } from '../find/types.ts'
@@ -15,7 +17,12 @@ import { find } from '../find/module.f.js'
 import { fold, concat, next } from '../../list/module.f.js'
 import { map } from '../../nullable/module.f.js'
 
-/** @type {<T>(tail: Path<T>) => (n: TNode<T>) => readonly[T, _RemovePath<T>]} */
+/**
+ * @type {<T>(tail: Path<T>) => (n: TNode<T>) => readonly[T, _RemovePath<T>]}
+ * @requires {tail => n => height(n) !== 0 && climbs(tail, height(n))}
+ * @ensures {tail => n => ([v, p]) => same(rootContents(p.tail, [v, ...p.first ?? []]), rootContents(tail, contents(n)))}
+ * @ensures {_ => __ => ([, p]) => climbs(p.tail, 1)}
+ */
 const path = tail => n => {
     switch (n.length) {
         case 1: { return [n[0], { first: null, tail }] }
@@ -40,7 +47,12 @@ const right = {
     b5: ([a, b, c, d, e]) => [e, d, c, b, a],
 }
 
-/** @type {(side: _Side) => <T>(a: _Branch<T>) => (n: Branch3<T>) => Branch1<T> | Branch3<T>} */
+/**
+ * @type {(side: _Side) => <T>(a: _Branch<T>) => (n: Branch3<T>) => Branch1<T> | Branch3<T>}
+ * @requires {_ => a => n => height(n) > 2 && branchHeight(a) === height(n) - 1}
+ * @ensures {side => a => n => r => same(branchContents(r), around([side === left ? 0 : 2, n], branchContents(a)))}
+ * @ensures {_ => __ => n => r => branchHeight(r) === height(n)}
+ */
 const reduceValue = ({ b3, b5 }) => a => n => {
     const [, v1, s] = b3(n)
     if (a.length !== 1) { return b3([a, v1, s]) }
@@ -57,7 +69,12 @@ const reduceValue = ({ b3, b5 }) => a => n => {
     }
 }
 
-/** @type {(side: _Side) => <T>(a: _Leaf01<T>) => (n: Branch3<T>) => Branch1<T> | Branch3<T>} */
+/**
+ * @type {(side: _Side) => <T>(a: _Leaf01<T>) => (n: Branch3<T>) => Branch1<T> | Branch3<T>}
+ * @requires {_ => __ => n => height(n) === 2}
+ * @ensures {side => a => n => r => same(branchContents(r), around([side === left ? 0 : 2, n], a ?? []))}
+ * @ensures {_ => __ => ___ => r => branchHeight(r) === 2}
+ */
 const initValue = ({ l2, b3 }) => a => n => {
     const [, v1, s] = b3(n)
     if (a !== null) { return b3([a, v1, s]) }
@@ -88,11 +105,27 @@ const reduceX = ms => ([i, n]) => a => {
     }
 }
 
+/**
+ * @requires {a => tail => branchHeight(a) !== 0 && climbs(tail, branchHeight(a))}
+ * @ensures {a => tail => r => same(branchContents(r), rootContents(tail, branchContents(a)))}
+ * @ensures {a => tail => r => branchHeight(r) === branchHeight(a) + toArray(tail).length}
+ */
 const reduce = fold(reduceX([reduceValue(left), reduceValue(right)]))
 
+/**
+ * @requires {([, n]) => height(n) === 2}
+ * @ensures {item => a => r => same(branchContents(r), around(item, a ?? []))}
+ * @ensures {_ => __ => r => branchHeight(r) === 2}
+ */
 const initReduce = reduceX([initValue(left), initValue(right)])
 
-/** @type {<T>(c: Compare<T>) => (node: TNode<T>) => Tree<T>} */
+/**
+ * @type {<T>(c: Compare<T>) => (node: TNode<T>) => Tree<T>}
+ * @requires {c => node => height(node) !== 0 && hasPlace(c)(contents(node))}
+ * @ensures {c => node => r => isTree(r) && same(contents(r), without(c)(contents(node)))}
+ * @ensures {_ => node => r => r === null || height(node) - height(r) <= 1}
+ * @ensures {c => node => r => r === node || contents(node).some(v => c(v) === 0)}
+ */
 export const nodeRemove = c => node => {
     /** @typedef {typeof c extends Compare<infer T> ? T : never} T */
     /** @type {() => null | _RemovePath<T>} */
@@ -133,7 +166,11 @@ export const nodeRemove = c => node => {
     return collapseRoot(reduce(initReduce(tf)(first))(tt))
 }
 
-/** @type {<T>(c: Compare<T>) => (tree: Tree<T>) => Tree<T>} */
+/**
+ * @type {<T>(c: Compare<T>) => (tree: Tree<T>) => Tree<T>}
+ * @requires {c => tree => isTree(tree) && hasPlace(c)(contents(tree))}
+ * @ensures {c => tree => r => isTree(r) && same(contents(r), without(c)(contents(tree)))}
+ */
 export const remove = c => map(nodeRemove(c))
 
 // `reduceValue`/`initValue` merge a Branch1's lone child into its Branch3
````

## The mutations

The script that put 48 errors in, one at a time, and ran the proofs and
the contracts on each. `R` is the root of the tree.

````python
import subprocess,os,shutil,sys
R='/home/user/functionalscript'; W='/tmp/mutw2'
shutil.rmtree(W,ignore_errors=True)
os.makedirs(W); subprocess.run(f"tar -C {R} --exclude=.git --exclude=target --exclude=node_modules -cf - . | tar -C {W} -xf -",shell=True,check=True)
B='fjs/types/btree'
M=[
# find
('find','case 1: { return done([i3(node[0]), node]) }','case 1: { return done([i3(node[0]) === 0 ? 2 : 0, node]) }'),
('find','return append([i, node])(i === 0 ? node[0] : node[2]) }\n                    default','return append([i, node])(i === 0 ? node[2] : node[0]) }\n                    default'),
('find','i === 0 ? node[0] : i === 2 ? node[2] : node[4]','i === 0 ? node[0] : i === 2 ? node[4] : node[2]'),
('find','case 1: case 3: { return true }','case 1: { return true }'),
('find','return r.length === 2 ? r[1] : r[3]','return r.length === 2 ? r[0] : r[3]'),
('find','case 1: case 2: { return r[0] }','case 1: case 2: { return r[r.length - 1] }'),
('find','if (s < 0) { return missing }\n','if (s > 0) { return missing }\n'),
('find','return sign(c(node[1])) === 0 ? found(node[1]) : missing','return sign(c(node[1])) <= 0 ? found(node[1]) : missing'),
('find','return lookup(found, missing, c, s < 0 ? node[0] : node[2])','return lookup(found, missing, c, s > 0 ? node[0] : node[2])'),
('find','return lookup(found, missing, c, s3 < 0 ? node[2] : node[4])','return lookup(found, missing, c, s3 < 0 ? node[4] : node[2])'),
('find','if (s3 === 0) { return found(node[3]) }','if (s3 === 0) { return found(node[1]) }'),
('find','return s === 0 ? x : s > 0 && sign(c(key, y)) === 0 ? y : null','return s === 0 ? x : sign(c(key, y)) === 0 ? x : null'),
('find','return s === 0 ? x : search(c, key, s < 0 ? left : right)','return s === 0 ? x : search(c, key, s < 0 ? left : left)'),
('find','return r === 0 ? y : search(c, key, r < 0 ? middle : right)','return r === 0 ? y : search(c, key, r <= 0 ? middle : middle)'),
('find','if (s < 0) { return search(c, key, left) }','if (s < 0) { return null }'),
# set
('set','return i === 0 ? [a, x, right] : [left, x, a]','return i === 0 ? [a, x, right] : [a, x, left]'),
('set','return i === 0 ? [l, v, r, x, right] : [left, x, l, v, r]','return i === 0 ? [l, v, r, x, right] : [left, v, l, x, r]'),
('set','case 2: { return [left, x, a, y, right] }','case 2: { return [left, x, a, y, a] }'),
('set','case 0: { return { left: [l, v, r], value: x, right: [middle, y, right] } }','case 0: { return { left: [l, v, r], value: y, right: [middle, x, right] } }'),
('set','case 2: { return { left: [left, x, l], value: v, right: [r, y, right] } }','case 2: { return { left: [left, x, l, v, r], value: y, right: right } }'),
('set','default: { return { left: [left, x, middle], value: y, right: [l, v, r] } }','default: { return { left: [left, x, middle], value: y, right: l } }'),
('set','return s === 0 ? [g(key, x)] : s < 0 ? [g(key, null), x] : [x, g(key, null)]','return s === 0 ? [g(key, x)] : s < 0 ? [x, g(key, null)] : [x, g(key, null)]'),
('set','if (s === 0) { return [g(key, x), y] }','if (s === 0) { return [g(key, x), x] }'),
('set',': r < 0 ? { left: [x], value: g(key, null), right: [y] }',': r < 0 ? { left: [x], value: y, right: [g(key, null)] }'),
('set','return r === 0 ? [x, g(key, y)]','return r === 0 ? [x, g(key, null)]'),
('set','return s === 0 ? [left, g(key, x), right]','return s === 0 ? [left, x, right]'),
('set',': r < 0 ? up5(2, node, walk(c, g, key, middle))',': r < 0 ? up5(2, node, walk(c, g, key, right))'),
('set','if (tree === null) { return [g(key, null)] }','if (tree === null) { return [g(key, key)] }'),
('set','return [left, value, right]\n}','return [right, value, left]\n}'),
('set','export const set = c => f => tree => insert((_, x) => c(x), (_, old) => f(old), null, tree)','export const set = c => f => tree => insert((_, x) => c(x), (_, old) => f(null), null, tree)'),
# remove
('remove','case 2: { return [n[0], { first: [n[1]], tail }] }','case 2: { return [n[0], { first: [n[0]], tail }] }'),
('remove','case 5: { return path({ first: [0, n], tail })(n[0]) }','case 5: { return path({ first: [0, n], tail })(n[2]) }'),
('remove','return [b5([a[0], v1, s0, s1, s2])]','return [b5([a[0], s1, s0, v1, s2])]'),
('remove','return b3([b3([a[0], v1, s0]), s1, b3([s2, s3, s4])])','return b3([b3([a[0], v1, s0]), s3, b3([s2, s1, s4])])'),
('remove','case 1: { return [l2([v1, s[0]])] }','case 1: { return [[v1]] }'),
('remove','return b3([[v1], s0, [s1]])','return b3([[v1], s0, [s0]])'),
('remove','default: { return [n[0], n[1], ...m2(a)([n[2], n[3], n[4]])] }','default: { return [n[0], n[1], ...m0(a)([n[2], n[3], n[4]])] }'),
('remove','return n.length === 3 ? ra(n) : [...ra([n[0], n[1], n[2]]), n[3], n[4]]','return n.length === 3 ? ra(n) : [...ra([n[0], n[1], n[2]]), n[1], n[4]]'),
('remove','case 1: { return { first: null, tail } }','case 1: { return { first: [n[0]], tail } }'),
('remove','case 2: { return { first: [n[1]], tail } }\n                    case 3','case 2: { return { first: [n[0]], tail } }\n                    case 3'),
('remove','case 3: { return branch(n[2])(v => [2, [n[0], v, n[2]]]) }','case 3: { return branch(n[2])(v => [2, [n[0], n[1], n[2]]]) }'),
('remove','default: { return branch(n[4])(v => [4, [n[0], n[1], n[2], v, n[4]]]) }','default: { return branch(n[4])(v => [4, [n[0], v, n[2], n[3], n[4]]]) }'),
('remove','case 2: { return { first: [n[0]], tail } }\n                    default','case 2: { return { first: null, tail } }\n                    default'),
('remove','if (tailR === null) { return first }','if (tailR === null) { return null }'),
('remove','return collapseRoot(reduce(initReduce(tf)(first))(tt))','return reduce(initReduce(tf)(first))(tt)'),
# root + types
('','[node[3]],\n                    nodeValues(node[4])','[node[1]],\n                    nodeValues(node[4])'),
('','case 1: case 2: { return node }','case 1: case 2: { return [node[0]] }'),
('types','b.length === 1 ? b[0] : b','b.length === 1 ? b : b'),
]
only=sys.argv[1:] 
def go(c,cwd,t=120):
    try:
        r=subprocess.run(c,cwd=cwd,shell=True,capture_output=True,text=True,timeout=t); return r.returncode
    except subprocess.TimeoutExpired: return 9
N='/tmp/n/node-v26.15.1-linux-x64/bin/node'
tot=[0,0,0,0]
for k,(m,a,b) in enumerate(M):
    d=f'{W}/{B}/{m}'.rstrip('/'); p=d+'/module.f.js'; s=open(p).read()
    assert s.count(a)==1,(m,a,s.count(a))
    open(p,'w').write(s.replace(a,b))
    # the old proofs: every btree directory and the two maps that stand on it
    dirs=[f'{W}/{B}']+[f'{W}/fjs/types/{x}' for x in ('map','string_set')]
    x=any(go(f'{N} {W}/fjs/fjs-preview.mjs t',q) for q in dirs)
    y=any(go(f'{N} --import ./fjs/dev/contracts/register.mjs ./fjs/dev/contracts/check.mjs {B}/{q}'.rstrip('/'),W) for q in ('','types','find','set','remove'))
    tot[0]+=x; tot[1]+=y; tot[2]+=x and y; tot[3]+=1
    print(k,m or 'root',repr(a[:40]),'proofs',x,'contracts',y,flush=True)
    open(p,'w').write(s)
print('total',tot[3],'proofs',tot[0],'contracts',tot[1],'both',tot[2])
````
