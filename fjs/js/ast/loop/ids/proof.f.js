/**
 * A short list, a long list of numbers, and a non-number keep the scan
 * `includes` already did.
 *
 * @import { BindingId } from '../../types.ts'
 */

import { assert, assertEq } from '../../../../asserts/module.f.js'
import { generate } from '../../../../types/array/generate/module.f.js'
import { hasId, remember, smallList, treeOf } from './module.f.js'

const absent = /** @type {BindingId} */ (/** @type {unknown} */ (undefined))

export const proof = {
    shortList: () => {
        const ids = [0, 1, absent]
        assert(hasId(ids, 1, null))
        assert(!hasId(ids, 2, null))
        assert(hasId(ids, absent, null))
        assertEq(smallList, 32)
    },
    longNumbers: () => {
        const ids = generate(40, i => i)
        const tree = treeOf(ids)
        assert(hasId(ids, 0, tree))
        assert(hasId(ids, 39, tree))
        assert(!hasId(ids, 40, tree))
        assert(!hasId(ids, absent, tree))
        assertEq(remember(tree, absent), tree)
    },
}
