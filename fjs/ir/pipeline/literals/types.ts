/**
 * The types of the [string literals of a module](./module.f.js).
 *
 * @module
 */

import type { OrderedMap } from '../../../types/ordered_map/types.ts'
import type { Sealed } from '../../types.ts'

/** The function of an interface that makes a literal: the interface's ABI, its module and the function's member. */
export type MakerOf = {
    readonly abi: string
    readonly module: string
    readonly member: string
}

/** A string literal of a module, once for its type and its spelling. */
export type Literal = {
    /** Its type, as the first that stands in the module wrote it. */
    readonly type: Sealed
    readonly spelling: string
    /** How many UTF-16 units it has. */
    readonly units: number
    /** The function that its type names for its literals. */
    readonly maker: MakerOf
    /**
     * Its bits where its type's encoding gives them: the whole value where
     * it is short, and the tag that is ORed with its address where it is
     * a block. `null` where the maker makes it at start-up.
     */
    readonly bits: bigint | null
    /** Whether it is a block of the segment: its length in four bytes, then its units, eight-aligned. */
    readonly block: boolean
    /** Where its bytes start in the segment. A short literal has no bytes. */
    readonly offset: number
}

/** The string literals of a module and the data segment that holds them. */
export type Literals = {
    /** Each literal, in the order that they first stand, functions first. */
    readonly list: readonly Literal[]
    /** The place in `list` of each, by its key. */
    readonly places: OrderedMap<number>
    /** The bytes of the segment. */
    readonly bytes: readonly number[]
}
