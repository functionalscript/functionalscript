/**
 * What the [choice of the loops' borrows](./module.f.js) carries through a
 * function.
 *
 * @module
 */

import type { OrderedMap } from '../../../types/ordered_map/types.ts'
import type { Names } from '../../names/types.ts'
import type { Typed } from '../../types.ts'
import type { View } from '../../view/types.ts'

/** Where a term stands: the borrows in scope, each with the owned locals that it leans on, and the labels of the loops around it. */
export type _Scope = {
    readonly lent: OrderedMap<Names>
    readonly loops: Names
}

/** What a walk of the function has found: the parameters of loops that own their values, and those that borrow them. */
export type _Found = {
    readonly own: Names
    readonly lent: Names
}

/** A parameter of a loop that may borrow, and what its first value leans on. */
export type _Taken = readonly [string, Names]

/**
 * A term walked: what its loops say, added to what is found before it, and
 * the owned locals that its value leans on where it is a borrow; `null`
 * where the value is owned, holds nothing counted, or leans on more than
 * the choice tells.
 */
export type _Walk = (view: View, scope: _Scope, found: _Found, x: Typed) => readonly [_Found, Names | null]
