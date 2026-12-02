/**
 * Bookkeeping of the walk from a host value to EDAG.
 *
 * @module
 */

import type { RefMap } from '../../types/ref_map/types.ts'

/** An answer threaded with the EDAG already written for each host reference. */
export type _Walked<T> = readonly [RefMap, T]
