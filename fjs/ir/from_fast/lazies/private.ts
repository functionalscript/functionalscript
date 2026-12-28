/** What the pass over lazy definitions carries along a function's body. @module */

import type { BindingId, Block, Loop, LoopTarget, Statement, Value } from '../../../js/ast/types.ts'
import type { ById } from '../../../js/ast/by_id/types.ts'
import type { Task } from '../../../js/ast/task/types.ts'
import type { List } from '../../../types/list/types.ts'
import type { Stack } from '../../../types/stack_walk/types.ts'

/** A lazy definition, as far as one place of the body knows it. */
export type _Lazy = {
    readonly initializer: Value
    /** The bindings that the initializer reads, one for each reading. */
    readonly reads: Stack<BindingId>
    /** How many loops of the function are around the definition. */
    readonly level: number
    /** The binding of its value, or `null` where no path to here evaluated it. */
    readonly value: BindingId | null
    /** The boolean that says whether the path taken evaluated it, or `null` where each path did, or none. */
    readonly flag: BindingId | null
}

export type _State = {
    readonly known: ById<_Lazy>
    /** How many readings of each binding are still ahead: those of the text not walked yet, and of the initializers that may still be evaluated. */
    readonly left: ById<number>
    /** The lazy definitions evaluated since the arm around began. */
    readonly changed: Stack<BindingId>
    /** How many loops of the function are around. */
    readonly level: number
    /** The first reason to refuse the function, after which nothing more is rewritten. */
    readonly refused: string | null
}

/** Something rewritten: the statements to stand before it, and itself. */
export type _Walked<T> = {
    readonly before: List<Statement>
    readonly made: T
    readonly state: _State
}

/** The same for what may leave the block that it is in. */
export type _Left<T> = _Walked<T> & { readonly leaves: boolean }

/** Two arms rewritten, as the statement that chooses, and whether it hands on more than the arms' own results. */
export type _Choice = _Left<Statement & readonly ['if', ...unknown[]]> & { readonly handed: boolean }

/** A function whose body is a loop from its parameters, so that a call of itself in its tail is the loop's next round. */
export type _Tail = {
    readonly self: BindingId
    readonly target: LoopTarget
    /** How many parameters it has before the rest. */
    readonly count: number
    readonly rest: boolean
}

export type _Visit<T, W = _Walked<T>> = (source: T, state: _State) => Task<W>

export type _Loops = _Visit<Loop>
export type _Blocks = _Visit<Block, _Left<Block>>
