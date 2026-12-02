/**
 * The module loader over host values: [`../module.f.js`](../module.f.js)'s
 * `interpret` with the host stack's executor and precomputation
 * ([the issue](../../../edag/todo/host-values.md)). A module's export
 * object is a host object while modules load, and what `interpret` answers
 * is that object written out as evaluated EDAG, sharing kept, which is
 * what the present `interpret` answers and every output reads.
 *
 * Nothing that runs today imports it: it is built beside the present
 * loader and proved against it.
 *
 * @module
 * @import { Object as HostObject } from '../../../edag/host/types.ts'
 * @import { EdagValue } from '../../../edag/value/types.ts'
 * @import { _Load } from '../../source/types.ts'
 * @import { RefMap } from '../../../types/ref_map/types.ts'
 * @import { SourceError } from '../types.ts'
 * @import { RuntimeLoad } from './types.ts'
 * @import { Effect } from '../../../effects/types.ts'
 * @import { ReadWhole, ResolveFileModule } from '../../../effects/node/types.ts'
 */

import { assertOk } from '../../../asserts/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { hasEntry } from '../../../types/object/entry/module.f.js'
import { identityAnalysis } from '../../../edag/analysis/module.f.js'
import { toEdag } from '../../../edag/host/module.f.js'
import { memo } from '../../../edag/host/memo/module.f.js'
import { precomputeOver } from '../../../edag/host/precompute/module.f.js'
import { empty as none } from '../../../types/ref_map/module.f.js'
import { tryUnresolved } from '../../edag/module.f.js'
import { _fileError, _program } from '../../source/module.f.js'
import { mapStep, pureOk } from '../../../effects/module.f.js'

/** As many steps as the present loader spends on one function's closed nodes. */
const steps = /** @type {number} */ (100_000)

/** The values precomputed up to a module, or none before the first. @type {(previous: readonly [HostObject, RefMap] | null) => RefMap} */
const answered = previous => previous === null ? none : previous[1]

/**
 * What the interpreter makes of a module under `runtime`: its complete
 * export object, initialized over its imports' complete export objects and
 * then precomputed, with the values precomputed so far. A JSON document is
 * the host value it parses to, under `default`.
 *
 * @type {(runtime: HostObject | undefined) => _Load<readonly [HostObject, RefMap], HostObject, SourceError>}
 */
const interpreting = runtime => ({
    json: (value, previous) => [{ default: value }, answered(previous)],
    select: ([module], name) => name === null || hasEntry(module, name) ? module : undefined,
    module: ({ path }, imports, module, previous) => {
        const converted = tryUnresolved(module)
        if (converted[0] === 'error') { return error(_fileError(path)(converted[1])) }
        const [kind, value] = memo(assertOk(identityAnalysis(converted[1].edag)))({ args: imports, runtime })
        // What a module throws is as much its result as what it exports.
        const [done, result] = precomputeOver(runtime, steps)(answered(previous), value)
        if (kind === 'error') { return error({ message: 'module initialization failed', metadata: null, path, thrown: toEdag(result) }) }
        return ok([/** @type {HostObject} */ (result), done])
    },
})

/**
 * No runtime, as [`noRuntime`](../module.f.js) of the present loader: a
 * call only the runtime answers fails the module's initialization.
 *
 * @type {RuntimeLoad}
 */
export const noRuntime = pureOk(undefined)

/**
 * Interpret a source under the runtime `load` answers, every module run
 * and precomputed over host values, and the root's complete export object
 * written out as evaluated EDAG. A `.json` root is a document and yields
 * its value, and never loads the runtime.
 *
 * @type {(load: RuntimeLoad) => (path: string) => Effect<ReadWhole | ResolveFileModule, EdagValue, SourceError>}
 */
export const interpret = load => _program(mapStep(load, interpreting), ([module]) => toEdag(module))
