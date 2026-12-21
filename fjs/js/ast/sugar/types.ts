/**
 * Resolved source modules expanded into immutable FAST.
 * Source constructs are declared in source.ts; import identities come from
 * linking, independently of the values those imports hold.
 *
 * @module
 */

import type { BindingId, Block, Value } from '../types.ts'
import type { Tree } from '../../../types/btree/types/types.ts'

export type { ExpansionPlan, SourceBlock, SourceExit, SourceForOf, SourceFunction, SourceImport, SourceLoop, SourceModule, SourceOperator, SourceParameter, SourceStatement, SourceValue } from './source.ts'

/** Bindings supplied by the module boundary, followed by its computation. */
export type Module = {
    readonly parameters: readonly BindingId[]
    readonly body: Block
}

/** A map from binding identities, ordered by them: one tree, numbers compared. */
export type _ById<T> = Tree<readonly [BindingId, T]>

/** A stack, newest first: what a step pushes rather than copies. */
export type _Stack<T> = null | { readonly first: T, readonly tail: _Stack<T> }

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
    readonly versions: _Stack<readonly [BindingId, Value]>
    readonly count: number
    readonly latest: _ById<Value> | undefined
}
