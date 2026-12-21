import type { PersistentMap } from '../../types/map/types.ts'

/** A reference from one function of an interval to another. */
export type _Edge = { readonly from: number; readonly to: number }

/** A stack of members, newest first. */
export type _Members = { readonly first: number; readonly tail: _Members } | null

/** Each member's links, newest first. */
export type _Adjacency = PersistentMap<number, _Members>
