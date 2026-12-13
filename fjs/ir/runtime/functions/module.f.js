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
 *   slots, as both the length and the capacity, the kept NaNVM copy's
 *   handle plus one at `+8`, then the slots: slot 0 the text, slot 1 a
 *   word of the code's index in the table in its low 32 bits and the
 *   function's `length` in the next 16, slot 2 the index of the entry that
 *   NaNVM calls, each of which reads as a number, and from slot 3 the
 *   frame. So the release, its worklist and the recount walk a function's
 *   block as they walk an array's.
 * - **`make_function` copies its frame**: it takes an array of either
 *   heap, an owner of each of its items goes into a slot, and the frame
 *   itself is dropped as an owned parameter is. A `length` past
 *   `2^16 - 1` is misuse.
 * - **`call` dispatches on the callee**: a function of the IR heap is a
 *   `call_ref` of its code, `(self, args)`, which reads its arguments
 *   through Containers' `length` and `item`, so `args` is an array of
 *   either heap; any other function is the host's, called through the
 *   host's `call`, which borrows `args` as it is: a host reads an array of
 *   the IR heap through the exports `any.length` and `any.host_item`
 *   (no-Rust 7b1), and NaNVM's host copies it for NaNVM's Rust.
 *   `frame`, `text` and Functions' `length` read a function of either heap
 *   the same way.
 * - **Two entries** (functions.md, choice 3): `make_crossable` takes the
 *   code that `call` calls and the entry that a host's copy calls, which
 *   `linkBrackets` brackets with the Heap's `enter` and `leave`;
 *   `make_function` takes one code for both, and `linkBrackets` makes it
 *   `make_crossable` of the code and its bracketed entry.
 * - **A function crosses into NaNVM as its copy** (choice 3, option A):
 *   `nanvm_function` makes NaNVM's `make_function` of the entry that NaNVM
 *   calls, the frame crossed item by item, the same `length` and the text
 *   crossed, and the block keeps the copy at `+8` as an array keeps its, so
 *   the function is the same as its copy at each crossing, and its last
 *   drop gives the copy up.
 *
 * @module
 *
 * @import { Fn, Interface, Term } from '../../types.ts'
 */

import { array, builder, func } from '../../l0/module.f.js'
import {
    add, and, call, call_ref, cast, code, code_at, code_bits, eq, fn, if_, le, let_, loop, lt, make, misuse, n, next, only, or, own, seal, shl, shr, slot, sub, trap, true_,
    never, u, unseal,
} from '../../module.f.js'
import { any, heapModules } from '../any/module.f.js'
import { blockTerm, KIND } from '../box/module.f.js'
import { header, holdsOf, isIrContainerTerm, memoryOf, most, past, sizes, slotOf, withKept } from '../containers/module.f.js'

/**
 * The box of a function in the IR heap whose block is at address 0: a
 * reference whose kind nibble is 13
 * ([long-strings.md, choice 3](../../../../doc/sasha-gil/ir/long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)).
 */
export const IR_FUNCTION = /** @type {const} */ (0x7FFD_0000_0000_0002n)

/** The type of a function's block, which `alloc` takes: L0's kind 8 in the high nibble. */
export const functionType = /** @type {const} */ (0x80n)

/** The most parameters that a function's `length` counts: 16 bits, so its word reads as a number. */
export const mostLength = /** @type {const} */ (0xFFFFn)

