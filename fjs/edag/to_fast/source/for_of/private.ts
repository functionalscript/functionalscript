/** What the recovery of a `for…of` loop reads of a tree. @module */

import type { BindingId, LoopTarget, Statement, Value } from '../../../../js/ast/types.ts'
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
    /** One round, and the state it continues with: the next count, then each variable's next value. */
    readonly statements: readonly Statement[]
    readonly next: readonly Value[]
}

/** Each definition and capture of a tree by its binding, and the bindings a call or a break was handed or that hold one. */
export type _Facts = {
    readonly holds: PersistentMap<BindingId, Value>
    readonly passed: PersistentMap<BindingId, boolean>
}
