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
}

export type Providers = {
    readonly any: Module
    readonly heap: Module
    readonly string: Module
}
