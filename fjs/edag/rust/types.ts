/** Import-use metadata of the FAST-to-Rust serializer, re-exported for graph adapters. @module */

export type { Printed, Scope, Use, Uses } from '../../rust/serializer/types.ts'

/**
 * What a graph asks of the runtime value, by the key it is asked under: the
 * ids of the static functions it reads, the names it calls as members or
 * asks the presence of, and the operators whose bodies the runtime holds.
 * Each is listed once, in the order the graph first reaches it.
 */
export type RuntimeUses = {
    readonly statics: readonly string[]
    readonly members: readonly string[]
    readonly operators: readonly ('in' | 'Boolean' | 'structEq' | 'tryFold')[]
}
