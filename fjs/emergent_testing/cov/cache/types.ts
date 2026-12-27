/** Local Git-backed coverage success storage. @module */

import type { NodeOp } from '../../../effects/node/types.ts'
import type { Effect, IoChannel } from '../../../effects/types.ts'
import type { Unknown } from '../../../media/json/types.ts'

/** The text of one cache entry, with its path in the branch and its length in UTF-8 bytes. */
export type Payload = {
    readonly path: string
    readonly payload: string
    readonly byteLength: number
}

/** One canonical manifest, hashed once while preparing the coverage plan. */
export type Entry = {
    readonly manifest: Unknown
    readonly key: string
    readonly file: Payload
}

/** The branch's commit, if it has one, and the paths of the valid entries found there. */
export type Found = {
    readonly tip: string | null
    readonly paths: readonly string[]
}

/** One writer of the repository `dir`: its commit message, its raw Git ident, and its lookup, which runs again when another writer moves the branch. */
export type Store = {
    readonly dir: string
    readonly message: string
    readonly ident: Effect<NodeOp, string, IoChannel>
    readonly present: Effect<NodeOp, Found, IoChannel>
}

/** Batched reads and successful additions to a repository's build-cache branch. */
export type Cache = {
    readonly root: string
    readonly prepare: (manifest: Unknown) => Effect<NodeOp, Entry, IoChannel>
    readonly lookup: (entries: readonly Entry[]) => Effect<NodeOp, readonly boolean[], IoChannel>
    readonly saveMany: (entries: readonly Entry[]) => Effect<NodeOp, void, IoChannel>
}
