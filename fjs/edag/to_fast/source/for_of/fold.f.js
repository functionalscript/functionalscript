/**
 * Recover a source for-of from the two callbacks of its tryFold. Arbitrary
 * folds keep their standalone native-loop spelling.
 *
 * @module
 * @import { BindingId, Block, Function as FastFunction, LoopTarget, Statement, Value, _Call, _TryFold } from '../../../../js/ast/types.ts'
 * @import { Task } from '../../../../js/ast/task/types.ts'
 * @import { _Facts, _Helper } from './types.ts'
 */

import { isSpread, operatorOperands, unskipped } from '../../../../js/ast/module.f.js'
import { bind, call, done, run } from '../../../../js/ast/task/module.f.js'
import { exitValues, mapValues, reads } from '../../../../js/ast/control/module.f.js'
import { structurallySame } from '../../../../types/object/structurally_same/module.f.js'
import { fromEntries, mapGet, mapHas } from '../../../../types/map/module.f.js'

/** @type {(id: BindingId) => Value} */
export const ref = id => ['ref', id]

/** Whether a value is read without evaluating anything. @type {(value: Value) => boolean} */
export const established = value => !(value instanceof Array) || value[0] === 'ref'

/** The guard of a value that is read without evaluating anything: the value where it is an array, and else an array of what it iterates. @type {(input: Value) => Value} */
export const guardOf = input => ['if', ['instanceof', input, 'Array'], { statements: [], exit: ['yield', [input]] }, { statements: [], exit: ['yield', [['array', [['...', input]]]]] }]

/**
 * `to[k]` wherever a block reads `from[k]`. The bindings are indexed once, so a body of n reads costs n lookups, not
 * n scans of `from`.
 *
 * @type {(from: readonly BindingId[], to: readonly Value[]) => (block: Block) => Block}
 */
export const substituted = (from, to) => {
    const at = fromEntries(from.map((binding, k) => /** @type {const} */ ([binding, to[Number(k)]])))
    return mapValues(value => value instanceof Array && value[0] === 'ref' && mapHas(at, value[1]) ? /** @type {Value} */ (mapGet(at, value[1])) : value)
}

/** @type {(values: _Facts['holds'], value: Value) => Value} */
export const held = (values, value) => {
    let current = value
    while (current instanceof Array && current[0] === 'ref' && mapHas(values, current[1])) { current = mapGet(values, current[1]) }
    return current
}

/** A fold evaluated at this site, before anything else that could fail. @type {(value: Value) => _TryFold<Value> | null} */
export const firstFold = value => {
    let current = value
    while (current instanceof Array && current[0] !== 'ref' && current[0] !== 'function' && current[0] !== 'block' && current[0] !== 'if') {
        if (current[0] === 'tryFold') { return current }
        // Spreads and property keys can fail between operands. A chained
        // member call evaluates its receiver and property before its arguments.
        const values = current[0] === 'object' || current[0] === 'array' && current[1].some(isSpread) ? []
            : current[0] === '.' || current[0] === '?.' || current[0] === '()' || current[0] === '?.()' ? [current[1]]
                : operatorOperands(current).slice(0, unskipped(current))
        const next = values.find(value => value instanceof Array && value[0] !== 'ref')
        if (next === undefined) { return null }
        current = next
    }
    return null
}

/** The shared step a canonical iteration or completion adapter calls. @type {(values: _Facts['holds'], value: Value, active: boolean) => Value | null} */
export const callback = (values, value, active) => {
    const wrapped = held(values, value)
    if (!(wrapped instanceof Array) || wrapped[0] !== 'function') { return null }
    const fn = wrapped[1]
    const capture = fn.captures[0]
    if (capture === undefined) { return null }
    const [first, second] = fn.parameters
    /** @type {_Call<Value>} */
    const call = ['()', ref(capture.binding), active ? [true, ref(first), ref(second)] : [false, undefined, ref(first)]]
    /** @type {FastFunction} */
    const expected = { ...fn, parameters: active ? [first, second] : [first], captures: [capture], rest: null, self: null,
        body: { statements: [], exit: ['return', fn.target, active ? call : ['.', call, 1]] } }
    return structurallySame(fn, expected) ? held(values, capture.value) : null
}

