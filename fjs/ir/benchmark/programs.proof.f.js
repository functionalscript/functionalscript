/**
 * Proofs of the benchmark's programs that call a function
 * ([programs.f.js](./programs.f.js)), as JavaScript runs them: the
 * [import budget](./proof.mjs) runs each lowered and checks it against
 * these answers, and these pin the answers themselves.
 */

import { assertEq } from '../../asserts/module.f.js'
import { callLocal, callMany } from './programs.f.js'

export const proof = /** @type {const} */ ({
    // `callLocal` sums `0 + 1 + ... + (n - 1)` through a function that it makes, and answers 0 for no step.
    callLocal: () => {
        assertEq(callLocal(1_000), 499_500)
        assertEq(callLocal(1), 0)
        assertEq(callLocal(0), 0)
    },
    // `callMany` folds the function that it is given over the same steps.
    callMany: () => {
        assertEq(callMany((/** @type {number} */ a, /** @type {number} */ b) => a + b, 1_000), 499_500)
        assertEq(callMany((/** @type {number} */ a, /** @type {number} */ b) => a + b * 2, 3), 6)
    },
})
