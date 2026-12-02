/**
 * Bookkeeping of the walk from a host value to EDAG.
 *
 * @module
 */

import type { RefMap } from '../../types/ref_map/types.ts'

/**
 * The EDAG already written for each host reference: values first, groups
 * second. They are kept apart because a group is no value, and one host
 * array may be reached as both.
 */
export type _Seen = readonly [RefMap, RefMap]

/** An answer threaded with what is already written. */
export type _Walked<T> = readonly [_Seen, T]
