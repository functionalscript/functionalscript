/**
 * The fold adapters connect the loop body and its result to the runtime ABI.
 * @import { Loop } from '../../js/ast/types.ts'
 * @import { Exp } from '../types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { fromFast } from './module.f.js'
import { evaluate } from './member_returns/proof.f.js'

export const proof = /** @type {const} */ ({
    foldCallbacksCarryStateAndProjectTheLoopResult: () => {
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const total = /** @type {const} */ (0)
        const item = /** @type {const} */ (1)
        const active = /** @type {const} */ (2)
        const source = /** @type {const} */ (3)
        const output = /** @type {const} */ (4)
        /** @type {Loop} */
        const loop = {
            target, parameters: [total], initial: [1], results: [output], fold: { source, active, item },
            body: {
                statements: [['if', [], ['ref', active],
                    { statements: [], exit: ['continue', target, [['+', ['ref', total], ['ref', item]]]] },
                    { statements: [], exit: ['break', target, [['ref', total]]] },
                ]],
                exit: ['yield', []],
            },
        }
        const input = /** @type {Exp} */ (['[]', [3, 4]])
        const graph = fromFast({ statements: [['loop', loop]], exit: ['yield', [['ref', output]]] }, [[source, input]])
        assert(graph instanceof Array && graph[0] === '.' && graph[2] === 0)
        const fold = graph[1]
        assert(fold instanceof Array && fold[0] === 'tryFold')
        assertEq(fold[3], input)
        assertStructurallySame(evaluate(fold[4]), [1])
        assertStructurallySame(evaluate(['()', fold[1], [3, fold[4]]]), [false, [4]])
        assertStructurallySame(evaluate(['()', fold[2], [['[]', [8]]]]), [8])
    },
})
