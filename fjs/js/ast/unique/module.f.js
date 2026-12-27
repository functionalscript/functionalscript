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
 */

import { children, foldNodes } from '../control/module.f.js'
import { fromBottom, pushAll } from '../../../types/stack_walk/module.f.js'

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

/** The blocks and the functions met so far in one body, the last on top. @type {(met: readonly [Stack<Block>, Stack<Fn>], node: Value | Block) => readonly [Stack<Block>, Stack<Fn>]} */
const collect = ([blocks, functions], node) =>
    node === null || typeof node !== 'object' ? [blocks, functions]
    : !(node instanceof Array) ? [{ top: node, rest: blocks }, functions]
    : node[0] === 'function' ? [blocks, { top: node[1], rest: functions }]
    : [blocks, functions]

/** @type {readonly [Stack<Block>, Stack<Fn>]} */
const none = [null, null]

/** The blocks and the functions of one body, each last on top. */
const met = foldNodes(collect, none)

/** What a body's blocks declare and the functions it makes, nested functions' own left to them. @type {(node: Value | Block) => readonly [readonly BindingId[], readonly Fn[]]} */
const found = node => {
    const [blocks, functions] = met(node)
    return [fromBottom(blocks).flatMap(blockBindings), fromBottom(functions)]
}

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
    /** @type {Stack<readonly BindingId[]>} */
    let bindings = null
    while (pending !== null) {
        const node = pending.top
        pending = pending.rest
        const [own, nested] = found(node)
        bindings = pushAll([nested.flatMap(functionBindings), own], bindings)
        pending = nextBodies(nested, pending)
    }
    return fromBottom(bindings).flat()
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
    // The sort is stable, so a run of one index holds its places in order
    // and the second of the run is where the index first repeats.
    const places = indices.map((_, place) => place).toSorted((a, b) => indices[Number(a)] - indices[Number(b)])
    /** @type {(at: number) => number | undefined} */
    const indexAt = at => indices[Number(places[Number(at)])]
    return places
        .filter((_, at) => at !== 0 && indexAt(at) === indexAt(at - 1) && (at === 1 || indexAt(at) !== indexAt(at - 2)))
        .toSorted((a, b) => a - b)
        .map(place => indices[Number(place)])
}

/** The first number after `next` and every index of `ids`. @type {(next: number, ids: readonly BindingId[]) => number} */
const past = (next, ids) => ids.reduce((most, id) => Math.max(most, id + 1), next)

/**
 * The first number after `next` and every binding that a node itself
 * declares or reads: what a walk over a tree's nodes folds to number the
 * bindings it is going to make.
 *
 * @type {(next: number, node: Value | Block) => number}
 */
export const pastNode = (next, node) => {
    if (node === null || typeof node !== 'object') { return next }
    if (!(node instanceof Array)) { return past(next, blockBindings(node)) }
    switch (node[0]) {
        case 'ref': { return Math.max(next, node[1] + 1) }
        case 'function': { return past(next, functionBindings(node[1])) }
        default: { return next }
    }
}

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
        /** @type {NonNullable<Stack<Value | Block>>} */
        const { top: node, rest } = pending
        pending = rest
        next = pastNode(next, node)
        if (node instanceof Array && node[0] === 'function') { pending = { top: node[1].body, rest: pending } }
        pending = pushAll(children(node), pending)
    }
    return next
}
