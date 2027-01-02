/**
 * Proofs of [the calls](./module.f.js): its helpers take a lowering, so
 * they run in the proofs of the [lowering](../proof.f.js) and its
 * programs, in [`program.proof.f.js`](../program.proof.f.js),
 * [`lowered.proof.f.js`](../lowered.proof.f.js),
 * [`arity.proof.f.js`](../arity.proof.f.js),
 * [`members.proof.f.js`](../members.proof.f.js) and
 * [`outlines.proof.f.js`](../outlines.proof.f.js), and its curried calls, in
 * [`stages.proof.f.js`](../stages.proof.f.js), which run here too, so
 * that this folder's coverage counts them.
 */

import { proof as lowering } from '../proof.f.js'
import { proof as programs } from '../program.proof.f.js'
import { proof as lowered } from '../lowered.proof.f.js'
import { proof as arity } from '../arity.proof.f.js'
import { proof as members } from '../members.proof.f.js'
import { proof as outlines } from '../outlines.proof.f.js'
import { proof as stages } from '../stages.proof.f.js'

export const proof = { lowering, programs, lowered, arity, members, outlines, stages }
