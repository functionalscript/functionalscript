/** Control-flow conformance from normalized FAST, independently of source admission.
 * @import { BindingId, Block, Capture, Function as FastFunction, FunctionTarget, Loop, LoopTarget, Statement, Value } from '../../js/ast/types.ts'
 * @import { ValueResult } from '../value/control/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { fromFast } from './module.f.js'
import { _controlFlowFunctions, block, func, functionTarget, id, ref } from './control_flow/module.f.js'
import { identityAnalysis } from '../analysis/module.f.js'
import { memo } from '../memo/module.f.js'
import { toData } from '../value/to_unknown/module.f.js'

/** @type {() => LoopTarget} */
const loopTarget = () => ({ kind: 'loop', index: 0 })
/** @type {(fn: FastFunction, args?: readonly Value[]) => ValueResult} */
const called = (fn, args = []) => memo(assertOk(identityAnalysis(fromFast(block(['yield', [['()', ['function', fn], args]]])))))({ args: [] })
/** @type {(fn: FastFunction, args?: readonly Value[]) => unknown} */
const evaluated = (fn, args = []) => assertOk(toData(assertOk(called(fn, args))))
/** @type {(value: unknown, item: unknown) => void} */
const sharedPair = (value, item) => {
    assert(value instanceof Array)
    assertStructurallySame(value, [item, item])
    assertEq(value[0], value[1])
    return undefined
}

/** @type {(value: Value) => Value} */
const constant = value => {
    const target = functionTarget()
    return func(target, [], block(['return', target, value]))
}

/** One fresh allocation is returned through two object properties. @type {(stop: boolean) => Value} */
const objectFactory = stop => {
    const target = functionTarget()
    const allocation = id(14)
    return func(target, [], block(['return', target, ['object', [
        [':', 'a', ref(allocation)], [':', 'b', stop], [':', 'c', ref(allocation)],
    ]]], [['define', allocation, ['array', [41]], 'required']]))
}

/** @type {() => Value} */
const duplicateArgument = () => {
    const target = functionTarget()
    const value = id(15)
    return func(target, [value], block(['return', target, ['array', [ref(value), ref(value)]]]))
}

/** @type {() => Value} */
const allocatedPair = () => {
    const target = functionTarget()
    const value = id(16)
    const allocation = id(17)
    return func(target, [value], block(['return', target, ['array', [ref(allocation), ref(allocation)]]], [
        ['define', allocation, ['array', [ref(value)]], 'required'],
    ]))
}

/** @type {(tag: string) => Value} */
const tagged = tag => {
    const target = functionTarget()
    const value = id(18)
    return func(target, [value], block(['return', target, ['array', [tag, ref(value)]]]))
}

/** @type {() => Value} */
const failing = () => {
    const target = functionTarget()
    return func(target, [], block(['throw', 'failure']))
}

/** Two normal results carry the values at break, including the preceding increment. @type {() => FastFunction} */
const multiState = () => {
    const target = functionTarget()
    const loop = loopTarget()
    const left = id(19)
    const right = id(20)
    const first = id(21)
    const second = id(22)
    return { target, parameters: [], rest: null, self: null, captures: [],
        body: block(['return', target, ['array', [ref(second), ref(first)]]], [
            ['loop', { target: loop, parameters: [left, right], initial: [0, 1], results: [first, second],
                body: block(['continue', loop, [['+', ref(left), ref(right)], ['+', ref(right), 1]]], [
                    ['if', [], ['===', ref(right), 4], block(['break', loop, [ref(left), ['+', ref(right), 1]]]), block(['yield', []])],
                    ['if', [], ['===', ref(left), 0], block(['continue', loop, [['+', ref(left), 2], ref(right)]]), block(['yield', []])],
                ]),
            }],
        ]),
    }
}

/** @type {() => FastFunction} */
const snapshots = () => {
    const target = functionTarget()
    const loop = loopTarget()
    const limit = id(23)
    const round = id(24)
    const left = id(25)
    const right = id(26)
    const held = id(27)
    const created = id(28)
    const captured = id(29)
    const first = id(30)
    const second = id(31)
    const saved = id(32)
    const closureTarget = functionTarget()
    const closure = func(closureTarget, [], block(['return', closureTarget, ref(captured)]), [{ binding: captured, value: ref(left) }])
    return { target, parameters: [limit], rest: null, self: null, captures: [],
        body: block(['return', target, ['array', [ref(first), ref(second), ['()', ref(saved), []]]]], [
            ['loop', { target: loop, parameters: [round, left, right, held], initial: [0, 1, 2, constant(-1)], results: [first, second, saved],
                body: block(['yield', []], [
                    ['if', [], ['<', ref(round), ref(limit)],
                        block(['continue', loop, [['+', ref(round), 1], ref(right), ['+', ref(left), ref(right)], ref(created)]], [
                            ['define', created, closure, 'required'],
                        ]), block(['break', loop, [ref(left), ref(right), ref(held)]])],
                ]),
            }],
        ]),
    }
}

