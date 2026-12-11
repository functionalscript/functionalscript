/**
 * A loop helper called once, at its definer's exit, becomes that function's
 * own loop; every other shape is the function it was.
 *
 * @import { BindingId, Block, Exit, Function as FastFunction, FunctionTarget, Loop, LoopTarget, Statement, Value } from '../../types.ts'
 */

import { assertEq, assertStructurallySame } from '../../../../asserts/module.f.js'
import { _inlineLoop } from './module.f.js'

/** @type {(binding: BindingId) => Value} */
const ref = binding => ['ref', binding]

/** @type {FunctionTarget} */
const owning = { kind: 'function', index: 0 }
/** @type {FunctionTarget} */
const helping = { kind: 'function', index: 1 }
/** @type {LoopTarget} */
const looping = { kind: 'loop', index: 0 }

// the owner's inputs and definitions, then the helper's parameters, captures
// and loop
const [limit, input, held, callee, before, after] = /** @type {const} */ ([1, 2, 3, 4, 5, 6])
const [entry, other, state, second, result, captured] = /** @type {const} */ ([10, 11, 12, 13, 14, 15])

/**
 * `while (state < bound) { state = state + 1 }` over `parameters` entered
 * with `initial`, leaving by `leave`: a break with `state` unless given.
 * @type {(bound: Value, parameters?: readonly BindingId[], initial?: readonly Value[], leave?: Exit) => Loop}
 */
const counting = (bound, parameters = [state], initial = [ref(entry)], leave = ['break', looping, [ref(state)]]) => ({
    target: looping, parameters, initial, results: [result],
    body: {
        statements: [['if', [], ['<', ref(state), bound],
            { statements: [], exit: ['continue', looping, parameters.map((parameter, i) => i === 0 ? ['+', ref(parameter), 1] : ref(parameter))] },
            { statements: [], exit: leave }]],
        exit: ['yield', []],
    },
})

/** A function that is `loop` and returns its result. @type {(loop: Loop, captures?: FastFunction['captures'], parameters?: readonly BindingId[]) => FastFunction} */
const helper = (loop, captures = [{ binding: captured, value: ref(limit) }], parameters = [entry]) => ({
    target: helping, parameters, rest: null, self: null, captures,
    body: { statements: [['loop', loop]], exit: ['return', helping, ref(result)] },
})

/** The helper's required definition. @type {(fn: FastFunction) => Statement} */
const made = fn => ['define', callee, ['function', fn], 'required']

/** The one call of the helper. @type {(...items: readonly Value[]) => Value} */
const called = (...items) => ['()', ref(callee), items]

/** `(limit, input) => body`, a capture `held` with it. @type {(body: Block) => FastFunction} */
const owner = body => ({ target: owning, parameters: [limit, input], rest: null, self: null, captures: [{ binding: held, value: 7 }], body })

/** A function that returns `value` after `statements`. @type {(statements: readonly Statement[], value: Value) => FastFunction} */
const returning = (statements, value) => owner({ statements, exit: ['return', owning, value] })

/** The same function is answered. @type {(fn: FastFunction) => void} */
const kept = fn => assertEq(_inlineLoop(fn), fn)

/** The usual helper, defined and called with `0`. */
const usual = () => returning([made(helper(counting(ref(captured))))], called(0))

