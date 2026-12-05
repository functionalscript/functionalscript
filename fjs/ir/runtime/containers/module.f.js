/**
 * Arrays in the IR heap
 * ([containers.md](../../../../doc/sasha-gil/ir/containers.md), choices 5
 * to 7, step 2 of the no-Rust roadmap): an array is one block of the
 * Heap, whose box is `0x7FFB_0000_0000_0002 | p`, kind nibble 11. The
 * module defines Any, as String's heap module does, so that its bodies may
 * `unseal`, and its hooks know arrays: a reference of nibble 11 counts
 * through the Heap, and the last drop of one drops each of its items
 * first. No program links it yet; the lowering does behind
 * `containers: true`, a later step.
 *
 * - **A block** holds the length in its low 32 bits at `+0` and the
 *   capacity in the high 32, the park handle of a NaNVM copy at `+8` (0
 *   until the crossing makes one, a later step), and from `+16` one 64-bit
 *   box per item, of which only the first `length` are owners.
 * - **The builder is the array's own owned box** (choice 7, revised
 *   2026-12-05), threaded through `push`: `begin_array(n)` answers a block
 *   of capacity `n` and length 0; `push` answers its builder where the
 *   block has room, and otherwise a box of a block of the largest of twice
 *   the capacity, the length needed and 4, into which the items move, with
 *   the old block left at length 0, so that its drop frees it and nothing
 *   else; `seal` answers its builder as it is.
 * - **An item's owner moves through slot functions** (choice 5):
 *   `store_owned` takes a value into a slot, `load_dup` answers a new
 *   owner of what a slot holds, and `release_items` drops each owner that
 *   a block holds. The checker takes their forms in them alone. An array
 *   whose count that drop takes to 0 waits on a worklist linked through
 *   its `+8` word, which `release_slots` drains, so the last drop of an
 *   array nested however deep takes no call per level. The link writes
 *   over `+8` only once the count is 0, so a block that parks a NaNVM
 *   copy there gives back the copy's root before it is linked.
 * - **Misuse traps, and L0's failures fail.** A capacity past what a
 *   block holds is out of memory, a header whose length is past its
 *   capacity is no value, and `item` at or past the end fails as L0's does,
 *   `not an index`.
 *
 * @module
 *
 * @import { Module, Term } from '../../types.ts'
 */

import { memory, ref } from '../../l0/module.f.js'
import {
    add, and, bool, call, eq, fn, if_, int, le, let_, loop, lt, make, misuse, n, next, only, or, own, seal, shl, shr,
    slot, trap, u, unit, unseal,
} from '../../module.f.js'
import { any, defines, nanvmKinds, nibbleKind, scalarKind } from '../any/module.f.js'
import { blockTerm, isIrStringTerm, isNumberTerm, isRefTerm } from '../box/module.f.js'
import { iface as heapIface } from '../heap/module.f.js'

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

/** The kind of a reference's bits: NaNVM's nibbles, 9 a string of the IR heap, 11 an array of it. */
const refKind = nibbleKind([...nanvmKinds, /** @type {const} */ ([9n, 4n]), /** @type {const} */ ([11n, 6n])])

/**
 * Arrays in the IR heap, over the Heap interface and L0's Memory, and
 * NaNVM's `Ref` for the references that stay NaNVM's.
 *
 * @type {Module}
 */
