/** Types of the maps from binding identities. @module */

import type { Tree } from '../../../types/btree/types/types.ts'
import type { BindingId } from '../types.ts'

/** A map from binding identities, ordered by them: one tree, numbers compared. */
export type ById<T> = Tree<readonly [BindingId, T]>

/** A set of binding identities, ordered by them. */
export type Ids = ById<true>
