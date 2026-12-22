/**
 * A fold whose rounds may stop early as the loop it is, for a backend that
 * lowers FAST loops itself, such as the IR. The compiler writes a source
 * `for…of` that has a `break` or a `return` as a fold whose step answers
 * `[true, result]` at such an exit, which {@link foldHelper} does not read
 * as a source loop. Here every end of a round either continues with the
 * next state or breaks with the fold's answer, and the loop's one result
 * is that answer: the same value, made at the same point, as the fold made.
 *
 * @module
 * @import { BindingId, Block, LoopTarget, Statement, Value, _TryFold } from '../../../../js/ast/types.ts'
 * @import { _Facts } from './types.ts'
 * @import { List } from '../../../../types/list/types.ts'
 */

import { callback, held, substituted } from './fold.f.js'
import { isSpread } from '../../../../js/ast/module.f.js'
import { mapValues, reads } from '../../../../js/ast/control/module.f.js'
import { concat } from '../../../../types/list/module.f.js'
import { toArray } from '../../../../types/list/alt/module.f.js'
import { generate } from '../../../../types/array/generate/module.f.js'
import { structurallySame } from '../../../../types/object/structurally_same/module.f.js'

/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]

/** Whether a value is read without evaluating anything. @type {(value: Value) => boolean} */
const established = value => !(value instanceof Array) || value[0] === 'ref'

/** @type {(value: Value) => Value} */
const guarded = input => ['if', ['instanceof', input, 'Array'], { statements: [], exit: ['yield', [input]] }, { statements: [], exit: ['yield', [['array', [['...', input]]]]] }]

/**
 * A conditional whose arms are being read: the statements before it, its
 * test, its first arm's end once read, its second arm, and the
 * conditionals around it.
 *
 * @typedef {{ readonly before: List<Statement>, readonly test: Value, readonly yes: Block | null, readonly no: Block, readonly rest: _Waiting | null }} _Waiting
 */

/** A block of the statements `before`, then `more`, that exits by `exit`. @type {(before: List<Statement>, more: readonly Statement[], exit: Block['exit']) => Block} */
const ending = (before, more, exit) => ({ statements: toArray(concat(before)(more)), exit })

/**
 * The ends of an arm of the shared step, with the binding after those it
 * makes, or null where an arm is read otherwise. An arm yields one
 * iteration, `[stop, state]`: a conditional or a block yields one at each
 * of its ends. The answer of a completion, `stop` aside, and of a round
 * that stops is the state; a round that goes on continues with the next
 * cursor and each variable of the state.
 *
 * @type {(target: LoopTarget, advance: Value, arity: number, completing: boolean) => (arm: Block, next: BindingId) => readonly [Block, BindingId] | null}
 */
const ended = (target, advance, arity, completing) => {
    /** @type {(state: Value, next: BindingId) => readonly [Block, BindingId]} */
    const goingOn = (state, next) => state instanceof Array && state[0] === 'array' && state[1].length === arity && !state[1].some(isSpread)
        ? [{ statements: [], exit: ['continue', target, [advance, .../** @type {readonly Value[]} */ (state[1])]] }, next]
        : [{ statements: [['define', next, state, 'required']], exit: ['continue', target, [advance, ...generate(arity, k => /** @type {Value} */ (['.', ref(next), k]))]] }, next + 1]
    // A block value's statements join the ones before it as a list, made an array once at each end, so
    // nested blocks are not copied once per level. The arms of a conditional wait on a stack of their own,
    // not on the host's, so no depth of blocks and conditionals is too deep.
    return (first, from) => {
        let arm = first
        let next = from
        /** @type {List<Statement>} */
        let prefix = null
        /** @type {_Waiting | null} */
        let waiting = null
        while (true) {
            const { exit } = arm
            const before = concat(prefix)(arm.statements)
            const value = exit[0] === 'yield' && exit[1].length === 1 ? exit[1][0] : null
            /** @type {readonly [Block, BindingId] | null} */
            let end = null
            if (exit[0] === 'throw') {
                end = [ending(before, [], exit), next]
            } else if (!(value instanceof Array)) {
                return null
            } else if (value[0] === 'block') {
                arm = value[1]
                prefix = before
            } else if (value[0] === 'if') {
                waiting = { before, test: value[1], yes: null, no: value[3], rest: waiting }
                arm = value[2]
                prefix = null
            } else if (value[0] === 'array' && value[1].length === 2 && typeof value[1][0] === 'boolean' && !isSpread(value[1][1])) {
                const [stop, state] = /** @type {readonly [boolean, Value]} */ (value[1])
                if (completing || stop) {
                    end = [ending(before, [], ['break', target, [state]]), next]
                } else {
                    const [on, after] = goingOn(state, next)
                    end = [ending(before, on.statements, on.exit), after]
                }
            } else {
                /** @type {Statement} */
                const iteration = ['define', next, value, 'required']
                const answer = /** @type {Value} */ (['.', ref(next), 1])
                if (completing) {
                    end = [ending(before, [iteration], ['break', target, [answer]]), next + 1]
                } else {
                    const [on, after] = goingOn(answer, next + 1)
                    end = [ending(before, [iteration, ['if', [], ['.', ref(next), 0], { statements: [], exit: ['break', target, [answer]] }, on]], ['yield', []]), after]
                }
            }
            // an end closes each conditional whose second arm it ends, and opens the second arm of the one after
            while (end !== null) {
                if (waiting === null) { return end }
                const { before, test, yes, no, rest } = waiting
                if (yes === null) {
                    waiting = { before, test, yes: end[0], no, rest }
                    arm = no
                    next = end[1]
                    prefix = null
                    end = null
                } else {
                    end = [ending(before, [['if', [], test, yes, end[0]]], ['yield', []]), end[1]]
                    waiting = rest
                }
            }
        }
    }
}

