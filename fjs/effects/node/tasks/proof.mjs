/**
 * The handlers of tasks for a host of JavaScript: they compute no task, so no
 * answer of one crosses to the host. What the program then answers is proven
 * in [`../proof.f.js`](../proof.f.js) and, through Node's runner, in
 * [`../proof.mjs`](../proof.mjs).
 *
 * @module
 */

import { assertStructurallySame } from '../../../asserts/module.f.js'
import { ok } from '../../../types/result/module.f.js'
import { taskOperationMap } from './module.mjs'

/** A task that the host must not compute. @type {() => never} */
const refused = () => { throw new Error('computed by the host') }

export const proof = {
    parallel: async () => assertStructurallySame(await taskOperationMap.parallel(refused, 3), ok(null)),
    reach: async () => assertStructurallySame(await taskOperationMap.reach(refused, [0], 3), ok(null)),
}
