/** What the loop-helper pass reads of a helper. @module */

import type { Capture, Definition, Loop } from '../../types.ts'

/** A loop helper's required definition, what it captures and its loop. */
export type _Helper = {
    readonly definition: Definition
    readonly captures: readonly Capture[]
    readonly loop: Loop
}
