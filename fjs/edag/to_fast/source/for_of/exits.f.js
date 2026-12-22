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

import { callback, held } from './fold.f.js'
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
    // nested blocks are not copied once per level.
    /** @type {(arm: Block, next: BindingId, prefix: List<Statement>) => readonly [Block, BindingId] | null} */
    const of = (arm, next, prefix) => {
        const { exit } = arm
        const before = concat(prefix)(arm.statements)
        /** @type {(more: readonly Statement[], exit: Block['exit']) => Block} */
        const ending = (more, exit) => ({ statements: toArray(concat(before)(more)), exit })
        if (exit[0] === 'throw') { return [ending([], exit), next] }
        const value = exit[0] === 'yield' && exit[1].length === 1 ? exit[1][0] : null
        if (!(value instanceof Array)) { return null }
        if (value[0] === 'block') { return of(value[1], next, before) }
        if (value[0] === 'if') {
            const yes = of(value[2], next, null)
            const no = yes === null ? null : of(value[3], yes[1], null)
            return yes === null || no === null ? null : [ending([['if', [], value[1], yes[0], no[0]]], ['yield', []]), no[1]]
        }
        if (value[0] === 'array' && value[1].length === 2 && typeof value[1][0] === 'boolean' && !isSpread(value[1][1])) {
            const [stop, state] = /** @type {readonly [boolean, Value]} */ (value[1])
            if (completing || stop) { return [ending([], ['break', target, [state]]), next] }
            const [on, after] = goingOn(state, next)
            return [ending(on.statements, on.exit), after]
        }
        /** @type {Statement} */
        const iteration = ['define', next, value, 'required']
        const answer = /** @type {Value} */ (['.', ref(next), 1])
        if (completing) { return [ending([iteration], ['break', target, [answer]]), next + 1] }
        const [on, after] = goingOn(answer, next + 1)
        return [ending([iteration, ['if', [], ['.', ref(next), 0], { statements: [], exit: ['break', target, [answer]] }, on]], ['yield', []]), after]
    }
    return (arm, next) => of(arm, next, null)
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
    const inline = mapValues(value => {
        const capture = value instanceof Array && value[0] === 'ref' ? fn.captures.find(c => c.binding === value[1]) : undefined
        return capture === undefined ? value : capture.value
    })
    /** @type {Statement} */
    const loop = ['loop', { target, parameters: [cursor, ...variables], initial: [0, ...initial], results: [result], body: inline(body) }]
    const answered = mapValues(value => value === fold ? ref(result) : value)(block)
    return { statements: [...answered.statements.slice(0, place), ...before, ...admittedId !== null ? [] : [/** @type {Statement} */ (['define', items, array, 'required'])], loop, ...answered.statements.slice(place)], exit: answered.exit }
}
