/**
 * The canonical fold adapters share one callback. Only its state projections
 * and continuing iteration rounds can be recovered as this source loop.
 *
 * @import { Block, Function as FastFunction, Item, Statement, Value, _TryFold } from '../../../../js/ast/types.ts'
 */

import { assertEq, assertNotNullish, assertStructurallySame } from '../../../../asserts/module.f.js'
import { empty, mapSet } from '../../../../types/map/module.f.js'
import { firstFold, foldHelper, held } from './fold.f.js'

const target = /** @type {const} */ ({ kind: 'function', index: 0 })
const loop = /** @type {const} */ ({ kind: 'loop', index: 20 })
const active = /** @type {const} */ (0)
const item = /** @type {const} */ (1)
const state = /** @type {const} */ (2)
const variable = /** @type {const} */ (3)
const capture = /** @type {const} */ (4)
const shared = /** @type {const} */ (5)
const items = /** @type {const} */ (21)
const cursor = /** @type {const} */ (22)
const next = /** @type {const} */ (23)

/** @type {(binding: number) => Value} */
const ref = binding => ['ref', binding]
/** @type {(values: readonly Item<Value>[]) => Value} */
const array = values => ['array', values]
/** @type {(value: Value) => Block} */
const yielding = value => ({ statements: [], exit: ['yield', [value]] })
/** @type {(binding: number, value: Value) => Statement} */
const define = (binding, value) => ['define', binding, value, 'required']
/** @type {(value: Value) => Value} */
const again = value => array([false, array([value])])

const project = define(variable, ['.', ref(state), 0])
const done = yielding(array([true, array([ref(variable)])]))
const round = yielding(again(ref(variable)))

/** @type {(round?: Block, done?: Block, statements?: readonly Statement[]) => FastFunction} */
const step = (iteration = round, complete = done, statements = [project]) => ({
    target, parameters: [active, item, state], rest: null, self: null,
    captures: [{ binding: capture, value: ref(15) }], body: { statements,
        exit: ['return', target, ['if', ref(active), iteration, complete]] },
})

/** @type {(active: boolean) => FastFunction} */
const adapter = running => {
    const owner = /** @type {const} */ ({ kind: 'function', index: running ? 1 : 2 })
    const arg = running ? 6 : 9
    const accumulator = /** @type {const} */ (7)
    const callee = running ? 8 : 10
    /** @type {Value} */
    const call = ['()', ref(callee), running ? [true, ref(arg), ref(accumulator)] : [false, undefined, ref(arg)]]
    return { target: owner, parameters: running ? [arg, accumulator] : [arg], captures: [{ binding: callee, value: ref(shared) }],
        rest: null, self: null, body: { statements: [], exit: ['return', owner, running ? call : ['.', call, 1]] } }
}

/** @type {(iteration?: Value, complete?: Value) => _TryFold<Value>} */
const fold = (iteration = ['function', adapter(true)], complete = ['function', adapter(false)]) => ['tryFold', iteration, complete, ref(items), array([0])]

/** @type {(fn: FastFunction, value?: ReturnType<typeof fold>) => ReturnType<typeof foldHelper>} */
const recover = (fn, value = fold()) => foldHelper(mapSet(empty, shared, /** @type {Value} */ (['function', fn])), value, loop.index, items, cursor, next)

