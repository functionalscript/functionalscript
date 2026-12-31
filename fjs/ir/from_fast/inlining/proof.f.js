/**
 * Proofs of [the statements and the inlined functions](./module.f.js): its
 * helpers take a lowering, so they run in the proofs of the
 * [lowering](../proof.f.js) and its programs, in
 * [`program.proof.f.js`](../program.proof.f.js) and
 * [`lowered.proof.f.js`](../lowered.proof.f.js), and its bound on inlining, in
 * [`outlines.proof.f.js`](../outlines.proof.f.js), which run here too, so
 * that this folder's coverage counts them.
 */

import { proof as lowering } from '../proof.f.js'
import { proof as programs } from '../program.proof.f.js'
import { proof as lowered } from '../lowered.proof.f.js'
import { proof as outlines } from '../outlines.proof.f.js'

export const proof = { lowering, programs, lowered, outlines }
