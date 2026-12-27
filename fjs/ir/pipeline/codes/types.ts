/**
 * The types of the [table of codes of a module](./module.f.js).
 *
 * @module
 */

import type { OrderedMap } from '../../../types/ordered_map/types.ts'

/** The functions of a module whose code a term takes as a value, and what a table of them needs. */
export type Codes = {
    /** The names of those functions, in the order of the module's functions: the table's entries. */
    readonly names: readonly string[]
    /** The slot of each in the table, by its name. */
    readonly slots: OrderedMap<number>
    /** The place of each function of the module among its functions, by its name. */
    readonly places: OrderedMap<number>
    /** Whether a term calls a code value, which needs a table even where no `code` term fills one. */
    readonly callsRefs: boolean
}
