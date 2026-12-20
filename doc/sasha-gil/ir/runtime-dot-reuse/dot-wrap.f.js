/**
 * Minimal wrapper around the unchanged common-runtime dispatcher.
 *
 * @module
 */

import { runtime } from '../../../../fjs/js/runtime/module.f.js'

/** Resolve the callee of `xs.map`. @type {(xs: unknown) => unknown} */
export const main = xs => runtime.dot(xs, 'map')
