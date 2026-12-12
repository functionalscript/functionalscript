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
}

export type Providers = {
    readonly any: Module
    readonly heap: Module
    readonly string: Module
}
