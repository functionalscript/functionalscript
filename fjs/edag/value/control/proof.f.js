/**
 * `throw` preserves its operand's value and a failure's Result tuple; the
 * logical operators an executor evaluates select and preserve theirs.
 *
 * @import { EdagValue } from '../types.ts'
 * @import { Exp } from '../../types.ts'
 */

import { assertEq, assertOk, assertError, assertStructurallySame } from '../../../asserts/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { throwValue } from './module.f.js'
import { analysis } from '../../analysis/module.f.js'
import { memo } from '../../memo/module.f.js'

/** Canonical graph fixtures, with source logical lowering kept outside this module. @type {(graph: Exp) => ReturnType<ReturnType<typeof memo>>} */
const evaluated = graph => memo(assertOk(analysis(graph)))({ args: [] })

const data = /** @type {const} */ (['[]', [1]])
const object = /** @type {const} */ (['{}', [[':', 'value', data]]])
const func = /** @type {const} */ (['=>', 0, [data], ['frame', 0]])

/** @type {readonly EdagValue[]} */
const falsy = [null, ['undefined'], false, 0, -0, NaN, '', 0n]

/** @type {readonly EdagValue[]} */
const truthy = [
    true, 1, -1, 0.5, Infinity, -Infinity, 1n, -1n,
    'value', '0', 'undefined', '=>', '[]', '{}',
    ['[]', []], ['{}', []], ['=>', 0, [], 0], data, object, func,
]

/** @type {readonly EdagValue[]} */
const values = [...falsy, ...truthy]

export const proof = {
    nullishSelection: () => {
        assertStructurallySame(assertOk(evaluated(['??', null, object])), object)
        assertStructurallySame(assertOk(evaluated(['??', ['undefined'], object])), object)
        // Falsy values other than null and undefined are retained.
        for (const value of [false, 0, -0, NaN, '', 0n, ...truthy]) {
            assertStructurallySame(assertOk(evaluated(['??', value, ['throw', 'unselected']])), value)
        }
    },
    selectedResults: () => {
        // Selected successes and failures keep their payload, regardless
        // of its kind or truthiness.
        for (const value of values) {
            for (const [tag, left] of /** @type {const} */ ([['&&', true], ['||', false], ['??', null], ['??', ['undefined']]])) {
                assertStructurallySame(assertOk(evaluated([tag, left, value])), value)
                assertStructurallySame(assertError(evaluated([tag, left, ['throw', value]])), value)
            }
        }
    },
    firstFailure: () => {
        for (const value of values) {
            for (const tag of /** @type {const} */ (['&&', '||', '??'])) {
                assertStructurallySame(assertError(evaluated([tag, ['throw', value], ['throw', 'unselected']])), value)
            }
        }
    },
    throwValue: () => {
        for (const value of values) {
            assertEq(Object.is(assertError(throwValue(ok(value))), value), true)
            const failure = error(value)
            assertEq(throwValue(failure), failure)
        }
    },
    composition: () => {
        /** @type {Exp} */
        const graph = ['||', ['??', ['undefined'], ['throw', func]], ['throw', 'unselected']]
        assertStructurallySame(assertError(evaluated(graph)), func)
    },
}