export const proof = /** @type {const} */ ({
    aHelperCalledOnceAtTheExitIsTheFunctionsLoop: () => {
        // the loop reads the caller's `limit` where it read its capture, and
        // enters with the argument
        assertStructurallySame(_inlineLoop(usual()), returning([['loop', counting(ref(limit), [state], [0])]], ref(result)))
    },
    whatStandsAroundTheDefinitionStays: () => {
        /** @type {readonly Statement[]} */
        const prefix = [['define', before, ['.', ref(input), 'p'], 'required']]
        /** @type {readonly Statement[]} */
        const suffix = [['define', after, ['()', ref(input), []], 'required']]
        // captures of a required definition, of the function's own capture
        // and of a primitive are read in place; a nested function's capture
        // of one takes the same value
        /** @type {FunctionTarget} */
        const inner = { kind: 'function', index: 2 }
        /** @type {(a: Value, b: Value, c: Value) => Value} */
        const bound = (a, b, c) => ['array', [a, b, c, ['function', { target: inner, parameters: [], rest: null, self: null,
            captures: [{ binding: 20, value: a }], body: { statements: [], exit: ['return', inner, ref(20)] } }]]]
        const loop = counting(bound(ref(captured), ref(16), ref(17)), [state, second], [ref(entry), ref(other)])
        const source = helper(loop, [{ binding: captured, value: ref(before) }, { binding: 16, value: ref(held) }, { binding: 17, value: 'text' }], [entry, other])
        assertStructurallySame(
            _inlineLoop(returning([...prefix, made(source), ...suffix], called(['+', ref(limit), 1], ref(after)))),
            returning([...prefix, ...suffix, ['loop', counting(bound(ref(before), ref(held), 'text'), [state, second], [['+', ref(limit), 1], ref(after)])]], ref(result)))
    },
    anotherExitKeepsTheHelper: () => {
        /** @type {readonly Statement[]} */
        const statements = [made(helper(counting(ref(captured))))]
        kept(owner({ statements, exit: ['throw', called(0)] }))
        kept(owner({ statements, exit: ['return', helping, called(0)] }))
        kept(returning(statements, 0))
        kept(returning(statements, ref(callee)))
        kept(returning(statements, ['()', called(0), []]))
        kept(returning(statements, ['()', 0, []]))
    },
    anotherCalleeKeepsTheHelper: () => {
        const fn = helper(counting(ref(captured)))
        // read twice, an input, defined lazily, and not a function
        kept(returning([made(fn)], called(ref(callee))))
        kept(returning([], ['()', ref(input), [0]]))
        kept(returning([['define', callee, ['function', fn], 'lazy']], called(0)))
        kept(returning([['define', callee, 0, 'required']], called(0)))
        kept(returning([['define', callee, ref(input), 'required']], called(0)))
    },
    aFunctionThatIsMoreThanALoopKeepsItsCall: () => {
        const loop = counting(ref(captured))
        const fn = helper(loop)
        /** @type {(fn: FastFunction) => void} */
        const keeps = fn => kept(returning([made(fn)], called(0)))
        keeps({ ...fn, group: [callee] })
        keeps({ ...fn, rest: other })
        keeps({ ...fn, self: other })
        keeps({ ...fn, body: { ...fn.body, statements: [['define', other, ref(entry), 'required'], ['loop', { ...loop, initial: [ref(other)] }]] } })
        keeps({ ...fn, body: { statements: [['define', other, ref(entry), 'required']],
            exit: ['loop', { ...counting(ref(captured), [state], [ref(other)], ['return', helping, ref(state)]), results: [] }] } })
        // a loop that does not enter with the parameter
        keeps(helper({ ...loop, initial: [0] }))
    },
    anotherCallKeepsTheHelper: () => {
        /** @type {readonly Statement[]} */
        const statements = [made(helper(counting(ref(captured))))]
        kept(returning(statements, ['()', ref(callee), [['...', ref(input)]]]))
        kept(returning(statements, called()))
        kept(returning(statements, called(0, 1)))
    },
    aCaptureTheLoopMayNotReadKeepsTheHelper: () => {
        const loop = counting(ref(captured))
        /** @type {(statement: Statement, value?: Value) => void} */
        const keeps = (statement, value = ref(before)) => kept(returning([statement, made(helper(loop, [{ binding: captured, value }]))], called(0)))
        /** @type {Block} */
        const yielding = { statements: [], exit: ['yield', [0]] }
        keeps(['define', before, ['.', ref(input), 'p'], 'required'], ['.', ref(before), 'q'])
        keeps(['define', before, ['.', ref(input), 'p'], 'lazy'])
        keeps(['block', [before], yielding])
        keeps(['if', [before], ref(input), yielding, yielding])
        /** @type {LoopTarget} */
        const earlier = { kind: 'loop', index: 1 }
        keeps(['loop', { target: earlier, parameters: [16], initial: [0], results: [before], body: { statements: [], exit: ['break', earlier, [ref(16)]] } }])
    },
    aLoopOverTheFunctionsOwnParametersKeepsItsHelper: () => {
        // inlined, the text would read back as the loop's function
        const loop = counting(7, [state, second], [ref(entry), ref(other)])
        kept(returning([made(helper(loop, [], [entry, other]))], called(ref(limit), ref(input))))
    },
})
