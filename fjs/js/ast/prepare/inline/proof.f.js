/**
 * A function used once is its body where its one call stood: a loop helper
 * at its function's exit alone for source, and any function wherever the
 * call stands for code. Every other shape is the function it was.
 *
 * @import { BindingId, Block, Exit, Function as FastFunction, FunctionTarget, Loop, LoopTarget, Statement, Value } from '../../types.ts'
 */

import { assertEq, assertStructurallySame } from '../../../../asserts/module.f.js'
import { invocationRootOf } from '../../../../edag/from_fast/loop/root/module.f.js'
import { _inlineLoop, _inlineOnce, _inlineOnceIn } from './module.f.js'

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
// a definition of a helper that is no loop, then the bindings of a function
// that captures the helper
const [sum, argument, slot, kept2, callee2] = /** @type {const} */ ([30, 31, 32, 33, 34])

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

/** The same function is answered wherever a call may stand. @type {(fn: FastFunction) => void} */
const keptEverywhere = fn => assertEq(_inlineOnce(fn), fn)

/** The usual loop, entered with `0` and reading `bound`. @type {(bound?: Value) => Statement} */
const loopStatement = (bound = ref(limit)) => ['loop', counting(bound, [state], [0])]

/** The usual loop as a value: a block of it that yields its result. @type {Value} */
const loopValue = ['block', { statements: [loopStatement()], exit: ['yield', [ref(result)]] }]

/** The usual helper, defined and called with `0`. */
const usual = () => returning([made(helper(counting(ref(captured))))], called(0))

/** `(entry, other) => { statements; return value }`, which is no loop, capturing `limit`. @type {(statements: readonly Statement[], value: Value, captures?: FastFunction['captures']) => FastFunction} */
const plain = (statements, value, captures = [{ binding: captured, value: ref(limit) }]) => ({
    target: helping, parameters: [entry, other], rest: null, self: null, captures,
    body: { statements, exit: ['return', helping, value] },
})

/** `sum = left + captured`. @type {(left: Value, right?: Value) => Statement} */
const summed = (left, right = ref(captured)) => ['define', sum, ['+', left, right], 'required']

/** A function that returns the pair of its sum and its second parameter. */
const pairing = () => plain([summed(ref(entry))], ['array', [ref(sum), ref(other)]])

/** A function inside the owner. @type {FunctionTarget} */
const holding = { kind: 'function', index: 2 }

/** `argument => value`, made in the owner with `captures`. @type {(captures: FastFunction['captures'], value: Value) => FastFunction} */
const holder = (captures, value) => ({ target: holding, parameters: [argument], rest: null, self: null, captures,
    body: { statements: [], exit: ['return', holding, value] } })

/** The capture of the helper and the one call of it in the function that holds it. */
const taken = /** @type {const} */ ({ binding: slot, value: ref(callee) })
/** @type {(...items: readonly Value[]) => Value} */
const calledWithin = (...items) => ['()', ref(slot), items]

/** A block that yields `value` after `statements`. @type {(statements: readonly Statement[], value: Value) => Block} */
const yielding = (statements, value) => ({ statements, exit: ['yield', [value]] })

/** A function of the owner's own. @type {FunctionTarget} */
const negating = { kind: 'function', index: 3 }

/** `binding = argument => -argument`. @type {(binding: BindingId) => Statement} */
const negated = binding => ['define', binding, ['function', { target: negating, parameters: [argument], rest: null, self: null, captures: [],
    body: { statements: [], exit: ['return', negating, ['-', ref(argument)]] } }], 'required']

