/**
 * Unchanged common array map, imported rather than copied.
 *
 * @module
 */

import { map } from '../../../../fjs/js/members/array/map/module.f.js'

/** Identity callback. @type {(x: unknown) => unknown} */
const id = x => x

/** @type {(xs: readonly unknown[]) => readonly unknown[]} */
export const main = xs => map(xs, id)
