/**
 * Whether each binding of a FAST tree is declared once: the check behind
 * [a binding is its number](../todo/binding-identity.md). A binding is its
 * number, so a tree where two declarations have one number has one
 * binding declared twice.
 *
 * @module
 *
 * @import { BindingId, Block, Function as Fn, Loop, Value } from '../types.ts'
 * @import { Stack } from '../../../types/stack_walk/types.ts'
 * @import { Tree } from '../../../types/btree/types/types.ts'
 */

import { foldNodes } from '../control/module.f.js'
import { fromBottom, pushAll } from '../../../types/stack_walk/module.f.js'
import { contains } from '../../../types/btree/find/module.f.js'
import { set as btreeSet } from '../../../types/btree/set/module.f.js'
import { cmp } from '../../../types/function/compare/module.f.js'

/**
 * Up to this many bindings, a scan or a copy of the few there are is cheaper
 * than a stack or a set; the work it does is bounded by this number squared.
 *
 * @type {number}
 */
const smallList = 32

/**
 * A growing list. A short list, or one grown by few appends, stays in
 * `items`. Past both bounds, `stack` holds it with the first item at the
 * bottom. One append of a long block stays an array: that copy is linear.
 *
 * @template T
 * @typedef {{ readonly items: readonly T[] | null, readonly stack: Stack<T>, readonly length: number, readonly appends: number }} _Bag
 */

/** @type {<T>() => _Bag<T>} */
const noBag = () => ({ items: [], stack: null, length: 0, appends: 0 })

/**
 * `ids` appended. The result stays an array while it is short or while it
 * has been appended to at most {@link smallList} times; otherwise it is
 * stacked and read with {@link fromBottom}.
 *
 * @type {<T>(bag: _Bag<T>, ids: readonly T[]) => _Bag<T>}
 */
const pushBag = (bag, ids) => {
    if (ids.length === 0) { return bag }
    const length = bag.length + ids.length
    const appends = bag.appends + 1
    if (bag.stack === null && (length <= smallList || appends <= smallList)) {
        return { items: [.../** @type {readonly any[]} */ (bag.items), ...ids], stack: null, length, appends }
    }
    let stack = bag.stack
    if (stack === null) {
        for (const item of /** @type {readonly any[]} */ (bag.items)) {
            stack = { top: item, rest: stack }
        }
    }
    for (const item of ids) { stack = { top: item, rest: stack } }
    return { items: null, stack, length, appends }
}

/** The items in the order they were appended. @type {<T>(bag: _Bag<T>) => readonly T[]} */
const bagItems = bag => bag.stack === null ? /** @type {readonly any[]} */ (bag.items) : fromBottom(bag.stack)

/** `from` appended onto `into`, in order. @type {<T>(into: _Bag<T>, from: _Bag<T>) => _Bag<T>} */
const appendBag = (into, from) => pushBag(into, bagItems(from))

/** What a loop declares: its parameters, in its body, and its results, after it. @type {(loop: Loop) => readonly BindingId[]} */
const loopBindings = loop => [...loop.parameters, ...loop.results]

/** What a block's own statements and exit declare. @type {(block: Block) => readonly BindingId[]} */
const blockBindings = ({ statements, exit }) => [
    ...statements.flatMap(statement => {
        if (statement[0] === 'define') {
            const [, binding] = statement
            return [binding]
        }
        if (statement[0] === 'loop') {
            const [, loop] = statement
            return loopBindings(loop)
        }
        const [, results] = statement
        return results
    }),
    ...exit[0] === 'loop' ? loopBindings(exit[1]) : [],
]

/**
 * What a function declares outside its body. A capture that hands a
 * binding on as itself, `{ binding: b, value: ['ref', b] }` as a group's
 * member takes a peer, declares nothing: it is that binding. A capture of
 * that number over any other value does declare, and collides.
 *
 * @type {(fn: Fn) => readonly BindingId[]}
 */
const functionBindings = ({ parameters, rest, self, captures }) => [
    ...parameters,
    ...rest === null ? [] : [rest],
    ...self === null ? [] : [self],
    ...captures.flatMap(({ binding, value }) =>
        value instanceof Array && value[0] === 'ref' && value[1] === binding ? [] : [binding]),
]

