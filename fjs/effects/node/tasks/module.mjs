/**
 * The handlers of `parallel` and `reach` for a host of JavaScript, whose
 * threads share no value of the program: they answer `null`, so the program
 * computes the tasks itself, [one after another](./module.f.js). Ready to be
 * spread into the host's own operation map.
 *
 * @module
 *
 * @import { ToAsyncOperationMap } from '../../types.ts'
 * @import { Parallel, Reach } from '../types.ts'
 */

import { ok } from '../../../types/result/module.f.js'

/** @type {ToAsyncOperationMap<Parallel | Reach>} */
export const taskOperationMap = {
    parallel: async () => ok(null),
    reach: async () => ok(null),
}