/** A function's captures as the slots its text names. @type {(fn: FastFunction) => FastFunction} */
const slots = fn => ({ ...fn, captures: fn.captures.map(({ binding }) => ({ binding, value: undefined })) })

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
        // a default, which is taken at the function's entry and by no body
        // standing at the call: of a loop, and of a function with a body
        keeps({ ...fn, defaults: [1] })
        keptEverywhere(returning([made({ ...fn, defaults: [1] })], called(0)))
        keptEverywhere(returning([made({ ...pairing(), defaults: [1] })], called(0, 1)))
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
    aCallAtTheExitIsWrittenTheSameWhereverACallMayStand: () => {
        assertStructurallySame(_inlineOnce(usual()), _inlineLoop(usual()))
    },
    aCallThatIsAllOfARequiredDefinitionIsTheLoopThenItsResult: () => {
        const fn = returning([made(helper(counting(ref(captured)))), ['define', after, called(0), 'required']], ['array', [ref(after), ref(after)]])
        assertStructurallySame(_inlineOnce(fn), returning([loopStatement(), ['define', after, ref(result), 'required']], ['array', [ref(after), ref(after)]]))
        // which is not the function's exit
        kept(fn)
    },
    aCallAnywhereElseIsABlockOfTheLoop: () => {
        /** @type {readonly Statement[]} */
        const statements = [made(helper(counting(ref(captured))))]
        // an operand, a lazy definition and a throw
        assertStructurallySame(_inlineOnce(returning(statements, ['array', [ref(input), called(0)]])), returning([], ['array', [ref(input), loopValue]]))
        assertStructurallySame(_inlineOnce(returning([...statements, ['define', after, called(0), 'lazy']], ref(after))),
            returning([['define', after, loopValue, 'lazy']], ref(after)))
        assertStructurallySame(_inlineOnce(owner({ statements, exit: ['throw', called(0)] })), owner({ statements: [], exit: ['throw', loopValue] }))
    },
    aCallInARegionIsWrittenInThatRegion: () => {
        /** @type {Block} */
        const yielding = { statements: [], exit: ['yield', []] }
        /** `if (input) { return value } return 1` after `statements`. @type {(statements: readonly Statement[], arm: Block) => FastFunction} */
        const branching = (statements, arm) => returning([...statements, ['if', [], ref(input), arm, yielding]], 1)
        const fn = branching([made(helper(counting(ref(captured))))], { statements: [], exit: ['return', owning, called(0)] })
        assertStructurallySame(_inlineOnce(fn), branching([], { statements: [loopStatement()], exit: ['return', owning, ref(result)] }))
        kept(fn)
        // a helper a region defines is written in it
        /** @type {(statements: readonly Statement[], value: Value) => FastFunction} */
        const inBlock = (statements, value) => returning([['block', [after], { statements, exit: ['yield', [value]] }]], ref(after))
        assertStructurallySame(_inlineOnce(inBlock([made(helper(counting(ref(captured))))], called(0))), inBlock([], loopValue))
    },
    aCaptureTheLoopMayNotReadInPlaceIsEstablishedWhereTheHelperWas: () => {
        /** @type {(statement: Statement, value?: Value) => void} */
        const establishes = (statement, value = ref(before)) => assertStructurallySame(
            _inlineOnce(returning([statement, made(helper(counting(ref(captured)), [{ binding: captured, value }]))], called(0))),
            returning([statement, ['define', captured, value, 'required'], loopStatement(ref(captured))], ref(result)))
        /** @type {Block} */
        const yielding = { statements: [], exit: ['yield', [0]] }
        establishes(['define', before, ['.', ref(input), 'p'], 'required'], ['.', ref(before), 'q'])
        establishes(['define', before, ['.', ref(input), 'p'], 'lazy'])
        establishes(['block', [before], yielding])
        establishes(['if', [before], ref(input), yielding, yielding])
    },
    aHelperOfAWrittenLoopIsWrittenToo: () => {
        /** @type {FunctionTarget} */
        const inner = { kind: 'function', index: 2 }
        /** @type {LoopTarget} */
        const within = { kind: 'loop', index: 1 }
        // `(x) => { loop over y entered with x, leaving with y }`
        /** @type {(initial: Value) => Loop} */
        const once = initial => ({ target: within, parameters: [22], initial: [initial], results: [23], body: { statements: [], exit: ['break', within, [ref(22)]] } })
        /** @type {Statement} */
        const nested = ['define', 20, ['function', { target: inner, parameters: [21], rest: null, self: null, captures: [],
            body: { statements: [['loop', once(ref(21))]], exit: ['return', inner, ref(23)] } }], 'required']
        /** The outer loop: one round that leaves with `value` after `statements`. @type {(initial: Value, statements: readonly Statement[], value: Value) => Loop} */
        const outer = (initial, statements, value) => ({ target: looping, parameters: [state], initial: [initial], results: [result],
            body: { statements, exit: ['break', looping, [value]] } })
        const fn = returning([made(helper(outer(ref(entry), [nested], ['()', ref(20), [ref(state)]]), []))], called(0))
        assertStructurallySame(_inlineOnce(fn), returning([['loop', outer(0, [],
            ['block', { statements: [['loop', once(ref(state))]], exit: ['yield', [ref(23)]] }])]], ref(result)))
        // at the exit alone, the inner helper keeps its call
        assertStructurallySame(_inlineLoop(fn), returning([['loop', outer(0, [nested], ['()', ref(20), [ref(state)]])]], ref(result)))
    },
    aFunctionThatIsALoopTakesTheLoopsOfItsHelpers: () => {
        /** @type {LoopTarget} */
        const own = { kind: 'loop', index: 1 }
        /** `(limit, input) =>` a loop over both that leaves with `value` after `statements`. @type {(statements: readonly Statement[], value: Value) => FastFunction} */
        const root = (statements, value) => returning([['loop', { target: own, parameters: [20, 21], initial: [ref(limit), ref(input)], results: [22],
            body: { statements, exit: ['break', own, [value]] } }]], ref(22))
        const fn = root([made(helper(counting(ref(captured)), [{ binding: captured, value: ref(21) }]))], called(ref(20)))
        assertEq(invocationRootOf(fn) === null, false)
        assertStructurallySame(_inlineOnce(fn), root([],
            ['block', { statements: [['loop', counting(ref(21), [state], [ref(20)])]], exit: ['yield', [ref(result)]] }]))
    },
    aFunctionThatIsNoLoopIsItsBodyWhereItsCallStood: () => {
        /** @type {readonly Statement[]} */
        const statements = [made(pairing())]
        /** @type {Value} */
        const pair = ['array', [ref(sum), 7]]
        // at a return and as all of a required definition its statements
        // stand among the caller's, then its value; anywhere else they are
        // a block of that value
        assertStructurallySame(_inlineOnce(returning(statements, called(ref(input), 7))), returning([summed(ref(input), ref(limit))], pair))
        assertStructurallySame(_inlineOnce(returning([...statements, ['define', after, called(ref(input), 7), 'required']], ref(after))),
            returning([summed(ref(input), ref(limit)), ['define', after, pair, 'required']], ref(after)))
        assertStructurallySame(_inlineOnce(returning(statements, ['array', [called(ref(input), 7)]])),
            returning([], ['array', [['block', { statements: [summed(ref(input), ref(limit))], exit: ['yield', [pair]] }]]]))
        // which is no loop for a source function to take
        kept(returning(statements, called(ref(input), 7)))
    },
    aBodyOfNoStatementIsItsValue: () => {
        assertStructurallySame(_inlineOnce(returning([made(plain([], ['+', ref(entry), ref(captured)]))], ['array', [called(ref(input), 7)]])),
            returning([], ['array', [['+', ref(input), ref(limit)]]]))
    },
    anArgumentIsReadInPlaceOrEstablishedFirst: () => {
        const fn = plain([], ['array', [ref(other), ref(entry), ref(captured)]])
        /** @type {(value: Value) => Statement} */
        const first = value => ['define', entry, value, 'required']
        /** @type {Value} */
        const read = ['.', ref(input), 'p']
        // in the arguments' order, each under the parameter's own name; a
        // parameter with no argument is `undefined`
        assertStructurallySame(_inlineOnce(returning([made(fn)], called(read, ['()', ref(input), []]))),
            returning([first(read), ['define', other, ['()', ref(input), []], 'required']], ['array', [ref(other), ref(entry), ref(limit)]]))
        assertStructurallySame(_inlineOnce(returning([made(fn)], called(read))), returning([first(read)], ['array', [undefined, ref(entry), ref(limit)]]))
        // a name its first read establishes is read where the call stood
        /** @type {Statement} */
        const lazy = ['define', before, read, 'lazy']
        assertStructurallySame(_inlineOnce(returning([lazy, made(fn)], ['array', [called(ref(before), 7)]])),
            returning([lazy], ['array', [['block', { statements: [first(ref(before))], exit: ['yield', [['array', [7, ref(entry), ref(limit)]]]] }]]]))
    },
    aFunctionWithNoBodyToStandThereKeepsItsCall: () => {
        /** @type {Block} */
        const yielding = { statements: [], exit: ['yield', []] }
        /** @type {(fn: FastFunction, ...items: readonly Value[]) => void} */
        const keeps = (fn, ...items) => keptEverywhere(returning([made(fn)], called(...items)))
        // more arguments than parameters, an exit that is no return, and a
        // return before the end
        keeps(pairing(), 0, 1, 2)
        keeps({ ...pairing(), body: { statements: [], exit: ['throw', ref(entry)] } }, 0, 1)
        keeps(plain([['if', [], ref(entry), { statements: [], exit: ['return', helping, 1] }, yielding]], 2), 0, 1)
    },
    aFunctionCapturedAndCalledOnceIsItsBodyInThatFunction: () => {
        const outer = holder([taken, { binding: kept2, value: ref(input) }], calledWithin(ref(argument), ref(kept2)))
        // its captures are captures of the function it stands in, which
        // keeps the text it had
        assertStructurallySame(_inlineOnce(returning([made(pairing())], ['function', outer])), returning([], ['function', {
            ...holder([{ binding: kept2, value: ref(input) }, { binding: captured, value: ref(limit) }], ['array', [ref(sum), ref(kept2)]]),
            body: { statements: [summed(ref(argument))], exit: ['return', holding, ['array', [ref(sum), ref(kept2)]]] },
            text: slots(outer),
        }]))
        // and the text is still its own after a second function
        /** @type {FunctionTarget} */
        const another = { kind: 'function', index: 3 }
        /** @type {Statement} */
        const second = ['define', callee2, ['function', { target: another, parameters: [], rest: null, self: null, captures: [],
            body: { statements: [], exit: ['return', another, 2] } }], 'required']
        const both = holder([taken, { binding: kept2, value: ref(callee2) }], ['array', [calledWithin(), ['()', ref(kept2), []]]])
        assertStructurallySame(_inlineOnce(returning([made(plain([], 1, [])), second], ['function', both])),
            returning([], ['function', { ...holder([], ['array', [1, 2]]), text: slots(both) }]))
        // a capture the same walk writes, here the one call of a function,
        // is that function's capture as it is written
        const computed = holder([taken, { binding: kept2, value: ['()', ref(callee2), []] }], ['array', [calledWithin(), ref(kept2)]])
        assertStructurallySame(_inlineOnce(returning([made(plain([], 1, [])), second], ['function', computed])),
            returning([], ['function', { ...holder([{ binding: kept2, value: 2 }], ['array', [1, ref(kept2)]]), text: slots(computed) }]))
    },
    whatKeepsAFunctionOutOfTheOneThatCapturesIt: () => {
        /** @type {(captures: FastFunction['captures'], ...items: readonly Value[]) => Value} */
        const made2 = (captures, ...items) => ['function', holder(captures, ['array', items])]
        const fn = pairing()
        // captured by two functions, read by another value too, called
        // twice, and never called
        keptEverywhere(returning([made(fn)], ['array', [made2([taken], calledWithin(0, 1)), made2([taken], calledWithin(0, 1))]]))
        keptEverywhere(returning([made(fn)], ['array', [made2([taken], calledWithin(0, 1)), ref(callee)]]))
        keptEverywhere(returning([made(fn)], made2([taken], calledWithin(0, 1), calledWithin(0, 1))))
        keptEverywhere(returning([made(fn)], made2([taken], ref(slot))))
        // a capture the body may not read in place of what it was bound to
        keptEverywhere(returning([['define', before, ['.', ref(input), 'p'], 'lazy'], made(plain([], ref(captured), [{ binding: captured, value: ref(before) }]))],
            made2([taken], calledWithin(0, 1))))
    },
    everyFunctionUsedOnceIsWrittenInTheSameWalk: () => {
        // two functions of one use each, and one read twice, which stays the
        // function it was
        const twice = negated(kept2)
        const written = _inlineOnce(returning([made(pairing()), negated(callee2), twice],
            ['array', [called(1, 2), ['()', ref(callee2), [3]], ref(kept2), ref(kept2)]]))
        assertStructurallySame(written, returning([twice], ['array', [
            ['block', { statements: [summed(1, ref(limit))], exit: ['yield', [['array', [ref(sum), 2]]]] }], ['-', 3], ref(kept2), ref(kept2)]]))
        assertEq(written.body.statements[0], twice)
    },
    theLastFunctionWrittenStaysWhereItsFunctionWouldLoopOverItsOwnParameters: () => {
        /** @type {(bound: Value, captures: FastFunction['captures']) => FastFunction} */
        const over = (bound, captures) => helper(counting(bound, [state, second], [ref(entry), ref(other)]), captures, [entry, other])
        const loop = over(['()', ref(captured), [ref(state)]], [{ binding: captured, value: ref(callee2) }])
        // the helper takes the function it captured, and keeps its own
        // definition and its call
        assertStructurallySame(_inlineOnce(returning([negated(callee2), made(loop)], called(ref(limit), ref(input)))),
            returning([made({ ...over(['-', ref(state)], []), text: slots(loop) })], called(ref(limit), ref(input))))
    },
    aBlockLeftWithNoStatementIsItsValue: () => {
        const inner = holder([taken], calledWithin())
        /** @type {Statement} */
        const constant = ['define', kept2, ['block', yielding([made(plain([], 1, []))], ['function', inner])], 'required']
        // a constant that is a block of a function and of the function that
        // captures it is that function alone
        assertStructurallySame(_inlineOnceIn(yielding([constant], ['array', [ref(kept2), ref(kept2)]])),
            yielding([['define', kept2, ['function', { ...holder([], 1), text: slots(inner) }], 'required']], ['array', [ref(kept2), ref(kept2)]]))
        // which is then written where it is called itself
        assertStructurallySame(_inlineOnceIn(yielding([constant], ['array', [['()', ref(kept2), [5]]]])), yielding([], ['array', [1]]))
    },
    aBlockIsWrittenAsAFunctionIsTheInnermostFunctionFirst: () => {
        // the helper holds a function of one use itself, and brings none
        const fn = plain([negated(callee2)], ['()', ref(callee2), [ref(entry)]], [])
        assertStructurallySame(_inlineOnceIn(yielding([made(fn)], ['array', [called(7)]])), yielding([], ['array', [['-', 7]]]))
        assertStructurallySame(_inlineOnce(returning([], ['function', fn])), returning([], ['function', plain([], ['-', ref(entry)], [])]))
        // a function read twice stays one, written the same way inside
        assertStructurallySame(_inlineOnceIn(yielding([made(fn)], ['array', [ref(callee), ref(callee)]])),
            yielding([made(plain([], ['-', ref(entry)], []))], ['array', [ref(callee), ref(callee)]]))
        // a block with no function of one use is the block it was
        const none = yielding([made(pairing())], ['array', [ref(callee), ref(callee)]])
        assertEq(_inlineOnceIn(none), none)
    },
    whatKeepsItsCallWhereverACallMayStand: () => {
        const fn = helper(counting(ref(captured)))
        // read twice, never called, defined lazily, and called with a spread
        // or another count
        keptEverywhere(returning([made(fn)], called(ref(callee))))
        keptEverywhere(returning([made(fn)], ref(callee)))
        keptEverywhere(returning([['define', callee, ['function', fn], 'lazy']], called(0)))
        keptEverywhere(returning([made(fn)], ['()', ref(callee), [['...', ref(input)]]]))
        keptEverywhere(returning([made(fn)], called(0, 1)))
        // a function that would then loop over its own parameters
        keptEverywhere(returning([made(helper(counting(7, [state, second], [ref(entry), ref(other)]), [], [entry, other]))], called(ref(limit), ref(input))))
    },
})