/** The slots of a function's block before its frame: the text, the word of its code, and its entry for NaNVM. */
const before = /** @type {const} */ (3n)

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
    // A new function of the code `c`, which `call` calls, and the entry `e`, which NaNVM calls, an owner of each item
    // of `frame`, of either heap, in its slots, its `length` and its text.
    ['make_crossable', fn([['c', functionCode], ['e', functionCode], own('frame', array), ['length', index], own('text', text)], func, (c, e, frame, length, t) =>
        if_(le(length, n(mostLength)),
            let_('slots', call('self', 'length', [frame]), k => if_(le(k, n(most - before)), let_('count', add(k, n(before)), count =>
                let_('made', seal(func, or(n(IR_FUNCTION), call('Heap', 'alloc', [n(functionType), add(n(16n), shl(count, n(3n)))]))), f =>
                    let_('q', blockTerm(unseal(f)), q =>
                        let_('header', memoryOf('store64', [q, header(count, count)]), () =>
                            let_('parked', memoryOf('store64', [past(q, n(8n)), n(0n)]), () =>
                                let_('texted', call('self', 'store_owned', [slotOf(q, n(0n)), t]), () =>
                                    let_('coded', memoryOf('store64', [slotOf(q, n(1n)), or(shl(length, n(32n)), code_bits(c))]), () =>
                                        let_('entered', memoryOf('store64', [slotOf(q, n(2n)), code_bits(e)]), () =>
                                            let_('framed', loop('capture', [['j', index, n(0n)]], j => if_(lt(j, k),
                                                let_('captured', call('self', 'item', [frame, j]), x =>
                                                    let_('stored', call('self', 'store_owned', [slotOf(q, add(j, n(before))), x]), () =>
                                                        next('capture', [['j', add(j, n(1n))]]))),
                                                make([]))), () => f))))))))), misuse('out of memory'))),
            misuse('not a value')))],
    // A new function whose code's result needs no crossing, so NaNVM calls the same code that `call` calls.
    ['make_function', fn([['c', functionCode], own('frame', array), ['length', index], own('text', text)], func, (c, frame, length, t) =>
        call('self', 'make_crossable', [c, c, frame, length, t]))],
    // A new owner of the NaNVM copy of a function that the root of `h` parks.
    ['kept_function', slot('load', fn([['h', handle]], func, h => seal(func, call('self', 'dup', [call('Heap', 'parked', [h])]))))],
    // The NaNVM copy of the function of the IR heap whose box is `b`, which the caller keeps: the copy that it keeps,
    // or a new one, which it keeps from then on, so that the function is the same as its copy at each crossing.
    ['nanvm_function', fn([['b', u(64)]], func, b => let_('p', call('Heap', 'check', [block(b)]), p =>
        withKept(p, h => call('self', 'kept_function', [h]), call('self', 'nanvm_made_function', [p]))))],
    // A new NaNVM copy of the function at `p`: NaNVM's `make_function` of its entry for NaNVM, its frame crossed item
    // by item, its `length` and its text crossed, kept by the function.
    ['nanvm_made_function', fn([['p', address]], func, p => sizes(p, count => if_(lt(count, n(before)), misuse('not a value'),
        let_('frame', cast(array, call('Containers', 'seal', [loop('item', [['j', index, n(before)], ['acc', builder,
            call('Containers', 'begin_array', [and(sub(count, n(before)), n(0x7FFF_FFFFn))])]], (j, acc) =>
            if_(lt(j, count),
                let_('loaded', call('self', 'load_dup', [slotOf(p, j)]), x => let_('crossed', call('self', 'nanvm_item', [x]), c =>
                    let_('pushed', call('Containers', 'push', [acc, c]), next_ => next('item', [['j', add(j, n(1n))], ['acc', next_]])))),
                acc))]), 'frame', a => a), frame =>
            let_('loadedText', call('self', 'load_text', [slotOf(p, n(0n))]), t =>
                let_('crossedText', cast(text, call('self', 'nanvm_item', [t]), 'textCopy', x => x), ct =>
                    codeWord(p, w =>
                        let_('copy', call('Functions', 'make_function', [
                            code_at(functionCode, and(memoryOf('load64', [slotOf(p, n(2n))]), n(0x7FFF_FFFFn))),
                            frame, and(shr(w, n(32n)), n(mostLength)), ct]), c =>
                            let_('kept', call('self', 'keep_copy', [p, c]), () => c)))))))))],
    // The item `i` of the frame of `self`, of either heap: past its frame is misuse, as L0's is.
    ['frame', fn([['self', func], ['i', index]], any, (f, i_) => if_(isIrFunctionTerm(unseal(f)),
        let_('p', call('Heap', 'check', [block(unseal(f))]), p => sizes(p, count =>
            let_('at', add(i_, n(before)), at => if_(lt(at, count), call('self', 'load_dup', [slotOf(p, at)]), misuse('not an index'))))),
        call('Functions', 'frame', [f, i_])))],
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
        let_('thrown', call('Heap', 'throw_value', [['op', 'release', [v]]]), () => trap('thrown'))))],
    // A call of `f` on `args`: its code's for a function of the IR heap, and the host's `call` for one of the host's,
    // which borrows `args` of either heap and reads an IR array through `any.length` and `any.host_item` (no-Rust 7b1,
    // host-boundary-inventory.md D1 B, D2): no NaNVM copy of the arguments.
    ['call', fn([['f', func], ['args', array]], any, (f, args) => if_(isIrFunctionTerm(unseal(f)),
        let_('p', call('Heap', 'check', [block(unseal(f))]), p => codeWord(p, w =>
            call_ref(code_at(functionCode, and(w, n(0x7FFF_FFFFn))), [f, args]))),
        call('Functions', 'call', [f, args])))],
    // The host's call of a function of the IR heap that it borrows or keeps (no-Rust 7c2b, host-boundary-inventory.md
    // D4): an entry of the program, which `linkBrackets` brackets, on an IR array of the arguments that the host
    // admitted; its result is the IR's, which the host reads and gives back.
    ['host_call', fn([['f', func], ['args', array]], any, (f, args) => call('self', 'call', [f, args]))],
]

/**
 * What the IR heap holds where it holds function values: what it holds
 * where it holds arrays, and functions of nibble 13, whose blocks hold
 * slots as arrays' do.
 */
const holds = holdsOf(isHolder, {
    pairs: [[13n, 8n]],
    // Functions is already imported for bigint's throws where Any holds no throws; do not add it twice.
    imports: [],
    functions: functionsOf,
    exports: ['make_crossable', 'make_function', 'nanvm_function', 'frame', 'text', 'function_length', 'call', 'throw', 'host_call', 'host_frame_length', 'host_frame_item'],
}, b => call('self', 'nanvm_function', [b]), v => call('self', 'throw', [v]))

/** Any's modules where the IR heap holds function values: release and debug. */
const modules = heapModules(holds)

/**
 * Any's IR module where the IR heap holds long strings, arrays, objects
 * and function values, which a program links whenever it holds containers in
 * the IR heap.
 */
export const withFunctions = modules.plain

/**
 * {@link withFunctions} for a debug build: the debug heap's `type_of`
 * checks the block of each reference into the IR heap before the hooks
 * count it.
 */
export const checkedWithFunctions = modules.checked
