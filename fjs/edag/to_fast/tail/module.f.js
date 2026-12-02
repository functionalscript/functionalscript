/**
 * Tail status belongs to the terminal evaluation after value placement.
 * Required definitions and nonterminal result reads keep their evaluation
 * owner. An exclusively terminal lazy recipe has one following control region.
 *
 * @module
 * @import { BindingId, Block, LoopTarget, Statement, Value } from '../../../js/ast/types.ts'
 * @import { Task } from '../../../js/ast/task/types.ts'
 * @import { _BlockTask, _Plan, _Recipe, _Result, _Use, _UseTask } from './private.ts'
 */

import { bind, call, done, run } from '../../../js/ast/task/module.f.js'
import { isSpread, logicalChoice, operatorOperands } from '../../../js/ast/module.f.js'
import { exitValues } from '../../../js/ast/control/module.f.js'
import { _invocationTransition } from '../../../js/ast/invocation/module.f.js'
import { fromEntries, mapGet } from '../../../types/map/module.f.js'

/** @type {(value: Value, owner: BindingId | null, tail: boolean) => _UseTask} */
const valueTask = (value, owner, tail) => ({ kind: 'value', value, owner, tail })
/** @type {(block: Block, owner: BindingId | null, tail: boolean) => _UseTask} */
const blockTask = (block, owner, tail) => ({ kind: 'block', block, owner, tail })

/**
 * Inert prefix constructions need no first-demand storage. Only values already
 * established in this invocation may be captured; an outer lazy owner is not
 * established merely because its binding is visible. Ordinary computations and
 * definitions after control statements retain their existing placement.
 * @type {(block: Block, inputs: readonly BindingId[]) => Block}
 */
const snapshots = (block, inputs) => {
    let established = inputs
    /** @type {readonly Statement[]} */
    let statements = []
    for (const statement of block.statements) {
        if (statement[0] !== 'define') { return { ...block, statements: [...statements, ...block.statements.slice(statements.length)] } }
        const available = established
        /** @type {(value: Value) => boolean} */
        const stable = value => !(value instanceof Array) || value[0] === 'ref' && available.includes(value[1])
        const value = statement[2]
        const inert = stable(value) || value instanceof Array && (
            value[0] === 'array' && value[1].every(item => !isSpread(item) && stable(item))
            || value[0] === 'object' && value[1].every(entry => entry[0] === ':' && !(entry[1] instanceof Array) && stable(entry[2]))
            || value[0] === 'function' && value[1].captures.every(capture => stable(capture.value)))
        const required = statement[3] === 'required' || inert
        if (required) { established = [...established, statement[1]] }
        statements = [...statements, statement[3] === 'lazy' && inert ? ['define', statement[1], value, 'required'] : statement]
    }
    return { ...block, statements }
}

