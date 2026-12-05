/**
 * The common runtime used to interpret a module during compilation.
 * The generated graph is part of the compiler and its runtime export is
 * evaluated once, so every compilation shares the same represented functions.
 *
 * @module
 *
 * @import { Exp } from '../../edag/types.ts'
 * @import { Object as HostObject } from '../../edag/host/types.ts'
 */

import { vm } from '../../edag/host/amnesia/module.f.js'
import { read } from '../../edag/host/property/module.f.js'
import { pureOk } from '../../effects/module.f.js'
import graph from '../../js/runtime/gen.edag.js'
import { unwrap } from '../../types/result/module.f.js'

/** The runtime module's graph, which a `.rs` output carries pruned. */
export const runtimeGraph = /** @type {Exp} */ (/** @type {unknown} */ (graph))

const exports = vm({ frame: [], args: [] })(runtimeGraph)

/** The runtime loader for the shipped CLI and the in-memory compiler. */
export const runtime = pureOk(/** @type {HostObject} */ (unwrap(read(exports, 'runtime'))))
