/**
 * Types private to the generator of the `build` command's data.
 *
 * @module
 */

import type { PersistentMap } from '../../../types/map/types.ts'

/** The texts of files, by their paths. */
export type _Texts = PersistentMap<string, string>