/**
 * The block whose fold at `place` is the loop it is, or null: a fold whose
 * step and completion adapt one shared step, as {@link foldHelper} reads
 * them, whose state at entry is an array of as many variables as the
 * step reads, and whose arms answer iterations. The source and each made
 * initial value are defined first, in the order the fold made them, then
 * the iterable as an array, as the fold admits it, and the loop. Bindings
 * the block makes are numbered from `first`.
 *
 * @type {(values: _Facts['holds'], block: Block, place: number, fold: _TryFold<Value>, first: BindingId) => Block | null}
 */
export const exited = (values, block, place, fold, first) => {
    const shared = callback(values, fold[1], true)
    if (!(shared instanceof Array) || shared[0] !== 'function' || callback(values, fold[2], false) !== shared) { return null }
    const fn = shared[1]
    const [active, item, state] = fn.parameters
    const { statements, exit } = fn.body
    if (active === undefined || item === undefined || state === undefined || fn.parameters.length !== 3 || fn.self !== null || fn.rest !== null
        || fn.captures.some(capture => !established(capture.value)) || exit[0] !== 'return') { return null }
    const dispatch = exit[2]
    if (!(dispatch instanceof Array) || dispatch[0] !== 'if' || !structurallySame(dispatch[1], ref(active))) { return null }
    const [, , round, completion] = dispatch
    const variables = statements.flatMap((s, k) => s[0] === 'define' && structurallySame(s, ['define', s[1], ['.', ref(state), k], 'required']) ? [s[1]] : [])
    const tuple = held(values, fold[4])
    if (variables.length !== statements.length || !(tuple instanceof Array) || tuple[0] !== 'array' || tuple[1].length !== variables.length || tuple[1].some(isSpread)
        || [round, completion].some(arm => reads(state)(arm) !== 0 || reads(active)(arm) !== 0) || reads(item)(completion) !== 0) { return null }
    const target = /** @type {const} */ ({ kind: 'loop', index: first })
    const cursor = first + 1
    const result = first + 2
    const advance = /** @type {Value} */ (['+', ref(cursor), 1])
    const arm = ended(target, advance, variables.length, false)(round, first + 3)
    const done = arm === null ? null : ended(target, advance, variables.length, true)(completion, arm[1])
    if (arm === null || done === null) { return null }
    // The source and each made initial value, in the order the fold makes them.
    const operands = [fold[3], .../** @type {readonly Value[]} */ (tuple[1]).map((value, k) => tuple === fold[4] || !(value instanceof Array) ? value : /** @type {Value} */ (['.', fold[4], k]))]
    // Operand `k` that is made is named `done[1] + k`, and the admitted array after them.
    /** @type {(k: number) => BindingId} */
    const nameOf = k => done[1] + k
    const named = nameOf(operands.length)
    /** @type {readonly Statement[]} */
    const before = operands.flatMap((value, k) => established(value) ? [] : [/** @type {Statement} */ (['define', nameOf(k), value, 'required'])])
    const [source, ...initial] = operands.map((value, k) => established(value) ? value : ref(nameOf(k)))
    // A source the compiler admitted is an array already.
    const admitted = held(values, fold[3])
    const input = admitted instanceof Array && admitted[0] === 'if' && admitted[1] instanceof Array && admitted[1][0] === 'instanceof' ? admitted[1][1] : null
    const array = input !== null && established(input) && structurallySame(admitted, guarded(input)) ? source : guarded(source)
    const admittedId = array instanceof Array && array[0] === 'ref' ? array[1] : null
    const items = admittedId ?? named
    /** @type {Block} */
    const body = { statements: [['if', [], ['<', ref(cursor), ['.', ref(items), 'length']],
        { statements: [['define', item, ['.', ref(items), ['Number', ref(cursor)]], 'required'], ...arm[0].statements], exit: arm[0].exit }, done[0]]], exit: ['yield', []] }
    const inline = substituted(fn.captures.map(c => c.binding), fn.captures.map(c => c.value))
    /** @type {Statement} */
    const loop = ['loop', { target, parameters: [cursor, ...variables], initial: [0, ...initial], results: [result], body: inline(body) }]
    const answered = mapValues(value => value === fold ? ref(result) : value)(block)
    return { statements: [...answered.statements.slice(0, place), ...before, ...admittedId !== null ? [] : [/** @type {Statement} */ (['define', items, array, 'required'])], loop, ...answered.statements.slice(place)], exit: answered.exit }
}
