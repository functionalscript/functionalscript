/**
 * Types for a map of names that a walk binds one inside another.
 *
 * @module
 */

import type { OrderedMap } from '../ordered_map/types.ts'

/** The last name bound, with its value, and the names bound before it. */
export type Recent<T> = {
    readonly key: string
    readonly value: T
    /** The names bound before this one that are in no `rest` yet, the last first. */
    readonly older: RecentMap<T>
    /** How many names there are down to the last `older`, this one too. */
    readonly count: number
    /** The names bound before those. */
    readonly rest: OrderedMap<T>
}

/** A map of names, the last ones bound found first. */
export type RecentMap<T> = Recent<T> | null