/** Terminal uses retain their lazy recipe owner until that recipe is selected. @type {(source: Block) => readonly _Use[]} */
const recipeUses = source => {
    /** @type {readonly _UseTask[]} */
    let pending = [{ kind: 'block', block: source, owner: null, tail: true }]
    /** @type {readonly _Use[]} */
    let uses = []
    while (pending.length !== 0) {
        const [task, ...rest] = pending
        pending = rest
        const { owner } = task
        if (task.kind === 'block') {
            const { block } = task
            const tail = task.tail && block.exit[0] === 'yield' && block.exit[1].length === 1
            const terminal = block.exit[0] === 'loop' ? [blockTask(block.exit[1].body, owner, false)] : []
            pending = [...block.statements.map(statement => /** @type {_UseTask} */ ({ kind: 'statement', statement, owner })),
                ...exitValues(block.exit).map(value => valueTask(value, owner, tail)), ...terminal, ...pending]
            continue
        }
        if (task.kind === 'statement') {
            const statement = task.statement
            if (statement[0] === 'define') {
                pending = [valueTask(statement[2], statement[3] === 'lazy' ? statement[1] : owner, statement[3] === 'lazy'), ...pending]
            } else if (statement[0] === 'block') { pending = [blockTask(statement[2], owner, false), ...pending] }
            else if (statement[0] === 'if') {
                pending = [valueTask(statement[2], owner, false), blockTask(statement[3], owner, false), blockTask(statement[4], owner, false), ...pending]
            } else {
                pending = [...statement[1].initial.map(value => valueTask(value, owner, false)), blockTask(statement[1].body, owner, false), ...pending]
            }
            continue
        }
        const { value } = task
        if (!(value instanceof Array)) { continue }
        if (value[0] === 'ref') { uses = [...uses, { binding: value[1], owner, tail: task.tail }]; continue }
        if (value[0] === 'block') { pending = [blockTask(value[1], owner, task.tail), ...pending]; continue }
        if (value[0] === 'if') {
            pending = [valueTask(value[1], owner, false), blockTask(value[2], owner, task.tail), blockTask(value[3], owner, task.tail), ...pending]
            continue
        }
        if (value[0] === '&&' || value[0] === '||' || value[0] === '??') {
            pending = [valueTask(value[1], owner, false), valueTask(value[2], owner, task.tail), ...pending]
            continue
        }
        pending = value[0] === 'function'
            ? [...value[1].captures.map(capture => valueTask(capture.value, owner, false)), blockTask(value[1].body, owner, false), ...pending]
            : [...operatorOperands(value).map(value => valueTask(value, owner, false)), ...pending]
    }
    return uses
}

/**
 * Each shared terminal recipe keeps one physical continuation. Exclusive lazy
 * dependencies move with its selected continuation without being demanded.
 * @type {(source: Block) => Task<_Plan | null>}
 */
const recipeTask = source => call(() => {
    const definitions = /** @type {readonly _Recipe[]} */ (source.statements.filter(statement => statement[0] === 'define' && statement[3] === 'lazy'))
    if (definitions.length === 0) { return done(null) }
    const uses = recipeUses(source)
    const reads = definitions.map(definition => uses.filter(use => use.binding === definition[1]))
    const roots = definitions.filter((_, index) => reads[Number(index)].length !== 0 && reads[Number(index)].every(use => use.tail && use.owner === null))
    if (roots.length === 0) { return done(null) }
    const owners = fromEntries(definitions.flatMap((definition, index) => {
        const first = reads[Number(index)][0]
        return first !== undefined && first.tail && first.owner !== null && definitions.some(definition => definition[1] === first.owner)
            && reads[Number(index)].every(use => use.tail && use.owner === first.owner) ? [/** @type {const} */ ([definition[1], first.owner])] : []
    }))
    /** @type {(binding: BindingId) => readonly _Recipe[]} */
    const childrenOf = binding => definitions.filter(child => mapGet(owners, child[1]) === binding)
    /** @type {readonly BindingId[]} */
    let pending = roots.map(root => root[1])
    /** @type {readonly BindingId[]} */
    let moved = []
    while (pending.length !== 0) {
        const [binding, ...rest] = pending
        moved = [...moved, binding]
        pending = [...childrenOf(binding).map(child => child[1]), ...rest]
    }
    const movedBindings = moved
    /** @type {(definition: _Recipe) => Task<_Recipe>} */
    const expand = definition => call(() => {
        const children = childrenOf(definition[1])
        /** @type {(index: number, statements: readonly Statement[]) => Task<_Recipe>} */
        const each = (index, statements) => call(() => index === children.length
            ? done(statements.length === 0 ? definition : ['define', definition[1], ['block', { statements, exit: ['yield', [definition[2]]] }], 'lazy'])
            : bind(expand(children[Number(index)]), statement => each(index + 1, [...statements, statement])))
        return each(0, [])
    })
    const block = { ...source, statements: source.statements.filter(statement => statement[0] !== 'define' || !movedBindings.includes(statement[1])) }
    /** @type {(index: number, recipes: readonly _Recipe[]) => Task<_Plan>} */
    const each = (index, recipes) => call(() => index === roots.length ? done({ block, recipes })
        : bind(expand(roots[Number(index)]), recipe => each(index + 1, [...recipes, recipe])))
    return each(0, [])
})

