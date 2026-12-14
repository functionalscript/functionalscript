/**
 * Foundation AST: explicit value identities, evaluation regions and transfers.
 * These types describe compiler IR, independently of source admission.
 *
 * @module
 */

import type { BinaryTag, UnaryTag } from '../../compiler/ast/types.ts'
import type { ConstructorId, IntrinsicId, LogicalId, StaticId } from '../../edag/types.ts'
import type { Primitive } from '../../media/datajs/types.ts'
import type { Assert } from '../../asserts/types.ts'
import type { Equal } from '../../types/ts/types.ts'

/** The binary tags whose operands are both eager; the lazy ones are {@link _Logical}. */
export type CoreBinaryTag = Exclude<BinaryTag, LogicalId>
type _CoreExcludesLogical = Assert<Equal<Extract<CoreBinaryTag, LogicalId>, never>>
type _LogicalIsBinary = Assert<Equal<Extract<BinaryTag, LogicalId>, LogicalId>>

/** Unique among the bindings of one FAST tree, nested functions included. */
export type BindingId = number
export type FunctionTarget = {
    readonly kind: 'function'
    readonly index: number
    /** When index names an EDAG group, the member whose body this target owns. */
    readonly member?: number
}
export type LoopTarget = { readonly kind: 'loop'; readonly index: number }

/** A spread has no independent value or evaluation region. */
export type Item<V> = V | readonly ['...', V]
export type Entry<V> = readonly [':', V, V] | readonly ['...', V]
export type Key<V> = string | number | readonly ['Number', V]
export type Step<V> =
    | readonly ['|.', Key<V>]
    | readonly ['|.', Key<V>, Step<V>]
    | readonly ['|()' | '|?.()', readonly Item<V>[]]
    | readonly ['|()' | '|?.()', readonly Item<V>[], Step<V>]
    | readonly ['|!()', readonly Item<V>[]]

/**
 * Existing value operations, parameterized by their operands. Lazy operands
 * stay values in their original region; a block value makes their steps explicit.
 */
export type Operator<V> =
    | _Unary<V> | _Binary<V> | _Logical<V> | _InstanceOf<V> | _In<V> | _TryFold<V> | _MemberPresent<V> | _Array<V> | _Object<V>
    | _Access<V> | _ContinuedAccess<V> | _GuardedCall<V> | _ContinuedGuardedCall<V>
    | _Call<V> | _Conditional<V> | _Comma<V> | _Leaf

// Tuple interfaces defer recursive operand resolution. The concrete Value union
// names them directly because TypeScript rejects recursive generic union aliases.
export interface _Unary<V> extends Readonly<[UnaryTag | '+', V]> {}
export interface _Binary<V> extends Readonly<[CoreBinaryTag, V, V]> {}
/** `&&`, `||` and `??`: the right operand is lazy, as a conditional's arms are. */
export interface _Logical<V> extends Readonly<[LogicalId, V, V]> {}
export interface _InstanceOf<V> extends Readonly<['instanceof', V, ConstructorId]> {}
/** The entry check, `"key" in x`: the key a spelling, never an operand. */
export interface _In<V> extends Readonly<['in', string, V]> {}
export interface _TryFold<V> extends Readonly<['tryFold', V, V, V, V]> {}
/** Full member-call presence resolution, without evaluating call arguments. */
export interface _MemberPresent<V> extends Readonly<['memberPresent', V, Key<V>]> {}
export interface _Array<V> extends Readonly<['array', readonly Item<V>[]]> {}
export interface _Object<V> extends Readonly<['object', readonly Entry<V>[]]> {}
export interface _Access<V> extends Readonly<['.' | '?.', V, Key<V>]> {}
export interface _ContinuedAccess<V> extends Readonly<['.' | '?.', V, Key<V>, Step<V>]> {}
export interface _GuardedCall<V> extends Readonly<['?.()', V, readonly Item<V>[]]> {}
export interface _ContinuedGuardedCall<V> extends Readonly<['?.()', V, readonly Item<V>[], Step<V>]> {}
export interface _Call<V> extends Readonly<['()', V, readonly Item<V>[]]> {}
export interface _Conditional<V> extends Readonly<['?:', V, V, V]> {}
export interface _Comma<V> extends Readonly<[',', readonly V[]]> {}
export interface _Leaf extends Readonly<['entry' | 'hasEntry' | 'structEq' | 'refMap' | IntrinsicId | StaticId]> {}

