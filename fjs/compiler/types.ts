/**
 * Type-level API for the compiler CLI and its file/effect boundary.
 * Module interpretation uses EDAG values; data outputs materialize their
 * selected result before serialization.
 *
 * @module
 */

import type { All, Mkdir, Parallel, ReadWhole, Readdir, ResolveFileModule, Write, WriteUtf8File } from '../effects/node/types.ts'
import type { Effect } from '../effects/types.ts'
import type { Object as HostObject } from '../edag/host/types.ts'
import type { SourceError } from './transpiler/types.ts'
import type { Marked } from '../text/marked/types.ts'
import type { Result } from '../types/result/types.ts'
import type { Files, Imports } from './demo_files/types.ts'
import type { _Linked } from './edag/types.ts'

/**
 * The compiler demo's program, its main module and the files it holds besides
 * (`demo_files`), its independently computed output panes, and the imports
 * each reached file had when it last parsed, which keep a half-typed module's
 * boxes.
 */
export type DemoState = {
    readonly main: string
    readonly files: Files
    readonly panes: readonly Result<Marked, string>[]
    readonly imports: Imports
}

/**
 * Supplies the represented runtime for module interpretation. The shipped
 * compiler holds its runtime in memory. A caller can also load runtime
 * source, pass a custom runtime or supply `undefined`. Graph outputs and
 * direct JSON inputs bypass the loader.
 */
export type RuntimeLoad = Effect<ReadWhole | ResolveFileModule, HostObject | undefined, SourceError>

/** Render an input module, retaining separate source and output diagnostics. */
export type _OutputWriter<T> = (path: string) => Effect<ReadWhole | ResolveFileModule, Result<T, string>, SourceError>

/**
 * The effect operations `compile` performs: file I/O and error output, and
 * the directory walk and the parallel link of the check it runs with no
 * arguments.
 */
export type _CompileOp = All | Mkdir | Parallel | ReadWhole | Readdir | ResolveFileModule | WriteUtf8File | Write

/**
 * What the no-argument check holds between files: the `.f.js` files it read,
 * among them the ones the compiler refused, and the modules linked so far,
 * which the next file is linked over.
 */
export type _Checked = {
    readonly checked: number
    readonly refused: number
    readonly linked: _Linked
}

/**
 * Why `_outputMarked` wrote no output: the message alone, the line
 * `fjs compile` prints, and the source error it reports, when the refusal is
 * of the module rather than of the output — so a page can mark where in the
 * module's text the refusal is.
 */
export type OutputRefusal = readonly [message: string, diagnostic: string, source: SourceError | null]