/** The loop return leaves the containing function, not its generated helper. @type {() => FastFunction} */
const returningLoop = () => {
    const target = functionTarget()
    const loop = loopTarget()
    const limit = id(33)
    const normal = id(34)
    const early = id(35)
    const state = id(36)
    const first = id(37)
    const second = id(38)
    const result = id(39)
    return { target, parameters: [limit, normal, early], rest: null, self: null, captures: [],
        body: block(['return', target, ['()', ref(normal), [ref(result)]]], [
            ['loop', { target: loop, parameters: [state], initial: [0], results: [result],
                body: block(['continue', loop, [['+', ref(second), 1]]], [
                    ['define', first, ['+', ref(state), 1], 'required'],
                    ['if', [], ['>=', ref(first), ref(limit)], block(['break', loop, [ref(first)]]), block(['yield', []])],
                    ['define', second, ['+', ref(first), 1], 'required'],
                    ['if', [], ['>=', ref(second), ref(limit)], block(['return', target, ['()', ref(early), [ref(second)]]]), block(['yield', []])],
                ]),
            }],
        ]),
    }
}

/** Dispatch is complete before case execution follows its fall-through edge. @type {() => FastFunction} */
const fallingSwitch = () => {
    const target = functionTarget()
    const region = loopTarget()
    const tag = id(40)
    const failLabel = id(41)
    const selected = id(42)
    const first = id(43)
    const result = id(44)
    const inner = id(45)
    /** @type {Value} */
    const laterLabel = ['if', ref(failLabel), block(['throw', 'unreached label']), block(['yield', [1]])]
    return { target, parameters: [tag, failLabel], rest: null, self: null, captures: [],
        body: block(['return', target, ref(result)], [
            ['loop', { target: region, parameters: [], initial: [], results: [result], body: block(['break', region, [9]], [
                ['if', [selected], ['===', ref(tag), 0], block(['yield', [0]]), block(['yield', [ref(inner)]], [
                    ['if', [inner], ['===', ref(tag), laterLabel], block(['yield', [1]]), block(['yield', [2]])],
                ])],
                ['if', [first], ['===', ref(selected), 0], block(['yield', [1]]), block(['yield', [0]])],
                ['if', [], ['<=', ref(selected), 1], block(['break', region, [['+', ref(first), 2]]]), block(['yield', []])],
            ]) }],
        ]),
    }
}

/** A switch-local break resumes the iteration; continue skips its remaining work. @type {() => FastFunction} */
const switchInLoop = () => {
    const target = functionTarget()
    const outer = loopTarget()
    const region = loopTarget()
    const count = id(46)
    const total = id(47)
    const next = id(48)
    const contribution = id(49)
    const rounds = id(50)
    const result = id(51)
    /** @type {Loop} */
    const selected = { target: region, parameters: [], initial: [], results: [contribution],
        body: block(['break', region, [ref(next)]], [
            ['if', [], ['===', ref(next), 2], block(['continue', outer, [ref(next), ref(total)]]), block(['yield', []])],
            ['if', [], ['===', ref(next), 4], block(['break', region, [40]]), block(['yield', []])],
        ]),
    }
    return { target, parameters: [], rest: null, self: null, captures: [],
        body: block(['return', target, ['array', [ref(rounds), ref(result)]]], [
            ['loop', { target: outer, parameters: [count, total], initial: [0, 0], results: [rounds, result],
                body: block(['continue', outer, [ref(next), ['+', ref(total), ref(contribution)]]], [
                    ['if', [], ['>=', ref(count), 5], block(['break', outer, [ref(count), ref(total)]]), block(['yield', []])],
                    ['define', next, ['+', ref(count), 1], 'required'], ['loop', selected],
                ]),
            }],
        ]),
    }
}

