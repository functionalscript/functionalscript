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
 */

import { countNodes, foldNodes, mapValues, reads, someBlock } from '../../control/module.f.js'
import { structurallySame } from '../../../../types/object/structurally_same/module.f.js'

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

/** @type {readonly [readonly LoopTarget[], readonly LoopTarget[]]} */
const noTargets = [[], []]

/** The loops a tree holds and the loops its transfers name. */
const targets = foldNodes(
    /** @type {(found: readonly [readonly LoopTarget[], readonly LoopTarget[]], node: Value | Block) => readonly [readonly LoopTarget[], readonly LoopTarget[]]} */
    (([held, named], node) => {
        if (node === null || typeof node !== 'object' || node instanceof Array) { return [held, named] }
        const { statements, exit } = node
        return [
            [...held, ...statements.flatMap(statement => statement[0] === 'loop' ? [statement[1].target] : []), ...exit[0] === 'loop' ? [exit[1].target] : []],
            exit[0] === 'break' || exit[0] === 'continue' ? [...named, exit[1]] : named,
        ]
    }), noTargets)

/** Whether a round can end anywhere but at its end: by an owning return, or by a transfer to a loop it does not hold. @type {(round: Block) => boolean} */
const leaves = round => {
    const [held, named] = targets(round)
    return someBlock(({ exit }) => exit[0] === 'return')(round) || named.some(target => !held.includes(target))
}

/**
 * The `for…of` loop two adjacent statements of a block are, the guard at
 * `index` and the loop after it, or null. The loop counts from zero while
 * the count is below the array's length, and a round continues with the
 * next count and each variable's next value; the array and the count are
 * read by the item's read alone, in the round and after the loop. A
 * variable no round changes is not one: whoever makes the loop reads its
 * value at entry instead.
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
    const { statements, exit } = branch[3]
    if (exit[0] !== 'continue' || exit[1] !== target || branch[4].exit[1] !== target) { return null }
    const [, ...next] = exit[2]
    /** @type {Loop} */
    const expected = { target, parameters: loop.parameters, initial: [0, ...initial], results, body: {
        statements: [['if', [], ['<', ref(cursor), ['.', ref(items), 'length']],
            { statements, exit: ['continue', target, [['+', ref(cursor), 1], ...next]] },
            { statements: [], exit: ['break', target, variables.map(ref)] }]],
        exit: ['yield', []],
    } }
    /** @type {Block} */
    const body = { statements, exit: ['yield', next] }
    /** @type {Value} */
    const access = ['.', ref(items), ['Number', ref(cursor)]]
    const accesses = countNodes(node => structurallySame(node, access))(body)
    if (!structurallySame(loop, expected) || results.length !== variables.length || next.length !== variables.length || initial.length !== variables.length
        || leaves(body) || reads(cursor)(body) !== accesses || reads(items)(body) !== accesses
        || reads(items)({ statements: block.statements.slice(index + 2), exit: block.exit }) !== 0 || reads(items)(['array', initial]) !== 0
        || next.some((value, k) => structurallySame(value, ref(variables[Number(k)])))) { return null }
    const named = statements.flatMap(statement => statement[0] === 'define' && statement[3] === 'required' && structurallySame(statement[2], access) ? [statement[1]] : [])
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
