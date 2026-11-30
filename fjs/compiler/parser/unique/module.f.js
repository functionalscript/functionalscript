/**
 * The source bindings a parsed module holds, and the numbers two of them
 * share. A source binding is its number
 * ([binding identity](../../../js/ast/todo/binding-identity.md)), so a
 * module the parser answers has none shared: {@link sourceCollisions} is
 * empty on it.
 *
 * A number is a binding by where it stands, and a module holds its
 * bindings in two places. Its `bindings` are the facts of every
 * declaration, one for each. A `for…of` has one more, the `item` its body's
 * pattern reads, which is no declaration and has no fact. The walk that
 * finds the loops reads one shape of the body, a block's statements.
 *
 * @module
 * @import { BindingId } from '../../../js/ast/types.ts'
 * @import { SourceBlock } from '../../../js/ast/sugar/source.ts'
 * @import { List, NonEmpty } from '../../../types/list/types.ts'
 * @import { ResolvedModule } from '../types.ts'
 */

import { toArray } from '../../../types/list/alt/module.f.js'
import { empty } from '../../../types/ref_map/module.f.js'

/** The items of a block's own `for…of` statements. @type {(block: SourceBlock) => readonly BindingId[]} */
const ownItems = ({ statements }) => statements.flatMap(statement => statement[0] === 'for-of' ? [statement[1].item] : [])

/**
 * The item of every `for…of` reached from a body, each block once. A block
 * is the one object of a source tree that has `statements`.
 *
 * @type {(body: SourceBlock) => readonly BindingId[]}
 */
const items = body => {
    /** @type {List<unknown>} */
    let pending = { first: body, tail: null }
    /** @type {List<readonly BindingId[]>} */
    let found = null
    let seen = empty
    while (pending !== null) {
        const { first, tail } = /** @type {NonEmpty<unknown>} */ (pending)
        pending = tail
        if (first === null || typeof first !== 'object') { continue }
        const [known, next] = seen(first, true)
        if (known !== undefined) { continue }
        seen = next
        if ('statements' in first) { found = { first: ownItems(/** @type {SourceBlock} */ (first)), tail: found } }
        for (const child of Object.values(first)) { pending = { first: child, tail: pending } }
    }
    return toArray(found).flat()
}

/**
 * Every source binding of a parsed module, one for each place that makes
 * it: the declarations its `bindings` state, then the items of the
 * `for…of` loops of its body.
 *
 * @type {(module: Pick<ResolvedModule, 'bindings' | 'body'>) => readonly BindingId[]}
 */
export const sourceBindings = ({ bindings, body }) => [...bindings.map(({ id }) => id), ...items(body)]

/**
 * The numbers more than one source binding of a parsed module has, each
 * once, in ascending order.
 *
 * @type {(module: Pick<ResolvedModule, 'bindings' | 'body'>) => readonly number[]}
 */
export const sourceCollisions = module => {
    const indices = sourceBindings(module).toSorted((a, b) => a - b)
    return indices.filter((index, i) => index === indices[Number(i + 1)] && index !== indices[Number(i - 1)])
}
