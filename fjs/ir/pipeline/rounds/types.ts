/**
 * The types of the [budget rounds](./module.f.js).
 *
 * @module
 */

import type { PersistentMap } from '../../../types/map/types.ts'
import type { Fn } from '../../types.ts'

/** A round of the lowering: what the rounds before it leave to it. */
export type Round = {
    /** The inline limit of each function that is not at the first one. */
    readonly limits: PersistentMap<string, number>
    /** The functions that the rounds before made. */
    readonly made: PersistentMap<string, Fn>
    /** The functions to lower again. */
    readonly again: PersistentMap<string, true>
}

/** A function that an emitter made, by the name that the lowering made it under, and its size. */
export type Sized = readonly [name: string, size: number]

/**
 * What follows a round, by the sizes of what an emitter made of it: it is
 * `done` where none passes the budget; it is `stuck` at a function that
 * does and has nothing more to outline; otherwise the functions `over` the
 * budget are lowered `again`, each with half its limit, in the `next`
 * round.
 */
export type Verdict =
    | readonly ['done']
    | readonly ['stuck', name: string]
    | readonly ['again', over: readonly Sized[], next: Round]
