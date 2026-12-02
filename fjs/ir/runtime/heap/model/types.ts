/**
 * What the model of the IR heap's bump arena ([module.f.js](./module.f.js))
 * keeps, in release and in debug, which its proof and the arena's host
 * proof read too. H4a adds call depth, the pending-recount mark, and a
 * bit-level root table (free-list head and live count).
 *
 * @module
 */

import type { OrderedMap } from '../../../../types/ordered_map/types.ts'

/**
 * A root-table slot: the parked box bits and the generation in the handle.
 * A live slot stamps `admit` (NaNVM-style birth id); a free slot keeps
 * `box` 0 and `nextFree` as the free-list link.
 */
export type RootSlot = {
    readonly box: bigint
    readonly gen: number
    readonly admit?: number
    readonly nextFree?: number
}

/**
 * What the arena keeps: the memory's size in pages and the most that the
 * host lets it grow to, where its state words are, the pointer, the end of
 * the region that the pointer is in, call depth, whether a recount is
 * pending, the admit counter and enter mark stack, and the root table's
 * free-list head and live count.
 */
export type Arena = {
    readonly pages: number
    readonly most: number
    readonly state: number
    readonly top: number
    readonly end: number
    readonly depth: number
    readonly pending: boolean
    readonly admits: number
    readonly marks: readonly number[]
    /**
     * Throw-time admit snapshot from `noteThrow`, or `null` until then —
     * `recover` then uses the current admit counter (misuse trap path).
     */
    readonly throwAt: number | null
    readonly rootsFree: number
    readonly rootsLive: number
    readonly roots: OrderedMap<RootSlot>
}

/**
 * A block of the debug arena: the size that `alloc` was asked for, its
 * type, its count, and whether a `free` took it.
 */
export type Block = {
    readonly n: number
    readonly t: number
    readonly count: number
    readonly freed: boolean
}

/**
 * What the debug arena keeps: the arena, how many blocks have a count above
 * 0, and each block by its address, in decimal.
 */
export type Counted = {
    readonly arena: Arena
    readonly live: number
    readonly blocks: OrderedMap<Block>
}
