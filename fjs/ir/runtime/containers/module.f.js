/**
 * Arrays in the IR heap
 * ([containers.md](../../../../doc/sasha-gil/ir/containers.md), choices 5
 * to 7, step 2 of the no-Rust roadmap): an array is one block of the
 * Heap, whose box is `0x7FFB_0000_0000_0002 | p`, kind nibble 11. Its
 * functions live in Any's module that holds arrays, {@link withArrays}
 * and {@link checkedWithArrays} for a debug build, since the last drop of
 * an array, which Any's hook makes, drops each of its items first: a
 * reference of nibble 11 counts through the Heap, is L0's kind 6, and is
 * the same as another where their boxes are one, or where one is the NaNVM
 * copy that the other keeps. A program links it behind `containers: true`,
 * calling the builder's functions through {@link iface}, and L0's
 * Containers' `length`, `item` and `push_all` through functions of the
 * same names that take an array of either heap.
 *
 * - **A block** holds the length in its low 32 bits at `+0` and the
 *   capacity in the high 32, the handle plus one of the root that parks
 *   its NaNVM copy at `+8` (0 until a crossing makes one), and from `+16`
 *   one 64-bit box per item, of which only the first `length` are owners.
 * - **The builder is the array's own owned box** (choice 7, revised
 *   2026-12-05), threaded through `array_push`: `array_begin(n)` answers
 *   a block of capacity `n` and length 0; `array_push` answers its builder
 *   where the block has room, and otherwise a box of a block of the largest of twice
 *   the capacity, the length needed and 4, into which the items move, with
 *   the old block left at length 0, so that its drop frees it and nothing
 *   else; `array_seal` answers its builder as it is.
 * - **An item's owner moves through slot functions** (choice 5):
 *   `store_owned` takes a value into a slot, `load_dup` answers a new
 *   owner of what a slot holds, and `release_items` drops each owner that
 *   a block holds. The checker takes their forms in them alone. An array
 *   whose count that drop takes to 0 waits on a worklist linked through
 *   its `+8` word, which `release_slots` drains, so the last drop of an
 *   array nested however deep takes no call per level. The link writes
 *   over `+8` only once the count is 0, so a block that parks a NaNVM
 *   copy there gives back the copy's root before it is linked.
 * - **An array crosses into NaNVM as a copy that it keeps** (choices 4 and
 *   9): `nanvm_copy` answers the copy that the root of `+8` parks, or
 *   makes one, each item crossed (an array as its own copy, a long string
 *   as a NaNVM string of its units), and parks it through the slot
 *   function `keep_copy`; `kept_copy` answers a new owner of it, and the
 *   last drop of the array gives it up through `release_copy`, before its
 *   items. So an array crosses as one copy, and `===` holds across the
 *   crossing. A `recover` revokes the root, and the next crossing makes a
 *   new copy; the recount gives back the root of an array that it frees,
 *   and NaNVM's count of its copy stays, a leak that ends with NaNVM.
 * - **Misuse traps, and L0's failures fail.** A capacity past what a
 *   block holds is out of memory, a header whose length is past its
 *   capacity is no value, and `item` at or past the end fails as L0's does,
 *   `not an index`.
 *
 * @module
 *
 * @import { Fn, Interface, Module, Term } from '../../types.ts'
 */

import { builder, container, l0, memory, units } from '../../l0/module.f.js'
import {
    add, and, call, cast, eq, false_, fn, if_, int, le, let_, loop, lt, make, mayFail, misuse, n, next, only, or, own, seal, shl, shr,
    signature, slot, trap, u, unit, unseal,
} from '../../module.f.js'
import { any, heapModules, stringNibbles } from '../any/module.f.js'
import { blockTerm, isIrStringTerm } from '../box/module.f.js'
import { most as unitsMost } from '../string/heap.f.js'

/**
 * The box of an array in the IR heap whose block is at address 0: a
 * reference whose kind nibble is 11
 * ([long-strings.md, choice 3](../../../../doc/sasha-gil/ir/long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)).
 */
export const IR_ARRAY = /** @type {const} */ (0x7FFB_0000_0000_0002n)

/** The kind nibble of a reference, in bits 48 to 51. */
const KIND = 0x000F_0000_0000_0000n

