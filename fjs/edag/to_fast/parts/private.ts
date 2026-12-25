/** What one region of a graph is, to the conversion that places its values. @module */

import type { ById, Ids } from '../../../js/ast/by_id/types.ts'
import type { Operand } from '../../analysis/types.ts'

/** The operands of a node, by its index. */
export type _Children = (index: number) => readonly Operand[]

/** The places of a region: how many each of its nodes has, a read left out. */
export type _Places = {
    readonly counts: ById<number>
    /** How many of the nodes have more than one. */
    readonly repeats: number
}

/**
 * The places of a lazy operand's region, found with those of the region around
 * it: the one lazy operand that region did not walk. They have the operand's
 * own place already.
 */
export type _Heavy = {
    readonly root: number
    readonly places: _Places
}

/**
 * A lazy operand nothing else of the region reaches. Its nodes are its own but
 * for the ones it reaches of the region's.
 */
export type _Arm = {
    readonly root: number
    /** Its own nodes, where they were walked: `null` of the heavy one. */
    readonly nodes: readonly number[] | null
    /** The region's nodes its own nodes name. */
    readonly reaches: readonly number[]
    /** Whether a node of its own has more than one place. */
    readonly repeats: boolean
}

export type _Parts = {
    /** The nodes the region evaluates whatever is selected. */
    readonly eager: Ids
    /** Those and the ones of more than one arm. */
    readonly known: Ids
    /** The known nodes of more than one place, but for reads. */
    readonly repeated: readonly number[]
    readonly arms: readonly _Arm[]
    /** The conversions of computed keys, each before the root of an arm. */
    readonly ways: Ids
    /** The operands of a known node, or the known nodes an arm's root reaches. */
    readonly own: _Children
}

/** An arm while the arms are walked in turn. */
export type _Walking = {
    readonly root: number
    readonly pending: _Pending
    readonly nodes: _Pending
}

export type _Pending = { readonly top: number, readonly rest: _Pending } | null

/** The places of a node met so far, and the one arm they are in, or `null` for more. */
export type _Met = { readonly count: number, readonly arm: number | null }
