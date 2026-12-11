/**
 * A normal-exit loop's helper: how its state enters and its results leave.
 * @import { BindingId, Block, Loop, Statement, Value } from '../../js/ast/types.ts'
 * @import { Exp } from '../types.ts'
 */

import { assertEq, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { fromFast } from './module.f.js'
import { identityAnalysis } from '../analysis/module.f.js'
import { evaluate } from './member_returns/proof.f.js'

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
        const argument = /** @type {Exp} */ (['arg', 0])
        const expected = /** @type {Exp} */ (['.', ['()', ['=>', 1, [], ['[]', [['+', ['.', argument, 0], ['.', argument, 1]]]]], [['[]', [1, 2]]]], 0])
        const graph = fromFast(afterLoop(loop, ref(output)))
        assertStructurallySame(assertOk(identityAnalysis(graph)), assertOk(identityAnalysis(expected)))
        assertEq(evaluate(graph), 3)
        const unused = /** @type {Loop} */ ({ ...loop, body: body(['break', target, [ref(left)]]) })
        const withAnchor = /** @type {Exp} */ (['.', ['()', ['=>', 1, [], [',', [
            ['.', argument, 1], ['[]', [['.', argument, 0]]],
        ]]], [['[]', [1, 2]]]], 0])
        const unusedGraph = fromFast(afterLoop(unused, ref(output)))
        assertStructurallySame(assertOk(identityAnalysis(unusedGraph)), assertOk(identityAnalysis(withAnchor)))
        assertEq(evaluate(unusedGraph), 1)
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
