/**
 * The source bindings a parsed module holds, and the numbers two of them
 * share. A source binding is its number
 * ([binding identity](../../../js/ast/todo/binding-identity.md)), so a
 * module the parser answers has none shared: {@link sourceCollisions} is
 * empty on it.
 *
 * The walk reads no shape of the tree. It finds every object whose one
 * entry is `index`, which is what a binding is and nothing else a parsed
 * module holds: a loop's or a function's target has its `kind` beside the
 * index.
 *
 * @module
 * @import { BindingId } from '../../../js/ast/types.ts'
 * @import { List, NonEmpty } from '../../../types/list/types.ts'
 */

import { toArray } from '../../../types/list/alt/module.f.js'
import { empty } from '../../../types/ref_map/module.f.js'

/**
 * Every source binding reached from `root`, each object once.
 *
 * @type {(root: unknown) => readonly BindingId[]}
 */
export const sourceBindings = root => {
    /** @type {List<unknown>} */
    let pending = { first: root, tail: null }
    /** @type {List<BindingId>} */
    let found = null
    let seen = empty
    while (pending !== null) {
        const { first, tail } = /** @type {NonEmpty<unknown>} */ (pending)
        pending = tail
        if (first === null || typeof first !== 'object') { continue }
        const [known, next] = seen(first, true)
        if (known !== undefined) { continue }
        seen = next
        const keys = Object.keys(first)
        if (!(first instanceof Array) && keys.length === 1 && keys[0] === 'index') {
            found = { first: /** @type {BindingId} */ (first), tail: found }
            continue
        }
        for (const child of Object.values(first)) { pending = { first: child, tail: pending } }
    }
    return toArray(found)
}

/**
 * The numbers more than one source binding reached from `root` has, each
 * once, in ascending order.
 *
 * @type {(root: unknown) => readonly number[]}
 */
export const sourceCollisions = root => {
    const indices = sourceBindings(root).map(binding => binding.index).toSorted((a, b) => a - b)
    return indices.filter((index, i) => index === indices[Number(i + 1)] && index !== indices[Number(i - 1)])
}
