/**
 * Function values in the IR heap (no-Rust step 3,
 * [functions.md](../../../../doc/sasha-gil/ir/functions.md), choices 1
 * and 2): a function that a program makes is one block of the Heap, whose
 * box is `0x7FFD_0000_0000_0002 | p`, kind nibble 13, and L0's kind 8. Its
 * functions live in Any's module that holds arrays, {@link withFunctions}
 * and {@link checkedWithFunctions} for a debug build, beside those of
 * [containers](../containers/module.f.js), whose block it shares.
 *
 * - **A block is laid out as an array's**: a header of its count of
 *   slots, as both the length and the capacity, a word at `+8` that the
 *   release worklist links through, then the slots: slot 0 the text, slot
 *   1 a word of the code's index in the table in its low 32 bits and the
 *   function's `length` in the next 16, which reads as a number, and from
 *   slot 2 the frame. So the release, its worklist and the recount walk a
 *   function's block as they walk an array's.
 * - **`make_function` takes its frame over**: it takes an array of the IR
 *   heap; from its one owner the owners of its items move into the slots
 *   and the frame, left at length 0, is dropped as an owned parameter is,
 *   which frees its block alone; from a frame that others hold too, an
 *   owner of each item goes into a slot and the frame is dropped. A `length` past
 *   `2^16 - 1` is misuse.
 * - **`call` dispatches on the callee**: a function of the IR heap is a
 *   `call_ref` of its code, `(self, args)`, which reads its arguments
 *   through Containers' `length` and `item`; any other function is the
 *   host's, called through the host's `call`, which borrows `args`, an
 *   array of the IR heap that the host reads through its readers
 *   (no-Rust 7b1). `text` and Functions' `length` read a function of
 *   either heap: a host's function stays the host's. `frame` reads a
 *   function of the IR heap; a host function has no frame a program reads.
 * - **A code of at most three parameters may be fixed** (M4): `fixed_begin_p`
 *   begins a function whose code takes `(self, a0, ..., a(p-1))`, all
 *   borrowed, and marks its code word with bit 53 and `p` in bits 54 and 55
 *   (bit 52 marks a member of a group). `call_k` calls a function on `k`
 *   arguments with no array of them where its code is fixed, `undefined`
 *   past them and the rest left out, and builds the array where it is not;
 *   `call` reads the items of `args` for a fixed code.
 * - **A host calls a function of the IR heap through `host_call`**
 *   (no-Rust 7c2b), an entry that `linkBrackets` brackets, so no function
 *   of the IR heap crosses into NaNVM as a copy, and it needs no second
 *   entry for one (S2 step 2b removed `make_crossable`, slot 2 and
 *   `nanvm_function`).
 *
 * @module
 *
 * @import { Fn, Interface, Module, Term } from '../../types.ts'
 * @import { StringRep } from '../string/types.ts'
 */

import { array, func } from '../../l0/module.f.js'
import {
    add, and, assumed, bool, call, call_ref, code, code_at, code_bits, constant, eq, false_, fn, if_, le, lends, let_, loop, lt, make, misuse, n, next, not, only, or, own, seal, shl, shr, slot,
    int, sub, trap, true_, never, u, unit, unseal,
} from '../../module.f.js'
import { any, heapModules } from '../any/module.f.js'
import { blockTerm, KIND } from '../box/module.f.js'
import { boxOf, pairsOf } from '../claims/module.f.js'
import { block, claim } from './claim.f.js'
import { arities, fixedCode, header, holdsOf, isIrContainerTerm, memoryOf, most, past, sizes, slotOf } from '../containers/module.f.js'

/**
 * The box of a function in the IR heap whose block is at address 0: a
 * reference whose kind nibble is 13
 * ([long-strings.md, choice 3](../../../../doc/sasha-gil/ir/long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)).
 */
export const IR_FUNCTION = boxOf(block.nibble)

/** The type of a function's block, which `alloc` takes: L0's kind 8 in the high nibble. */
export const functionType = block.type

/** The most parameters that a function's `length` counts: 16 bits, so its word reads as a number. */
export const mostLength = /** @type {const} */ (0xFFFFn)

/** The slots of a function's block before its frame: the text and the word of its code. */
const before = /** @type {const} */ (2n)

/** L0's index. */
const index = u(31)

/** An address in the memory. */
const address = u(32)

/** The handle of a root of the Heap's table. */
const handle = u(32)

/** A function's text: a string or `undefined`. */
const text = only(any, 'string', 'undefined')

/** The code of a function value: it borrows the function itself and its arguments array. */
const functionCode = code([['borrow', func], ['borrow', array]], any)

