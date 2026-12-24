/**
 * Private types for [the arrays that are only taken apart](./module.f.js).
 *
 * @module
 */

import type { BindingId, Block, Value } from '../../../js/ast/types.ts'
import type { PersistentMap } from '../../../types/map/types.ts'

/**
 * How a function reads a binding that one of its definitions makes: how
 * often, how many of the reads are items at written indices, the highest
 * such index, and the value that the definition gives it.
 */
export type _Use = {
    readonly reads: number
    readonly parts: number
    readonly high: number
    readonly made: Value
}

export type _Uses = PersistentMap<BindingId, _Use>

/** Nodes still to walk, the next first. */
export type _Work = {
    readonly first: Value | Block
    readonly tail: _Work
} | null

/**
 * The readings that definitions of the pass only name, and the items of
 * the arrays that are only taken apart, each by its binding.
 */
export type _Known = readonly [
    same: PersistentMap<BindingId, Value>,
    parts: PersistentMap<BindingId, readonly Value[]>,
]
