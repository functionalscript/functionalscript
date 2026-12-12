/** What the inlining pass reads of a function used once. @module */

import type { BindingId, Block, Capture, Definition, Function, Item, Statement, Value } from '../../types.ts'
import type { PersistentMap } from '../../../../types/map/types.ts'

/** A function and its required definition. */
export type _Once = {
    readonly definition: Definition
    readonly fn: Function
}

/**
 * What a function is where it is called: the parameters bound to the
 * arguments, the statements that stand where the call stood, and the call's
 * value.
 */
export type _Body = {
    readonly bound: readonly Capture[]
    readonly statements: readonly Statement[]
    readonly value: Value
}

/**
 * What a function's own regions do with a name: how often they read it, the
 * arguments of each call that calls it, and each function that captures it.
 */
export type _Use = {
    readonly reads: number
    readonly calls: readonly (readonly Item<Value>[])[]
    readonly holders: readonly Function[]
}

/** The use of each name asked about. */
export type _Uses = PersistentMap<BindingId, _Use>

/** What stands where a function was called: the statements of its body and the value of the call. */
export type _Written = {
    readonly statements: readonly Statement[]
    readonly result: Value
}

/**
 * What one walk of a body changes: the function that stands for each
 * function that took another in, what stands where a definition stood, and
 * what each call of a name is of its arguments.
 *
 * A function is named by its body. The walk writes a function's captures
 * before it reaches the function, which is then another object, and its
 * body is the body it was.
 */
export type _Edit = {
    readonly current: PersistentMap<Block, Function>
    readonly replaced: PersistentMap<BindingId, readonly Statement[]>
    readonly calls: PersistentMap<BindingId, (initial: readonly Value[]) => _Written>
}

/** An edit and the functions it writes, in the order they were taken. */
export type _Plan = {
    readonly edit: _Edit
    readonly decided: readonly _Once[]
}
