/**
 * Proofs of function values in the IR heap ([module.f.js](./module.f.js)):
 * what Any's module that holds them imports and exports beside what it
 * holds where it holds arrays, the box and the block's type, that both
 * stages type every function, and which of them may fail.
 * [The host proof](../../from_fast/link/functions.proof.mjs) runs a program
 * that makes them.
 */

import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { check, checkPlain } from '../../check/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { definedBy } from '../../module.f.js'
import { withArrays } from '../containers/module.f.js'
import { checkedWithFunctions, functionType, IR_FUNCTION, mostLength, withFunctions } from './module.f.js'

/** The exports that Any's module adds where it holds function values. */
const added = /** @type {const} */ ('make_crossable,make_function,nanvm_function,frame,text,function_length,call,throw,host_call,host_frame_length,host_frame_item')

export const proof = /** @type {const} */ ({
    // Any's module that holds function values reuses L0's Functions from bigint's imports (zero-divisor throw and
    // NaNVM function rows), and exports the functions that take a function of either heap after those of arrays.
    surface: () => {
        assertEq(withFunctions.imports.map(([k]) => k).join(), withArrays.imports.map(([k]) => k).join())
        assert(withFunctions.imports.some(([k]) => k === 'Functions'))
        assertEq(definedBy(withFunctions), 'Any')
        assertEq(withFunctions.exports.join(), `${withArrays.exports.join()},${added}`)
        // Nibble 13 is a function's, L0's kind 8 its block's type, and a length of 16 bits keeps the word of its code a number.
        assertEq(IR_FUNCTION, 0x7FFD_0000_0000_0002n)
        assertEq(functionType, 0x80n)
        assertEq((mostLength << 32n) + 0x7FFF_FFFFn < 0x7FF0_0000_0000_0000n, true)
        assertEq(withFunctions.functions.find(([k]) => k === 'load_text')?.[1].slot, 'load')
        assertEq(withFunctions.functions.find(([k]) => k === 'kept_function')?.[1].slot, 'load')
    },
    // Both stages type every function. `call` fails where the function throws, and `frame` past its frame, as
    // L0's do; `make_function` and `make_crossable` fail where `item` of its frame does, and `nanvm_function` where a
    // crossing of an item of its frame does.
    effects: () => {
        /** The added exports of `m`, each with whether it may fail. @type {(m: import('../../types.ts').Module) => string} */
        const failing = m => {
            const plain = assertOk(checkPlain(m)).functions.map(([k]) => k)
            const owned = assertOk(check(assertOk(lifetime(m))))
            assertEq(owned.functions.map(([k]) => k).join(), plain.join())
            return owned.functions.filter(([k]) => added.split(',').includes(k)).map(([k, { fails }]) => `${k}: ${fails}`).join(', ')
        }
        /** @type {string} */
        const want = 'make_crossable: true, make_function: true, nanvm_function: true, frame: true, text: false, host_frame_length: false, host_frame_item: true, function_length: false, throw: true, call: true, host_call: true'
        assertEq(failing(withFunctions), want)
        assertEq(failing(checkedWithFunctions), want)
    },
})