export const proof = /** @type {const} */ ({
    taggedExit: () => {
        const normal = array(['normal', array([ref(variable)])])
        const complete = yielding(array([true, array([normal])]))
        /** @type {(value: Value) => ReturnType<typeof foldHelper>} */
        const recoverTagged = value => foldHelper(mapSet(empty, shared, /** @type {Value} */ (['function', step(yielding(array([true, value])), complete)])), fold(), loop.index, items, cursor, next, target)
        assertStructurallySame(assertNotNullish(recoverTagged(array([normal]))).round.exit, ['break', loop, [ref(variable)]])
        assertStructurallySame(assertNotNullish(recoverTagged(array([array(['return', ref(item)])]))).round.exit, ['return', target, ref(item)])
        for (const malformed of [null, array([0]), array([array(['unknown', 1])])]) { assertEq(recoverTagged(malformed), null) }
    },
    firstEagerOperand: () => {
        const candidate = fold()
        const hidden = /** @type {const} */ (['if', false, yielding(candidate), yielding(0)])
        for (const v of /** @type {readonly Value[]} */ ([0, ref(0), ['function', step()], ['block', yielding(candidate)], hidden,
            ['?:', true, candidate, 1], ['.', ['array', []], ['Number', candidate]],
            ['array', [['...', null], candidate]], ['object', [[':', ref(item), 0], [':', 'fold', candidate]]],
            ['()', ref(item), [['...', null], candidate]], ['?.()', ref(item), [['...', null], candidate]]])) { assertEq(firstFold(v), null) }
        assertEq(firstFold(['array', [ref(state), 0, ['.', candidate, 0]]]), candidate)
        const holds = mapSet(mapSet(empty, active, /** @type {Value} */ (undefined)), item, ref(active))
        assertEq(held(holds, ref(item)), undefined)
        const absent = ref(state)
        assertEq(held(holds, absent), absent)
    },
    recoveredRound: () => {
        const choice = yielding(['if', ref(item), yielding(again(['+', ref(variable), ref(capture)])), round])
        const result = assertNotNullish(recover({ ...step(choice), captures: [{ binding: capture, value: null }] }))
        const advance = /** @type {const} */ (['+', ref(cursor), 1])
        assertStructurallySame(result, { id: loop.index, target: loop, cursor, variables: [variable],
            test: ['<', ref(cursor), ['.', ref(items), 'length']], round: { statements: [
                define(item, ['.', ref(items), ['Number', ref(cursor)]]),
                ['if', [], ref(item),
                    { statements: [define(next, ['+', ref(variable), null])], exit: ['continue', loop, [advance, ref(next)]] },
                    { statements: [], exit: ['continue', loop, [advance, ref(variable)]] }]],
                exit: ['yield', []] } })
    },
    otherAdapters: () => {
        const fn = step()
        const entry = adapter(true)
        for (const value of [
            fold(0), fold(['function', { ...entry, captures: [] }]), fold(['function', { ...entry, parameters: [] }]),
            fold(['function', { ...entry, captures: [{ binding: entry.captures[0].binding, value: 1 }] }]),
            fold(['function', entry], ['function', entry]),
        ]) { assertEq(recover(fn, value), null) }
    },
    otherSteps: () => {
        const canonical = step()
        for (const fn of /** @type {readonly FastFunction[]} */ ([
            { ...canonical, captures: [{ binding: capture, value: array([]) }] },
            { ...canonical, parameters: [] }, { ...canonical, self: 16 }, { ...canonical, rest: 16 },
            { ...canonical, body: round },
            { ...canonical, body: { statements: [], exit: ['return', target, 0] } },
            { ...canonical, body: { statements: [], exit: ['return', target, ref(active)] } },
            { ...canonical, body: { statements: [], exit: ['return', target, ['if', ref(item), round, done]] } },
            step(round, { statements: [], exit: ['throw', array([true, array([ref(variable)])])] }),
            step({ statements: [], exit: ['throw', again(ref(variable))] }),
            step(round, done, [define(variable, 1)]), step(round, { ...done, statements: [project] }),
            step(round, round), step(yielding(again(ref(state)))), step(yielding(again(ref(active)))),
        ])) { assertEq(recover(fn), null) }
    },
    packedState: () => {
        const local = /** @type {const} */ (16)
        const packed = yielding(array([false, ['block', { statements: [define(local, ['+', ref(item), 1])], exit: ['yield', [array([ref(local)])]] }]]))
        const result = assertNotNullish(recover(step(packed)))
        assertStructurallySame(result.round.statements.at(-1), define(local, ['+', ref(item), 1]))
        const fn = step(yielding(ref(local)))
        const functions = mapSet(empty, shared, /** @type {Value} */ (['function', fn]))
        const fromHeld = (/** @type {Value} */ pair) => foldHelper(mapSet(functions, local, pair), fold(), loop.index, items, cursor, next)
        const scalar = assertNotNullish(fromHeld(again(42)))
        assertStructurallySame(scalar.round.exit, ['continue', loop, [['+', ref(cursor), 1], 42]])
        assertEq(fromHeld(again(['()', ref(item), []])), null)
        assertEq(fromHeld(array([false, ['block', yielding(array([1]))]])), null)
    },
    otherRounds: () => {
        for (const value of /** @type {readonly Value[]} */ ([
            1, ref(16), array([]), array([true, array([0])]), array([false, ['...', ref(item)]]),
            array([false, 0]), array([false, ref(item)]), array([false, array([])]), array([false, array([['...', ref(item)]])]),
            ['if', true, yielding(0), round], ['if', true, round, yielding(0)],
        ])) { assertEq(recover(step(yielding(value))), null) }
    },
})
