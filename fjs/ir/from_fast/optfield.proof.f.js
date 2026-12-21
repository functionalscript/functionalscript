/**
 * Proofs of a guarded call of an own record field: the originals of
 * [`optfield.f.js`](./optfield.f.js), and that the call still lowers
 * through `l1.get`.
 */

import { assertEq, assertOk } from '../../asserts/module.f.js'
import { programRuntime } from './stand_in.f.js'
import { over } from './program.proof.f.js'
import { missing, own } from './optfield.f.js'

export const proof = {
    originals: () => {
        assertEq(own(), 2)
        assertEq(missing(), undefined)
    },
    lowered: () => {
        assertOk(over({}, 'export const f = () => ({ f: x => x + 1 }).f?.(1)', programRuntime))
        assertOk(over({}, 'export const f = () => ({ g: x => x }).f?.(1)', programRuntime))
    },
}
