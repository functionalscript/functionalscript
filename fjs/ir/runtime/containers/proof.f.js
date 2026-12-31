/**
 * Proofs of arrays and objects in the IR heap ([module.f.js](./module.f.js)): what the
 * module imports, defines and exports, that both stages type every
 * function, which of them may fail, and which are slot functions.
 * [proof.mjs](./proof.mjs) runs it on the host's engine.
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { check, checkPlain } from '../../check/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { call, definedBy, eq, if_, n } from '../../module.f.js'
import { rep } from '../string/rep.f.js'
import { arrayType, holdsOf, IR_ARRAY, IR_OBJECT, iface, isIrContainerTerm, modulesOf, most, objectType } from './module.f.js'
import { checkedWithArrays, withArrays } from './stock.f.js'

export const proof = {
    // The holds of the IR heap that a module of functions extends say whether it holds members of groups: only where
    // it says so.
    // the layout of a static block is the record's where it says one: Any's module takes it into the encoding of
    // its literals, and with none the stock module is as it was
    staticBlock: () => {
        const block = /** @type {const} */ ({ header: 8n, length: 4n, unit: 1n, most: 0xFFFFn })
        const other = modulesOf({ ...rep, staticBlock: block })
        for (const m of [other.plain, other.checked]) {
            assertEq(m.defines?.types[0][1].literal?.encoding?.block, block)
        }
        assertEq(withArrays.defines?.types[0][1].literal?.encoding?.block.unit, 2n)
    },
    // A representation with a form that takes less room has `join` read whether every unit fits it, and write the
    // string in that form or in its own; one with none, as the stock one, has the one `join_block` and no function
    // more. The form here is the stock's own, and what fits it is a string whose first unit is `a`, or an empty one.
    thin: () => {
        /** The functions of `m`. @type {(m: import('../../types.ts').Module) => readonly string[]} */
        const names = m => m.functions.map(([k]) => k)
        const other = modulesOf({ ...rep, thin: { ...rep, fits: (s, len, unitOf) => if_(eq(len, n(0n)), eq(call('String', 'length', [s]), len), eq(unitOf(n(0n)), n(0x61n))) } })
        for (const [m, stock] of /** @type {const} */ ([[other.plain, withArrays], [other.checked, checkedWithArrays]])) {
            assertOk(checkPlain(m))
            assertOk(check(assertOk(lifetime(m))))
            assertEq(names(m).filter(k => !names(stock).includes(k)).join(), 'put_thin,join_thin,text_fits,items_fit,join_fit')
            assertEq(m.exports.join(), stock.exports.join())
        }
    },
    members: () => {
        const more = /** @type {const} */ ({ pairs: [], imports: [], functions: () => [], exports: [] })
        assertEq(holdsOf(rep)(isIrContainerTerm, { ...more, members: true }).members, true)
        assertEq(holdsOf(rep)(isIrContainerTerm, more).members, undefined)
    },
    // Any's module that holds arrays and objects imports the host's references, the Heap, the memory, L0's String,
    // whose `length` and `unit` compare a long key's units, and L0's Functions, whose `throw` a bigint row throws
    // where Any holds no throws, defines Any, and exports Any's functions, `root_constant`, the host's readers and
    // admission, the builders' and those that take a container of the IR heap, and the bigint and number rows. No
    // NaNVM Containers, Units or Words: nothing crosses into NaNVM (S2).
    surface: () => {
        assertEq(withArrays.imports.map(([k]) => k).join(), 'Ref,Heap,Memory,String,Functions')
        assertEq(definedBy(withArrays), 'Any')
        assertEq(withArrays.exports.slice(17).join(),
            'root_constant,ir_object,array_begin,array_push,array_append,array_seal,array_of_1,array_of_2,array_of_3,array_of_4,array_of_5,array_of_6,array_of_7,array_of_8,object_begin,object_push,object_append,object_seal,object_of_1,object_of_2,object_of_3,object_of_4,object_of_5,object_of_6,object_of_7,object_of_8,length,item,host_kind,host_units,host_units_length,host_raw_item,host_raw_key,host_string,host_dup,find,key,join,arrayIndexOf,'
            + 'bigintAdd,bigintSubtract,bigintMultiply,bigintDivide,bigintRemainder,bigintShiftRight,bigintAnd,bigintOr,bigintXor,bigintNot,bigintNegate,bigintEquals,bigintLess,bigintToNumber,bigintToString,stringToBigInt,numberToBigInt,stringParseBigInt,bigint_length,'
            + 'big_alloc,big_finish,host_big_count,host_big_sign,host_big_limbs,'
            + 'numberRemainder,numberShiftRight,numberShiftLeft,numberUnsignedShiftRight,numberAnd,numberOr,numberXor,numberSqrt,numberToString,stringToNumber,stringEqual,stringBefore')
        // The builders' interface names the module's own functions.
        assertEq(iface.functions.map(([k]) => k).filter(k => withArrays.exports.includes(k)).length, 24)
        // Nibble 11 is an array's, L0's kind 6 its block's type, and a block of `most` items is the Heap's largest.
        assertEq(IR_ARRAY, 0x7FFB_0000_0000_0002n)
        assertEq(arrayType, 0x60n)
        assertEq(16n + 8n * most, 0xFFFF_FFF8n)
        // Nibble 12 is an object's, L0's kind 7 its block's type.
        assertEq(IR_OBJECT, 0x7FFC_0000_0000_0002n)
        assertEq(objectType, 0x70n)
        // The three slot functions, each of its own form.
        assertEq(withArrays.functions.flatMap(([k, f]) => f.slot === undefined ? [] : [`${k}: ${f.slot}`]).join(', '),
            'store_owned: store, load_dup: load, load_lend: lend, lend_key: lend, load_key: load, drop_owned: drop, release_slot: drop')
    },
    // Both stages type every function. `item` and `host_raw_item` fail past the end, as L0's does: a forged header, a
    // capacity past what a block holds and a container that is not the IR heap's are misuses.
    effects: () => {
        /** The exports of the array functions of `m`, each with whether it may fail. @type {(m: import('../../types.ts').Module) => string} */
        const failing = m => {
            const plain = assertOk(checkPlain(m)).functions.map(([k]) => k)
            const owned = assertOk(check(assertOk(lifetime(m))))
            assertEq(owned.functions.map(([k]) => k).join(), plain.join())
            return owned.functions.filter(([k]) => m.exports.slice(17).includes(k)).map(([k, { fails }]) => `${k}: ${fails}`).join(', ')
        }
        // `object_push`, `find` and `arrayIndexOf` compare long texts' units through L0's `unit`, which may fail; `key` fails past
        // the end; a bigint row fails where its result may pass NaNVM's limit or it divides, and a row that only
        // reads its operands cannot, as every bigint it reads is the IR's (no-Rust 7e5); `ir_object` answers an IR
        // object or is misuse, which no caller handles (S2)
        const want = 'root_constant: false, array_begin: false, array_push: false, array_append: false, array_seal: false, array_of_1: false, array_of_2: false, array_of_3: false, array_of_4: false, array_of_5: false, array_of_6: false, array_of_7: false, array_of_8: false, arrayIndexOf: true, '
            + 'object_begin: false, object_push: true, object_append: true, object_seal: false, object_of_1: false, object_of_2: false, object_of_3: false, object_of_4: false, object_of_5: false, object_of_6: false, object_of_7: false, object_of_8: false, ir_object: false, find: true, key: true, join: true, length: false, item: true, host_kind: false, host_units: false, host_units_length: false, host_raw_item: true, host_raw_key: true, host_string: false, host_dup: false, big_alloc: false, big_finish: false, '
            + 'bigintDivide: true, bigintRemainder: true, bigintAnd: true, bigintOr: true, bigintXor: true, bigintShiftRight: true, bigintAdd: true, bigintSubtract: true, bigintMultiply: true, bigintNot: true, bigintNegate: false, bigintEquals: false, bigintLess: true, bigintToNumber: false, numberToBigInt: true, stringParseBigInt: true, stringToBigInt: true, bigintToString: false, bigint_length: false, host_big_count: false, host_big_sign: false, host_big_limbs: false, '
            + 'numberRemainder: false, numberShiftRight: false, numberAnd: false, numberOr: false, numberXor: false, numberShiftLeft: false, numberSqrt: false, numberUnsignedShiftRight: false, numberToString: false, stringToNumber: true, stringEqual: true, stringBefore: true'
        assertEq(failing(withArrays), want)
        assertEq(failing(checkedWithArrays), want)
    },
}
