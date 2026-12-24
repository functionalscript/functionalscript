/** What the recovery of a `for…of` loop reads of a tree. @module */

import type { BindingId, Block, LoopTarget, Value, _TryFold } from '../../../../js/ast/types.ts'
import type { PersistentMap } from '../../../../types/map/types.ts'

/**
 * A helper that is one loop over a state array `[count, ...variables]`,
 * as the parts of that loop's statements: its captures read as what they
 * hold.
 */
export type _Helper = {
    readonly id: BindingId
    readonly target: LoopTarget
    readonly test: Value
    readonly cursor: BindingId
    readonly variables: readonly BindingId[]
    /** One round, each end continuing with the next state: the next count, then each variable's next value. */
    readonly round: Block
}

/** Each definition and capture of a tree by its binding, and the bindings a call or a break was handed or that hold one. */
export type _Facts = {
    readonly holds: PersistentMap<BindingId, Value>
    readonly privateFolds: PersistentMap<_TryFold<Value>, boolean>
    readonly passed: PersistentMap<BindingId, boolean>
}

/** A list that grows at its front. */
export type _Link<T> = { readonly first: T, readonly tail: _Link<T> | null }

/**
 * What the walks of a tree have gathered: what each binding holds, the
 * bindings that a call or a break was handed, the folds, and the bodies
 * of the functions that the last tree walked makes, the last first.
 */
export type _Gathered = {
    readonly holds: _Facts['holds']
    readonly handed: _Link<BindingId> | null
    readonly folds: _Link<_TryFold<Value>> | null
    readonly bodies: _Link<Block> | null
}
