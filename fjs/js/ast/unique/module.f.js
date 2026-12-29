/**
 * Whether each binding of a FAST tree is declared once: the check behind
 * [a binding is its number](../todo/binding-identity.md). A binding is its
 * number, so a tree where two declarations have one number has one
 * binding declared twice.
 *
 * @module
 *
 * @import { BindingId, Block, Exit, Function as Fn, FunctionTarget, Loop, LoopTarget, Statement, Value } from '../types.ts'
 * @import { ById } from '../by_id/types.ts'
 * @import { Stack } from '../../../types/stack_walk/types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { idFrom, idGet, idsOf } from '../by_id/module.f.js'
import { children, foldNodes, mapBlocks, mapValues } from '../control/module.f.js'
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
 * `f` folded over every node of a tree, the bodies of the functions it
 * makes included, over an explicit stack, as `foldNodes` folds over the
 * nodes of one body.
 *
 * @template A
 * @param {(acc: A, node: Value | Block) => A} f
 * @param {A} init
 * @returns {(root: Value | Block) => A}
 */
export const foldTree = (f, init) => root => {
    /** @type {Stack<Value | Block>} */
    let pending = { top: root, rest: null }
    let acc = init
    while (pending !== null) {
        /** @type {NonNullable<Stack<Value | Block>>} */
        const { top: node, rest } = pending
        pending = rest
        acc = f(acc, node)
        if (node instanceof Array && node[0] === 'function') { pending = { top: node[1].body, rest: pending } }
        pending = pushAll(children(node), pending)
    }
    return acc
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
export const after = foldTree(pastNode, 0)

/** The loops that a block's own statements and exit are. @type {(block: Block) => readonly Loop[]} */
const loopsOf = ({ statements, exit }) => [
    ...statements.flatMap(statement => statement[0] === 'loop' ? [statement[1]] : []),
    ...exit[0] === 'loop' ? [exit[1]] : [],
]

/**
 * The indices of the loops and the functions that a node itself is or
 * holds: what `foldTree` collects for {@link renamed}.
 *
 * @type {(node: Value | Block) => readonly number[]}
 */
export const targetIndices = node => node === null || typeof node !== 'object' ? []
    : !(node instanceof Array) ? loopsOf(node).map(loop => loop.target.index)
    : node[0] === 'function' ? [node[1].target.index] : []

/**
 * A block with the bindings and the target indices that the two maps have
 * renamed, where they are declared and where they are read, the functions
 * it makes included: how a pass makes a copy that declares nothing the
 * original does. The `text` of a function is what it was made from, and
 * stays.
 *
 * @type {(bindings: ById<BindingId>, targets: ById<number>) => (block: Block) => Block}
 */
export const renamed = (bindings, targets) => {
    /** @type {(id: BindingId) => BindingId} */
    const name = id => idGet(bindings, id) ?? id
    // A transfer names its loop by the target itself, so each has one target.
    /** @type {ById<LoopTarget>} */
    const loopTargets = idFrom(idsOf(targets).map(index => [index, { kind: 'loop', index: assertNotNullish(idGet(targets, index)) }]))
    /** @type {(target: LoopTarget) => LoopTarget} */
    const loopTarget = target => idGet(loopTargets, target.index) ?? target
    /** @type {(target: FunctionTarget) => FunctionTarget} */
    const functionTarget = target => {
        const index = idGet(targets, target.index)
        return index === undefined ? target : { ...target, index }
    }
    /** @type {(loop: Loop) => Loop} */
    const loopOf = loop => ({
        ...loop, target: loopTarget(loop.target), parameters: loop.parameters.map(name), results: loop.results.map(name),
        ...loop.fold === undefined ? {} : { fold: { source: name(loop.fold.source), active: name(loop.fold.active), item: name(loop.fold.item) } },
    })
    /** @type {(id: BindingId | null) => BindingId | null} */
    const nameOrNull = id => id === null ? null : name(id)
    /** @type {(fn: Fn) => Fn} */
    const functionOf = fn => ({
        ...fn, ...fn.group === undefined ? {} : { group: fn.group.map(name) }, target: functionTarget(fn.target),
        parameters: fn.parameters.map(name), rest: nameOrNull(fn.rest), self: nameOrNull(fn.self),
        captures: fn.captures.map(({ binding, value }) => ({ binding: name(binding), value })),
    })
    /** @type {(statement: Statement) => Statement} */
    const statementOf = statement => {
        switch (statement[0]) {
            case 'define': { return ['define', name(statement[1]), statement[2], statement[3]] }
            case 'if': { return ['if', statement[1].map(name), statement[2], statement[3], statement[4]] }
            case 'block': { return ['block', statement[1].map(name), statement[2]] }
            default: { return ['loop', loopOf(statement[1])] }
        }
    }
    /** @type {(exit: Exit) => Exit} */
    const exitOf = exit => {
        switch (exit[0]) {
            case 'loop': { return ['loop', loopOf(exit[1])] }
            case 'break': case 'continue': { return [exit[0], loopTarget(exit[1]), exit[2]] }
            case 'return': { return ['return', functionTarget(exit[1]), exit[2]] }
            default: { return exit }
        }
    }
    const declarations = mapBlocks(({ statements, exit }) => ({ statements: statements.map(statementOf), exit: exitOf(exit) }))
    const readings = mapValues(v => !(v instanceof Array) ? v : v[0] === 'ref' ? ['ref', name(v[1])] : v[0] === 'function' ? ['function', functionOf(v[1])] : v)
    return block => declarations(readings(block))
}
