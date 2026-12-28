/**
 * Proofs of [the object and array literals](./module.f.js): its helpers take
 * a lowering, so they run in the proofs of the
 * [lowering](../proof.f.js) and its programs, in
 * [`program.proof.f.js`](../program.proof.f.js),
 * [`lowered.proof.f.js`](../lowered.proof.f.js) and
 * [`containers.proof.f.js`](../containers.proof.f.js), which run here too,
 * so that this folder's coverage counts them.
 */

import { proof as lowering } from '../proof.f.js'
import { proof as programs } from '../program.proof.f.js'
import { proof as lowered } from '../lowered.proof.f.js'
import { proof as containers } from '../containers.proof.f.js'

export const proof = {
    lowering,
    programs,
    lowered,
    containers,
}
