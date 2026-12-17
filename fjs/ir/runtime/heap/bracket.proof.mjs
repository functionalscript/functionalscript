/**
 * Host proof of the Heap slot: `bind` accepts a linked program's `depth`
 * and `recover_to`, accepts a standalone heap's six exports, and answers
 * false for any other set. Instantiation is not required: the slot reads
 * the export object.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { assert, assertEq } from '../../../asserts/module.f.js'
import { irHeapSlot } from './bracket.mjs'

/** @type {(names: readonly string[]) => WebAssembly.Exports} */
const exportsOf = names => Object.fromEntries(names.map(k => [k, () => 0]))

export const proof = {
    linked: () => {
        const slot = irHeapSlot()
        assert(slot.bind(exportsOf(['depth', 'recover_to']), k => k))
        assertEq(slot.bracket.depth(), 0)
    },
    standalone: () => {
        const slot = irHeapSlot()
        assert(slot.bind(exportsOf(['enter', 'leave', 'note_throw', 'recover', 'depth', 'recover_to']), k => k))
    },
    partial: () => {
        const slot = irHeapSlot()
        assertEq(slot.bind(exportsOf(['depth', 'recover_to', 'enter']), k => k), false)
        assertEq(slot.bind(exportsOf(['depth']), k => k), false)
        assert(slot.bind(exportsOf(['depth', 'recover_to']), k => k))
    },
}
