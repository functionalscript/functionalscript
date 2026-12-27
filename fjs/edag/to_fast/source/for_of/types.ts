/** What the recovery of a `for…of` loop reads of a tree. @module */

import type { BindingId, Block, Function, Loop, LoopTarget, Statement, Value, _TryFold } from '../../../../js/ast/types.ts'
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

/** What a function of a helper's shape is read by: its loop, the loop's one parameter and one result, and the conditional that ends a round. */
export type _HelperParts = {
    readonly loop: Loop
    readonly state: BindingId
    readonly result: BindingId
    readonly branch: Extract<Statement, readonly ['if', ...unknown[]]>
}

/** A function, by the index of its target, and the function around it, or null for the root. */
export type _Scope = { readonly index: number, readonly outer: _Scope | null }

/**
 * Where a tree has something to recover, each function by the index of its
 * target, which a rebuilt function keeps: the functions that hold a fold or
 * make a helper, with those around them; the steps and the helpers, whose
 * bindings are read as well; and the first number past every binding.
 */
export type _Places = {
    readonly entered: PersistentMap<number, boolean>
    readonly read: PersistentMap<number, boolean>
    readonly next: number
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
 * bindings that a call or a break was handed, the folds, and the functions
 * that the last tree walked makes, the last first.
 */
export type _Gathered = {
    readonly holds: _Facts['holds']
    readonly handed: _Link<BindingId> | null
    readonly folds: _Link<_TryFold<Value>> | null
    readonly made: _Link<Function> | null
}
