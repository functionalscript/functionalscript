/** Member resolution retained between the property read and call guard. @module */

import type { Value } from '../types.ts'

export type _ResolvedMember = {
    readonly name: string
    readonly value: Value
    readonly builtin: boolean
}

/** A proof's context: its bindings as evaluated EDAG fixtures, its runtime as one or as a host value. */
export type _ProofContext = {
    readonly frame: import('../../value/types.ts').Values
    readonly args: import('../../value/types.ts').Values
    readonly fixed?: import('../../value/types.ts').Values
    readonly rest?: import('../../value/types.ts').Array
    readonly runtime?: import('../../value/types.ts').Runtime | import('../types.ts').Object | undefined
}