export const arrays = {
    imports: [ref, ['Heap', heapIface], memory],
    defines,
    functions: [
        ['isRef', fn([['b', u(64)]], bool, b => isRefTerm(b))],
        // Hooks over bits: a string or an array of the IR heap counts through the Heap, every other reference through Ref.
        ['dup', fn([['b', u(64)]], u(64), b => if_(call('self', 'isRef', [b]),
            if_(isIrStringTerm(b), let_('counted', call('Heap', 'dup', [b]), () => b),
                if_(isIrArrayTerm(b), let_('counted', call('Heap', 'dup', [b]), () => b), call('Ref', 'dup_ref', [b]))),
            b))],
        // The last drop of an array drops each of its items, then frees its block.
        ['drop', fn([['b', u(64)]], unit, b => if_(call('self', 'isRef', [b]),
            if_(isIrStringTerm(b), if_(call('Heap', 'drop', [b]), call('Heap', 'free', [b]), make([])),
                if_(isIrArrayTerm(b),
                    if_(call('Heap', 'drop', [b]),
                        let_('released', call('self', 'release_slots', [blockTerm(b)]), () => call('Heap', 'free', [b])),
                        make([])),
                    call('Ref', 'drop_ref', [b]))),
            make([])))],
        ['kind', fn([['v', any]], int(0n, 8n), v => let_('b', unseal(v), b =>
            if_(isNumberTerm(b), n(3n),
                if_(eq(and(b, n(1n)), n(1n)), n(5n),
                    if_(call('self', 'isRef', [b]), refKind(b),
                        if_(eq(and(b, n(0xCn)), n(0n)), scalarKind(b), n(4n)))))))],
        // An item's owner, moved into the slot at `a`.
        ['store_owned', slot('store', fn([['a', address], own('v', any)], unit, (a, v) => call('Memory', 'store64', [a, ['op', 'release', [v]]])))],
        // A new owner of the item in the slot at `a`.
        ['load_dup', slot('load', fn([['a', address]], any, a => seal(any, call('self', 'dup', [memoryOf('load64', [a])]))))],
        // Each owner that the block at `p` holds, given up onto the worklist `head`: an array whose count that takes
        // to 0 goes on top of the list, linked through its `+8` word, and any other owner is dropped.
        ['release_items', slot('drop', fn([['p', address], ['head', u(64)]], u(64), (p, head) => sizes(p, len =>
            loop('slot', [['j', items, n(0n)], ['top', u(64), head]], (j, h) => if_(lt(j, len),
                let_('item', memoryOf('load64', [slotOf(p, j)]), x =>
                    if_(isIrArrayTerm(x),
                        let_('rest', if_(call('Heap', 'drop', [x]), let_('linked', memoryOf('store64', [past(blockTerm(x), n(8n)), h]), () => x), h), rest =>
                            next('slot', [['j', add(j, n(1n))], ['top', rest]])),
                        let_('dropped', call('self', 'drop', [memoryOf('load64', [slotOf(p, j)])]), () => next('slot', [['j', add(j, n(1n))], ['top', h]])))),
                h)))))],
        // Each owner that the block at `p` holds, given up, and each array that only these held, freed in turn
        // through the worklist, so a release takes no call per level of nesting.
        ['release_slots', fn([['p', address]], unit, p =>
            loop('tree', [['head', u(64), call('self', 'release_items', [p, n(0n)])]], h => if_(eq(h, n(0n)), make([]),
                let_('next', memoryOf('load64', [past(blockTerm(h), n(8n))]), nx =>
                    let_('rest', call('self', 'release_items', [blockTerm(h), nx]), rest =>
                        let_('freed', call('Heap', 'free', [h]), () => next('tree', [['head', rest]])))))))],
        ['begin_array', fn([['n', index]], array, k => if_(le(k, n(most)), fresh(k, n(0n), a => a), misuse('out of memory')))],
        ['push', fn([own('b', array), own('v', any)], array, (b, v) => let_('p', call('Heap', 'check', [unseal(b)]), p => sizes(p, (len, cap) =>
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
        ['push_all', fn([own('b', array), ['a', array]], array, (b, a) => let_('pa', call('Heap', 'check', [unseal(a)]), pa => sizes(pa, alen =>
            loop('item', [['j', items, n(0n)], ['acc', array, b]], (j, acc) => if_(lt(j, alen),
                let_('loaded', call('self', 'load_dup', [slotOf(pa, j)]), x =>
                    let_('pushed', call('self', 'push', [acc, x]), next_ => next('item', [['j', add(j, n(1n))], ['acc', next_]]))),
                acc)))))],
        ['seal', fn([own('b', array)], array, b => b)],
        ['length', fn([['a', array]], index, a => let_('p', call('Heap', 'check', [unseal(a)]), p => sizes(p, len => len)))],
        ['item', fn([['a', array], ['i', index]], any, (a, i) => let_('p', call('Heap', 'check', [unseal(a)]), p => sizes(p, len =>
            if_(lt(i, len), call('self', 'load_dup', [slotOf(p, i)]), trap('not an index')))))],
        // Owned-stage helpers for proofs: a copy of a borrowed value, and the drop of an owned one.
        ['keep', fn([['v', any]], any, v => v)],
        ['forget', fn([own('v', any)], u(8), () => n(1n))],
    ],
    exports: ['kind', 'begin_array', 'push', 'push_all', 'seal', 'length', 'item', 'keep', 'forget'],
}