/** The type of an array's block, which `alloc` takes: L0's kind 6 in the high nibble. */
export const arrayType = /** @type {const} */ (0x60n)

/**
 * The most items that a block holds: its 16 bytes of header and 8 bytes
 * per item fit the Heap's largest block, `0xFFFF_FFF8` bytes.
 */
export const most = /** @type {const} */ (0x1FFF_FFFDn)

/** An array of `any`. */
const array = only(any, 'array')

/** L0's index. */
const index = u(31)

/** An address in the memory. */
const address = u(32)

/** A handle of the Heap's root table. */
const handle = u(32)

/** The low 32 bits of a word. */
const LOW = 0xFFFF_FFFFn

/** A count of items that a block holds. */
const items = int(0n, most)

/** L0's Memory's function `name` of `args`, which the emitter writes as an instruction. @type {(name: string, args: readonly Term[]) => Term} */
const memoryOf = (name, args) => call('Memory', name, args)

/** The address `offset` bytes past `base`, which the mask keeps a `u(32)`. @type {(base: Term, offset: Term) => Term} */
const past = (base, offset) => and(add(base, offset), n(0xFFFF_FFFFn))

/** The address of slot `i` of the block at `p`. @type {(p: Term, i: Term) => Term} */
const slotOf = (p, i) => past(p, add(n(16n), shl(i, n(3n))))

/** Whether the bits of a reference are an array of the IR heap: its kind nibble is 11. @type {(b: Term) => Term} */
const isIrArrayTerm = b => eq(and(b, n(KIND)), n(IR_ARRAY & KIND))

/** The block's header word: its capacity in the high 32 bits, its length in the low. @type {(cap: Term, len: Term) => Term} */
const header = (cap, len) => or(shl(cap, n(32n)), len)

/**
 * A new array of capacity `cap`, of {@link most} at most, and length
 * `len`, sealed straight from `alloc`, which answers its first owner; its
 * header written, and `body` of the array and its block's address.
 *
 * @type {(cap: Term, len: Term, body: (a: Term, q: Term) => Term) => Term}
 */
const fresh = (cap, len, body) =>
    let_('made', seal(array, or(n(IR_ARRAY), call('Heap', 'alloc', [n(arrayType), add(n(16n), shl(cap, n(3n)))]))), a =>
        let_('q', blockTerm(unseal(a)), q =>
            let_('header', memoryOf('store64', [q, header(cap, len)]), () =>
                let_('parked', memoryOf('store64', [past(q, n(8n)), n(0n)]), () => body(a, q)))))

/**
 * `body` of the length and the capacity of the block at `p`, each checked:
 * a capacity past {@link most} or a length past it is forged.
 *
 * @type {(p: Term, body: (len: Term, cap: Term) => Term) => Term}
 */
const sizes = (p, body) => let_('word', memoryOf('load64', [p]), w =>
    let_('cap', shr(w, n(32n)), cap => let_('len', and(w, n(0xFFFF_FFFFn)), len =>
        if_(le(cap, n(most)), if_(le(len, cap), body(len, cap), misuse('not a value')), misuse('not a value')))))

/** The capacity past `cap` that holds `need` items: the largest of twice `cap`, `need` and 4. @type {(cap: Term, need: Term) => Term} */
const grown = (cap, need) => let_('twice', shl(cap, n(1n)), d => let_('wide', if_(lt(d, need), need, d), m =>
    if_(lt(m, n(4n)), n(4n), m)))


/**
 * `body` of the word at `+8` of the block at `p`, which holds the handle
 * plus one of the root that parks the array's NaNVM copy, or 0, and of
 * that handle: the low word less one, which the mask keeps a handle where
 * the low word is 0 past bit 31
 * ([containers.md, choice 9](../../../../doc/sasha-gil/ir/containers.md)).
 *
 * @type {(p: Term, body: (w: Term, h: Term) => Term) => Term}
 */
const keptOf = (p, body) => let_('word', memoryOf('load64', [past(p, n(8n))]), w =>
    let_('h', and(add(and(w, n(LOW)), n(LOW)), n(LOW)), h => body(w, h)))

/**
 * `then` of the handle of the root that parks the NaNVM copy of the array
 * at `p`, or `none` where it parks none: no copy was made, or `recover`
 * revoked the root.
 *
 * @type {(p: Term, then: (h: Term) => Term, none: Term) => Term}
 */
