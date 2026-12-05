/**
 * Proofs of arrays in the IR heap ([module.f.js](./module.f.js)): what the
 * module imports, defines and exports, that both stages type every
 * function, which of them may fail, and which are slot functions.
 * [proof.mjs](./proof.mjs) runs it on the host's engine.
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { check, checkPlain } from '../../check/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { definedBy } from '../../module.f.js'
import { arrays, arrayType, IR_ARRAY, most } from './module.f.js'

export const proof = {
    // It imports NaNVM's references, the Heap and the memory, defines Any, and exports the array functions.
    surface: () => {
        assertEq(arrays.imports.map(([k]) => k).join(), 'Ref,Heap,Memory')
        assertEq(definedBy(arrays), 'Any')
        assertEq(arrays.exports.join(), 'kind,begin_array,push,push_all,seal,length,item,keep,forget')
        // Nibble 11 is an array's, L0's kind 6 its block's type, and a block of `most` items is the Heap's largest.
        assertEq(IR_ARRAY, 0x7FFB_0000_0000_0002n)
        assertEq(arrayType, 0x60n)
        assertEq(16n + 8n * most, 0xFFFF_FFF8n)
        // The three slot functions, each of its own form.
        assertEq(arrays.functions.flatMap(([k, f]) => f.slot === undefined ? [] : [`${k}: ${f.slot}`]).join(', '),
            'store_owned: store, load_dup: load, release_slots: drop')
    },
    // Both stages type every function. Only `item` fails, past the end, as L0's does: a forged header and a
    // capacity past what a block holds are misuses.
    effects: () => {
        const plain = assertOk(checkPlain(arrays)).functions.map(([k]) => k)
        const owned = assertOk(check(assertOk(lifetime(arrays))))
        assertEq(owned.functions.map(([k]) => k).join(), plain.join())
        const fails = owned.functions.filter(([k]) => arrays.exports.includes(k)).map(([k, { fails }]) => `${k}: ${fails}`)
        assertEq(fails.join(', '), 'kind: false, begin_array: false, push: false, push_all: false, seal: false, length: false, item: true, keep: false, forget: false')
    },
}
