/**
 * @import { Module } from '../../types.ts'
 */

import { assertEq, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { at } from '../../../types/ordered_map/module.f.js'
import { code, codeOf, f64, fn, let_, lit } from '../../module.f.js'
import { guarded } from '../../testlib.f.js'
import { cChecked, ownedReadyOf } from '../module.f.js'

/** What the C emitter reads of a module that has its own `dup` and `drop`. */
const ownedC = ownedReadyOf(cChecked)

/** The table of codes that the pipeline makes of a module. @type {(m: Module) => import('./types.ts').Codes} */
const codesOf = m => assertOk(ownedC(m)).codes

const answer = code([], f64)

const one = lit(f64, 1)

/** A module whose first function takes the code of its third, and whose second takes the codes of its first and its third. @type {Module} */
const crossed = {
    imports: [],
    functions: [
        ['a', fn([], answer, codeOf('c'))],
        ['b', fn([], answer, let_('first', codeOf('a'), () => codeOf('c')))],
        ['c', fn([], f64, one)],
    ],
    exports: ['a', 'b'],
}

export const proof = {
    // A module that takes no code has no slot, and one that calls none needs no table.
    none: () => {
        const { names, slots, places, callsRefs } = codesOf({ imports: [], functions: [['one', fn([], f64, one)]], exports: ['one'] })
        assertEq(names.length, 0)
        assertEq(at('one')(slots), null)
        assertEq(at('one')(places), 0)
        assertEq(callsRefs, false)
    },
    // The slots stand in the order of the module's functions, whatever the order of the terms, each function once.
    order: () => {
        const { names, slots, places, callsRefs } = codesOf(crossed)
        assertStructurallySame(names, ['a', 'c'])
        assertStructurallySame(['a', 'b', 'c'].map(k => at(k)(slots)), [0, null, 1])
        assertStructurallySame(['a', 'b', 'c'].map(k => at(k)(places)), [0, 1, 2])
        assertEq(callsRefs, false)
    },
    // The codes that constants take have slots too, and a `call_ref` in a constant's value is seen.
    constants: () => {
        const { names, places, callsRefs } = codesOf(guarded)
        assertStructurallySame(names, ['one', 'later'])
        assertEq(at('readK')(places), 3)
        assertEq(callsRefs, true)
    },
}
