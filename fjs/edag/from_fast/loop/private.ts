/** Implementation details of the loop helpers. @module */

import type { Exit } from '../../../js/ast/types.ts'

/** A loop's own transfer: a break or a continue. */
export type _Transfer = Extract<Exit, readonly ['break' | 'continue', ...unknown[]]>
