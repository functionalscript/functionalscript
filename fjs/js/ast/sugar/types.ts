/**
 * Resolved source modules expanded into immutable FAST.
 * Source constructs are declared in source.ts; import identities come from
 * linking, independently of the values those imports hold.
 *
 * @module
 */

import type { BindingId, Block, Value } from '../types.ts'
import type { ById } from '../by_id/types.ts'
import type { Stack } from '../../../types/stack_walk/types.ts'

export type { ExpansionPlan, SourceBlock, SourceExit, SourceForOf, SourceFunction, SourceImport, SourceLoop, SourceModule, SourceOperator, SourceParameter, SourceStatement, SourceValue } from './source.ts'

/** Bindings supplied by the module boundary, followed by its computation. */
export type Module = {
    readonly parameters: readonly BindingId[]
    readonly body: Block
}

/**
 * The versions of source bindings established so far: every entry, newest
 * first, how many there are, and each binding's latest version. An
 * environment only ever grows from the one it was made from, so what a
 * region wrote is its newest entries.
 *
 * `latest` is `undefined` while the environment is small: a lookup then
 * reads the few versions themselves, newest first, which is cheaper than a
 * tree. Once the environment grows past a fixed size the tree is built,
 * and from then on it is kept up to date, so a lookup never reads more
 * than that fixed number of versions.
 */
export type Environment = {
    readonly versions: Stack<readonly [BindingId, Value]>
    readonly count: number
    readonly latest: ById<Value> | undefined
}
