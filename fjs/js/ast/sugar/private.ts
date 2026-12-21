/** Implementation details of resolved-source normalization. @module */

import type { Binding, BindingId, BindingScope, Block, FunctionTarget, LoopTarget, Operator, Statement, Value } from '../types.ts'
import type { SourceBlock, SourceValue } from './source.ts'
import type { PersistentMap } from '../../../types/map/types.ts'
import type { Tree } from '../../../types/btree/types/types.ts'
import type { List } from '../../../types/list/types.ts'
import type { Task } from '../task/types.ts'
import type { Environment, _ById, _Stack } from './types.ts'

export type { Environment, _ById, _Stack }

/**
 * A map from binding identities that is built once and only read: its
 * entries sorted by identity, each once, found by halving.
 */
export type _Sorted<T> = readonly (readonly [BindingId, T])[]

export type Context = {
    readonly bindings: readonly Binding[]
    /** Each of `bindings` by its identity. */
    readonly facts: _Sorted<Binding>
    /** Each binding's place among all the module's, in declaration order. */
    readonly order: _Sorted<number>
    /** Each source function's facts by its target. */
    readonly scopes: PersistentMap<FunctionTarget, BindingScope>
    readonly groups: readonly (readonly BindingId[])[]
    readonly loop: {
        readonly target: LoopTarget
        readonly sources: readonly BindingId[]
        /** Generated iteration inputs precede source state on an owning continue. */
    } | null
    readonly breakRegion: Context['loop']
    readonly writes: PersistentMap<SourceValue | SourceBlock, readonly BindingId[]>
}
export type Established = {
    readonly environment: Environment
    readonly statements: readonly Statement[]
    /** The first number no binding made so far has: what is made next is numbered from it. */
    readonly next: number
}
export type Normalized = {
    readonly block: Block
    readonly environment: Environment
    readonly normal: boolean
    readonly hasLoopExit: boolean
    readonly hasFunctionExit: boolean
    /** The first number no binding made so far has. */
    readonly next: number
}
/** {@link Established} while its statements are still being appended to. */
export type _Established = {
    readonly environment: Environment
    readonly statements: List<Statement>
    readonly next: number
}
/** An expression may establish new immutable versions before yielding its value. */
export type _Evaluated = Established & {
    readonly value: Value
    readonly normal: boolean
}
/** Explicit recursion through source blocks and the stateful expression worklist. */
export type _NormalizeBlock = (source: SourceBlock, environment: Environment, context: Context, next: number, retained?: readonly BindingId[]) => Normalized
export type _StateTask = (source: SourceValue, environment: Environment, context: Context, next: number) => Task<_Evaluated>
/** A shared operand skeleton contains recipes for resolved source operands. */
export type _Recipes = PersistentMap<BindingId, SourceValue>
export type _EvaluatedValues = Established & {
    readonly values: readonly Value[]
    readonly normal: boolean
}
export type Work =
    | { readonly kind: 'expand'; readonly value: SourceValue; readonly rest: Work }
    | { readonly kind: 'operator'; readonly value: Operator<SourceValue>; readonly operands: readonly SourceValue[]; readonly rest: Work }
    | null
export type Results = { readonly value: Value; readonly rest: Results } | null
