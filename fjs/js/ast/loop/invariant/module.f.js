/**
 * Keep established invariant inputs outside canonical plain-loop helpers.
 * Source state selection remains unchanged. This narrow graph normalization
 * recovers the established scalar helper when at most one input changes.
 *
 * @module
 * @import { BindingId, Definition, Loop, Value } from '../../types.ts'
 * @import { InvariantState } from './types.ts'
 * @import { Tree } from '../../../../types/btree/types/types.ts'
 */

import { hasLoopTransfer } from '../../control/module.f.js'
import { contains } from '../../../../types/btree/find/module.f.js'
import { set as btreeSet } from '../../../../types/btree/set/module.f.js'
import { cmp } from '../../../../types/function/compare/module.f.js'

/**
 * Up to this many bindings, a scan of the few there are is cheaper than a
 * tree; the work it does is bounded by this number squared.
 *
 * @type {number}
 */
const smallList = 32

/** @type {(ids: readonly BindingId[], id: BindingId, tree: Tree<BindingId>) => boolean} */
const hasId = (ids, id, tree) => tree === null || typeof id !== 'number'
    ? ids.includes(id)
    : contains(cmp(id))(tree)

/** @type {(tree: Tree<BindingId>, id: BindingId) => Tree<BindingId>} */
const remember = (tree, id) => typeof id !== 'number' ? tree : btreeSet(cmp(id))(() => id)(tree)

/** @type {(ids: readonly BindingId[]) => Tree<BindingId>} */
const treeOf = ids => {
    /** @type {Tree<BindingId>} */
    let tree = null
    for (const id of ids) { tree = remember(tree, id) }
    return tree
}

/** @type {(value: Value, id: BindingId) => boolean} */
const names = (value, id) => value instanceof Array && value[0] === 'ref' && value[1] === id

/**
 * A forwarded input may become an external alias only when its entry value is
 * already established. Deferred references and computed initializers keep their
 * original eager entry order. Both signatures still contain at least one slot;
 * genuinely multiple changing inputs retain the aggregate helper.
 *
 * @type {(loop: Loop, deferred?: readonly BindingId[]) => InvariantState}
 */
export const invariantState = (loop, deferred = []) => {
    const unchanged = /** @type {InvariantState} */ ({ loop, aliases: [] })
    const deferredTree = deferred.length <= smallList ? null : treeOf(deferred)
    if (loop.parameters.length < 2 || loop.results.length !== loop.parameters.length || loop.body.statements.length !== 1
        || !loop.initial.every(value => !(value instanceof Array) || value[0] === 'ref' && !hasId(deferred, value[1], deferredTree))) { return unchanged }
    const statement = loop.body.statements[0]
    if (statement[0] !== 'if' || statement[1].length !== 0) { return unchanged }
    const [, , condition, step, otherwise] = statement
    const next = step.exit
    const done = otherwise.exit
    if (next[0] !== 'continue' || next[1] !== loop.target || done[0] !== 'break' || done[1] !== loop.target
        || otherwise.statements.length !== 0 || !step.statements.every(statement => statement[0] === 'define')
        || !done[2].every((value, index) => names(value, loop.parameters[Number(index)]))) { return unchanged }
    const candidates = loop.parameters.map((parameter, index) => names(next[2][Number(index)], parameter))
    const changing = candidates.flatMap((candidate, index) => candidate ? [] : [index])
    if (changing.length > 1) { return unchanged }
    const retained = changing.length === 0 ? 0 : changing[0]
    const aliases = loop.parameters.flatMap((parameter, index) => index === retained ? [] : [{ parameter, result: loop.results[Number(index)], value: loop.initial[Number(index)] }])
    /** @type {readonly Value[]} */
    const operands = [condition, .../** @type {readonly Definition[]} */ (step.statements).map(statement => statement[2]), ...next[2]]
    if (operands.some(value => hasLoopTransfer(value, loop.target))) { return unchanged }
    const exit = loop.body.exit
    return {
        aliases,
        loop: {
            ...loop,
            parameters: [loop.parameters[Number(retained)]], initial: [loop.initial[Number(retained)]], results: [loop.results[Number(retained)]],
            body: {
                statements: [['if', [], condition,
                    { ...step, exit: ['continue', loop.target, [next[2][Number(retained)]]] },
                    { ...otherwise, exit: ['break', loop.target, [done[2][Number(retained)]]] },
                ]],
                exit: (exit[0] === 'continue' || exit[0] === 'break') && exit[1] === loop.target ? [exit[0], exit[1], [exit[2][Number(retained)]]] : exit,
            },
        },
    }
}
