import type { Claim } from '../../runtime/claims/types.ts'
import type { Module, Signature } from '../../types.ts'

export type Component = {
    readonly label: string
    readonly module: Module
}

export type Components = {
    readonly any: {
        readonly component: Component
        readonly requiresTypeOf: Signature | null
    }
    readonly heap: Component
    /** What the linked components claim of Any's word. */
    readonly claims: readonly Claim[]
    /** String's module, built from the record of strings that Any's module is built from. */
    readonly string: Module
}

/** What a composition is chosen by: each is a name of a closed choice, and no module or record of the caller's. */
export type Options = {
    readonly debug?: boolean
    readonly checkedKind?: boolean
    readonly paged?: boolean
    /** The paged heap for a host that works in copies of the process. */
    readonly copies?: boolean
    /** The representation of long strings: the stock one, or the narrow and wide blocks of `runtime/string/narrow`. */
    readonly strings?: 'stock' | 'narrow'
}

export type Providers = {
    readonly any: Module
    readonly heap: Module
    readonly string: Module
}
