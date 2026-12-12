/**
 * Type-level API of the memo executor over host values: what a program is run with.
 *
 * @module
 */

import type { Object, Values } from '../types.ts'

/** Resolved module arguments; function frames belong to the functions. */
export type Invocation = {
    readonly args: Values
    /**
     * The runtime whose bodies answer the member functions the dispatcher
     * has no native implementation of (`../operations/types.ts`), handed on
     * to every function the module calls.
     */
    readonly runtime?: Object | undefined
}
