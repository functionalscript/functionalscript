/**
 * The types of the [typing](./module.f.js) that a check leaves.
 *
 * @module
 */

import type { FunctionOf, Module, Term, Type, Typed } from '../../types.ts'
import type { Fact } from '../../facts/types.ts'

/** What a caller of one of the module's functions sees of it, and the marks that the rules of its own body read. */
export type Seen = Pick<FunctionOf<unknown>, 'params' | 'result'> & {
    readonly [K in 'inline' | 'counts' | 'slot' | 'root' | 'lends' | 'extractsCodeUnits']: FunctionOf<unknown>[K] | undefined
}

/** A term that the checker typed: as it was, typed, and what its terms do. */
export type TypedPart<T> = readonly [term: Term, typed: T, facts: readonly Fact[]]

/**
 * What a check of a module's plain stage leaves for the next check: each
 * body and each constant's value that it typed, and everything of the module
 * around them that a type may have come from. It is about the module that was
 * checked, so it stays true whatever the passes after the check do.
 */
export type Typing = {
    readonly imports: Module['imports']
    readonly defines: Module['defines']
    /** Every function of the module, with no body. */
    readonly signatures: readonly (readonly [name: string, Seen])[]
    /** The type of every constant of the module. */
    readonly types: readonly (readonly [name: string, Type])[]
    readonly functions: readonly (readonly [name: string, TypedPart<FunctionOf<Typed>>])[]
    readonly constants: readonly (readonly [name: string, TypedPart<Typed>])[]
}

/** What a module's check takes from a typing: for each function and each constant, in the module's order, what stands, or `null` where the checker types it. */
export type Standing = {
    readonly functions: readonly (TypedPart<FunctionOf<Typed>> | null)[]
    readonly constants: readonly (TypedPart<Typed> | null)[]
}

/** A module, with what a check before it left. */
export type Known = {
    readonly module: Module
    readonly typing: Typing | null
}
