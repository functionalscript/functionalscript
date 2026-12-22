import type { PersistentMap } from '../../types/map/types.ts'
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

/** The names taken from a row, the last taken first. */
export type Gone = readonly [name: string, before: Gone] | null

/**
 * A set of names in the order in which they came: a plain list `few` while
 * the names are few, and otherwise the map `places` of each name to its
 * number in that order, where `few` is `null` and `next` is the number of
 * the next name. `gone` are the names taken from the row and from the rows
 * that it was made from.
 */
export type Row = {
    readonly few: readonly string[] | null
    readonly places: PersistentMap<string, number>
    readonly size: number
    readonly next: number
    readonly gone: Gone
}
