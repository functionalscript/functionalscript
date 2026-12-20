/**
 * Import the runtime `member` table and call `map` without `dot`.
 *
 * @module
 */

import { member } from '../../../../fjs/js/runtime/module.f.js'

/** Identity callback. @type {(x: unknown) => unknown} */
const id = x => x

/** @type {(xs: readonly unknown[]) => unknown} */
export const main = xs => /** @type {(callback: unknown) => unknown} */ (member.map(xs))(id)
