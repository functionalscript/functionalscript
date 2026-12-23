/** Work items for the helper-boundary lexical walk. @module */

import type { BindingId, Block, Value } from '../types.ts'
import type { Stack } from '../../../types/stack_walk/types.ts'
import type { Tree } from '../../../types/btree/types/types.ts'

/** A map from binding identities, ordered by them: one tree, numbers compared. */
export type _ById<T> = Tree<readonly [BindingId, T]>

/**
 * Bindings a walk treats as local once a scope has outgrown a scan. Every
 * identity is on the stack, newest first; `known` is `undefined` until the
 * scope is large, then a tree kept up to date. `extra` holds group peers
 * that are local to one member initializer and not to later statements.
 */
export type _LargeBound = {
    readonly ids: Stack<BindingId>
    readonly count: number
    readonly known: _ById<true> | undefined
    readonly extra: _ById<true> | undefined
}

/**
 * Bindings a walk treats as local. A short scope is the array itself, as a
 * scan of the few there are is cheaper than a tree. A longer one is
 * {@link _LargeBound}.
 */
export type _Bound = readonly BindingId[] | _LargeBound

export type _Context = {
    readonly bound: _Bound
}

export type _Task =
    | (_Context & { readonly kind: 'value'; readonly value: Value })
    | (_Context & { readonly kind: 'block'; readonly block: Block })

export type _Link<T> = { readonly first: T; readonly tail: _Link<T> | null }