/** The bit of a code word that marks a member of a group. */
const MEMBER = /** @type {const} */ (0x10_0000_0000_0000n)

/** The bit of a code word that marks its code fixed, whose arity bits 54 and 55 hold. */
const FIXED = /** @type {const} */ (0x20_0000_0000_0000n)

/** The arity of a code word whose code is fixed. @type {(w: Term) => Term} */
const arityOf = w => and(shr(w, n(54n)), n(3n))

/**
 * A call of `f`, a function of the IR heap whose code word is `w`, on the
 * arguments that `at(j)` gives, of which there are `k`, or `null` for
 * none past them: its fixed code on each of its parameters, `undefined`
 * past the arguments, where its code is fixed, and else `generic`.
 *
 * @type {(f: Term, w: Term, at: (j: number) => Term, k: number | null, generic: Term) => Term}
 */
const dispatch = (f, w, at, k, generic) => if_(eq(and(w, n(FIXED)), n(0n)), generic,
    arities.reduceRight((rest, p) => if_(eq(arityOf(w), n(BigInt(p))),
        call_ref(code_at(fixedCode(p), and(w, n(0x7FFF_FFFFn))), [f, ...arities.slice(0, p).map(j => k === null || j < k ? at(j) : constant('self', 'undefined'))]),
        rest), misuse('not a value')))

/** Whether the code word `w` is a member's of a group. @type {(w: Term) => Term} */
const isMember = w => not(eq(and(w, n(MEMBER)), n(0n)))

/** The slot of the block at `p` of a member of a group that holds the group. @type {(p: Term) => Term} */
const groupSlot = p => slotOf(p, n(before))

/** The slot of the block at `p` of a member of a group that holds its place in the group. @type {(p: Term) => Term} */
const placeSlot = p => slotOf(p, n(before + 1n))

/** Whether the bits of a reference are a function of the IR heap: its kind nibble is 13. @type {(b: Term) => Term} */
export const isIrFunctionTerm = b => eq(and(b, n(KIND)), n(IR_FUNCTION & KIND))

/** Whether the bits of a reference name a block that holds slots: an array's, an object's or a function's. @type {(b: Term) => Term} */
const isHolder = b => if_(isIrContainerTerm(b), true_, isIrFunctionTerm(b))

/**
 * `body` of the word of the function's block at `p` that holds its code's
 * index and its `length`.
 *
 * @type {(p: Term, body: (w: Term) => Term) => Term}
 */
const codeWord = (p, body) => let_('code_word', memoryOf('load64', [slotOf(p, n(1n))]), body)

/**
 * The body of `function_begin` and of each `fixed_begin`: a new function of
 * the code `c`, with `flags` in its code word, built in place.
 *
 * @type {(flags: Term) => (c: Term, k: Term, length: Term, t: Term) => Term}
 */
const begunOf = flags => (c, k, length, t) =>
        if_(le(length, n(mostLength)), if_(le(k, n(most - before)), let_('room', add(k, n(before)), room =>
            let_('begun', seal(func, or(n(IR_FUNCTION), call('Heap', 'alloc', [n(functionType), add(n(16n), shl(room, n(3n)))]))), f =>
                let_('bq', blockTerm(unseal(f)), q =>
                    let_('bheader', memoryOf('store64', [q, header(room, n(before))]), () =>
                        let_('bparked', memoryOf('store64', [past(q, n(8n)), n(0n)]), () =>
                            let_('btexted', call('self', 'store_owned', [slotOf(q, n(0n)), t]), () =>
                                let_('bcoded', memoryOf('store64', [slotOf(q, n(1n)), or(flags, or(shl(length, n(32n)), code_bits(c)))]), () => f))))))),
            misuse('out of memory')), misuse('not a value'))

/**
 * The functions of the function values of the IR heap, of the box check
 * `block` that the hooks take: `make_function`, and in place of L0's
 * Functions' `call`, `frame`, `text` and `length`, functions of the same
 * names that take a function of either heap.
 *
 * @type {(block: (b: Term) => Term) => readonly (readonly [string, Fn])[]}
 */
