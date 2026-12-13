/**
 * Arrays and objects in the IR heap
 * ([containers.md](../../../../doc/sasha-gil/ir/containers.md), choices 5
 * to 7, step 2 of the no-Rust roadmap): an array is one block of the
 * Heap, whose box is `0x7FFB_0000_0000_0002 | p`, kind nibble 11. Its
 * functions live in Any's module that holds arrays, {@link withArrays}
 * and {@link checkedWithArrays} for a debug build, since the last drop of
 * an array, which Any's hook makes, drops each of its items first: a
 * reference of nibble 11 counts through the Heap, is L0's kind 6, and is
 * the same as another where their boxes are one, or where one is the NaNVM
 * copy that the other keeps. A program links it with `containers: true`, the default,
 * calling the builder's functions through {@link iface}, and L0's
 * Containers' `length`, `item`, `push_all`, `find`, `key` and `join`
 * through functions of the same names that take a container of either
 * heap.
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
 * - **An object is a key list** (the objects PR's layout, option A,
 *   picked 2026-12-05): a block of type `0x70` whose box is
 *   `0x7FFC_0000_0000_0002 | p`, kind nibble 12, laid out as an array's,
 *   with two slots per property, the key and then its value, in insertion
 *   order, so the recount, the release and the worklist walk its slots as
 *   an array's. `object_push` keeps a key's first place and takes its last
 *   value, as L0's builder does, and `find` walks the keys: the same bits
 *   first, and where either key is not a short box, its units through L0's
 *   String `length` and `unit`, which `linkString` sends to String's IR
 *   path. `length`, `item` and `key` read an object's properties, and an
 *   object crosses into NaNVM as a copy that it keeps, as an array does,
 *   through `nanvm_object`. A host object at entry is the other way:
 *   `ir_object` copies a NaNVM object into one of the IR heap (nested
 *   objects too; other values stay), and linked programs export it as
 *   `any.ir_object` so the loader admits before the export runs
 *   ([containers.md, OQ1](../../../../doc/sasha-gil/ir/containers.md#open-questions)).
 *   No hash index: a header word can take one later without a new layout.
 * - **`join` of an array of the IR heap joins in the IR heap** (the
 *   roadmap's `join` step): a first walk checks that each item is a
 *   string and sums the units, and a result of more than 2 units is one
 *   new long-string block, of type `0x40`, that a second walk writes each
 *   part and separator into once, a long string's units by one `copy` and
 *   a short box's or a NaNVM string's unit by unit. A result of 2 units at
 *   most is the `concat` of the parts, a short box or empty, as NaNVM's
 *   emit policy B makes it. The result is the IR's even where a part is
 *   NaNVM's, since its units are copied either way. An array of NaNVM's
 *   goes to NaNVM's `join`, its separator crossed. L1's bodies still build
 *   NaNVM arrays, so an array's `toString` still joins in NaNVM.
 * - **Misuse traps, and L0's failures fail.** A capacity past what a
 *   block holds is out of memory, a header whose length is past its
 *   capacity is no value, and `item` at or past the end fails as L0's does,
 *   `not an index`.
 *
 * @module
 *
 * @import { Fn, Interface, Module, Sealed, Term } from '../../types.ts'
 */

import { builder, container, l0, memory, object, string, units } from '../../l0/module.f.js'
import {
    add, and, bool, call, cast, eq, false_, fn, i, if_, int, le, let_, loop, lt, make, mayFail, misuse, n, ne, next, only, or, own, seal, shl,
    shr, signature, slot, sub, trap, true_, u, unit, unseal,
} from '../../module.f.js'
import { any, heapModules, stringNibbles } from '../any/module.f.js'
import { EMPTY, IR_STRING, blockTerm, isIrStringTerm, isStaticStringTerm, isShortBigintTerm } from '../box/module.f.js'
import { functions as bigintFunctions, imports as bigintImports, isIrBigintTerm, nanvmThrow, rows as bigintRows } from '../bigint/module.f.js'
import { functions as numberFunctions, rows as numberRows } from '../number/module.f.js'
import { most as unitsMost } from '../string/heap.f.js'
import { isShortBits, stringImport } from '../string/ir.f.js'

/**
 * The box of an array in the IR heap whose block is at address 0: a
 * reference whose kind nibble is 11
 * ([long-strings.md, choice 3](../../../../doc/sasha-gil/ir/long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)).
 */
