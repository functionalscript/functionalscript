/**
 * One count of bindings runs through a preparation: what the memo pass
 * makes for a function, a join's continuation and this pass's own slots
 * are numbered from it, in a function and in the functions it makes.
 *
 * @import { BindingId, Function as NormalFunction, FunctionTarget } from '../types.ts'
 * @import { Function as PreparedFunction, Memo } from './types.ts'
 */

import { assert, assertStructurallySame } from '../../../asserts/module.f.js'
import { collisions, declared } from '../unique/module.f.js'
import { prepare } from './module.f.js'

/** @type {(index: number) => BindingId} */
const id = index => ({ index })

/** @type {(index: number) => FunctionTarget} */
const target = index => ({ kind: 'function', index })

/**
 * The index of every binding a prepared tree declares, one for each place
 * that declares it: a definition, a slot, a memo's three and a function's
 * parameters, rest and self.
 *
 * @type {(node: unknown) => readonly number[]}
 */
const declaredIn = node => {
    if (node === null || typeof node !== 'object') { return [] }
    if (!(node instanceof Array)) { return Object.values(node).flatMap(part => declaredIn(part)) }
    const inside = node.flatMap(part => declaredIn(part))
    const [tag, first] = node
    if (tag === 'define' || tag === 'slot') { return [/** @type {BindingId} */ (first).index, ...inside] }
    if (tag === 'memo') {
        const { binding, valueSlot, doneSlot } = /** @type {Memo} */ (first)
        return [binding.index, valueSlot.index, doneSlot.index, ...inside]
    }
    if (tag === 'function') {
        const { parameters, rest, self } = /** @type {PreparedFunction} */ (first)
        return [...[...parameters, rest, self].flatMap(binding => binding === null ? [] : [binding.index]), ...inside]
    }
    return inside
}

/** The indices more than one place declares. @type {(indices: readonly number[]) => readonly number[]} */
const repeated = indices => indices.filter((index, i) => indices.indexOf(index) !== i)

export const proof = {
    // A function with a self makes a function with a self, each with a lazy
    // value, beside a lazy value of the block: the two fresh selves, the
    // memo cells and the slots are each their own, and none has the index
    // of a binding the tree came with.
    nestedFunctions: () => {
        const innerSelf = id(0), innerParameter = id(1), innerLazy = id(2)
        const outerSelf = id(3), outerParameter = id(4), made = id(5), outerLazy = id(6)
        const a = id(7), b = id(8)
        const innerTarget = target(1), outerTarget = target(0)
        /** @type {NormalFunction} */
        const inner = { target: innerTarget, parameters: [innerParameter], rest: null, self: innerSelf, captures: [], body: {
            statements: [['define', innerLazy, ['array', [['ref', innerParameter], ['ref', innerSelf]]], 'lazy']],
            exit: ['return', innerTarget, ['ref', innerLazy]],
        } }
        /** @type {NormalFunction} */
        const outer = { target: outerTarget, parameters: [outerParameter], rest: null, self: outerSelf, captures: [], body: {
            statements: [
                ['define', made, ['function', inner], 'required'],
                ['define', outerLazy, ['array', [['ref', outerParameter], ['ref', outerSelf]]], 'lazy'],
            ],
            exit: ['return', outerTarget, ['array', [['ref', made], ['ref', outerLazy]]]],
        } }
        /** @type {import('../types.ts').Block} */
        const block = {
            statements: [['define', a, 1, 'required'], ['define', b, ['+', ['ref', a], 2], 'lazy']],
            exit: ['yield', [['function', outer], ['ref', b]]],
        }
        assertStructurallySame(collisions(block), [])
        const own = declared(block).map(binding => binding.index)
        const indices = declaredIn(prepare(block))
        assertStructurallySame(repeated(indices), [])
        // the two selves are replaced, and what is made is past the tree's
        const fresh = indices.filter(index => !own.includes(index))
        assert(fresh.length >= 8, fresh)
        assert(fresh.every(index => index > 8), fresh)
    },
}
