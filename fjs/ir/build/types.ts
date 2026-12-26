/**
 * The types of the [`build` command](./module.f.js).
 *
 * @module
 */

import type { PersistentMap } from '../../types/map/types.ts'
import type { Fn } from '../types.ts'

/** What the arguments of the command ask for. */
export type Options = {
    /** The module to build. */
    readonly input: string
    /** The directory to write, which is made where it is not there. */
    readonly output: string
    /** Whether the module exports `commands` and `main`, as the stable CLI does, of which `main` alone is the program's. */
    readonly cli: boolean
    /** Whether the build keeps the tests that the runtime makes of its own data, which the assume pass takes away. */
    readonly checked: boolean
    /** The nodes past which a helper of the module is called rather than inlined, before any round halves it. */
    readonly inlineLimit: number
    /** The characters of C past which a function is lowered again with half its limit. */
    readonly budget: number
    /** How many translation units the functions go to, at most. */
    readonly units: number
}

/** A round of the lowering: what the rounds before it leave to it. */
export type _Round = {
    /** The inline limit of each function that is not at the first one. */
    readonly limits: PersistentMap<string, number>
    /** The functions that the rounds before made. */
    readonly made: PersistentMap<string, Fn>
    /** The functions to lower again. */
    readonly again: PersistentMap<string, true>
}

/** The C of a program: the name and the text of each file, and how many characters each function takes. */
export type _Emitted = {
    readonly files: readonly (readonly [string, string])[]
    readonly sizes: readonly (readonly [string, number])[]
}
