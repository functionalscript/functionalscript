/** Named Rust values supplied to a generated module at initialization. @module */

import type { Exp } from '../../edag/types.ts'

/** One source node, its Rust local variable, and the expression that initializes it. */
export type SuppliedValue = readonly [node: Exp, name: string, initializer: string]
