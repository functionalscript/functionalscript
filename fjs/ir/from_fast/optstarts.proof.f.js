/**
 * Proof of a guarded call of `startsWith`: on a lowering that reads only
 * an own property the call of `'ab'.startsWith?.('a')` answers
 * `undefined`, and this slice refuses it, since a prototype could answer
 * the name.
 */

import { assertEq, assertError } from '../../asserts/module.f.js'
import { programRuntime } from './stand_in.f.js'
import { over } from './program.proof.f.js'

export const proof = {
    refused: () => {
        assertEq(assertError(over({}, "export const f = () => 'ab'.startsWith?.('a')", programRuntime)), 'f: the guarded call of startsWith is not in this slice')
    },
}
