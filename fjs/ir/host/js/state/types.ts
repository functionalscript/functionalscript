/**
 * The state of the counting host's rules: its cells and their counts, the
 * counts it kept and those `own` answered or `take` took over, its open builders and the value that a throw holds.
 *
 * @module
 */

import type { PersistentMap } from '../../../../types/map/types.ts'

/** A host value and how many owners its handle has. */
export type Cell = {
    readonly value: unknown
    readonly count: number
}

/** A builder of an array or an object: the items it takes, and those it has (for an object, each a key and a value). */
export type Builder = {
    readonly kind: 'array' | 'object'
    readonly length: number
    readonly items: readonly unknown[]
}

/** The value that a throw keeps, until a host takes it. */
export type Held = readonly [value: unknown]

/** Everything the counting host's rules read and change. */
export type State = {
    readonly cells: PersistentMap<bigint, Cell>
    readonly kept: PersistentMap<bigint, number>
    /** How many counts of each cell the contract host's `own` answered or `take` took over and the host has not dropped: each is kept. */
    readonly owned: PersistentMap<bigint, number>
    /** How many pinned values reach each reference to a host value, by its holder and slot. */
    readonly pins: PersistentMap<string, number>
    readonly builders: PersistentMap<number, Builder>
    readonly held: Held | null
    readonly next: bigint
    readonly nextBuilder: number
}
