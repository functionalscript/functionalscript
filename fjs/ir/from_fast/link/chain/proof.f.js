/**
 * @import { SplitStep } from '../../../pipeline/types.ts'
 * @import { Known } from '../../../check/typing/types.ts'
 * @import { Module } from '../../../types.ts'
 */

import { assertEq, assertError, assertNotNullish, assertOk, assertStructurallySame } from '../../../../asserts/module.f.js'
import { error, ok } from '../../../../types/result/module.f.js'
import { done } from '../../../split/module.f.js'
import { l0 } from '../../../l0/module.f.js'
import { f64, fn } from '../../../module.f.js'
import { compose } from '../../composition/module.f.js'
import { linkAlone } from '../../module.f.js'
import { aloneSteps, linkedBy, programSteps } from './module.f.js'

const selected = assertOk(compose({}))

/** An L1 of no function. @type {Module} */
const l1 = { imports: l0, functions: [], exports: [] }

/** A program of one function, which it exports. @type {Module} */
const program = { imports: l0, functions: [['f', fn([['a', f64]], f64, a => a)]], exports: ['f'] }

/** The names of steps, in their order. @type {(steps: readonly SplitStep<Known>[]) => readonly string[]} */
const stagesOf = steps => steps.map(([stage]) => stage)

export const proof = {
    // The steps of each chain, pinned: a step that a change loses or moves fails here.
    stages: {
        program: () => assertStructurallySame(stagesOf(programSteps(l1, selected, true)),
            ['link', 'records', 'literals', 'whole', 'rootConstants', 'any', 'string', 'lendReads', 'heap', 'brackets', 'guardLate', 'inline', 'nameHost']),
        alone: () => assertStructurallySame(stagesOf(aloneSteps(selected)),
            ['rootConstants', 'any', 'string', 'heap', 'brackets', 'inline', 'nameHost']),
    },
    // A program goes through every step: its export is there, in its bracket, with what the runtime gives a host.
    program: () => {
        const { module: linked, typing } = assertOk(linkedBy(programSteps(l1, selected, false))(program))
        assertEq(linked.exports[0], 'f')
        assertEq(linked.exports.includes('heap.root'), true)
        assertEq(linked.functions.some(([k]) => k === 'bracket.body.f'), true)
        // The terms that no step wrote after the check are handed on with their types.
        const { functions } = assertNotNullish(typing)
        assertEq(functions.length > 0 && functions.length < linked.functions.length, true)
        assertEq(functions.every(([k, [t]]) => linked.functions.some(([name, { body }]) => name === k && body === t)), true)
    },
    // A module alone goes through its steps, as `linkAlone` runs them.
    alone: () => assertStructurallySame(assertOk(linkedBy(aloneSteps(selected))(program)).module, assertOk(linkAlone({})(program))),
    // The steps run in their order, each on what the one before made, and none runs after a refusal, whose text is the step's own.
    linkedBy: () => {
        /** @type {(k: string) => SplitStep<Known>} */
        const adds = k => [k, ({ module, typing }) => done(ok({ module: { ...module, exports: [...module.exports, k] }, typing }))]
        assertStructurallySame(assertOk(linkedBy([adds('a'), adds('b')])(program)).module.exports, ['f', 'a', 'b'])
        assertEq(assertError(linkedBy([adds('a'), ['no', () => done(error('refused'))], ['never', () => done(error('late'))]])(program)), 'refused')
        assertEq(assertOk(linkedBy([])(program)).module, program)
    },
}
