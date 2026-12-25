/** Worklist contracts for graph conversion; no target spelling lives here. @module */
import type { BindingId, Block, Function as FastFunction, FunctionTarget } from '../../js/ast/types.ts'
import type { Ids } from '../../js/ast/by_id/types.ts'
import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { RefMap } from '../../types/ref_map/types.ts'
import type { _Heavy } from './parts/private.ts'

/** One conversion step returns another step or the completed root block. */
export type Work = () => Work | Block
export type Done<T> = (value: T) => Work | Block
export type _FunctionBody = Pick<FastFunction, 'parameters' | 'rest' | 'self' | 'body'> & {
    /** Preserve the established function owner after generic tail elimination. */
    readonly named: boolean
}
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
    readonly functions: OrderedMap<_FunctionBody>
}
