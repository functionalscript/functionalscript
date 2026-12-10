/**
 * Writes the generated Rust tests, and the runtime compiled for the VM.
 *
 * The printer in [`../rust/module.f.js`](../rust/module.f.js) is pure; this
 * module is the thin effectful shell around it, invoked from `gen` so
 * the CI drift check regenerates the files on every pull request and fails
 * when a committed copy is stale.
 *
 * @module
 *
 * @import { IoChannel, NodeProgram } from '../../effects/node/types.ts'
 * @import { Effect } from '../../effects/types.ts'
 * @import { _CompileOp } from '../../compiler/types.ts'
 * @import { Exp } from '../../edag/types.ts'
 */


import { exitStep, writeFiles } from '../../effects/node/module.f.js'
import { step } from '../../effects/module.f.js'
import { structEqBody } from '../../types/object/struct_eq/source.f.js'
import { data } from '../module.f.js'
import { generate as generateKnownStrings } from '../known_strings/module.f.js'
import { directory, generate } from '../rust/module.f.js'
import { generate as generateCommands, path as commandsPath } from '../commands/module.f.js'
import { generate as generateMethods, path as methodsPath } from '../methods/module.f.js'
import { generate as generateValues, path as valuesPath } from '../values/module.f.js'
import { generate as generateDeferredTailCalls, path as deferredTailCallsPath } from '../fast/deferred_owning_tail_calls/module.f.js'
import { generate as generateImmutableJoins, path as immutableJoinsPath } from '../fast/immutable_joins/module.f.js'
import { generate as generateIndependentTailRecipes, path as independentTailRecipesPath } from '../fast/independent_tail_recipes/module.f.js'
import { generate as generateMixedSelfUses, path as mixedSelfUsesPath } from '../fast/mixed_self_uses/module.f.js'
import { generate as generateRuntime, linked } from '../runtime/module.f.js'

/**
 * The corpus, one file per group, each carrying what its cases use of the
 * runtime module `runtime`.
 *
 * @type {(runtime: Exp) => readonly (readonly [path: string, text: string])[]}
 */
const corpusFiles = runtime => generate(data, runtime).map(([name, content]) => /** @type {const} */ ([`${directory}/${name}`, content]))

/**
 * The files {@link generateRustTests} writes first, in order: the
 * runtime's generated specialization, which linking the runtime reads,
 * then the completeness table, the interpreted-value, raw-FAST and graph
 * fixtures, and the command set.
 *
 * @type {() => readonly (readonly [path: string, text: string])[]}
 */
const rustFiles = () => [
    ['nanvm/lib/src/vm/gen.known_strings.rs', generateKnownStrings()],
    ['fjs/js/runtime/gen.struct_eq.f.js', `/** Generated common-runtime specialization. @module
 * @import { _StructEqStack } from '../../types/object/struct_eq/private.ts'
 * @import { Entry } from '../../types/object/types.ts'
 */

/** @type {(sameValue: (a: unknown, b: unknown) => boolean, entries: typeof Object.entries) => (a: unknown, b: unknown) => boolean} */
export const makeStructEq = (sameValue, entries) => ${structEqBody(true)}
`],
    [methodsPath, generateMethods()],
    [valuesPath, generateValues()],
    [deferredTailCallsPath, generateDeferredTailCalls()],
    [immutableJoinsPath, generateImmutableJoins()],
    [independentTailRecipesPath, generateIndependentTailRecipes()],
    [mixedSelfUsesPath, generateMixedSelfUses()],
    [commandsPath, generateCommands()],
]

/**
 * Regenerates the completeness table
 * `nanvm/lib/src/vm/lambda/gen.methods.rs`, the interpreted value fixture
 * `nanvm/harness/gen.values/captures.rs`, the deferred-call, directly
 * prepared join, independent terminal-recipe and mixed-self fixtures under
 * `nanvm/harness/gen.fast/` and the command set
 * `nanvm/effects-node/src/gen.commands.rs`; then, the runtime linked from
 * its source, `nanvm/lib/tests/test/gen.corpus/` from the shared test data,
 * each file carrying its part of that runtime; and last the runtime
 * compiled for `nanvm-lib` and as EDAG
 * ([`../runtime`](../runtime/module.f.js)). Each stops at the first file
 * that fails.
 *
 * @type {() => Effect<_CompileOp, void, IoChannel>}
 */
export const generateRustTests = () => {
    const runtime = step(writeFiles(rustFiles()), linked)
    const corpus = step(runtime, graph => writeFiles(corpusFiles(graph)))
    return step(corpus, generateRuntime)
}

/** @type {NodeProgram} */
export const main = () => exitStep(generateRustTests())