const functionsOf = block => [
    // A new owner of the text in the slot at `a` of a function's block.
    ['load_text', slot('load', fn([['a', address]], text, a => seal(text, call('self', 'dup', [memoryOf('load64', [a])]))))],
    // A new function of the code `c`, which `call` calls, an owner of each item of `frame`, an array of the IR heap,
    // in its slots, its `length` and its text.
    ['make_function', fn([['c', functionCode], own('frame', array), ['length', index], own('text', text)], func, (c, frame, length, t) =>
        if_(le(length, n(mostLength)),
            let_('slots', call('self', 'length', [frame]), k => if_(le(k, n(most - before)), let_('count', add(k, n(before)), count =>
                let_('made', seal(func, or(n(IR_FUNCTION), call('Heap', 'alloc', [n(functionType), add(n(16n), shl(count, n(3n)))]))), f =>
                    let_('q', blockTerm(unseal(f)), q =>
                        let_('header', memoryOf('store64', [q, header(count, count)]), () =>
                            let_('parked', memoryOf('store64', [past(q, n(8n)), n(0n)]), () =>
                                let_('texted', call('self', 'store_owned', [slotOf(q, n(0n)), t]), () =>
                                    let_('coded', memoryOf('store64', [slotOf(q, n(1n)), or(shl(length, n(32n)), code_bits(c))]), () =>
                                        let_('framed', call('self', 'capture', [q, frame, k]), () => f)))))))), misuse('out of memory'))),
            misuse('not a value')))],
    // The `k` items of `frame`, an array of the IR heap, into the slots of the function's block at `q`. From the
    // frame's one owner they move, and the frame is left at length 0, so that its drop frees it and nothing else, as
    // `array_push` leaves an old block; from a frame that others hold too, a new owner of each goes into a slot.
    ['capture', fn([['q', address], own('frame', array), ['k', int(0n, most - before)]], unit, (q, frame, k) =>
        let_('fb', block(unseal(frame)), fb => let_('fp', call('Heap', 'check', [fb]), fp =>
            if_(call('Heap', 'unique', [fb]),
                let_('moved', memoryOf('copy', [slotOf(q, n(before)), slotOf(fp, n(0n)), shl(k, n(3n))]), () => memoryOf('store32', [fp, n(0n)])),
                loop('capture', [['j', index, n(0n)]], j => if_(lt(j, k),
                    let_('captured', call('self', 'item', [frame, j]), x =>
                        let_('stored', call('self', 'store_owned', [slotOf(q, add(j, n(before))), x]), () =>
                            next('capture', [['j', add(j, n(1n))]]))),
                    make([])))))))],
    // A new function of the code `c`, its `length` and its text, built in place as an array is (M2B): room for `k`
    // captures and none yet, so its count of slots is the text and the code word alone until `function_push`.
    ['function_begin', fn([['c', functionCode], ['k', index], ['length', index], own('text', text)], func, begunOf(n(0n)))],
    // A function begun as `function_begin` begins one, of fixed code of `p` parameters, which `call` and each `call_k`
    // call on its arguments one by one (M4).
    ...arities.map(p => /** @type {const} */ ([`fixed_begin_${p}`, fn([['c', fixedCode(p)], ['k', index], ['length', index], own('text', text)], func,
        begunOf(n(FIXED | BigInt(p) << 54n)))])),
    // The function `f` that `function_begin` began, with the capture `v` in the next slot of its frame. A function
    // whose frame is full is misuse.
    ['function_push', fn([own('f', func), own('v', any)], func, (f, v) => let_('fp', call('Heap', 'check', [block(unseal(f))]), p =>
        sizes(p, (count, room) => if_(lt(count, room),
            let_('pushed', call('self', 'store_owned', [slotOf(p, count), v]), () =>
                let_('fcounted', memoryOf('store32', [p, add(count, n(1n))]), () => f)),
            misuse('a full frame')))))],
    // A new function of member `m` of a group (functions.md, B2 of #4631): the code `c` of the member, its `length`,
    // and in its frame an owner of `group`, the array of the group's captures, which each member of the group shares,
    // then `m`, a number as the code word is. `member_same` and `member_address` tell one member of one group from
    // another by the two, however many blocks a program makes of it. `m` is less than the bytes of the group's block,
    // so that no other block has the member's address; past them is misuse.
    ['make_member', fn([['c', functionCode], own('group', array), ['m', index], ['length', index]], func, (c, g, m, length) =>
        if_(le(length, n(mostLength)),
            let_('mg', call('Heap', 'check', [block(unseal(g))]), p => sizes(p, (_, room) => if_(lt(m, add(n(16n), shl(room, n(3n)))),
                let_('member', seal(func, or(n(IR_FUNCTION), call('Heap', 'alloc', [n(functionType), n(16n + 8n * (before + 2n))]))), f =>
                    let_('mq', blockTerm(unseal(f)), q =>
                        let_('mheader', memoryOf('store64', [q, header(n(before + 2n), n(before + 2n))]), () =>
                            let_('mparked', memoryOf('store64', [past(q, n(8n)), n(0n)]), () =>
                                let_('mtexted', call('self', 'store_owned', [slotOf(q, n(0n)), constant('self', 'undefined')]), () =>
                                    let_('mcoded', memoryOf('store64', [slotOf(q, n(1n)), or(n(MEMBER), or(shl(length, n(32n)), code_bits(c)))]), () =>
                                        let_('mplaced', memoryOf('store64', [placeSlot(q), m]), () =>
                                            let_('mgrouped', call('self', 'store_owned', [groupSlot(q), g]), () => f)))))))),
                misuse('not an index')))),
            misuse('not a value')))],
    // Whether `x` and `y`, the bits of two references of the IR heap, are one member of one group: both functions
    // that are members, whose frames hold the same group and the same place in it.
    ['member_same', fn([['x', u(64)], ['y', u(64)]], bool, (x, y) => if_(isIrFunctionTerm(x), if_(isIrFunctionTerm(y),
        let_('sx', call('Heap', 'check', [block(x)]), px => let_('sy', call('Heap', 'check', [block(y)]), py =>
            codeWord(px, wx => let_('code_word_y', memoryOf('load64', [slotOf(py, n(1n))]), wy =>
                if_(isMember(wx), if_(isMember(wy),
                    if_(eq(memoryOf('load64', [placeSlot(px)]), memoryOf('load64', [placeSlot(py)])),
                        eq(memoryOf('load64', [groupSlot(px)]), memoryOf('load64', [groupSlot(py)])),
                        false_), false_), false_))))),
        false_), false_))],
    // The address of `x`, the bits of a reference of the IR heap, which a reference map's trie takes its path from:
    // its block's, or for a member of a group, the byte of its group's block at its place, which no other block has.
    ['member_address', fn([['x', u(64)]], u(32), x => if_(isIrFunctionTerm(x),
        let_('sa', call('Heap', 'check', [block(x)]), p => codeWord(p, w => if_(isMember(w),
            past(and(memoryOf('load64', [groupSlot(p)]), n(0xFFFF_FFF8n)), and(memoryOf('load64', [placeSlot(p)]), n(0xFFFF_FFFFn))),
            and(x, n(0xFFFF_FFFFn))))),
        and(x, n(0xFFFF_FFFFn))))],
    // The item `i` of the frame of `self`, a function of the IR heap. Only the code of a function reads it, on its own
    // `#self`, a function that this module made, and by the place of one of its captures, so a host's function, which
    // has no frame a program reads, and an index past the frame are assumed away: a debug build tests both.
    // The item is lent: the function keeps it while the caller uses it.
    ['frame', lends(fn([['self', func], ['i', index]], any, (f, i_) => if_(isIrFunctionTerm(unseal(f)),
        let_('p', call('Heap', 'check', [block(unseal(f))]), p => sizes(p, count =>
            let_('at', add(i_, n(before)), at => if_(lt(at, count), call('self', 'load_lend', [slotOf(p, at)]), assumed('not an index'))))),
        assumed('not a value'))))],
    ['text', fn([['f', func]], text, f => if_(isIrFunctionTerm(unseal(f)),
        let_('p', call('Heap', 'check', [block(unseal(f))]), p => call('self', 'load_text', [slotOf(p, n(0n))])),
        call('Functions', 'text', [f])))],
    // The host's readers of the frame of a function of the IR heap, which the host walks for the values of its own
    // that a function it keeps reaches (no-Rust 7c2b, Codex P1 on #4515): the count of the frame's items, and a new
    // owner of item `i`, as it is. A function of the host's is misuse.
    ['host_frame_length', fn([['f', func]], index, f => if_(isIrFunctionTerm(unseal(f)),
        let_('hp', call('Heap', 'check', [block(unseal(f))]), p => sizes(p, count => if_(lt(count, n(before)), misuse('not a value'), sub(count, n(before))))),
        misuse('not a value')))],
    ['host_frame_item', fn([['f', func], ['i', index]], any, (f, i_) => if_(isIrFunctionTerm(unseal(f)),
        let_('hq', call('Heap', 'check', [block(unseal(f))]), p => sizes(p, count =>
            let_('hat', add(i_, n(before)), at => if_(lt(at, count), call('self', 'load_dup', [slotOf(p, at)]), trap('not an index'))))),
        misuse('not a value')))],
    // Functions' `length`, the count of a function's parameters.
    ['function_length', fn([['f', func]], index, f => if_(isIrFunctionTerm(unseal(f)),
        let_('p', call('Heap', 'check', [block(unseal(f))]), p => codeWord(p, w => and(shr(w, n(32n)), n(mostLength)))),
        call('Functions', 'length', [f])))],
    // Functions' `throw` of `v`: the Heap keeps its owner as the pending throw until the host takes it with
    // `heap.take_thrown`, and the code traps (no-Rust 7b3, host-boundary-inventory.md D6).
    ['throw', slot('store', fn([own('v', any)], never, v =>
        // the throw-time admit count, so recovery does not need the host to call note_throw (C4)
        let_('noted', call('Heap', 'note_throw', []), () =>
            let_('thrown', call('Heap', 'throw_value', [['op', 'release', [v]]]), () => trap('thrown')))))],
    // A call of `f` on `args`, an array of the IR heap: its code's for a function of the IR heap, and the host's `call`
    // for one of the host's, which borrows `args` and reads it through `any.length` and `any.host_raw_item` (no-Rust
    // 7b1, host-boundary-inventory.md D1 B, D2): no NaNVM copy of the arguments.
    // A function of fixed code is called on the items of `args` one by one, `undefined` past them (M4).
    ['call', fn([['f', func], ['args', array]], any, (f, args) => if_(isIrFunctionTerm(unseal(f)),
        let_('p', call('Heap', 'check', [block(unseal(f))]), p => codeWord(p, w =>
            let_('given', call('self', 'length', [args]), given => dispatch(f, w,
                j => if_(lt(n(BigInt(j)), given), call('self', 'item', [args, n(BigInt(j))]), constant('self', 'undefined')), null,
                call_ref(code_at(functionCode, and(w, n(0x7FFF_FFFFn))), [f, args]))))),
        call('Functions', 'call', [f, args])))],
    // A call of `f` on `k` arguments, which it borrows, with no array of them where its code is fixed (M4): an array
    // of them, as `call` takes, where it is not, or where `f` is the host's.
    ...arities.map(k => {
        const names = arities.slice(0, k).map(j => `a${j}`)
        /** @type {(xs: readonly Term[]) => Term} */
        const array_ = xs => call('self', 'array_seal', [xs.reduce((b, x) => call('self', 'array_push', [b, x]), call('self', 'array_begin', [n(BigInt(k))]))])
        return /** @type {const} */ ([`call_${k}`, fn([['f', func], ...names.map(x => /** @type {const} */ ([x, any]))], any, (f, ...xs) => if_(isIrFunctionTerm(unseal(f)),
            let_('kp', call('Heap', 'check', [block(unseal(f))]), p => codeWord(p, w => dispatch(f, w, j => xs[Number(j)], k,
                let_('kargs', array_(xs), args => call_ref(code_at(functionCode, and(w, n(0x7FFF_FFFFn))), [f, args]))))),
            let_('hargs', array_(xs), args => call('Functions', 'call', [f, args]))))])
    }),
    // The host's call of a function of the IR heap that it borrows or keeps (no-Rust 7c2b, host-boundary-inventory.md
    // D4): an entry of the program, which `linkBrackets` brackets, on an IR array of the arguments that the host
    // admitted; its result is the IR's, which the host reads and gives back.
    ['host_call', fn([['f', func], ['args', array]], any, (f, args) => call('self', 'call', [f, args]))],
]