export const IR_ARRAY = /** @type {const} */ (0x7FFB_0000_0000_0002n)

/**
 * The box of an object in the IR heap whose block is at address 0: a
 * reference whose kind nibble is 12.
 */
export const IR_OBJECT = /** @type {const} */ (0x7FFC_0000_0000_0002n)

/** The type of an object's block, which `alloc` takes: L0's kind 7 in the high nibble. */
export const objectType = /** @type {const} */ (0x70n)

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

/** A slot of a key in an object's block, as a walk two slots at a time takes it: one past the last item at most. */
const keySlot = int(0n, most + 1n)

/** A string's length in units, which a block of the IR heap holds at most {@link unitsMost} of. */
const textLength = int(0n, unitsMost)

/** The type of a long string's block: L0's kind 4 in the high nibble. */
const stringType = /** @type {const} */ (0x40n)

/** L0's Memory's function `name` of `args`, which the emitter writes as an instruction. @type {(name: string, args: readonly Term[]) => Term} */
export const memoryOf = (name, args) => call('Memory', name, args)

/** The address `offset` bytes past `base`, which the mask keeps a `u(32)`. @type {(base: Term, offset: Term) => Term} */
export const past = (base, offset) => and(add(base, offset), n(0xFFFF_FFFFn))

/** The address of slot `i` of the block at `p`. @type {(p: Term, i: Term) => Term} */
export const slotOf = (p, i) => past(p, add(n(16n), shl(i, n(3n))))

/** Whether the bits of a reference are an array of the IR heap: its kind nibble is 11. @type {(b: Term) => Term} */
export const isIrArrayTerm = b => eq(and(b, n(KIND)), n(IR_ARRAY & KIND))

/** Whether the bits of a reference are an object of the IR heap: its kind nibble is 12. @type {(b: Term) => Term} */
const isIrObjectTerm = b => eq(and(b, n(KIND)), n(IR_OBJECT & KIND))

/** Whether the bits of a reference are a container of the IR heap, an array or an object. @type {(b: Term) => Term} */
export const isIrContainerTerm = b => if_(isIrArrayTerm(b), true_, isIrObjectTerm(b))

/** The most properties that an object's block holds: two slots each, a key and its value. */
const mostProperties = /** @type {const} */ (0x0FFF_FFFEn)

/** The block's header word: its capacity in the high 32 bits, its length in the low. @type {(cap: Term, len: Term) => Term} */
export const header = (cap, len) => or(shl(cap, n(32n)), len)

/**
 * A new container of the sealed type `t`, whose box is `box |
 * p` and whose block's type is `type`.
 *
 * @type {(t: Sealed, box: bigint, type: bigint) => (cap: Term, len: Term, body: (a: Term, q: Term) => Term) => Term}
 */
const freshOf = (t, box, type) => (cap, len, body) =>
    let_('made', seal(t, or(n(box), call('Heap', 'alloc', [n(type), add(n(16n), shl(cap, n(3n)))]))), a =>
        let_('q', blockTerm(unseal(a)), q =>
            let_('header', memoryOf('store64', [q, header(cap, len)]), () =>
                let_('parked', memoryOf('store64', [past(q, n(8n)), n(0n)]), () => body(a, q)))))

/**
 * A new array of capacity `cap`, of {@link most} at most, and length
 * `len`, sealed straight from `alloc`, which answers its first owner; its
 * header written, and `body` of the array and its block's address.
 *
 * @type {(cap: Term, len: Term, body: (a: Term, q: Term) => Term) => Term}
 */
const fresh = (cap, len, body) => freshOf(array, IR_ARRAY, arrayType)(cap, len, body)

/**
 * A new object of the IR heap of `cap` slots, of which `len` are filled,
 * two per property, the key and then its value, as {@link fresh} makes an
 * array.
 *
 * @type {(cap: Term, len: Term, body: (a: Term, q: Term) => Term) => Term}
 */
const freshObject = (cap, len, body) => freshOf(object, IR_OBJECT, objectType)(cap, len, body)

/**
 * `body` of the length and the capacity of the block at `p`, each checked:
 * a capacity past {@link most} or a length past it is forged.
 *
 * @type {(p: Term, body: (len: Term, cap: Term) => Term) => Term}
 */