/** All references name established immutable values, never source variables. */
export type Value =
    | Primitive
    | readonly ['ref', BindingId]
    | _Unary<Value> | _Binary<Value> | _Logical<Value> | _InstanceOf<Value> | _In<Value> | _TryFold<Value> | _MemberPresent<Value> | _Array<Value> | _Object<Value>
    | _Access<Value> | _ContinuedAccess<Value> | _GuardedCall<Value> | _ContinuedGuardedCall<Value>
    | _Call<Value> | _Conditional<Value> | _Comma<Value> | _Leaf
    | readonly ['function', Function]
    /** An expression block yields exactly one value; it creates no invocation. */
    | readonly ['block', Block]
    /** Each arm yields one value. */
    | readonly ['if', Value, Block, Block]

export type Definition = readonly ['define', BindingId, Value, 'required' | 'lazy']

/** Inputs and results have independent ordered signatures. */
export type Loop = {
    /** Source and callback bindings for a fold over a prepared iterable. */
    readonly fold?: { readonly source: BindingId; readonly active: BindingId; readonly item: BindingId }
    readonly target: LoopTarget
    readonly parameters: readonly BindingId[]
    readonly initial: readonly Value[]
    readonly results: readonly BindingId[]
    readonly body: Block
}

export type Statement =
    | Definition
    | readonly ['block', readonly BindingId[], Block]
    | readonly ['if', readonly BindingId[], Value, Block, Block]
    | readonly ['loop', Loop]

export type Exit =
    | readonly ['yield', readonly Value[]]
    /** No break targets this loop; it has no normal results or successor. */
    | readonly ['loop', Loop]
    | readonly ['continue', LoopTarget, readonly Value[]]
    | readonly ['break', LoopTarget, readonly Value[]]
    | readonly ['return', FunctionTarget, Value]
    | readonly ['throw', Value]

/** Every path finishes with a normal result, abrupt transfer or terminal loop. */
export type Block = {
    readonly statements: readonly Statement[]
    readonly exit: Exit
}

export type Capture = { readonly binding: BindingId; readonly value: Value }

/** Parameters, rest, self and captures are immutable bindings like local values. */
export type Function = {
    /** Consecutive declarations in member order. Group captures refer to
     * sibling declarations or to frame bindings established before the group. */
    readonly group?: readonly BindingId[]
    readonly target: FunctionTarget
    /** A parameter is its argument, `undefined` where the call passed fewer. */
    readonly parameters: readonly BindingId[]
    /** The default of each of the last parameters, in order, where the
     * function has optional parameters, and never empty: such a parameter
     * is its argument, or the value of its default where the argument is
     * `undefined`. A default is evaluated at the call, before the body and
     * in order, and reads the parameters before its own, `self` and the
     * captures. The function's `length` counts the parameters before the
     * first of them, `lengthOf` in `module.f.js`. */
    readonly defaults?: readonly Value[]
    /** The arguments after the parameters, the optional ones included. */
    readonly rest: BindingId | null
    readonly self: BindingId | null
    readonly captures: readonly Capture[]
    readonly body: Block
    /** The function this one was before its body took in what another
     * function's did, where it has: a function's text is its own code's, of
     * no function it captures. Its captures are slots, and hold no value. */
    readonly text?: Function
}

/**
 * Resolved binding-stage facts, after pattern expansion and before normalization.
 * Declaration kinds remain the source admission owner's separate information.
 */
export type Binding = {
    readonly id: BindingId
    readonly isMutable: boolean
    /** Source functions containing direct resolved reads/writes, excluding frame forwarding. */
    readonly capturedBy: readonly FunctionTarget[]
}

/**
 * Events are emitted while expanding resolved source constructs. Initialization
 * is distinct from assignment; regions include unreachable source branches.
 * A nested function establishes a new capture boundary, whereas a region does not.
 */
export type BindingEvent =
    | readonly ['initialize' | 'read' | 'write', BindingId]
    | readonly ['region', readonly BindingEvent[]]
    | readonly ['function', BindingScope]

export type BindingScope = {
    readonly target: FunctionTarget
    readonly bindings: readonly BindingId[]
    readonly events: readonly BindingEvent[]
}
