/**
 * The order proofs of [`order`](./order/module.f.js) that reach the
 * checker's own `lateConstants` and `guardLate`, so that the checker's
 * coverage counts them.
 *
 * @module
 */

import { proof as order } from './order/proof.f.js'

export const proof = { order: order.order }