/** The false test completes the loop without entering its body. @type {() => FastFunction} */
const conditionalLoop = () => {
    const target = functionTarget()
    const loop = loopTarget()
    const limit = id(52)
    const failBody = id(53)
    const state = id(54)
    const result = id(55)
    const unused = id(56)
    return { target, parameters: [limit, failBody], rest: null, self: null, captures: [],
        body: block(['return', target, ref(result)], [
            ['loop', { target: loop, parameters: [state], initial: [0], results: [result], body: block(['yield', []], [
                ['if', [], ['<', ref(state), ref(limit)], block(['continue', loop, [['+', ref(state), 1]]], [
                    ['define', unused, ['if', ref(failBody), block(['throw', 'reached body']), block(['yield', [undefined]])], 'required'],
                ]), block(['break', loop, [ref(state)]])],
            ]) }],
        ]),
    }
}

export const proof = /** @type {const} */ ({
    nestedMutableJoinAndOwningReturn: () => {
        const fn = _controlFlowFunctions.nested
        /** @type {Value} */
        const incoming = ['array', [5]]
        sharedPair(evaluated(fn, [false, incoming, failing(), duplicateArgument()]), [5])
        sharedPair(evaluated(fn, [true, incoming, objectFactory(false), duplicateArgument()]), [41])
        assertStructurallySame(evaluated(fn, [true, incoming, objectFactory(true), failing()]), [41])
        assertError(called(fn, [true, incoming, failing(), duplicateArgument()]))
        assertError(called(fn, [true, incoming, objectFactory(false), failing()]))
        return undefined
    },
    establishedCallResultKeepsAllocationSharing: () => {
        const target = functionTarget()
        const factory = id(57)
        const local = id(58)
        /** @type {FastFunction} */
        const fn = { target, parameters: [factory], rest: null, self: null, captures: [],
            body: block(['return', target, ['array', [['.', ref(local), 'a'], ['.', ref(local), 'c']]]], [
                ['define', local, ['()', ref(factory), []], 'required'],
            ]),
        }
        sharedPair(evaluated(fn, [objectFactory(false)]), [41])
        return undefined
    },
    parameterizedContinuationsAgreeAcrossEncodings: () => {
        for (const fn of [_controlFlowFunctions.parameterizedJoin, _controlFlowFunctions.parameterizedHelper]) {
            sharedPair(evaluated(fn, [false, false, allocatedPair()]), [5])
            sharedPair(evaluated(fn, [false, true, allocatedPair()]), [5])
            sharedPair(evaluated(fn, [true, false, allocatedPair()]), [8])
            assertEq(evaluated(fn, [true, true, failing()]), 42)
            assertError(called(fn, [false, false, failing()]))
            assertError(called(fn, [true, false, failing()]))
        }
        return undefined
    },
    multiStateBreakAndContinueUseCurrentVersions: () => {
        assertStructurallySame(evaluated(multiState()), [5, 8])
        return undefined
    },
    loopTransfersKeepCreatingIterationSnapshots: () => {
        const fn = snapshots()
        assertStructurallySame(evaluated(fn, [0]), [1, 2, -1])
        assertStructurallySame(evaluated(fn, [3]), [5, 8, 3])
        return undefined
    },
    loopReturnSkipsNormalContinuation: () => {
        const fn = returningLoop()
        for (const limit of [1, 4]) {
            assertStructurallySame(evaluated(fn, [limit, tagged('normal'), failing()]), ['normal', limit])
        }
        for (const limit of [2, 5]) {
            assertStructurallySame(evaluated(fn, [limit, failing(), tagged('early')]), ['early', limit])
        }
        assertError(called(fn, [1, failing(), tagged('early')]))
        assertError(called(fn, [2, tagged('normal'), failing()]))
        return undefined
    },
    switchFallsThroughWithoutRetestingLabels: () => {
        const fn = fallingSwitch()
        assertEq(evaluated(fn, [0, true]), 3)
        assertEq(evaluated(fn, [1, false]), 2)
        assertEq(evaluated(fn, [2, false]), 9)
        assertError(called(fn, [1, true]))
        return undefined
    },
    switchBreakAndOuterContinueHaveDifferentOwners: () => {
        assertStructurallySame(evaluated(switchInLoop()), [5, 49])
        return undefined
    },
    conditionalLoopHasZeroAndRepeatedIterations: () => {
        const fn = conditionalLoop()
        assertEq(evaluated(fn, [0, true]), 0)
        for (const limit of [1, 4]) { assertEq(evaluated(fn, [limit, false]), limit) }
        assertError(called(fn, [1, true]))
        return undefined
    },
})
