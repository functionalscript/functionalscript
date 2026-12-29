/** State collected by the syntax dependency command. @module */

import type { _Source } from '../compiler/source/types.ts'
import type { OrderedMap } from '../types/ordered_map/types.ts'
import type { PersistentMap } from '../types/map/types.ts'
import type { PersistentSet } from '../types/set/types.ts'

/** The dependencies of modules by the identity of each. */
export type _Found = OrderedMap<readonly _Source[]>

export type _Checked = {
    readonly checked: number
    readonly refused: number
    /** Modules visited, in visit order. */
    readonly seen: PersistentSet<string>
    /** Each module's dependencies, in the order modules were first recorded. */
    readonly graph: PersistentMap<string, readonly string[]>
}
