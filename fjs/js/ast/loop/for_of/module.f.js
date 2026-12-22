/**
 * The `for…of` loop among normalized statements: a guard that makes an array
 * of what the loop was given, then a loop over that array's indices. Both
 * the source writer's recovery of the loop from its helper and its
 * preparation as a statement ask here, so what one makes the other takes.
 *
 * @module
 *
 * @import { BindingId, Block, Loop, LoopTarget, Value } from '../../types.ts'
 * @import { ForOfLoop } from './types.ts'
 * @import { Stack } from '../../../../types/stack_walk/types.ts'
 * @import { PersistentSet } from '../../../../types/set/types.ts'
 */

import { countNodes, exitValues, foldNodes, mapValues, reads, rebuild, someBlock } from '../../control/module.f.js'
import { fromBottom, pushAll } from '../../../../types/stack_walk/module.f.js'
import { add, empty, has } from '../../../../types/set/module.f.js'
import { done, run } from '../../task/module.f.js'
import { structurallySame } from '../../../../types/object/structurally_same/module.f.js'
import { ok, unwrap } from '../../../../types/result/module.f.js'

/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]

/** @type {(value: Value) => Block} */
const yielding = value => ({ statements: [], exit: ['yield', [value]] })

/**
 * What a guard was given, in an array of its own since `undefined` can be
 * given: the guard answers an array as it is and copies anything else,
 * which fails for what cannot be iterated. What it was given is read three
 * times, so it is a reference or a primitive.
 *
 * @type {(value: Value) => readonly [Value] | null}
 */
const guarded = value => {
    if (!(value instanceof Array) || value[0] !== 'if') { return null }
    const test = value[1]
    if (!(test instanceof Array) || test[0] !== 'instanceof') { return null }
    const source = test[1]
    return (!(source instanceof Array) || source[0] === 'ref')
        && structurallySame(value, ['if', ['instanceof', source, 'Array'], yielding(source), yielding(['array', [['...', source]]])])
        ? [source] : null
}

/**
 * Up to this many targets, a copy or a scan of the few there are is cheaper
 * than a stack or a set; the work it does is bounded by this number squared.
 *
 * @type {number}
 */
const smallList = 32

/**
 * A growing list. While it stays short, `items` holds it; past
 * {@link smallList}, `stack` holds it with the first item at the bottom.
 *
 * @template T
 * @typedef {{ readonly items: readonly T[] | null, readonly stack: Stack<T>, readonly length: number }} _Bag
 */

/** @type {<T>() => _Bag<T>} */
const noBag = () => ({ items: [], stack: null, length: 0 })

/** @type {<T>(bag: _Bag<T>, items: readonly T[]) => _Bag<T>} */
const pushBag = (bag, items) => {
    if (items.length === 0) { return bag }
    const length = bag.length + items.length
    if (bag.stack === null && length <= smallList) {
        return { items: [.../** @type {readonly any[]} */ (bag.items), ...items], stack: null, length }
    }
    let stack = bag.stack
    if (stack === null) {
        for (const item of /** @type {readonly any[]} */ (bag.items)) {
            stack = { top: item, rest: stack }
        }
    }
    for (const item of items) { stack = { top: item, rest: stack } }
    return { items: null, stack, length }
}

/** @type {<T>(bag: _Bag<T>) => readonly T[]} */
const bagItems = bag => bag.stack === null ? /** @type {readonly any[]} */ (bag.items) : fromBottom(bag.stack)

/** @type {readonly [_Bag<LoopTarget>, _Bag<LoopTarget>]} */
const noTargets = [noBag(), noBag()]

/** The loops a tree holds and the loops its transfers name. */
/** @type {(root: Value | Block) => readonly [readonly LoopTarget[], readonly LoopTarget[]]} */
const targets = root => {
    const [held, named] = foldNodes(
        /** @type {(found: readonly [_Bag<LoopTarget>, _Bag<LoopTarget>], node: Value | Block) => readonly [_Bag<LoopTarget>, _Bag<LoopTarget>]} */
        (([held, named], node) => {
            if (node === null || typeof node !== 'object' || node instanceof Array) { return [held, named] }
            const { statements, exit } = node
            return [
                pushBag(held, [...statements.flatMap(statement => statement[0] === 'loop' ? [statement[1].target] : []), ...exit[0] === 'loop' ? [exit[1].target] : []]),
                exit[0] === 'break' || exit[0] === 'continue' ? pushBag(named, [exit[1]]) : named,
            ]
        }), noTargets)(root)
    return [bagItems(held), bagItems(named)]
}

/**
 * The blocks a round ends at: those that exit by a `continue` of its
 * loop, where source writes the statement. A round is a decision of what
 * it ends at: its own block, or each arm of the `if` without results that
 * closes it, arm by arm. A `continue` anywhere else, before a statement or
 * inside a value or an inner loop, is not found here.
 *
 * @type {(target: LoopTarget) => (round: Block) => readonly Block[]}
 */
export const ends = target => round => {
    /** @type {Stack<Block>} */
    let pending = { top: round, rest: null }
    /** @type {_Bag<Block>} */
    let found = noBag()
    while (pending !== null) {
        /** @type {Block} */
        const block = pending.top
        pending = pending.rest
        const { statements, exit } = block
        const last = statements.at(-1)
        found = exit[0] === 'continue' && exit[1] === target ? pushBag(found, [block]) : found
        pending = last !== undefined && last[0] === 'if' && last[1].length === 0 && structurallySame(exit, ['yield', []])
            ? pushAll([last[3], last[4]], pending) : pending
    }
    return bagItems(found)
}

