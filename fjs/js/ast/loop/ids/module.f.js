/**
 * Membership of a binding list. A short list is scanned. Past
 * {@link smallList}, a number is answered from a tree. A non-number stays
 * on the scan: `cmp` answers equal for a non-number against every number.
 *
 * @module
 * @import { BindingId } from '../../types.ts'
 * @import { Tree } from '../../../../types/btree/types/types.ts'
 */

import { contains } from '../../../../types/btree/find/module.f.js'
import { set as btreeSet } from '../../../../types/btree/set/module.f.js'
import { cmp } from '../../../../types/function/compare/module.f.js'

/**
 * Up to this many bindings, a scan of the few there are is cheaper than a
 * tree; the work it does is bounded by this number squared.
 *
 * @type {number}
 */
export const smallList = 32

/** @type {(ids: readonly BindingId[], id: BindingId, tree: Tree<BindingId>) => boolean} */
export const hasId = (ids, id, tree) => tree === null || typeof id !== 'number'
    ? ids.includes(id)
    : contains(cmp(id))(tree)

/** @type {(tree: Tree<BindingId>, id: BindingId) => Tree<BindingId>} */
export const remember = (tree, id) => typeof id !== 'number' ? tree : btreeSet(cmp(id))(() => id)(tree)

/** @type {(ids: readonly BindingId[]) => Tree<BindingId>} */
export const treeOf = ids => {
    /** @type {Tree<BindingId>} */
    let tree = null
    for (const id of ids) { tree = remember(tree, id) }
    return tree
}