const withKept = (p, then, none) => keptOf(p, (w, h) => if_(eq(w, n(0n)), none,
    if_(eq(call('Heap', 'parked', [h]), n(0n)), none, then(h))))

/** L0's Containers, which the functions call for an array of NaNVM's. */
const nanvm = /** @type {readonly [string, Interface]} */ (l0.find(([k]) => k === 'Containers'))

/**
 * The functions that a program's arrays of the IR heap call, which the
 * lowering writes behind `containers: true`, and which Any's module that
 * holds arrays defines, so that its bodies may `unseal` a value and its
 * hooks may drop an array's items: `array_begin(n)`, a builder of
 * capacity `n`; `array_push`, which takes the builder and an item and
 * answers the builder, a new box once the block grows; `array_append`,
 * which takes the builder and borrows an array, of either heap, and
 * answers the builder with its items pushed; and `array_seal`, which
 * answers the builder as the array. A builder is the array's own owned
 * box (choice 7), so nothing is linear, and a builder that a failure
 * leaves behind is dropped as any value is.
 *
 * @type {Interface}
 */
export const iface = {
    abi: 'fjs:ir/arrays',
    types: [],
    functions: [
        ['array_begin', signature([['n', index]], array)],
        ['array_push', signature([own('b', array), own('v', any)], array)],
        ['array_append', mayFail(signature([own('b', array), ['a', array]], array))],
        ['array_seal', signature([own('b', array)], array)],
    ],
}

/**
 * The functions of the arrays of the IR heap, of the box check `block`
 * that the hooks take, in Any's module that holds them: the slot
 * functions; the builder's, {@link iface}; and in place of L0's
 * Containers' `length`, `item` and `push_all`, which a program and L1's
 * bodies call, functions of the same names that take an array of either
 * heap, and answer NaNVM's for an array, or an object, of NaNVM's.
 *
 * @type {(block: (b: Term) => Term) => readonly (readonly [string, Fn])[]}
 */
