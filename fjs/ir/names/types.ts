import type { Tree } from '../../types/btree/types/types.ts'
import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { StringSet } from '../../types/string_set/types.ts'

/**
 * A set of names, with how many it holds: a plain list `few` while the
 * names are few, and the tree `set` otherwise, where `few` is `null`.
 */
export type Names = {
    readonly few: readonly string[] | null
    readonly set: StringSet
    readonly size: number
}

/** The names put in a row or taken from it, the last one first. */
export type Log = readonly [name: string, before: Log] | null

/** A name of a row past a few, with the place that it came at. */
export type Slot = readonly [place: number, name: string]

/**
 * A set of names in the order in which they came. While the names are few,
 * `few` lists them and `seqs` the place that each came at. Otherwise `few`
 * is `null`, `places` gives the place of each name and `order` the names
 * by their places. `next` is the place of the next name, and `log` the
 * names put in the row or taken from it, and from the rows that it was
 * made from.
 */
export type Row = {
    readonly few: readonly string[] | null
    readonly seqs: readonly number[]
    readonly places: OrderedMap<number>
    readonly order: Tree<Slot>
    readonly size: number
    readonly next: number
    readonly log: Log
    /** How many names `log` holds. */
    readonly steps: number
}

/**
 * How many times each of some names is counted, with how many names it
 * holds: the names `few` and their numbers `nums` while the names are few,
 * and the map `table` otherwise, where `few` is `null`. A name that is
 * counted no time is not there.
 */
export type Counts = {
    readonly few: readonly string[] | null
    readonly nums: readonly number[]
    readonly table: OrderedMap<number>
    readonly size: number
}
