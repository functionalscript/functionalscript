/**
 * Whether the bindings of a FAST tree are told apart by their content: the
 * check behind [a binding is its number](../todo/binding-identity.md). A
 * tree whose bindings each have an index no other has reads the same on
 * every executor; one where two share an index is told apart only by which
 * object each is.
 *
 * @module
 *
 * @import { BindingId, Block, Function as Fn, Loop, Value } from '../types.ts'
 */

import { foldNodes } from '../control/module.f.js'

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
 * member takes a peer, declares nothing: it is that binding. Another
 * binding of the same index does declare, and collides.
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

/** The bindings and the functions met so far in one body. @type {(found: readonly [readonly BindingId[], readonly Fn[]], node: Value | Block) => readonly [readonly BindingId[], readonly Fn[]]} */
const collect = ([bindings, functions], node) =>
    node === null || typeof node !== 'object' ? [bindings, functions]
    : !(node instanceof Array) ? [[...bindings, ...blockBindings(node)], functions]
    : node[0] === 'function' ? [bindings, [...functions, node[1]]]
    : [bindings, functions]

/** @type {readonly [readonly BindingId[], readonly Fn[]]} */
const none = [[], []]

/** The bindings a body's blocks declare and the functions it makes, nested functions' own left to them. */
const found = foldNodes(collect, none)

/**
 * Every binding a tree declares, one for each place that declares it, the
 * functions it makes included: what its blocks' statements and loops
 * declare, in lexical order, then for each function met its parameters,
 * rest, self and captures and what its body declares the same way.
 *
 * @type {(root: Value | Block) => readonly BindingId[]}
 */
export const declared = root => {
    /** @type {readonly (Value | Block)[]} */
    let pending = [root]
    /** @type {readonly BindingId[]} */
    let bindings = []
    while (pending.length !== 0) {
        const [node, ...rest] = pending
        const [own, nested] = found(node)
        bindings = [...bindings, ...own, ...nested.flatMap(functionBindings)]
        pending = [...nested.map(fn => fn.body), ...rest]
    }
    return bindings
}

/**
 * The indices more than one declaration of a tree has, each once, in the
 * order they first repeat. None means the tree's bindings are told apart
 * by their indices alone.
 *
 * @type {(root: Value | Block) => readonly number[]}
 */
export const collisions = root => {
    const indices = declared(root).map(({ index }) => index)
    const repeated = indices.filter((index, i) => indices.indexOf(index) !== i)
    return repeated.filter((index, i) => repeated.indexOf(index) === i)
}

/** The first number after `next` and every index of `ids`. @type {(next: number, ids: readonly BindingId[]) => number} */
const past = (next, ids) => ids.reduce((most, { index }) => Math.max(most, index + 1), next)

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
    /** @type {readonly (Value | Block)[]} */
    let pending = [root]
    let next = 0
    while (pending.length !== 0) {
        const [node, ...rest] = pending
        const [own, nested] = found(node)
        next = foldNodes(pastRead, past(past(next, own), nested.flatMap(functionBindings)))(node)
        pending = [...nested.map(fn => fn.body), ...rest]
    }
    return next
}
