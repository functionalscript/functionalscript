/** The types of ordered graph demands. @module */

import type { Exp } from '../types.ts'
import type { RefMap } from '../../types/ref_map/types.ts'

/** A null step stops before unowned work; a tuple visits one graph value. */
export type _Step = readonly [Exp] | null
export type _Work<T = _Step> = { readonly first: T; readonly tail: _Work<T> | null }
/** Where a walk was when it met a node: the nodes met before, and what was left after. */
export type _Before = { readonly met: RefMap; readonly pending: _Work | null }

/** How far a walk of what an expression demands has gone: the nodes met, each with where the walk was then, and what is left. */
export type DemandWalk = _Before & { readonly available: RefMap }
