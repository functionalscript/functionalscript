/**
 * What the walk over the order of a module's constants carries.
 *
 * @module
 */

import type { Stack } from '../../../types/stack_walk/types.ts'
import type { StringSet } from '../../../types/string_set/types.ts'

/**
 * What a part of a term does, in the order of its terms from the bottom:
 * the module's constants that it reads, the module's functions that it
 * calls, those whose code value it takes, and whether it calls a code value
 * that is not a known `code(f)`.
 */
export type _Gathered = {
    readonly reads: Stack<string>
    readonly calls: Stack<string>
    readonly codes: Stack<string>
    readonly unresolved: boolean
}

/** What a whole term does: {@link _Gathered}, as arrays in the order of its terms. */
export type _Uses = {
    readonly reads: readonly string[]
    readonly calls: readonly string[]
    readonly codes: readonly string[]
    readonly unresolved: boolean
}

/** What the terms walked so far may read and run, itself or through the functions that they call, and whether one of them calls an unresolved code value. */
export type _Reached = {
    readonly constants: StringSet
    readonly functions: StringSet
    readonly unresolved: boolean
}