/**
 * A tree whose every `continue` of a loop is handed `f` of what it was
 * handed.
 *
 * @type {(target: LoopTarget, f: (values: readonly Value[]) => readonly Value[]) => (block: Block) => Block}
 */
export const mapEnds = (target, f) => {
    /** @type {(block: Block) => Block} */
    const mapped = ({ statements, exit }) => ({ statements, exit: exit[0] === 'continue' && exit[1] === target ? ['continue', target, f(exit[2])] : exit })
    return block => unwrap(run(rebuild({ value: value => done(ok(value)), statement: statement => done(ok(statement)), block: block => done(ok(mapped(block))) })(block)))
}

/** Whether a value is made where it stands: neither a primitive nor a reference. @type {(value: Value) => boolean} */
const made = value => value instanceof Array && value[0] !== 'ref'

/** How many transfers a tree makes to a loop. @type {(target: LoopTarget) => (root: Block) => number} */
const transfers = target => countNodes(node => node !== null && typeof node === 'object' && !(node instanceof Array)
    && (node.exit[0] === 'continue' || node.exit[0] === 'break') && node.exit[1] === target)

/** Whether a round of a loop can leave it: by an owning return, or by a transfer to a loop that is neither the round's own nor held by it. @type {(target: LoopTarget, round: Block) => boolean} */
const leaves = (target, round) => {
    const [held, named] = targets(round)
    if (someBlock(({ exit }) => exit[0] === 'return')(round)) { return true }
    if (held.length <= smallList) { return named.some(to => to !== target && !held.includes(to)) }
    /** @type {PersistentSet<LoopTarget>} */
    let heldSet = empty
    for (const item of held) { heldSet = add(item)(heldSet) }
    for (const to of named) {
        if (to !== target && !has(to)(heldSet)) { return true }
    }
    return false
}

/**
 * The `for…of` loop two adjacent statements of a block are, the guard at
 * `index` and the loop after it, or null. The loop counts from zero while
 * the count is below the array's length, and a round continues with the
 * next count and each variable's next value, at each of its
 * {@link ends} and by no other transfer; the array and the count are
 * read by the item's read alone, in the round and after the loop. A
 * variable no end changes is not one: whoever makes the loop reads its
 * value at entry instead.
 *
 * A round with one end, its own exit, is answered yielding there; any
 * other is answered with each end a `continue` of the variables' next
 * values, the count's left out. Such an end is handed references and
 * primitives alone: source reads an assignment as a step of its own, so
 * a value an end made where it is handed would be written as one and
 * read back as another graph.
 *
 * @type {(block: Block, index: number) => ForOfLoop | null}
 */
export const forOfLoopOf = (block, index) => {
    const [first, second] = block.statements.slice(index, index + 2)
    if (first === undefined || second === undefined || first[0] !== 'define' || first[3] !== 'required' || second[0] !== 'loop') { return null }
    const source = guarded(first[2])
    const items = first[1]
    const loop = second[1]
    const { target, results } = loop
    const [cursor, ...variables] = loop.parameters
    const [, ...initial] = loop.initial
    const branch = loop.body.statements[0]
    if (source === null || cursor === undefined || branch === undefined || branch[0] !== 'if') { return null }
    const whole = branch[3]
    const closing = ends(target)(whole)
    const all = closing.map(end => exitValues(end.exit))
    /** @type {Loop} */
    const expected = { target, parameters: loop.parameters, initial: [0, ...initial], results, body: {
        statements: [['if', [], ['<', ref(cursor), ['.', ref(items), 'length']], whole, { statements: [], exit: ['break', target, variables.map(ref)] }]],
        exit: ['yield', []],
    } }
    /** @type {Block} */
    const body = closing[0] === whole ? { statements: whole.statements, exit: ['yield', all[0].slice(1)] } : mapEnds(target, next => next.slice(1))(whole)
    /** @type {Value} */
    const access = ['.', ref(items), ['Number', ref(cursor)]]
    const accesses = countNodes(node => structurallySame(node, access))(body)
    if (!structurallySame(loop, expected) || results.length !== variables.length || initial.length !== variables.length
        || all.length === 0 || transfers(target)(whole) !== all.length || closing[0] !== whole && all.some(next => next.slice(1).some(made))
        || all.some(next => next.length !== variables.length + 1 || !structurallySame(next[0], ['+', ref(cursor), 1]))
        || leaves(target, body) || reads(cursor)(body) !== accesses || reads(items)(body) !== accesses
        || reads(items)({ statements: block.statements.slice(index + 2), exit: block.exit }) !== 0 || reads(items)(['array', initial]) !== 0
        || variables.some((variable, k) => all.every(next => structurallySame(next[Number(k + 1)], ref(variable))))) { return null }
    const named = whole.statements.flatMap(statement => statement[0] === 'define' && statement[3] === 'required' && structurallySame(statement[2], access) ? [statement[1]] : [])
    return { target, source: source[0], item: named.length === 0 ? null : named[0], access, variables, initial, results, body }
}

/**
 * A round whose item is `item` wherever it was read: the binding the round
 * had for it, whose definition goes, or one made for a round that read it
 * in place.
 *
 * @type {(loop: ForOfLoop, item: BindingId) => Block}
 */
export const round = ({ access, body }, item) => {
    const { statements, exit } = mapValues(value => structurallySame(value, access) ? ref(item) : value)(body)
    return { statements: statements.filter(statement => statement[0] !== 'define' || statement[1] !== item), exit }
}
