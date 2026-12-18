/**
 * The proofs of a call of a member function of the specification that
 * L1 has a body of (`<name>Method`): the call of the body, with the
 * receiver and the array of the arguments, and the refusal of a name with
 * no body. [`members.f.js`](./members.f.js) runs them as WASM.
 */

import { assert, assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { print } from '../print/module.f.js'
import { programRuntime } from './stand_in.f.js'
import { over } from './program.proof.f.js'

/** @type {(text: string) => string} */
const printed = text => print(assertOk(over({}, text, programRuntime)))

export const proof = /** @type {const} */ ({
    members: () => {
        // A receiver that is no array or string and an argument that is a read: the body, with no check of the receiver first.
        {
            const p = printed('export const f = (a, g) => a.map(g)')
            assert(p.includes('l1.mapMethod('))
            assert(!p.includes('l1.requireObjectCoercible'))
        }
        // An argument with an effect: the receiver is checked before it.
        assert(printed('export const f = (a, b) => a.map(b + 1)').includes('l1.requireObjectCoercible'))
        // A receiver that is no `undefined` or `null` needs no check.
        assert(!printed('export const f = b => [b].map(b + 1)').includes('l1.requireObjectCoercible'))
        // Spread arguments are spread into the array.
        assert(printed('export const f = (a, b) => a.map(...b)').includes('l1.mapMethod('))
        // A name of the specification that L1 has no body of.
        assertEq(assertError(over({}, 'export const f = a => a.join(a)', programRuntime)), 'f: the member function join is not in this slice')
    },
})
