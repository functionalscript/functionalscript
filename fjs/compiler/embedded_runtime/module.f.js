/**
 * The common runtime used to interpret a module during compilation.
 * The generated graph is part of the compiler and its runtime export is
 * evaluated once, so every compilation shares the same represented functions.
 *
 * @module
 *
 * @import { Exp } from '../../edag/types.ts'
 * @import { Runtime } from '../../edag/value/types.ts'
 */

import { vm } from '../../edag/amnesia/module.f.js'
import { read } from '../../edag/value/property/module.f.js'
import { pureOk } from '../../effects/module.f.js'
import graph from '../../js/runtime/gen.edag.js'
import { unwrap } from '../../types/result/module.f.js'

const exports = vm({ frame: [], args: [] })(/** @type {Exp} */ (/** @type {unknown} */ (graph)))

/** The runtime loader for the shipped CLI and the in-memory compiler. */
export const runtime = pureOk(/** @type {Runtime} */ (unwrap(read(exports, 'runtime'))))
