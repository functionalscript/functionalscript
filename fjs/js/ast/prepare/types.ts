/**
 * Prepared FAST: slots and transfers are fixed before target serialization.
 * All identities retain their normalized meaning; generated slots are private.
 *
 * @module
 */

import type { BindingId, FunctionTarget, LoopTarget, _Unary, _Binary, _Logical, _InstanceOf, _In, _TryFold, _MemberPresent, _Array, _Object, _Access, _ContinuedAccess, _GuardedCall, _ContinuedGuardedCall, _Call, _Conditional, _Comma, _Leaf } from '../types.ts'
import type { Primitive } from '../../../media/datajs/types.ts'

/** A reference to a memo demands its initializer once in the owning invocation. */
export type Value =
    | Primitive
    | readonly ['ref' | 'demand', BindingId]
    | _Unary<Value> | _Binary<Value> | _Logical<Value> | _InstanceOf<Value> | _In<Value> | _TryFold<Value> | _MemberPresent<Value> | _Array<Value> | _Object<Value>
    | _Access<Value> | _ContinuedAccess<Value> | _GuardedCall<Value> | _ContinuedGuardedCall<Value>
    | _Call<Value> | _Conditional<Value> | _Comma<Value> | _Leaf
    | readonly ['function', Function]
    | readonly ['block', Block]
    | readonly ['if', Value, Block, Block]

export type Capture = { readonly binding: BindingId; readonly value: Value }

export type Function = {
    /** Consecutive declarations in member order. Group captures refer to
     * sibling declarations or to frame bindings established before the group. */
    readonly group?: readonly BindingId[]
    readonly target: FunctionTarget
    readonly parameters: readonly BindingId[]
    /** The default of each of the last parameters, as the normalized
     * function names them, each a primitive: what is written in a
     * parameter list. */
    readonly defaults?: readonly Primitive[]
    readonly rest: BindingId | null
    readonly self: BindingId | null
    readonly captures: readonly Capture[]
    readonly body: Block
    /** The function whose text this one answers with, prepared alone as
     * function text is, where its body took in what a function it captured
     * did. No function in it has one of its own. */
    readonly text?: Function
}

/**
 * Memo storage is allocated here, at the definition's execution point. It is
 * internal storage, not an escaping mutable source binding. Initializers run
 * only on demand; a failed initialization does not mark the value established.
 */
export type Memo = {
    readonly binding: BindingId
    readonly valueSlot: BindingId
    readonly doneSlot: BindingId
    readonly initializer: Block
}

/**
 * The established scalar loop spelling. The slot is private to this statement;
 * `result` is its immutable final value. A renderer can name both alike because
 * the statement owns every write and the slot is unavailable afterward.
 */
export type While = {
    readonly target: LoopTarget
    readonly slot: BindingId
    readonly initial: Value
    readonly condition: Value
    readonly body: Block
    readonly result: BindingId
    readonly mutable: boolean
}

/**
 * The source spelling of a loop over the items of what `source` is: an
 * array as it is, anything else by what iterating it gives, which fails at
 * entry for what cannot be iterated. `item` is one round's own immutable
 * binding. The loop has no state of its own: a round writes the slots
 * declared before the statement, and what follows reads them. A round
 * ends at its end, or at a `continue` of `target`.
 */
export type ForOf = {
    readonly target: LoopTarget
    readonly item: BindingId
    readonly source: Value
    readonly body: Block
}

export type Statement =
    | readonly ['define', BindingId, Value]
    /** A mutable local slot, initialized before any read. */
    | readonly ['slot', BindingId, Value, mutable: boolean]
    | readonly ['write', BindingId, Value]
    | readonly ['memo', Memo]
    | readonly ['block', Block]
    | readonly ['if', Value, Block, Block]
    | readonly ['loop', LoopTarget, Block]
    | readonly ['while', While]
    /** Made for source output alone; no other target is handed one. */
    | readonly ['for-of', ForOf]

/** A prepared block normally finishes with no further values to distribute. */
export type Exit =
    | readonly ['yield', readonly Value[]]
    /** A terminal loop has no normal successor or result storage. */
    | readonly ['loop', LoopTarget, Block]
    | readonly ['continue' | 'break', LoopTarget]
    | readonly ['return', FunctionTarget, Value]
    | readonly ['throw', Value]

export type Block = {
    readonly statements: readonly Statement[]
    readonly exit: Exit
}
