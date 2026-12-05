/** Rust module items and values supplied during initialization. @module */

import type { Exp } from '../../edag/types.ts'
import type { Scope } from '../../edag/rust/types.ts'

/** One source node, its Rust local variable, and the expression that initializes it. */
export type SuppliedValue = readonly [node: Exp, name: string, initializer: string]

/** The lines of a generated Rust item and the names they spell. */
export type ItemText = Pick<Scope, 'lines' | 'uses'>

/** A generated Rust function and the VM bound required by its body. */
export type FunctionItem = { readonly scope: ItemText, readonly bound: string }

/**
 * A runtime printed for one module, to go into the module's function ahead
 * of the module's own scope: its scope, the VM bound it requires and the
 * values supplied to it.
 */
export type Bundle = {
    readonly scope: Scope
    readonly bound: string
    readonly supplied: readonly SuppliedValue[]
}
