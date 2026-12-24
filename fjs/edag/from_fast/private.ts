/** Implementation details of normalized FAST graph construction. @module */

import type { BindingId, Block, Function as FastFunction, FunctionTarget, Loop, Value } from '../../js/ast/types.ts'
import type { Stack } from '../../common/monoid/types.ts'
import type { PersistentMap } from '../../types/map/types.ts'
import type { ById, Ids } from '../../js/ast/by_id/types.ts'
import type { RefMap } from '../../types/ref_map/types.ts'
import type { List } from '../../types/list/types.ts'
import type { Exp } from '../types.ts'
import type { Environment, Lowered, Transfer } from './types.ts'
import type { Task } from '../../js/ast/task/types.ts'

export type Binding = Environment[number]

export type Link<T> = { readonly first: T; readonly tail: Link<T> | null }

/** New lexical chunks override enclosing bindings; entries retain transfer order. */
export type Scope = {
    readonly index: Stack<PersistentMap<BindingId, Binding>>
    readonly entries: List<Binding>
    readonly lazy: List<BindingId>
}

export type ExitOwner =
    | { readonly kind: 'default' }
    | { readonly kind: 'scalar'; readonly self: Exp }
    | { readonly kind: 'custom'; readonly transfer: Transfer }

export type Node = readonly ['value', Value] | readonly ['block', Block]

export type Summary = {
    readonly references: readonly BindingId[]
    readonly required: Ids
    readonly reached: Ids
    readonly entry: Ids
    readonly returns: boolean
    readonly normal: boolean
    /** Reads established before the value can fail or diverge. */
    readonly prefix: readonly BindingId[]
    /** Reads before divergence or an explicit thrown value; implicit failures may precede them. */
    readonly demand: readonly BindingId[]
    readonly fails: boolean
    /** A distinct explicit failure also prevents interchangeable-failure ordering. */
    readonly diverges: boolean
}

/**
 * The bindings of the required computations that no later work has forced or
 * read. A failing computation has one binding. One diverging computation
 * waits at most, and several normal loop results may name it.
 */
export type _Pending = { readonly failing: Ids; readonly diverging: Ids }

/** A step of a demand walk: meet an id, run an opaque id's work, or end an id's reads. */
export type _Demand = readonly ['enter' | 'work' | 'leave', BindingId]

/** An anchor and the graph nodes established before it. */
export type _Anchor = { readonly exp: Exp; readonly before: RefMap }

/** Definition dependencies before failure, and before divergence or an explicit throw. */
export type OrderScope = {
    readonly reads: ById<readonly BindingId[]>
    readonly opaque: Ids
    /** The ids walked over `reads` so far, and whether each leads to opaque work. */
    readonly readsWalked: ById<boolean>
    readonly demands: ById<readonly BindingId[]>
    readonly deferred: Ids
    /** The ids walked over `demands` so far, and whether each leads to deferred work. */
    readonly demandsWalked: ById<boolean>
}

export type Summaries = PersistentMap<Node[1], Summary>
export type Visit = readonly ['enter', Node] | readonly ['finish', Node, readonly Node[]]

export type Context = {
    readonly scope: Scope
    readonly transfer: ExitOwner
    readonly summaries: Summaries
    readonly functionTarget: FunctionTarget | null
    /** Eager descendants have already been planned by this region's owner. */
    readonly memoPrepared: boolean
    /** External graph substitutions need not already have been evaluated. */
    readonly external: readonly BindingId[]
}

/** A function with the invocation loop its self tail calls made of it, if any. */
export type _Owning = { readonly fn: FastFunction; readonly root: Loop | null }

export type _ValueTask = (value: Value, context: Context) => Task<Lowered>
export type _BlockTask = (block: Block, context: Context) => Task<Lowered>
export type _ControlTask = (block: Block, context: Context, expected: number | null) => Task<_Control>

/** Region control keeps normal joins separate from terminal evaluations. */
export type _Control = { readonly normal: boolean; readonly node: _ControlNode }
export type _ControlNode =
    | { readonly kind: 'normal'; readonly values: readonly Lowered[] }
    | { readonly kind: 'terminal'; readonly value: Lowered }
    | { readonly kind: 'if'; readonly test: Lowered; readonly then: _Control; readonly otherwise: _Control }
    | { readonly kind: 'prefix'; readonly anchors: readonly Exp[]; readonly next: _Control }
    | { readonly kind: 'join'; readonly body: _Control; readonly next: _Control; readonly results: boolean }