export const sizes = (p, body) => let_('word', memoryOf('load64', [p]), w =>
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
export const withKept = (p, then, none) => keptOf(p, (w, h) => if_(eq(w, n(0n)), none,
    if_(eq(call('Heap', 'parked', [h]), n(0n)), none, then(h))))

/** L0's Containers, which the functions call for an array of NaNVM's. */
const nanvm = /** @type {readonly [string, Interface]} */ (l0.find(([k]) => k === 'Containers'))

/**
 * The functions that a program's arrays of the IR heap call, which the
 * lowering writes with `containers: true`, the default, and which Any's module that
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
        ['object_begin', signature([['n', index]], object)],
        ['object_push', mayFail(signature([own('b', object), own('k', string), own('v', any)], object))],
        ['object_seal', signature([own('b', object)], object)],
    ],
}

/**
 * The functions of the arrays of the IR heap, of the box check `block`
 * that the hooks take and the test `holder` of the bits of a reference
 * whose block holds slots, in Any's module that holds them: the slot
 * functions; the builder's, {@link iface}; and in place of L0's
 * Containers' `length`, `item` and `push_all`, which a program and L1's
 * bodies call, functions of the same names that take an array of either
 * heap, and answer NaNVM's for an array, or an object, of NaNVM's.
 *
 * `held` crosses the bits of a reference into the IR heap whose block
 * holds slots but is neither an array's nor an object's.
 *
 * @type {(block: (b: Term) => Term, holder: (b: Term) => Term, held: (b: Term) => Term) => readonly (readonly [string, Fn])[]}
 */
const functionsOf = (block, holder, held) => [
    // An item's owner, moved into the slot at `a`.
    ['store_owned', slot('store', fn([['a', address], own('v', any)], unit, (a, v) => call('Memory', 'store64', [a, ['op', 'release', [v]]])))],
    // A new owner of the item in the slot at `a`.
    ['load_dup', slot('load', fn([['a', address]], any, a => seal(any, call('self', 'dup', [memoryOf('load64', [a])]))))],
    // A new owner of the key in the slot at `a` of an object's block.
    ['load_key', slot('load', fn([['a', address]], string, a => seal(string, call('self', 'dup', [memoryOf('load64', [a])]))))],
    // The owner in the slot at `a`, given up, before the slot takes another.
    ['drop_owned', slot('drop', fn([['a', address]], unit, a => call('self', 'drop', [memoryOf('load64', [a])])))],
    // Each owner that the block at `p` holds, given up onto the worklist `head`: an array of the IR heap whose count
    // that takes to 0 gives up its NaNVM copy and goes on top of the list, linked through its `+8` word, and any other owner is dropped.
    ['release_items', slot('drop', fn([['p', address], ['head', u(64)]], u(64), (p, head) => sizes(p, len =>
        loop('slot', [['j', items, n(0n)], ['top', u(64), head]], (j, h) => if_(lt(j, len),
            let_('item', memoryOf('load64', [slotOf(p, j)]), x =>
                // a number's bits may carry any nibble, so only a reference is a container's box
                if_(if_(call('self', 'isRef', [x]), holder(x), false_),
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
    // A new owner of the NaNVM copy of an object that the root of `h` parks.
    ['kept_object', slot('load', fn([['h', handle]], object, h => seal(object, call('self', 'dup', [call('Heap', 'parked', [h])]))))],
    // The bits of the NaNVM copy that the reference into the IR heap `b` keeps, or 0: a string keeps none.
    ['kept_bits', fn([['b', u(64)]], u(64), b => if_(holder(b),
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
    // The NaNVM copy of the object of the IR heap whose box is `b`, which the caller keeps, as `nanvm_copy` answers
    // an array's.
    ['nanvm_object', fn([['b', u(64)]], object, b => let_('p', call('Heap', 'check', [block(b)]), p =>
        withKept(p, h => call('self', 'kept_object', [h]), call('self', 'nanvm_made_object', [p]))))],
    // A new NaNVM copy of the object at `p`, each key and value crossed, kept by the object.
    ['nanvm_made_object', fn([['p', address]], object, p => sizes(p, len =>
        cast(object, call('Containers', 'seal', [loop('property', [['j', keySlot, n(0n)], ['acc', builder, call('Containers', 'begin_object', [shr(len, n(1n))])]], (j, acc) =>
            if_(lt(j, len),
                let_('key', call('self', 'load_key', [slotOf(p, j)]), k => let_('keyed', call('self', 'nanvm_key', [k]), kc =>
                    let_('value', call('self', 'load_dup', [slotOf(p, add(j, n(1n)))]), x => let_('crossed', call('self', 'nanvm_item', [x]), c =>
                        let_('pushed', call('Containers', 'push_property', [acc, kc, c]), next_ => next('property', [['j', add(j, n(2n))], ['acc', next_]])))))),
                acc))]), 'object_copy', c => let_('kept', call('self', 'keep_copy', [p, c]), () => c))))],
    // An owned key after it crosses into NaNVM: a long string of the IR heap as a NaNVM string of its units.
    ['nanvm_key', fn([own('k', string)], string, k => cast(string, call('self', 'nanvm_item', [k]), 'nanvm_string', x => x))],
    // An owned item after it crosses into NaNVM: a bigint of the IR, short or long, as a NaNVM bigint, an array or an object of the IR
    // heap as its copy, a long string of the IR heap as a NaNVM string of its units, another block that holds slots
    // as `held` crosses it, and any other as itself, so that NaNVM never holds a reference it cannot read.
    ['nanvm_item', fn([own('v', any)], any, v => let_('bits', unseal(v), b => if_(isShortBigintTerm(b), call('self', 'nanvm_bigint', [b]), if_(if_(isStaticStringTerm(b), true_, call('self', 'isRef', [b])),
        if_(isIrArrayTerm(b), call('self', 'nanvm_copy', [b]),
        if_(isIrObjectTerm(b), call('self', 'nanvm_object', [b]),
        if_(isIrBigintTerm(b), call('self', 'nanvm_bigint', [b]),
            if_(isIrStringTerm(b),
                let_('ps', if_(isStaticStringTerm(b), blockTerm(b), call('Heap', 'check', [block(b)])), ps => let_('units', memoryOf('load32', [ps]), len =>
                    // a length past the most units is forged
                    if_(le(len, n(unitsMost)), call('Units', 'make_string', [or(ps, n(4n)), len]), misuse('not a value')))),
                if_(holder(b), held(b), v))))),
        v))))],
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
    // Whether the key in the slot at `a` has the units of `k`.
    ['same_key', fn([['a', address], ['k', string]], bool, (a, k) => let_('key', call('self', 'load_key', [a]), key =>
        let_('size', call('String', 'length', [key]), size => if_(ne(size, call('String', 'length', [k])), false_,
            loop('unit', [['u', index, n(0n)]], u_ => if_(lt(u_, size),
                if_(eq(call('String', 'unit', [key, u_]), call('String', 'unit', [k, u_])), next('unit', [['u', add(u_, n(1n))]]), false_),
                true_))))))],
    // The slot of the key `k` among the first `len` slots of the object's block at `p`, or `len` where it has none:
    // the same bits first, and the units where either key is not a short box, since a short box is the one box of
    // its units (#4315's literals keep that).
    ['find_slot', fn([['p', address], ['len', items], ['k', string]], items, (p, len, k) => let_('probe', unseal(k), kb =>
        loop('key', [['j', keySlot, n(0n)]], j => if_(lt(j, len),
            let_('at', memoryOf('load64', [slotOf(p, j)]), x => if_(eq(x, kb), j,
                if_(if_(isShortBits(x), isShortBits(kb), false_), next('key', [['j', add(j, n(2n))]]),
                    if_(call('self', 'same_key', [slotOf(p, j), k]), j, next('key', [['j', add(j, n(2n))]]))))),
            len))))],
    ['object_begin', fn([['n', index]], object, k => if_(le(k, n(mostProperties)), freshObject(shl(k, n(1n)), n(0n), o => o), misuse('out of memory')))],
    // The property `k` of the value `v`: a key that the object has keeps its place and takes `v`, as L0's builder
    // keeps a key's first place and its last value, and a new key goes last, the block growing as an array's does.
    ['object_push', fn([own('b', object), own('k', string), own('v', any)], object, (b, k, v) => let_('p', call('Heap', 'check', [block(unseal(b))]), p => sizes(p, (len, cap) =>
        let_('slot', call('self', 'find_slot', [p, len, k]), j => if_(lt(j, len),
            let_('dropped', call('self', 'drop_owned', [slotOf(p, add(j, n(1n)))]), () =>
                let_('stored', call('self', 'store_owned', [slotOf(p, add(j, n(1n))), v]), () => b)),
            let_('need', add(len, n(2n)), need => if_(le(need, cap),
                let_('keyed', call('self', 'store_owned', [slotOf(p, len), k]), () =>
                    let_('stored', call('self', 'store_owned', [slotOf(p, add(len, n(1n))), v]), () =>
                        let_('counted', memoryOf('store32', [p, need]), () => b))),
                let_('cap2', grown(cap, need), cap2 => if_(le(cap2, n(most)),
                    freshObject(cap2, need, (c, q) =>
                        let_('moved', memoryOf('copy', [past(q, n(16n)), past(p, n(16n)), shl(len, n(3n))]), () =>
                            let_('keyed', call('self', 'store_owned', [slotOf(q, len), k]), () =>
                                let_('stored', call('self', 'store_owned', [slotOf(q, add(len, n(1n))), v]), () =>
                                    // the old block keeps no owner: its drop frees it alone
                                    let_('emptied', memoryOf('store32', [p, n(0n)]), () => c))))),
                    misuse('out of memory'))))))))))],
    ['object_seal', fn([own('b', object)], object, b => b)],
    // A value after a host object is admitted: a NaNVM object becomes an IR one, nested the same way; every other
    // value, including a host array, stays.
    ['ir_value', fn([own('v', any)], any, v => if_(isIrObjectTerm(unseal(v)), v,
        if_(eq(call('self', 'kind', [v]), n(7n)),
            cast(object, v, 'nested', o => call('self', 'ir_object', [o])),
            v)))],
    // A host object at entry: already of the IR heap, or a NaNVM object copied into one, each property admitted,
    // then the NaNVM original dropped.
    ['ir_object', fn([own('o', object)], object, o => if_(isIrObjectTerm(unseal(o)), o,
        let_('len', call('self', 'length', [o]), len =>
            let_('built', loop('prop', [['j', index, n(0n)], ['acc', object, call('self', 'object_begin', [len])]], (j, acc) =>
                if_(lt(j, len),
                    let_('k', call('self', 'key', [o, j]), k =>
                        let_('v', call('self', 'item', [o, j]), x =>
                            let_('admitted', call('self', 'ir_value', [x]), v =>
                                let_('pushed', call('self', 'object_push', [acc, k, v]), next_ =>
                                    next('prop', [['j', add(j, n(1n))], ['acc', next_]]))))),
                    call('self', 'object_seal', [acc]))), sealed =>
                let_('gone', cast(any, o, 'host', v => call('self', 'forget', [v])), () => sealed)))))],
    // L0's Containers' `find` and `key`, over an object of either heap: a key of the IR heap crosses to find it in
    // NaNVM's.
    ['find', fn([['o', object], ['k', string]], i(32), (o, k) => if_(isIrObjectTerm(unseal(o)),
        let_('p', call('Heap', 'check', [block(unseal(o))]), p => sizes(p, len =>
            let_('slot', call('self', 'find_slot', [p, len, k]), j => if_(lt(j, len), shr(j, n(1n)), n(-1n))))),
        let_('crossed', call('self', 'nanvm_key', [k]), kc => call('Containers', 'find', [o, kc]))))],
    ['key', fn([['o', object], ['i', index]], string, (o, i_) => if_(isIrObjectTerm(unseal(o)),
        let_('p', call('Heap', 'check', [block(unseal(o))]), p => sizes(p, len =>
            if_(lt(shl(i_, n(1n)), len), call('self', 'load_key', [slotOf(p, shl(i_, n(1n)))]), trap('not an index')))),
        call('Containers', 'key', [o, i_])))],
    // The units of the string `t`, of `len` units, written at `to`: a block's by one `copy`, and a short box's or
    // NaNVM's string's one by one.
    ['put_text', fn([['to', address], ['t', string], ['len', index]], unit, (to, t, len) => let_('tb', unseal(t), tb =>
        if_(if_(call('self', 'isRef', [tb]), isIrStringTerm(tb), false_), memoryOf('copy', [to, or(call('Heap', 'check', [tb]), n(4n)), shl(len, n(1n))]),
            loop('put', [['u', index, n(0n)]], u_ => if_(lt(u_, len),
                let_('put_unit', memoryOf('store16', [past(to, shl(u_, n(1n))), call('String', 'unit', [t, u_])]), () =>
                    next('put', [['u', add(u_, n(1n))]])),
                make([]))))))],
    // The units that `join` makes of the `len` items of the array's block at `p` and a separator of `gap` units: each
    // item is a string, and more than a block holds is out of memory.
    ['join_length', fn([['p', address], ['len', items], ['gap', index]], textLength, (p, len, gap) =>
        loop('measure', [['j', items, n(0n)], ['total', textLength, n(0n)]], (j, total) => if_(lt(j, len),
            let_('part', call('self', 'load_dup', [slotOf(p, j)]), x => cast(string, x, 'text', t =>
                // each length is checked against the room left before it is added, so no sum passes 32 bits
                let_('room', sub(n(unitsMost), total), room => let_('spacing', if_(eq(j, n(0n)), n(0n), gap), sp =>
                    if_(le(sp, room), let_('plen', call('String', 'length', [t]), l => if_(le(l, sub(room, sp)),
                        // the sum is within `unitsMost` now, and the test only narrows its type
                        let_('sum', add(add(total, sp), l), sum => if_(le(sum, n(unitsMost)), next('measure', [['j', add(j, n(1n))], ['total', sum]]),
                            misuse('out of memory'))),
                        misuse('out of memory'))),
                        misuse('out of memory')))))),
            total)))],
    // The `concat` of the `len` items of the array's block at `p`, with the separator `s` between two: a string of
    // 2 units at most, which `concat` makes a short box, or empty.
    ['join_few', fn([['p', address], ['len', items], ['s', string]], string, (p, len, s) =>
        loop('few', [['j', items, n(0n)], ['acc', string, seal(string, n(EMPTY))]], (j, acc) => if_(lt(j, len),
            let_('few_part', call('self', 'load_dup', [slotOf(p, j)]), x => cast(string, x, 'few_text', t =>
                let_('spaced', if_(eq(j, n(0n)), acc, call('String', 'concat', [acc, s])), sp =>
                    let_('joined', call('String', 'concat', [sp, t]), jn => next('few', [['j', add(j, n(1n))], ['acc', jn]]))))),
            acc)))],
    // The same in a new block of `total` units, of 3 or more, that each item and separator is written into once.
    ['join_block', fn([['p', address], ['len', items], ['s', string], ['gap', index], ['total', textLength]], string, (p, len, s, gap, total) =>
        let_('made', seal(string, or(n(IR_STRING), call('Heap', 'alloc', [n(stringType), add(shl(total, n(1n)), n(4n))]))), r =>
            let_('q', blockTerm(unseal(r)), q => let_('sized', memoryOf('store32', [q, total]), () =>
                let_('written', loop('write', [['j', items, n(0n)], ['at', address, or(q, n(4n))]], (j, at) => if_(lt(j, len),
                    let_('gapped', if_(eq(j, n(0n)), at, let_('sep', call('self', 'put_text', [at, s, gap]), () => past(at, shl(gap, n(1n))))), g =>
                        let_('write_part', call('self', 'load_dup', [slotOf(p, j)]), x => cast(string, x, 'write_text', t =>
                            let_('plen', call('String', 'length', [t]), plen =>
                                let_('wrote', call('self', 'put_text', [g, t, plen]), () =>
                                    next('write', [['j', add(j, n(1n))], ['at', past(g, shl(plen, n(1n)))]])))))),
                    make([]))), () => r)))))],
    // L0's `join` over an array of either heap: of the IR heap, a string of 2 units at most is `join_few`'s and a
    // longer one `join_block`'s; of NaNVM's, NaNVM's `join`, with the separator crossed.
    ['join', fn([['parts', array], ['separator', string]], string, (a, s) => if_(isIrArrayTerm(unseal(a)),
        let_('jp', call('Heap', 'check', [block(unseal(a))]), p => sizes(p, len =>
            let_('gap', call('String', 'length', [s]), gap => let_('total', call('self', 'join_length', [p, len, gap]), total =>
                if_(le(total, n(2n)), call('self', 'join_few', [p, len, s]), call('self', 'join_block', [p, len, s, gap, total])))))),
        let_('crossed_separator', call('self', 'nanvm_key', [s]), sc => call('Containers', 'join', [a, sc]))))],
    // L0's Containers' `length`, `item` and `push_all`, over an array of either heap.
    ['length', fn([['c', container]], index, c => if_(isIrArrayTerm(unseal(c)),
        let_('p', call('Heap', 'check', [block(unseal(c))]), p => sizes(p, len => len)),
        if_(isIrObjectTerm(unseal(c)),
            let_('po', call('Heap', 'check', [block(unseal(c))]), po => sizes(po, slots => shr(slots, n(1n)))),
            call('Containers', 'length', [c]))))],
    // An object's item `i` is the value of its property `i`.
    ['item', fn([['c', container], ['i', index]], any, (c, i_) => if_(isIrArrayTerm(unseal(c)),
        let_('p', call('Heap', 'check', [block(unseal(c))]), p => sizes(p, len =>
            if_(lt(i_, len), call('self', 'load_dup', [slotOf(p, i_)]), trap('not an index')))),
        if_(isIrObjectTerm(unseal(c)),
            let_('po', call('Heap', 'check', [block(unseal(c))]), po => sizes(po, slots =>
                if_(lt(shl(i_, n(1n)), slots), call('self', 'load_dup', [slotOf(po, add(shl(i_, n(1n)), n(1n)))]), trap('not an index')))),
            call('Containers', 'item', [c, i_]))))],
    // The item `i` of an array of either heap, crossed as a host reads it: the host's reader of a call's arguments
    // (no-Rust 7b1, host-boundary-inventory.md D1 B), so a host callee reads the IR array it borrows, item by item.
    ['host_item', fn([['a', array], ['i', index]], any, (a, i_) => if_(isIrArrayTerm(unseal(a)),
        let_('p', call('Heap', 'check', [block(unseal(a))]), p => sizes(p, len =>
            if_(lt(i_, len), call('self', 'nanvm_item', [call('self', 'load_dup', [slotOf(p, i_)])]), trap('not an index')))),
        call('Containers', 'item', [a, i_])))],
    // `v` crossed as a host reads it: the host's reader of a value that it takes over, such as a thrown one (no-Rust
    // 7b3).
    ['host_value', fn([own('v', any)], any, v => call('self', 'nanvm_item', [v]))],
    // The readers of a value that the host reads as it is (no-Rust 7c1, host-boundary-inventory.md D1 B): what kind
    // of the IR's it is, 0 for none, which the host reads itself (a scalar, a short string, a host's reference), 1 for
    // a string of the IR's units (static or of the IR heap), 2 for an array and 3 for an object of the IR heap, 5 for
    // a long bigint of the IR heap, whose limbs the host reads in place (no-Rust 7e5), and 4 for any other, such as a
    // function, which the host reads as `host_crossed` crosses it.
    ['host_kind', fn([['v', any]], int(0n, 5n), v => let_('kb', unseal(v), b => if_(isShortBigintTerm(b), n(4n),
        if_(isStaticStringTerm(b), n(1n),
            if_(call('self', 'isRef', [b]),
                if_(isIrStringTerm(b), n(1n), if_(isIrArrayTerm(b), n(2n), if_(isIrObjectTerm(b), n(3n), if_(isIrBigintTerm(b), n(5n), n(4n))))),
                n(0n))))))],
    // The address of the first unit of a string of the IR's units, which the host reads from the memory, and their
    // count: a length past the most units is forged.
    ['host_units', fn([['s', any]], address, s => let_('ub', unseal(s), b =>
        or(if_(isStaticStringTerm(b), blockTerm(b), call('Heap', 'check', [block(b)])), n(4n))))],
    ['host_units_length', fn([['s', any]], u(32), s => let_('lb', unseal(s), b =>
        let_('lp', if_(isStaticStringTerm(b), blockTerm(b), call('Heap', 'check', [block(b)])), ps =>
            let_('lu', memoryOf('load32', [ps]), len => if_(le(len, n(unitsMost)), len, misuse('not a value'))))))],
    // A new owner of the item `i` of an array of the IR heap, or of the value of the property `i` of an object of it,
    // as it is: the host reads it with these readers and forgets it.
    ['host_raw_item', fn([['c', container], ['i', index]], any, (c, i_) => if_(isIrArrayTerm(unseal(c)),
        let_('rp', call('Heap', 'check', [block(unseal(c))]), p => sizes(p, len =>
            if_(lt(i_, len), call('self', 'load_dup', [slotOf(p, i_)]), trap('not an index')))),
        let_('ro', call('Heap', 'check', [block(unseal(c))]), po => sizes(po, slots =>
            if_(lt(shl(i_, n(1n)), slots), call('self', 'load_dup', [slotOf(po, add(shl(i_, n(1n)), n(1n)))]), trap('not an index'))))))],
    // A new owner of the key of the property `i` of an object of the IR heap, as it is.
    ['host_raw_key', fn([['o', object], ['i', index]], string, (o, i_) =>
        let_('ko', call('Heap', 'check', [block(unseal(o))]), po => sizes(po, slots =>
            if_(lt(shl(i_, n(1n)), slots), call('self', 'load_key', [slotOf(po, shl(i_, n(1n)))]), trap('not an index')))))],
    // A new owner of `v` crossed as a host reads it, for a kind that the host does not read itself (4).
    ['host_crossed', fn([['v', any]], any, v => call('self', 'nanvm_item', [call('self', 'keep', [v])]))],
    // The host's admission of its values (no-Rust 7c2, host-boundary-inventory.md D3, D9): a new string of the IR
    // heap of `len` units, which the host writes at `host_units` before the string is read, and a new owner of `v`,
    // for a value that the host admits again in the same pass. A length past the most units is out of memory.
    ['host_string', fn([['len', u(32)]], string, len => if_(le(len, n(unitsMost)),
        let_('hs', seal(string, or(n(IR_STRING), call('Heap', 'alloc', [n(stringType), add(shl(len, n(1n)), n(4n))]))), r =>
            let_('hsized', memoryOf('store32', [blockTerm(unseal(r)), len]), () => r)),
        misuse('out of memory')))],
    ['host_dup', fn([['v', any]], any, v => call('self', 'keep', [v]))],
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
 * What the IR heap holds where it holds arrays, and `more`: long strings,
 * of nibble 9, and arrays and objects, of nibbles 11 and 12, whose last
 * drop gives up each item first, and whose identity is their box, then
 * `more`'s nibbles, interfaces, functions and exports. `holder` tests the
 * bits of a reference whose block holds slots, as an array's does, and
 * `held` crosses one of those that is neither an array nor an object.
 * `thrown` throws a bigint row's error text: NaNVM's `Functions.throw` by
 * default, and Any's own `throw` where Any holds throws (no-Rust 7d2).
 *
 * @type {(holder: (b: Term) => Term, more: Omit<import('../any/module.f.js').HeapHolds, 'released' | 'same'>, held: (b: Term) => Term, thrown?: (v: Term) => Term) => import('../any/module.f.js').HeapHolds}
 */
export const holdsOf = (holder, more, held, thrown = nanvmThrow) => ({
    pairs: [...stringNibbles, [10n, 5n], [11n, 6n], [12n, 7n], ...more.pairs],
    released: (b, p) => if_(holder(b),
        let_('copied', call('self', 'release_copy', [blockTerm(p)]), () => call('self', 'release_slots', [blockTerm(p)])),
        make([])),
    same: b => call('self', 'kept_bits', [b]),
    imports: [memory, units, stringImport, nanvm, ...bigintImports, ...more.imports],
    functions: block => [...functionsOf(block, holder, held), ...bigintFunctions(block, thrown), ...numberFunctions(block), ...more.functions(block)],
    exports: [
        'root_constant', 'nanvm_copy', 'nanvm_object', 'ir_object', 'array_begin', 'array_push', 'array_append', 'array_seal',
        'object_begin', 'object_push', 'object_seal', 'length', 'item', 'host_item', 'host_value', 'host_kind', 'host_units', 'host_units_length', 'host_raw_item', 'host_raw_key', 'host_crossed', 'host_string', 'host_dup', 'push_all', 'find', 'key', 'join', ...bigintRows, 'bigint_length',
        'big_alloc', 'big_finish', 'host_big_count', 'host_big_sign', 'host_big_limbs',
        ...numberRows,
        ...more.exports,
    ],
})

/** What the IR heap holds where it holds arrays and nothing more. */
// Every block that holds slots here is an array's or an object's, so `held` is never reached.
const holds = holdsOf(isIrContainerTerm, { pairs: [], imports: [], functions: () => [], exports: [] }, () => misuse('not a value'))

/** Any's modules where the IR heap holds arrays: release and debug. */
const modules = heapModules(holds)

/**
 * Any's IR module where the IR heap holds long strings and arrays, which a
 * program links with `containers: true`, the default.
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
