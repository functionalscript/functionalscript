/**
 * Proofs of [`buildArray` and `buildObject`](./module.f.js): its helpers
 * take a lowering, so they run in the proofs of the
 * [lowering](../proof.f.js), which run here too, so that this folder's
 * coverage counts them.
 */

import { proof as lowering } from '../proof.f.js'

export const proof = { lowering }
