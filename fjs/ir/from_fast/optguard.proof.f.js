/**
 * Proofs of a guarded call of a member: `at` and `filter` still lower to
 * L1's bodies, and `map` is refused, since L1's `get` reads no prototype.
 */

import { assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { programRuntime } from './stand_in.f.js'
import { over, program } from './program.proof.f.js'

export const proof = {
    kept: () => {
        assertEq(program('export const f = o => o.at?.(0)').includes('l1.at('), true)
        assertEq(program('export const f = o => o.filter?.(a => a)').includes('l1.filter('), true)
        assertOk(over({}, 'export const f = o => o.f?.(1)', programRuntime))
    },
    refused: () => {
        assertEq(assertError(over({}, 'export const f = () => [1, 2].map?.(x => x)', programRuntime)), 'f: the guarded call of map is not in this slice')
        assertEq(assertError(over({}, 'export const f = a => a.slice?.(0)', programRuntime)), 'f: the guarded call of slice is not in this slice')
        assertEq(assertError(over({}, 'export const f = a => a.concat?.([7])', programRuntime)), 'f: the guarded call of concat is not in this slice')
    },
}
