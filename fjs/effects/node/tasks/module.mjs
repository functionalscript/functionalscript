/**
 * The handlers of `parallel` and `reach` for a host of JavaScript, whose
 * threads share no value of the program: [one task after
 * another](./module.f.js), ready to be spread into the host's own operation
 * map.
 *
 * @module
 *
 * @import { ToAsyncOperationMap } from '../../types.ts'
 * @import { Parallel, Reach } from '../types.ts'
 */

import { ok } from '../../../types/result/module.f.js'
import { each, reached } from './module.f.js'

/** @type {ToAsyncOperationMap<Parallel | Reach>} */
export const taskOperationMap = {
    parallel: async (f, n) => ok(each(f, n)),
    reach: async (f, roots, n) => ok(reached(f, roots, n)),
}
