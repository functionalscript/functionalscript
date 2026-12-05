/**
 * A FunctionalScript module as the Rust `fjs compile` writes for it: type a
 * module, read the `nanvm-lib` calls that build its value.
 *
 * **It is the `.rs` output, not a lookalike.** The text is parsed and lowered
 * exactly as the compiler does, then printed with its runtime by
 * [`toRustMarkedOver`](./runtime/module.f.js); a
 * refusal — parsing, AST-to-FAST conversion, or a shape Rust has no spelling for — is shown in
 * the compiler's own words rather than as an empty box, since what a stage
 * will not accept is half of what it is.
 *
 * **Modules with imports are refused, and say so.** A browser has no file set
 * to resolve them from, so the demo compiles one module over no files, and
 * `toRust` reports that the module reads its arguments.
 *
 * **It needs no operations.** Parsing, lowering and printing are pure
 * functions of the text, so `update` declares `never` and returns through
 * `pureOk`.
 *
 * **The output is copyable**: it is a document or generated source a reader
 * can save and use elsewhere. Copy keeps the original output text.
 *
 * @module
 *
 * @import { Result } from '../../types/result/types.ts'
 * @import { Marked } from '../../text/marked/types.ts'
 */

import { tryUnresolved } from '../edag/module.f.js'
import { codeOutput } from '../../website/demo/highlight/module.f.js'
import { parsed, stageDemo } from '../stage_demo/module.f.js'
import { runtimeGraph } from '../embedded_runtime/module.f.js'
import { toRustMarkedOver } from './runtime/module.f.js'

const toRustMarked = toRustMarkedOver(runtimeGraph)

/**
 * `text` as Rust, or why it is not: the parser's message, or the printer's
 * refusal.
 *
 * @type {(text: string) => Result<Marked, string>}
 */
export const _rustOf = parsed(ast => {
    const lowered = tryUnresolved(ast)
    return lowered[0] === 'error' ? lowered : toRustMarked(lowered[1].edag)
})

export const demo = stageDemo({
    intro: 'Compiles a FunctionalScript module without imports into Rust calls that build its value in NaNVM. Compare the output with the .rs module written by fjs compile.',
    name: 'rust',
})(text => codeOutput('Rust module:', 'Copy Rust module')(_rustOf(text)))
