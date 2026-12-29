/**
 * The types of [linking at the same time](./module.f.js).
 *
 * @module
 */

import type { OrderedMap } from '../../../types/ordered_map/types.ts'
import type { List } from '../../../types/list/types.ts'
import type { ResolvedModule } from '../../parser/types.ts'
import type { _Parsed as _Read } from '../../source/together/types.ts'

/** A parsed module, each of its imports located. */
export type _Parsed = _Read<ResolvedModule>

/** The modules that wait for their imports: how many each waits for, and those that wait for each identity. */
export type _Waiting = {
    readonly left: OrderedMap<number>
    readonly users: OrderedMap<List<_Parsed>>
}
