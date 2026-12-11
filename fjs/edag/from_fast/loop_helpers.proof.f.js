/**
 * A normal-exit loop's helper: how its state enters and its results leave.
 * @import { BindingId, Block, Loop, Statement, Value } from '../../js/ast/types.ts'
 * @import { Exp } from '../types.ts'
 */

import { assertEq, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { fromFast } from './module.f.js'
import { identityAnalysis } from '../analysis/module.f.js'
import { evaluate } from './member_returns/proof.f.js'
import { generate } from '../../types/array/module.f.js'
import { maxLength } from '../../types/function/length/module.f.js'

/** @type {(index: number) => BindingId} */
const id = index => index

/** @type {(binding: BindingId) => Value} */
const ref = binding => ['ref', binding]

/** @type {(exit: Block['exit'], statements?: readonly Statement[]) => Block} */
const body = (exit, statements = []) => ({ statements, exit })

/** @type {(loop: Loop, value: Value) => Block} */
const afterLoop = (loop, value) => ({ statements: [['loop', loop]], exit: ['yield', [value]] })

export const proof = {
    generalLoopGraph: () => {
        const left = id(33), right = id(34), output = id(35)
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const loop = /** @type {Loop} */ ({
            target, parameters: [left, right], initial: [1, 2], results: [output],
            body: body(['break', target, [['+', ref(left), ref(right)]]]),
        })
        // Each state value is one argument of the helper, which returns its
        // one result as it is.
        const expected = /** @type {Exp} */ (['()', ['=>', 2, [], ['+', ['arg', 0], ['arg', 1]]], [1, 2]])
        const graph = fromFast(afterLoop(loop, ref(output)))
        assertStructurallySame(assertOk(identityAnalysis(graph)), assertOk(identityAnalysis(expected)))
        assertEq(evaluate(graph), 3)
        const unused = /** @type {Loop} */ ({ ...loop, body: body(['break', target, [ref(left)]]) })
        const unusedGraph = fromFast(afterLoop(unused, ref(output)))
        assertStructurallySame(assertOk(identityAnalysis(unusedGraph)), assertOk(identityAnalysis(['()', ['=>', 2, [], ['arg', 0]], [1, 2]])))
        assertEq(evaluate(unusedGraph), 1)
        // More state values than a function has parameters travel as one
        // ordered array, and the result comes back in another. The reads of
        // the state the body leaves unused are established all the same.
        const many = generate(maxLength + 1, index => id(40 + index))
        const wide = /** @type {Loop} */ ({
            target, parameters: many, initial: many.map((_, index) => index), results: [output],
            body: body(['break', target, [['+', ref(many[0]), ref(many[Number(maxLength)])]]]),
        })
        const wideGraph = fromFast(afterLoop(wide, ref(output)))
        const argument = /** @type {Exp} */ (['arg', 0])
        assertStructurallySame(assertOk(identityAnalysis(wideGraph)), assertOk(identityAnalysis(['.', ['()', ['=>', 1, [], [',', [
            ...generate(maxLength - 1, index => /** @type {Exp} */ (['.', argument, index + 1])),
            ['[]', [['+', ['.', argument, 0], ['.', argument, maxLength]]]],
        ]]], [['[]', many.map((_, index) => index)]]], 0])))
        assertEq(evaluate(wideGraph), maxLength)
    },
    // One state value is the helper's argument, whatever the body's shape.
    // One result is returned as it is; two are an ordered array.
    singleStateLoopGraph: () => {
        const state = id(33), output = id(34), other = id(35)
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const loop = /** @type {Loop} */ ({
            target, parameters: [state], initial: [1], results: [output],
            body: body(['break', target, [['+', ref(state), 2]]]),
        })
        const argument = /** @type {Exp} */ (['arg', 0])
        const graph = fromFast(afterLoop(loop, ref(output)))
        assertStructurallySame(assertOk(identityAnalysis(graph)), assertOk(identityAnalysis(['()', ['=>', 1, [], ['+', argument, 2]], [1]])))
        assertEq(evaluate(graph), 3)
        const two = /** @type {Loop} */ ({ ...loop, results: [output, other], body: body(['break', target, [ref(state), ['+', ref(state), 2]]]) })
        const call = /** @type {Exp} */ (['()', ['=>', 1, [], ['[]', [argument, ['+', argument, 2]]]], [1]])
        const pair = fromFast(afterLoop(two, ['array', [ref(output), ref(other)]]))
        assertStructurallySame(assertOk(identityAnalysis(pair)), assertOk(identityAnalysis(['[]', [['.', call, 0], ['.', call, 1]]])))
        assertStructurallySame(evaluate(pair), [1, 3])
    },
}
