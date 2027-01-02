/**
 * Proofs of function values in the IR heap ([module.f.js](./module.f.js)):
 * what Any's module that holds them imports and exports beside what it
 * holds where it holds arrays, the box and the block's type, that both
 * stages type every function, which of them may fail, and that the
 * representation of a long string is a parameter of the module.
 * [The host proof](../../from_fast/link/functions.proof.mjs) runs a program
 * that makes them.
 */

import { assert, assertEq, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { check, checkPlain } from '../../check/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { string } from '../../l0/module.f.js'
import { add, and, bool, call, definedBy, equal, fn, n, or, seal, u } from '../../module.f.js'
import { BLOCK, IR_STRING } from '../box/module.f.js'
import { modulesOf as arraysOf } from '../containers/module.f.js'
import { withArrays } from '../containers/stock.f.js'
import { rep } from '../string/rep.f.js'
import { functionType, IR_FUNCTION, mostLength, modulesOf } from './module.f.js'
import { checkedWithFunctions, withFunctions } from './stock.f.js'

/** The exports that Any's module adds where it holds function values. */
const added = /** @type {const} */ ('make_function,function_begin,fixed_begin_0,fixed_begin_1,fixed_begin_2,fixed_begin_3,function_push,call_0,call_1,call_2,call_3,make_member,frame,text,function_length,call,throw,host_call,host_frame_length,host_frame_item')

export const proof = /** @type {const} */ ({
    // Any's module that holds function values reuses L0's Functions from bigint's imports (the host's functions'
    // rows), and exports the functions that take a function of either heap after those of arrays.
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
        // The word of a member's code keeps its fields apart: the code's index below bit 31, the `length` in bits 32
        // to 47 and the member's mark in 52.
        assertEq(0x7FFF_FFFFn < 1n << 32n && mostLength << 32n < 1n << 48n, true)
        // a block is 8-aligned, so a group's address is its reference's without the 3 low bits
        assertEq(BLOCK & 7n, 0n)
    },
    // Both stages type every function. `call` fails where the function throws.
    // `frame` past its frame, and `frame` of a host function, are misuse.
    // `make_function` fails where `item` of its frame does; `make_member` takes its group whole.
    effects: () => {
        /** The added exports of `m`, each with whether it may fail. @type {(m: import('../../types.ts').Module) => string} */
        const failing = m => {
            const plain = assertOk(checkPlain(m)).functions.map(([k]) => k)
            const owned = assertOk(check(assertOk(lifetime(m))))
            assertEq(owned.functions.map(([k]) => k).join(), plain.join())
            return owned.functions.filter(([k]) => added.split(',').includes(k)).map(([k, { fails }]) => `${k}: ${fails}`).join(', ')
        }
        /** @type {string} */
        const want = 'make_function: true, function_begin: false, fixed_begin_0: false, fixed_begin_1: false, fixed_begin_2: false, fixed_begin_3: false, function_push: false, make_member: false, frame: false, text: false, host_frame_length: false, host_frame_item: true, function_length: false, throw: true, call: true, call_0: true, call_1: true, call_2: true, call_3: true, host_call: true'
        assertEq(failing(withFunctions), want)
        assertEq(failing(checkedWithFunctions), want)
    },
    // The representation of a long string is a parameter of Functions, and of Containers, BigInt and Number under
    // it: the stock modules are those of String's own, and another one, whose block has 8 bytes before its units
    // and another type, and whose head is its length alone, gives modules that both stages type with no change to a
    // component. They differ from the stock ones in the functions that make or read a string's block by a builder
    // that this record changes, and in no other. No program runs on them: String itself is written for its own representation.
    representation: () => {
        const stock = modulesOf(rep)
        assert(stock.plain.functions.every(([k, f], i) => { const [j, g] = withFunctions.functions[Number(i)]; return k === j && equal(f.body, g.body) }))
        /** @type {import('../string/types.ts').StringRep} */
        const wide = {
            ...rep,
            header: 8n,
            fresh: units => seal(string, or(n(IR_STRING), call('Heap', 'alloc', [n(0x41n), add(rep.bytes(units), n(8n))]))),
            first: p => or(p, n(8n)),
            unitAt: (p, i) => and(add(p, add(n(8n), rep.bytes(i))), n(0xFFFF_FFFFn)),
            head: (p, found) => found(n(0xFFFF_FFFFn), rep.length(p)),
            hostUnits: (b, held) => or(rep.block(b, held), n(8n)),
        }
        // the comparisons of two blocks are the record's own terms, which this one leaves as String's are, so
        // they are the same in both
        /** @type {(m: import('../../types.ts').Module, k: string) => import('../../types.ts').Term} */
        const body = (m, k) => assertNotNullish(m.functions.find(([j]) => j === k))[1].body
        assert(equal(body(withFunctions, 'blocks_alike'), fn([['p', u(32)], ['q', u(32)]], bool, rep.alike).body))
        assert(equal(body(withFunctions, 'blocks_before'), fn([['p', u(32)], ['q', u(32)]], bool, rep.before).body))
        const other = modulesOf(wide)
        assertEq(assertOk(check(assertOk(lifetime(other.plain)))).functions.length, withFunctions.functions.length)
        assertEq(assertOk(check(assertOk(lifetime(other.checked)))).functions.length, checkedWithFunctions.functions.length)
        assertEq(assertOk(check(assertOk(lifetime(arraysOf(wide).plain)))).functions.length, withArrays.functions.length)
        assertEq(other.plain.functions.flatMap(([k, f], i) => equal(f.body, withFunctions.functions[Number(i)][1].body) ? [] : [k]).join(),
            'find_slot,put_text,join_block,host_units,host_string,dec_put,dec_string,short_string,long_string,radix_put,divided_string,bits_string,'
            + 'num_int_string,num_times,num_prefix,num_tail,num_body,num_render,numberToString,num_above,num_search,num_nearest,num_decimal')
    },
})
