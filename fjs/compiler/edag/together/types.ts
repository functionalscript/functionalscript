/**
 * The types of [linking at the same time](./module.f.js).
 *
 * @module
 */

import type { Vec } from '../../../types/bit_vec/types.ts'
import type { OrderedMap } from '../../../types/ordered_map/types.ts'
import type { StringSet } from '../../../types/string_set/types.ts'
import type { List } from '../../../types/list/types.ts'
import type { ResolvedModule } from '../../parser/types.ts'
import type { _ImportSource, _Source } from '../../source/types.ts'
import type { _Resolved } from '../types.ts'

/** A module's file as it was read, and how much of it there is. */
export type _File = {
    readonly source: _Source
    readonly chunks: readonly Vec[]
    readonly size: number
}

/** A parsed module, each of its imports located. */
export type _Parsed = {
    readonly source: _Source
    readonly size: number
    readonly module: ResolvedModule
    readonly imports: readonly _ImportSource[]
}

/** What the files met so far gave: the identities of all of them, the modules, and the JSON documents, complete. */
export type _Met = {
    readonly seen: StringSet
    readonly modules: List<_Parsed>
    readonly complete: OrderedMap<_Resolved>
}

/** The modules that wait for their imports: how many each waits for, and those that wait for each identity. */
export type _Waiting = {
    readonly left: OrderedMap<number>
    readonly users: OrderedMap<List<_Parsed>>
}

/** What a wave has read of the files that it met first. */
export type _Reading = {
    readonly met: _Met
    readonly files: List<_File>
}

/** A wave's modules, their imports located, and those imports. */
export type _Located = {
    readonly modules: List<_Parsed>
    readonly next: List<_ImportSource>
}