/** The bindings and the functions met so far in one body. @type {(found: readonly [_Bag<BindingId>, _Bag<Fn>], node: Value | Block) => readonly [_Bag<BindingId>, _Bag<Fn>]} */
const collect = ([bindings, functions], node) =>
    node === null || typeof node !== 'object' ? [bindings, functions]
    : !(node instanceof Array) ? [pushBag(bindings, blockBindings(node)), functions]
    : node[0] === 'function' ? [bindings, pushBag(functions, [node[1]])]
    : [bindings, functions]

/** @type {readonly [_Bag<BindingId>, _Bag<Fn>]} */
const none = [noBag(), noBag()]

/** The bindings a body's blocks declare and the functions it makes, nested functions' own left to them. */
const found = foldNodes(collect, none)

/**
 * Bodies still to walk, first on top. Nested bodies of the node just
 * walked go in front of the rest, as `[...nested, ...rest]` did.
 *
 * @type {(nested: readonly Fn[], rest: Stack<Value | Block>) => Stack<Value | Block>}
 */
const nextBodies = (nested, rest) => pushAll(nested.map(fn => fn.body), rest)

/**
 * Every binding a tree declares, one for each place that declares it, the
 * functions it makes included: what its blocks' statements and loops
 * declare, in lexical order, then for each function met its parameters,
 * rest, self and captures and what its body declares the same way.
 *
 * @type {(root: Value | Block) => readonly BindingId[]}
 */
export const declared = root => {
    /** @type {Stack<Value | Block>} */
    let pending = { top: root, rest: null }
    /** @type {_Bag<BindingId>} */
    let bindings = noBag()
    while (pending !== null) {
        const node = pending.top
        pending = pending.rest
        const [own, functions] = found(node)
        const nested = bagItems(functions)
        bindings = pushBag(appendBag(bindings, own), nested.flatMap(functionBindings))
        pending = nextBodies(nested, pending)
    }
    return bagItems(bindings)
}

/**
 * The indices more than one declaration of a tree has, each once, in the
 * order they first repeat. None means each binding of the tree is declared
 * once.
 *
 * @type {(root: Value | Block) => readonly number[]}
 */
export const collisions = root => {
    const indices = declared(root)
    // `cmp` answers equal for a non-number against every number, so a tree
    // lookup is only for a list of numbers. A short list, or one that is
    // not all numbers, keeps the scan `indexOf` already did.
    if (indices.length <= smallList || indices.some(index => typeof index !== 'number')) {
        const repeated = indices.filter((index, i) => indices.indexOf(index) !== i)
        return repeated.filter((index, i) => repeated.indexOf(index) === i)
    }
    /** @type {(tree: Tree<BindingId>, id: BindingId) => boolean} */
    const holds = (tree, id) => contains(cmp(id))(tree)
    /** @type {(tree: Tree<BindingId>, id: BindingId) => Tree<BindingId>} */
    const remember = (tree, id) => btreeSet(cmp(id))(() => id)(tree)
    /** @type {Tree<BindingId>} */
    let seen = null
    /** @type {Tree<BindingId>} */
    let reported = null
    /** @type {_Bag<BindingId>} */
    let found = noBag()
    for (const index of indices) {
        if (!holds(seen, index)) {
            seen = remember(seen, index)
            continue
        }
        if (holds(reported, index)) { continue }
        reported = remember(reported, index)
        found = pushBag(found, [index])
    }
    return bagItems(found)
}

/** The first number after `next` and every index of `ids`. @type {(next: number, ids: readonly BindingId[]) => number} */
const past = (next, ids) => ids.reduce((most, id) => Math.max(most, id + 1), next)

/** {@link past} the binding a node reads, if it is a read. @type {(next: number, node: Value | Block) => number} */
const pastRead = (next, node) => node instanceof Array && node[0] === 'ref' ? past(next, [node[1]]) : next

/**
 * The first number after every binding a tree declares or reads, the
 * functions it makes included, and no less than `0`: where a pass given
 * the tree starts numbering the bindings it makes, so that none has the
 * index of one already there. A binding the tree only reads is declared
 * outside it and counts the same.
 *
 * @type {(root: Value | Block) => number}
 */
export const after = root => {
    /** @type {Stack<Value | Block>} */
    let pending = { top: root, rest: null }
    let next = 0
    while (pending !== null) {
        const node = pending.top
        pending = pending.rest
        const [own, functions] = found(node)
        const nested = bagItems(functions)
        next = foldNodes(pastRead, past(past(next, bagItems(own)), nested.flatMap(functionBindings)))(node)
        pending = nextBodies(nested, pending)
    }
    return next
}