/** The bindings a conversion makes where its caller names none: each its own, below every index a producer gives. @type {(k: number) => BindingId} */
const ownFresh = k => -0x1_0000 - k

/**
 * Convert reached terminal blocks and conditional arms. Other expressions
 * remain complete base results, including references to established calls.
 * Calls transition the fixed invocation signature. Missing values become
 * undefined; spreads and extra arguments finish evaluation before transfer.
 * Factoring a terminal base recipe can produce a one-pass loop with no backedge.
 *
 * A binding the conversion makes is `fresh(k)` for the next `k` not yet
 * taken, counted through the whole conversion, so each has an index of its
 * own where `fresh` answers a different one for every `k`.
 *
 * @type {(source: Block, parameters: readonly BindingId[], self: BindingId, target: LoopTarget, rest?: BindingId | null, fresh?: (k: number) => BindingId) => Block | null}
 */
export const _tailCalls = (source, parameters, self, target, rest = null, fresh = ownFresh) => {
    /** A value that finishes the invocation. @type {(value: Value, next: number) => _Result} */
    const finished = (value, next) => ({ block: { statements: [], exit: ['break', target, [value]] }, changed: false, next })
    /** @type {(value: Value, visitBlock: _BlockTask, next: number) => Task<_Result>} */
    const valueTask = (value, visitBlock, next) => call(() => {
        if (value instanceof Array) {
            if (value[0] === 'block') { return visitBlock(value[1], next) }
            if (value[0] === 'if') {
                return bind(visitBlock(value[2], next), then => bind(visitBlock(value[3], then.next), otherwise => done({
                    block: {
                        statements: [['if', [], value[1], then.block, otherwise.block]],
                        // Both arms transfer; an empty unreachable yield emits
                        // no physical suffix after the terminal conditional.
                        exit: ['yield', []],
                    },
                    changed: then.changed || otherwise.changed,
                    next: otherwise.next,
                })))
            }
            if (value[0] === '()' && value[1] instanceof Array && value[1][0] === 'ref' && value[1][1] === self) {
                return done({ block: _invocationTransition(parameters.length, value[2], target, fresh(next), rest !== null), changed: true, next: next + 1 })
            }
            // the right operand of a logical operator is a terminal region:
            // the operator is the conditional it selects with, where that
            // makes a transition
            if (value[0] === '&&' || value[0] === '||' || value[0] === '??') {
                return bind(visitBlock(logicalChoice(value[0], value[1], value[2], fresh(next)), next + 1), choice => done(choice.changed ? choice : finished(value, next)))
            }
        }
        return done(finished(value, next))
    })
    /** The block, and the next binding not taken. @type {(block: Block, selected: readonly BindingId[], visitBlock: _BlockTask, next: number) => Task<readonly [Block, number]>} */
    const selectedBlockTask = (block, selected, visitBlock, next) => {
        /** Selected recipes yield their choice; other leaves finish the invocation. @type {(value: Value) => Task<readonly [Block, number]>} */
        const selectedValueTask = value => call(() => {
            if (value instanceof Array) {
                const index = value[0] === 'ref' ? selected.indexOf(value[1]) : -1
                if (index !== -1) { return done([{ statements: [], exit: ['yield', selected.length === 1 ? [] : [index]] }, next]) }
                if (value[0] === 'block') { return selectedBlockTask(value[1], selected, visitBlock, next) }
                if (value[0] === '&&' || value[0] === '||' || value[0] === '??') {
                    return selectedBlockTask(logicalChoice(value[0], value[1], value[2], fresh(next)), selected, visitBlock, next + 1)
                }
                if (value[0] === 'if') {
                    /** @type {readonly BindingId[]} */
                    const results = selected.length === 1 ? [] : [fresh(next)]
                    /** @type {readonly Value[]} */
                    const values = results.map(binding => ['ref', binding])
                    return bind(selectedBlockTask(value[2], selected, visitBlock, next + results.length), ([then, afterThen]) => bind(selectedBlockTask(value[3], selected, visitBlock, afterThen), ([otherwise, after]) => done([{
                        statements: [['if', results, value[1], then, otherwise]], exit: ['yield', values],
                    }, after])))
                }
            }
            return bind(valueTask(value, visitBlock, next), result => done([result.block, result.next]))
        })
        return call(() => block.exit[0] === 'throw' || block.exit[0] === 'loop' ? done([block, next])
            : bind(selectedValueTask(/** @type {Extract<Block['exit'], readonly ['yield', readonly Value[]]>} */ (block.exit)[1][0]), ([result, after]) =>
                done([{ statements: [...block.statements, ...result.statements], exit: result.exit }, after])))
    }
    /** @type {(block: Block, visitBlock: _BlockTask, next: number) => Task<_Result>} */
    const ordinaryBlockTask = (block, visitBlock, next) => call(() => {
        if (block.exit[0] === 'throw' || block.exit[0] === 'loop') {
            /** @type {_Result} */
            const result = { block, changed: false, next }
            return done(result)
        }
        return bind(valueTask(/** @type {Extract<Block['exit'], readonly ['yield', readonly Value[]]>} */ (block.exit)[1][0], visitBlock, next), result => done({
            block: { statements: [...block.statements, ...result.block.statements], exit: result.block.exit }, changed: result.changed, next: result.next,
        }))
    })
    /** Every reached recipe transfers; the final arm is the remaining choice. @type {(recipes: readonly _Recipe[], selected: BindingId, index: number, visitBlock: _BlockTask, next: number) => Task<readonly [Block, number]>} */
    const dispatchTask = (recipes, selected, index, visitBlock, next) => call(() => bind(valueTask(recipes[Number(index)][2], visitBlock, next), continuation => index + 1 === recipes.length
        ? done([continuation.block, continuation.next])
        : bind(dispatchTask(recipes, selected, index + 1, visitBlock, continuation.next), ([otherwise, after]) => done([{
            statements: [['if', [], ['===', ['ref', selected], index], continuation.block, otherwise]], exit: ['yield', []],
        }, after]))))
    /** The recursive block visitor is passed to each terminal-value helper. @type {_BlockTask} */
    const blockTask = (block, next) => bind(recipeTask(block), planned => {
        if (planned === null) { return ordinaryBlockTask(block, blockTask, next) }
        const recipes = planned.recipes
        const bindings = recipes.map(recipe => recipe[1])
        if (recipes.length === 1) {
            return bind(valueTask(recipes[0][2], blockTask, next), continuation => bind(selectedBlockTask(planned.block, bindings, blockTask, continuation.next), ([selected, after]) => done({
                block: { statements: [...selected.statements, ...continuation.block.statements], exit: continuation.block.exit }, changed: true, next: after,
            })))
        }
        const selected = fresh(next)
        return bind(selectedBlockTask({ statements: [], exit: planned.block.exit }, bindings, blockTask, next + 1), ([selection, afterSelection]) => bind(dispatchTask(recipes, selected, 0, blockTask, afterSelection), ([continuation, after]) => done({
            block: { statements: [...planned.block.statements, ['block', [selected], selection], ...continuation.statements], exit: continuation.exit }, changed: true, next: after,
        })))
    })
    const result = run(blockTask(source, 0))
    return result.changed ? snapshots(result.block, [...parameters, self, ...rest === null ? [] : [rest]]) : null
}
