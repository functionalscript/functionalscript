/**
 * Type-level API of the normalized `for…of` loop.
 *
 * @module
 */

import type { BindingId, Block, LoopTarget, Value } from '../../types.ts'

/**
 * A loop over the items of one array, read out of the statements source
 * normalization makes of `for (const item of source)`. A round reads its
 * item, and neither the array nor the place in it otherwise; it ends with
 * every variable's next value, at its end or at each `continue` of its
 * own, and nothing else leaves it.
 */
export type ForOfLoop = {
    readonly target: LoopTarget
    /** What the loop was given: the array itself, or what is copied into one. */
    readonly source: Value
    /** The round's own name for its item; none where it reads the item in place. */
    readonly item: BindingId | null
    /** The read of the item, as the round spells it. */
    readonly access: Value
    /** The variables a round reads, their values at entry and after the last round. */
    readonly variables: readonly BindingId[]
    readonly initial: readonly Value[]
    readonly results: readonly BindingId[]
    /**
     * One round. With one end, its own, its exit yields the variables'
     * next values, in order; otherwise each of its ends is a `continue`
     * of `target` with those values.
     */
    readonly body: Block
}
