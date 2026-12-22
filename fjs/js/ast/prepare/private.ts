/** State private to common FAST preparation. @module */

import type { BindingId, Block as NormalBlock, Exit as NormalExit, Function as NormalFunction, FunctionTarget, Loop, LoopTarget, Statement as NormalStatement, Value as NormalValue } from '../types.ts'
import type { Block, Statement, Value } from './types.ts'
import type { Task } from '../task/types.ts'
import type { PersistentMap } from '../../../types/map/types.ts'
import type { Stack } from '../../../types/stack_walk/types.ts'
import type { Tree } from '../../../types/btree/types/types.ts'

/**
 * A list that stays an array while it is short. Past that, `stack` holds it
 * with the first item at the bottom. `tree` answers membership when every
 * item is a finite number; otherwise it stays `null` and a lookup scans.
 */
export type _Bag<T> = {
    readonly items: readonly T[] | null
    readonly stack: Stack<T>
    readonly length: number
    readonly tree: Tree<number> | null
}

/** Suspended immutable computations keep syntax depth off the host stack. */
export type _Task<T> = Task<T>

/** Evaluation that a required operand snapshot must complete before later control. */
export type _Snapshot = 'array' | 'object' | 'key' | null

export type _Node =
    | readonly ['value', NormalValue]
    | readonly ['block', NormalBlock]
    | readonly ['function', NormalFunction]
    | readonly ['loop', Loop]
    | readonly ['statement', NormalStatement]
    | readonly ['exit', NormalExit]

export type _Completion = { readonly normal: boolean; readonly breaks: readonly LoopTarget[] }
export type _Flow = _Completion & { readonly next: number; readonly returns: boolean; readonly loops: readonly LoopTarget[] }
export type _Facts = {
    readonly children: readonly _Node[]
    readonly ids: readonly BindingId[]
    readonly returns: boolean
    readonly loops: readonly LoopTarget[]
}
export type _Visit = readonly ['enter', _Node] | readonly ['finish', _Node, _Facts]
export type _Flows = PersistentMap<_Node[1], _Flow>

export type _Loop = {
    readonly target: LoopTarget
    readonly parameters: readonly BindingId[]
    readonly results: readonly BindingId[]
    /** A source-only packed continuation establishes one complete input vector. */
    readonly packed: boolean
    /**
     * The variables of a `for…of` round, whose slots the parameters are: a
     * `continue` writes each one it changes, and an `if` no arm of which
     * completes is followed by its second arm.
     */
    readonly round?: readonly BindingId[]
}

export type _Context = {
    readonly sourceLoops: boolean
    /** Only an observed-rest invocation root widens the existing scalar profile. */
    readonly sourceBranchTarget: LoopTarget | null
    readonly flows: _Flows
    readonly owner: FunctionTarget | null
    readonly next: number
    readonly memos: _Bag<BindingId>
    readonly loops: _Bag<_Loop>
    readonly yields: readonly BindingId[] | null
    readonly reads: _Bag<readonly [BindingId, BindingId]>
    /** The slot a `for…of` loop of a round counts a result in: the round's variable it took at entry. */
    readonly slots: readonly (readonly [BindingId, BindingId])[]
    /** The function is prepared for its text, which asks no function in it for a text of its own. */
    readonly text: boolean
}

export type _Prepared<T> = { readonly value: T; readonly next: number }
export type _Statements = _Prepared<readonly Statement[]>
export type _Statement = _Statements & { readonly normal: boolean }
export type _Values = _Prepared<readonly Value[]>
export type _Block = _Prepared<Block>
export type _Value = {
    readonly value: Value
    readonly statements: readonly Statement[]
    readonly next: number
}

/** Recursive preparation callbacks passed at the block/value boundary. */
export type _BlockTask = (block: NormalBlock, context: _Context) => _Task<_Block>
export type _ValueTask = (value: NormalValue, context: _Context) => _Task<_Value>
