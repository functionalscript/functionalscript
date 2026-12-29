/**
 * The types of [reading at the same time](./module.f.js).
 *
 * @module
 */

import type { Vec } from '../../../types/bit_vec/types.ts'
import type { StringSet } from '../../../types/string_set/types.ts'
import type { List } from '../../../types/list/types.ts'
import type { AstImport } from '../../ast/types.ts'
import type { _ImportSource, _Source } from '../types.ts'

/** What a reader makes of a module's text: its imports, and what else the caller needs of it. */
export type _Importing = { readonly imports: readonly AstImport[] }

/** A module's file as it was read, and how much of it there is. */
export type _File = {
    readonly source: _Source
    readonly chunks: readonly Vec[]
    readonly size: number
}

/** A module as `M`, each of its imports located. */
export type _Parsed<M> = {
    readonly source: _Source
    readonly size: number
    readonly module: M
    readonly imports: readonly _ImportSource[]
}

/** What the files met so far gave: the identities of all of them, the modules, and the JSON documents, not read. */
export type _Met<M> = {
    readonly seen: StringSet
    readonly modules: List<_Parsed<M>>
    readonly documents: List<_Source>
}

/** What a wave has read of the files that it met first. */
export type _Reading<M> = {
    readonly met: _Met<M>
    readonly files: List<_File>
}

/** A wave's modules, their imports located, and those imports. */
export type _Located<M> = {
    readonly modules: List<_Parsed<M>>
    readonly next: List<_ImportSource>
}
