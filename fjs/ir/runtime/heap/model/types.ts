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

/**
 * A page of the paged heap ([paged](./paged/module.f.js)), as its record
 * says: its class, `0x40` for a large run's first page and `0xFF` for the
 * first page of a run of pages that hold no block, the free slots of its free list, first first, the next slot that no
 * block has had, how many blocks it holds, and the pages of a large run.
 */
export type PagedPage = {
    readonly cls: number
    readonly free: readonly number[]
    readonly bump: number
    readonly used: number
    readonly run: number
}

/**
 * A block of the paged heap: its type, its count, whether a `free` took
 * it, its tag (0 but in the debug paged heap), and whether it retired at
 * its last tag.
 */
export type PagedBlock = {
    readonly t: number
    readonly count: number
    readonly freed: boolean
    readonly tag: number
    readonly retired?: boolean
}

/**
 * What the paged heap keeps: the memory's size in pages and the most that
 * the host lets it grow to, where its state is, the next page that no
 * class has had and the end of its region, the current and first regions,
 * the runs of pages that hold no block, in address order, each class's list of pages with a free block,
 * first first, each page's record by its address, each block by its
 * address, in decimal, and whether it is the debug paged heap, which tags.
 */
export type Paged = {
    readonly pages: number
    readonly most: number
    readonly state: number
    readonly bump: number
    readonly end: number
    readonly current: number
    readonly first: number
    readonly runs: readonly (readonly [start: number, pages: number])[]
    readonly lists: readonly (readonly number[])[]
    /** The freed blocks that each of the first classes keeps in its own list, the last freed first; none in the debug heap. */
    readonly cached: readonly (readonly number[])[]
    readonly records: OrderedMap<PagedPage>
    readonly blocks: OrderedMap<PagedBlock>
    readonly tagged: boolean
    /** The debug heap's freed large blocks' first pages, the last freed first. */
    readonly freedLarge: readonly number[]
}
