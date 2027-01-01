/**
 * What the passes of the [inline module](./module.f.js) carry through a body.
 *
 * @module
 */

import type { StringSet } from '../../types/string_set/types.ts'
import type { CheckedFn, Type, Typed } from '../types.ts'

/**
 * How a body's names read in a copy of it at a call: each with the call's
 * own prefix, but a parameter that the call passes in place. A function's own
 * body and a constant's term, whose names stay as they are, have none.
 */
export type _Names = {
    /** What a `get` of a local of the type reads. */
    readonly local: (name: string, type: Type) => Typed
    /** The name that a local or a label takes where it is bound. */
    readonly rename: (name: string) => string
    /** The labels in scope that name loops, whose parameters a `br` to them names too. */
    readonly loops: readonly string[]
}

/** A function whose body a pass writes in place of a call of it, or `null` for one whose calls it keeps. */
export type _Inlined = (name: string) => CheckedFn | null

/** How a copy takes its arguments, in which the two passes differ. */
export type _Copying = {
    /** The parameters of a function that the copy reads in place, each with its argument: the copy binds the others. */
    readonly inPlace: (f: CheckedFn, args: readonly Typed[]) => readonly (readonly [name: string, arg: Typed])[]
    /** Whether an argument narrower than its parameter is bound at the parameter's type. */
    readonly widens: boolean
    /** Whether the copy is a `block` of the function's result, which a `br return` leaves. */
    readonly wraps: (f: CheckedFn) => boolean
}

/** What a function's body is written with. */
export type _Pass = {
    readonly inlined: _Inlined
    readonly copying: _Copying
    /** The prefixes, `#i<k>.`, of the names of locals and labels that the function or the constant binds already. */
    readonly taken: StringSet
}

/** A typed term that a pass wrote, and the number of the next prefix. */
export type _Written = readonly [Typed, number]

/**
 * The writer of a typed term, which `copy` takes as an argument, since a
 * module's constants are defined in their order.
 */
export type _Write = (pass: _Pass, names: _Names | null, t: Typed, n: number) => _Written
