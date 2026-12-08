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
