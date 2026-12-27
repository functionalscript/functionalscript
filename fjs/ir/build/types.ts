/**
 * The types of the [`build` command](./module.f.js).
 *
 * @module
 */

import type { PersistentMap } from '../../types/map/types.ts'
import type { Result } from '../../types/result/types.ts'
import type { Profile, Ready } from '../pipeline/types.ts'
import type { Fn } from '../types.ts'

/** What the arguments of the command ask for. */
export type Options = {
    /** The module to build. */
    readonly input: string
    /** The directory of C or the WebAssembly file to write; a directory is made where it is not there. */
    readonly output: string
    /** What to write. */
    readonly target: 'c' | 'wasm'
    /** Whether the module exports `commands` and `main`, as the stable CLI does, of which `main` alone is the program's. */
    readonly cli: boolean
    /** Whether the build keeps the tests that the runtime makes of its own data, which the assume pass takes away. */
    readonly checked: boolean
    /** The nodes past which a helper of the module is called rather than inlined, before any round halves it. */
    readonly inlineLimit: number
    /** The characters of C, or bytes of WebAssembly, past which a function is lowered again with half its limit, or `null` for the target's own bound. */
    readonly budget: number | null
    /** How many translation units of C the functions go to, at most, or `null` where the arguments do not say. */
    readonly units: number | null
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

/** What a target made of a checked module, and the size of each function of it, by its name. */
export type _Emitted<T> = {
    readonly output: T
    readonly sizes: readonly (readonly [string, number])[]
}

/** A target: its title, the unit of its functions' sizes, the most that one may take before it is lowered again, its profiles, and what it makes of a module made ready for it. */
export type _Target<T> = {
    readonly title: string
    readonly unit: string
    readonly most: number
    /** The profile of a release build, and that of a build that keeps the runtime's tests. */
    readonly release: Profile
    readonly checked: Profile
    /** Whether the target's host works in copies of the process, and so takes the heap that serves one. */
    readonly copies: boolean
    readonly emitted: (ready: Ready) => Result<_Emitted<T>, string>
}