const functionsOf = block => [
    // An item's owner, moved into the slot at `a`.
    ['store_owned', slot('store', fn([['a', address], own('v', any)], unit, (a, v) => call('Memory', 'store64', [a, ['op', 'release', [v]]])))],
    // A new owner of the item in the slot at `a`.
    ['load_dup', slot('load', fn([['a', address]], any, a => seal(any, call('self', 'dup', [memoryOf('load64', [a])]))))],
    // Each owner that the block at `p` holds, given up onto the worklist `head`: an array of the IR heap whose count
    // that takes to 0 gives up its NaNVM copy and goes on top of the list, linked through its `+8` word, and any other owner is dropped.
    ['release_items', slot('drop', fn([['p', address], ['head', u(64)]], u(64), (p, head) => sizes(p, len =>
        loop('slot', [['j', items, n(0n)], ['top', u(64), head]], (j, h) => if_(lt(j, len),
            let_('item', memoryOf('load64', [slotOf(p, j)]), x =>
                // a number's bits may carry any nibble, so only a reference is an array's box
                if_(if_(call('self', 'isRef', [x]), isIrArrayTerm(x), false_),
                    let_('q', block(x), q =>
                        let_('rest', if_(call('Heap', 'drop', [q]),
                            // the copy's root first, whose handle the `+8` word holds until the link takes it
                            let_('copied', call('self', 'release_copy', [blockTerm(q)]), () =>
                                let_('linked', memoryOf('store64', [past(blockTerm(q), n(8n)), h]), () => q)),
                            h), rest =>
                            next('slot', [['j', add(j, n(1n))], ['top', rest]]))),
                    let_('dropped', call('self', 'drop', [memoryOf('load64', [slotOf(p, j)])]), () => next('slot', [['j', add(j, n(1n))], ['top', h]])))),
            h)))))],
    // Each owner that the block at `p` holds, given up, and each array that only these held, freed in turn
    // through the worklist, so a release takes no call per level of nesting.
    ['release_slots', fn([['p', address]], unit, p =>
        loop('tree', [['head', u(64), call('self', 'release_items', [p, n(0n)])]], h => if_(eq(h, n(0n)), make([]),
            let_('next', memoryOf('load64', [past(blockTerm(h), n(8n))]), nx =>
                let_('rest', call('self', 'release_items', [blockTerm(h), nx]), rest =>
                    let_('freed', call('Heap', 'free', [h]), () => next('tree', [['head', rest]])))))))],
    // The NaNVM copy of the array at `p`, whose owner a root of the Heap's table keeps from then on, its handle plus one
    // at `+8`.
    ['keep_copy', slot('store', fn([['p', address], own('c', any)], unit, (p, c) =>
        let_('kept', call('Heap', 'park', [['op', 'release', [c]]]), h => memoryOf('store64', [past(p, n(8n)), add(h, n(1n))]))))],
    // A new owner of the NaNVM copy that the root of `h` parks.
    ['kept_copy', slot('load', fn([['h', handle]], array, h => seal(array, call('self', 'dup', [call('Heap', 'parked', [h])]))))],
    // The NaNVM copy of the array at `p`, given up with its root, where `recover` has not revoked it.
    ['release_copy', slot('drop', fn([['p', address]], unit, p => withKept(p,
        h => call('self', 'drop', [call('Heap', 'unroot', [h])]), make([]))))],
    // The bits of the NaNVM copy that the reference into the IR heap `b` keeps, or 0: a string keeps none.
    ['kept_bits', fn([['b', u(64)]], u(64), b => if_(isIrArrayTerm(b),
        let_('p', call('Heap', 'check', [block(b)]), p => withKept(p, h => call('Heap', 'parked', [h]), n(0n))),
        n(0n)))],
    // The NaNVM copy of the array of the IR heap whose box is `b`, which the caller keeps: the copy that it keeps, or
    // a new one, which it keeps from then on, so that the array is the same as its copy at each crossing.
    ['nanvm_copy', fn([['b', u(64)]], array, b => let_('p', call('Heap', 'check', [block(b)]), p =>
        withKept(p, h => call('self', 'kept_copy', [h]), call('self', 'nanvm_made', [p]))))],
    // A new NaNVM copy of the array at `p`, each item crossed, kept by the array.
    ['nanvm_made', fn([['p', address]], array, p => sizes(p, len =>
        cast(array, call('Containers', 'seal', [loop('item', [['j', items, n(0n)], ['acc', builder, call('Containers', 'begin_array', [len])]], (j, acc) =>
            if_(lt(j, len),
                let_('loaded', call('self', 'load_dup', [slotOf(p, j)]), x => let_('crossed', call('self', 'nanvm_item', [x]), c =>
                    let_('pushed', call('Containers', 'push', [acc, c]), next_ => next('item', [['j', add(j, n(1n))], ['acc', next_]])))),
                acc))]), 'copy', c => let_('kept', call('self', 'keep_copy', [p, c]), () => c))))],
    // An owned item after it crosses into NaNVM: an array of the IR heap as its copy, a long string of the IR heap
    // as a NaNVM string of its units, and any other as itself.
    ['nanvm_item', fn([own('v', any)], any, v => let_('bits', unseal(v), b => if_(call('self', 'isRef', [b]),
        if_(isIrArrayTerm(b), call('self', 'nanvm_copy', [b]),
            if_(isIrStringTerm(b),
                let_('ps', call('Heap', 'check', [block(b)]), ps => let_('units', memoryOf('load32', [ps]), len =>
                    // a length past the most units is forged
                    if_(le(len, n(unitsMost)), call('Units', 'make_string', [or(ps, n(4n)), len]), misuse('not a value')))),
                v)),
        v)))],
    ['array_begin', fn([['n', index]], array, k => if_(le(k, n(most)), fresh(k, n(0n), a => a), misuse('out of memory')))],
    ['array_push', fn([own('b', array), own('v', any)], array, (b, v) => let_('p', call('Heap', 'check', [block(unseal(b))]), p => sizes(p, (len, cap) =>
        if_(lt(len, cap),
            let_('stored', call('self', 'store_owned', [slotOf(p, len), v]), () =>
                let_('counted', memoryOf('store32', [p, add(len, n(1n))]), () => b)),
            let_('need', add(len, n(1n)), need => let_('cap2', grown(cap, need), cap2 =>
                if_(le(cap2, n(most)),
                    fresh(cap2, need, (c, q) =>
                        let_('moved', memoryOf('copy', [past(q, n(16n)), past(p, n(16n)), shl(len, n(3n))]), () =>
                            let_('stored', call('self', 'store_owned', [slotOf(q, len), v]), () =>
                                // the old block keeps no owner: its drop frees it alone
                                let_('emptied', memoryOf('store32', [p, n(0n)]), () => c)))),
                    misuse('out of memory'))))))))],
    // The items of `a`, of either heap, each pushed in its order.
    ['array_append', fn([own('b', array), ['a', array]], array, (b, a) => if_(isIrArrayTerm(unseal(a)),
        let_('pa', call('Heap', 'check', [block(unseal(a))]), pa => sizes(pa, alen =>
            loop('item', [['j', items, n(0n)], ['acc', array, b]], (j, acc) => if_(lt(j, alen),
                let_('loaded', call('self', 'load_dup', [slotOf(pa, j)]), x =>
                    let_('pushed', call('self', 'array_push', [acc, x]), next_ => next('item', [['j', add(j, n(1n))], ['acc', next_]]))),
                acc)))),
        let_('alen', call('Containers', 'length', [a]), alen =>
            loop('nanvm', [['j', index, n(0n)], ['acc', array, b]], (j, acc) => if_(lt(j, alen),
                let_('loaded', call('Containers', 'item', [a, j]), x =>
                    let_('pushed', call('self', 'array_push', [acc, x]), next_ => next('nanvm', [['j', add(j, n(1n))], ['acc', next_]]))),
                acc)))))],
    ['array_seal', fn([own('b', array)], array, b => b)],
    // L0's Containers' `length`, `item` and `push_all`, over an array of either heap.
    ['length', fn([['c', container]], index, c => if_(isIrArrayTerm(unseal(c)),
        let_('p', call('Heap', 'check', [block(unseal(c))]), p => sizes(p, len => len)),
        call('Containers', 'length', [c])))],
    ['item', fn([['c', container], ['i', index]], any, (c, i) => if_(isIrArrayTerm(unseal(c)),
        let_('p', call('Heap', 'check', [block(unseal(c))]), p => sizes(p, len =>
            if_(lt(i, len), call('self', 'load_dup', [slotOf(p, i)]), trap('not an index')))),
        call('Containers', 'item', [c, i])))],
    // A builder of NaNVM's, with the items of `a`, of either heap, pushed in their order, each crossed into NaNVM.
    ['push_all', fn([own('b', builder), ['a', array]], builder, (b, a) => if_(isIrArrayTerm(unseal(a)),
        let_('pa', call('Heap', 'check', [block(unseal(a))]), pa => sizes(pa, alen =>
            loop('item', [['j', items, n(0n)], ['acc', builder, b]], (j, acc) => if_(lt(j, alen),
                let_('loaded', call('self', 'load_dup', [slotOf(pa, j)]), x =>
                    let_('crossed', call('self', 'nanvm_item', [x]), c =>
                        let_('pushed', call('Containers', 'push', [acc, c]), next_ => next('item', [['j', add(j, n(1n))], ['acc', next_]])))),
                acc)))),
        call('Containers', 'push_all', [b, a])))],
]

