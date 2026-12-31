/**
 * Private types of `whole/module.f.js`.
 *
 * @module
 */

import type { StringSet } from '../../../types/string_set/types.ts'

/** The arrays and objects that a module's `Arrays` makes whole: the names of its rows, and the most items of one, the number of its rows `array_of_k`. */
export type _Sizes = {
    readonly rows: StringSet
    readonly most: number
}
