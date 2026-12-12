/**
 * Proofs of arrays and objects in the IR heap ([module.f.js](./module.f.js)): what the
 * module imports, defines and exports, that both stages type every
 * function, which of them may fail, and which are slot functions.
 * [proof.mjs](./proof.mjs) runs it on the host's engine.
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { check, checkPlain } from '../../check/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { definedBy } from '../../module.f.js'
import { arrayType, checkedWithArrays, IR_ARRAY, IR_OBJECT, iface, most, objectType, withArrays } from './module.f.js'

export const proof = {
    // Any's module that holds arrays and objects imports NaNVM's references, the Heap, the memory, L0's String, whose
    // `length` and `unit` compare a long key's units, L0's Containers, and L0's BigInt and L1's native rows, which its bigint rows fall back to, defines Any, and exports Any's functions,
    // `root_constant`, the crossings, the builders' and those that take a container of either heap, and the bigint rows.
    surface: () => {
        assertEq(withArrays.imports.map(([k]) => k).join(), 'Ref,Heap,Memory,Units,String,Containers,Words,Functions,Native')
        assertEq(definedBy(withArrays), 'Any')
        assertEq(withArrays.exports.slice(16).join(),
            'root_constant,nanvm_copy,nanvm_object,ir_object,array_begin,array_push,array_append,array_seal,object_begin,object_push,object_seal,length,item,host_item,host_value,host_kind,host_units,host_units_length,host_raw_item,host_raw_key,host_crossed,host_string,host_dup,push_all,find,key,join,'
            + 'bigintAdd,bigintSubtract,bigintMultiply,bigintDivide,bigintRemainder,bigintShiftRight,bigintAnd,bigintNegate,bigintEquals,bigintLess,bigintToNumber,bigintToString,stringToBigInt,bigint_length,'
            + 'big_alloc,big_finish,host_big_count,host_big_sign,host_big_limbs,'
            + 'numberRemainder,numberShiftRight,numberAnd,numberToString,stringToNumber')
        // The builders' interface names the module's own functions.
        assertEq(iface.functions.map(([k]) => k).filter(k => withArrays.exports.includes(k)).length, 7)
        // Nibble 11 is an array's, L0's kind 6 its block's type, and a block of `most` items is the Heap's largest.
        assertEq(IR_ARRAY, 0x7FFB_0000_0000_0002n)
        assertEq(arrayType, 0x60n)
        assertEq(16n + 8n * most, 0xFFFF_FFF8n)
        // Nibble 12 is an object's, L0's kind 7 its block's type.
        assertEq(IR_OBJECT, 0x7FFC_0000_0000_0002n)
        assertEq(objectType, 0x70n)
        // The three slot functions, each of its own form.
        assertEq(withArrays.functions.flatMap(([k, f]) => f.slot === undefined ? [] : [`${k}: ${f.slot}`]).join(', '),
            'store_owned: store, load_dup: load, load_key: load, drop_owned: drop, release_items: drop, keep_copy: store, kept_copy: load, release_copy: drop, kept_object: load')
    },
    // Both stages type every function. `item` and `host_item` fail past the end, as L0's does, and `array_append` and `push_all`
    // where NaNVM's `item` or `push` does: a forged header and a capacity past what a block holds are misuses.
    effects: () => {
        /** The exports of the array functions of `m`, each with whether it may fail. @type {(m: import('../../types.ts').Module) => string} */
        const failing = m => {
            const plain = assertOk(checkPlain(m)).functions.map(([k]) => k)
            const owned = assertOk(check(assertOk(lifetime(m))))
            assertEq(owned.functions.map(([k]) => k).join(), plain.join())
            return owned.functions.filter(([k]) => m.exports.slice(16).includes(k)).map(([k, { fails }]) => `${k}: ${fails}`).join(', ')
        }
        // `object_push` and `find` compare a long key's units through L0's `unit`, which may fail; `key` fails past
        // the end; a bigint row fails where its result may pass NaNVM's limit or it divides, and a row that only
        // reads its operands cannot, as every bigint it reads is the IR's (no-Rust 7e5)
        const want = 'root_constant: false, nanvm_copy: true, nanvm_object: true, array_begin: false, array_push: false, array_append: true, array_seal: false, '
            + 'object_begin: false, object_push: true, object_seal: false, ir_object: true, find: true, key: true, join: true, length: false, item: true, host_item: true, host_value: true, host_kind: false, host_units: false, host_units_length: false, host_raw_item: true, host_raw_key: true, host_crossed: true, host_string: false, host_dup: false, push_all: true, big_alloc: false, big_finish: false, '
            + 'bigintDivide: true, bigintRemainder: true, bigintAnd: true, bigintShiftRight: true, bigintAdd: true, bigintSubtract: true, bigintMultiply: true, bigintNegate: false, bigintEquals: false, bigintLess: true, bigintToNumber: false, stringToBigInt: true, bigintToString: false, bigint_length: false, host_big_count: false, host_big_sign: false, host_big_limbs: false, '
            + 'numberRemainder: false, numberShiftRight: false, numberAnd: false, numberToString: false, stringToNumber: true'
        assertEq(failing(withArrays), want)
        assertEq(failing(checkedWithArrays), want)
    },
}
