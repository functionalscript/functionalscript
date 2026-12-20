/**
 * Unchanged common array concat, imported rather than copied.
 *
 * @module
 */

import { concat } from '../../../../fjs/js/members/array/concat/module.f.js'

/** @type {(xs: readonly unknown[]) => readonly unknown[]} */
export const main = xs => concat(xs, [7])
