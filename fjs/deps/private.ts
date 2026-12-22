/** State collected by the syntax dependency command. @module */

import type { PersistentMap } from '../types/map/types.ts'
import type { PersistentSet } from '../types/set/types.ts'

export type _Checked = {
    readonly checked: number
    readonly refused: number
    /** Modules visited, in visit order. */
    readonly seen: PersistentSet<string>
    /** Each module's dependencies, in the order modules were first recorded. */
    readonly graph: PersistentMap<string, readonly string[]>
}
