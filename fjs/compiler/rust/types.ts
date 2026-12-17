/** Rust module items and values supplied during initialization. @module */

import type { Exp } from '../../edag/types.ts'
import type { Scope } from '../../edag/rust/types.ts'

/** One source node, its Rust local variable, and the expression that initializes it. */
export type SuppliedValue = readonly [node: Exp, name: string, initializer: string]

/** A generated Rust function: its lines and the names they spell. */
export type FunctionItem = Pick<Scope, 'lines' | 'uses'>

/**
 * A runtime printed for one module, to go into the module's function ahead
 * of the module's own scope: its scope and the values supplied to it.
 */
export type Bundle = {
    readonly directUses?: Scope['uses'] | undefined
    readonly links?: readonly import('../../rust/serializer/types.ts').StaticLink[] | undefined
    readonly scope: Scope
    readonly supplied: readonly SuppliedValue[]
}