/** @type {(values: _Facts['holds'], block: Block, target: LoopTarget, advance: Value, arity: number, next: number) => Task<readonly [Block, number] | null>} */
const roundOf = (values, block, target, advance, arity, first) => call(/** @type {() => Task<readonly [Block, number] | null>} */ (() => {
    const value = block.exit[0] === 'yield' && block.exit[1].length === 1 ? block.exit[1][0] : null
    if (!(value instanceof Array)) { return done(null) }
    if (value[0] === 'if') {
        return bind(roundOf(values, value[2], target, advance, arity, first), yes => yes === null ? done(null)
            : bind(roundOf(values, value[3], target, advance, arity, yes[1]), no => done(no === null ? null : [
                { statements: [...block.statements, ['if', [], value[1], yes[0], no[0]]], exit: ['yield', []] }, no[1],
            ])))
    }
    const pair = held(values, value)
    if (!(pair instanceof Array) || pair[0] !== 'array' || pair[1].length !== 2 || pair[1][0] !== false) { return done(null) }
    const tuple = pair[1][1]
    if (isSpread(tuple)) { return done(null) }
    const state = held(values, tuple)
    const blockState = state instanceof Array && state[0] === 'block' && state[1].exit[0] === 'yield' ? state[1] : null
    const packed = blockState === null ? state : exitValues(blockState.exit)[0]
    if (!(packed instanceof Array) || packed[0] !== 'array' || packed[1].length !== arity || packed[1].some(isSpread)
        || (pair !== value || state !== tuple) && (state !== packed || packed[1].some(item => item instanceof Array))) { return done(null) }
    const items = /** @type {readonly Value[]} */ (packed[1])
    /** @type {readonly Statement[]} */
    let statements = [...block.statements, ...blockState?.statements ?? []]
    /** @type {readonly Value[]} */
    let result = [advance]
    let next = first
    for (const item of items) {
        if (item instanceof Array && item[0] !== 'ref') {
            statements = [...statements, ['define', next, item, 'required']]
            result = [...result, ref(next)]
            next += 1
        } else { result = [...result, item] }
    }
    return done([{ statements, exit: ['continue', target, result] }, next])
}))

/** @type {(holds: _Facts['holds'], fold: _TryFold<Value>, id: number, items: number, cursor: number, next: number) => _Helper | null} */
export const foldHelper = (holds, fold, id, items, cursor, next) => {
    const shared = callback(holds, fold[1], true)
    if (!(shared instanceof Array) || shared[0] !== 'function' || callback(holds, fold[2], false) !== shared) { return null }
    const fn = shared[1]
    const [active, item, state] = fn.parameters
    const body = fn.body
    const exit = body.exit
    if (fn.captures.some(c => c.value instanceof Array && c.value[0] !== 'ref') || fn.parameters.length !== 3 || fn.self !== null || fn.rest !== null || exit[0] !== 'return') { return null }
    const dispatch = exit[2]
    if (!(dispatch instanceof Array) || dispatch[0] !== 'if' || !structurallySame(dispatch[1], ref(active))) { return null }
    const variables = body.statements.flatMap((s, k) => s[0] === 'define' && structurallySame(s, ['define', s[1], ['.', ref(state), k], 'required']) ? [s[1]] : [])
    const end = dispatch[3].exit
    const done = end[0] === 'yield' && end[1].length === 1 ? held(holds, end[1][0]) : null
    if (variables.length !== body.statements.length || dispatch[3].statements.length !== 0
        || !structurallySame(done, ['array', [true, ['array', variables.map(ref)]]])
        || reads(state)(dispatch[2]) !== 0 || reads(active)(dispatch[2]) !== 0) { return null }
    const target = /** @type {const} */ ({ kind: 'loop', index: id })
    const access = /** @type {Value} */ (['.', ref(items), ['Number', ref(cursor)]])
    const round = run(roundOf(holds, dispatch[2], target, ['+', ref(cursor), 1], variables.length, next))
    if (round === null) { return null }
    return { id, target, variables, cursor, test: ['<', ref(cursor), ['.', ref(items), 'length']],
        round: substituted(fn.captures.map(c => c.binding), fn.captures.map(c => c.value))({
            statements: [['define', item, access, 'required'], ...round[0].statements], exit: round[0].exit,
        }) }
}