/**
 * What the IR heap holds where it holds function values: what it holds
 * where it holds arrays, and functions of nibble 13, whose blocks hold
 * slots as arrays' do, of the representation `rep` of a long string.
 *
 * @type {(rep: StringRep) => import('../any/module.f.js').HeapHolds}
 */
const holdsWith = rep => holdsOf(rep)(isHolder, {
    pairs: pairsOf([claim]),
    // Functions is already imported for bigint's throws where Any holds no throws; do not add it twice.
    imports: [],
    functions: functionsOf,
    members: true,
    exports: ['make_function', 'function_begin', ...arities.map(p => `fixed_begin_${p}`), 'function_push', ...arities.map(k => `call_${k}`), 'make_member', 'frame', 'text', 'function_length', 'call', 'throw', 'host_call', 'host_frame_length', 'host_frame_item'],
}, v => call('self', 'throw', [v]))

/**
 * Any's modules where the IR heap holds long strings, in the
 * representation `rep`, arrays, objects and function values: the one that
 * a program links whenever it holds containers in the IR heap, and the
 * one for a debug build, whose heap's `type_of` checks the block of each
 * reference into the IR heap before the hooks count it. The stock ones
 * are in [stock.f.js](./stock.f.js).
 *
 * @type {(rep: StringRep) => { readonly plain: Module, readonly checked: Module }}
 */
export const modulesOf = rep => heapModules(holdsWith(rep))
