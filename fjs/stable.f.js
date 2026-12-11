/**
 * The stable FunctionalScript CLI and the commands shared with preview.
 *
 * @module
 * @import { NodeOp, NodeProgram } from './effects/node/types.ts'
 * @import { DocumentedCommands } from './cli/types.ts'
 */

import { dispatch } from './cli/module.f.js'
import { compileWithRuntime } from './compiler/module.f.js'
import { runtime, runtimeGraph } from './compiler/embedded_runtime/module.f.js'

/** @type {DocumentedCommands<NodeOp>} */
export const commands = [
    {
        names: ['compile', 'c'],
        description: 'Compile a FunctionalScript module to JSON, DataJS, FunctionalScript, EDAG or Rust, or check every .f.js with no arguments',
        usage: 'fjs compile\nfjs compile <input> <output>',
        examples: ['fjs compile', "printf 'export default 42;\\n' > example.f.js\nfjs compile ./example.f.js ./example.json"],
        note: 'With no arguments, check every .f.js under the current directory. The POSIX shell example writes example.f.js and example.json in the current directory. The output extension selects its format.',
        docs: 'fjs/compiler/README.md',
        handler: compileWithRuntime(runtime, runtimeGraph),
    },
]

/** @type {NodeProgram} */
export const main = dispatch(commands)
