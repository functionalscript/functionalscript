/**
 * Smallest lowering refusal reached from `runtime.dot`.
 *
 * @module
 */

import { charCodeAt } from '../../../../fjs/js/intrinsic/module.f.js'

/** @type {(s: string) => number} */
export const main = s => charCodeAt(s, 0)