/**
 * What the IR heap holds where it holds arrays: long strings, of nibble 9,
 * and arrays, of nibble 11, whose last drop gives up each item first, and
 * whose identity is their box.
 *
 * @type {import('../any/module.f.js').HeapHolds}
 */
const holds = {
    pairs: [...stringNibbles, [11n, 6n]],
    released: (b, p) => if_(isIrArrayTerm(b),
        let_('copied', call('self', 'release_copy', [blockTerm(p)]), () => call('self', 'release_slots', [blockTerm(p)])),
        make([])),
    same: b => call('self', 'kept_bits', [b]),
    imports: [memory, units, nanvm],
    functions: functionsOf,
    exports: ['root_constant', 'nanvm_copy', 'array_begin', 'array_push', 'array_append', 'array_seal', 'length', 'item', 'push_all'],
}

/** Any's modules where the IR heap holds arrays: release and debug. */
const modules = heapModules(holds)

/**
 * Any's IR module where the IR heap holds long strings and arrays, which a
 * program links behind `containers: true`.
 *
 * @type {Module}
 */
export const withArrays = modules.plain

/**
 * {@link withArrays} for a debug build: the debug heap's `type_of` checks
 * the block of each reference into the IR heap before the hooks count it.
 *
 * @type {Module}
 */
export const checkedWithArrays = modules.checked
