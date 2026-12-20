/**
 * The other intrinsic the common runtime's string bodies call.
 *
 * @module
 */

import { slice } from '../../../../fjs/js/intrinsic/module.f.js'

/** @type {(s: string) => string} */
export const main = s => slice(s, 0, 1)
