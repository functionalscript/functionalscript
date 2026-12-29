/** Worklist contracts for graph conversion; no target spelling lives here. @module */
import type { BindingId, Block, FunctionTarget } from '../../js/ast/types.ts'
import type { Operand } from '../analysis/types.ts'
import type { ById, Ids } from '../../js/ast/by_id/types.ts'
import type { RefMap } from '../../types/ref_map/types.ts'
import type { _Heavy } from './parts/types.ts'
import type { _FunctionBody } from './types.ts'

/** What a worklist ends with: the root block, or a function's body. */
export type _Made = Block | _FunctionBody
/** One conversion step returns another step or what the list was for. */
export type Work = () => Work | _Made
export type Done<T> = (value: T) => Work | _Made
export type Context = {
    readonly target: FunctionTarget
    readonly parameters: readonly BindingId[]
    /** The parameters a loop's entry takes, where the function is one: other bindings than the iteration's. */
    readonly entry: readonly BindingId[]
    readonly rest: BindingId
    /** The rest a loop's entry takes. */
    readonly entryRest: BindingId
    readonly self: BindingId
    readonly peers: readonly BindingId[]
    readonly captures: readonly BindingId[]
    readonly loop: BindingId
    readonly result: BindingId
    /** The first index of the bindings its roots before the last take. */
    readonly anchors: number
    /** Operand roots whose local owners stay after earlier operand work. */
    readonly regions: Ids
    /** Nodes an enclosing region binds deferred: a read of one is its evaluation. */
    readonly deferred: Ids
    /** What the bindings establish: their nodes and what those evaluate first. */
    readonly established: RefMap
    /** The arm the region around left unwalked, `null` for none; `undefined` where no node of that region repeats, and so none of this one. */
    readonly heavy: _Heavy | null | undefined
    readonly functions: ById<_FunctionBody>
}
/** What a region evaluates in turn: an owner's value, or a root before the last. */
export type _Ordered = { readonly binding: BindingId, readonly value: Operand, readonly own: number | null }
/** A declaration a region makes. */
export type _Plan = _Ordered & { readonly mode: 'lazy' | 'required' }
