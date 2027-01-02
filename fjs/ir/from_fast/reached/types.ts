/**
 * Types of what a program's exports reach, by the numbers of the lowering's tasks.
 *
 * @module
 */

import type { IndexMap } from '../../../types/index_map/types.ts'

/** What a function or a constant uses and what it reads of the constants, each by its number. */
export type _Numbered = {
    readonly uses: readonly number[]
    readonly reads: readonly number[]
}

/**
 * What the rounds reached: the functions of the IR that they called and the
 * closures that they made, each list in the order of the module; whether
 * what was reached uses a number; and the constants that it reads, with
 * `more`, each by its place among the constants, in their order.
 */
export type _Reached = {
    readonly called: readonly number[]
    readonly made: readonly number[]
    readonly uses: (id: number) => boolean
    readonly kept: (more: readonly number[]) => readonly number[]
}

/** Where the tasks of the exports end, then those of the functions of the IR, then those of the closures. */
export type _Bounds = readonly [exported: number, direct: number, count: number]

/** Numbers that were met. */
export type _Met = IndexMap<true>

/** What a round reached, the functions that were called before the next one, and whether it reached more than the one before it. */
export type _Round = {
    readonly called: readonly number[]
    readonly made: readonly number[]
    readonly before: _Met
    readonly growing: boolean
}
