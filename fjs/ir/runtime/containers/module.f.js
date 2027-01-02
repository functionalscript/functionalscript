/**
 * Arrays and objects in the IR heap
 * ([containers.md](../../../../doc/sasha-gil/ir/containers.md), choices 5
 * to 7, step 2 of the no-Rust roadmap): an array is one block of the
 * Heap, whose box is `0x7FFB_0000_0000_0002 | p`, kind nibble 11. Its
 * functions live in Any's module that holds arrays, {@link withArrays}
 * and {@link checkedWithArrays} for a debug build, since the last drop of
 * an array, which Any's hook makes, drops each of its items first: a
 * reference of nibble 11 counts through the Heap, is L0's kind 6, and is
 * the same as another where their boxes are one. A program links it,
 * calling the builder's functions through {@link iface}, and L0's
 * Containers' `length`, `item`, `find`, `key` and `join` through
 * functions of the same names that take a container of the IR heap: since
 * every value that a host hands in is copied into the IR (no-Rust 7e5),
 * any other is misuse (S2).
 *
 * - **A block** holds the length in its low 32 bits at `+0` and the
 *   capacity in the high 32, and from `+8` one 64-bit box per item, of
 *   which only the first `length` are owners.
 * - **The builder is the array's own owned box** (choice 7, revised
 *   2026-12-05), threaded through `array_push`: `array_begin(n)` answers
 *   a block of capacity `n` and length 0; `array_push` answers its builder
 *   where the block has room, and otherwise a box of a block of the largest of twice
 *   the capacity, the length needed and 4, into which the items move, with
 *   the old block left at length 0, so that its drop frees it and nothing
 *   else; `array_seal` answers its builder as it is.
 * - **An item's owner moves through slot functions** (choice 5):
 *   `store_owned` takes a value into a slot, `load_dup` answers a new
 *   owner of what a slot holds, and `release_slot` drops the owner in a
 *   slot. The checker takes their forms in them alone. An array whose
 *   count that drop takes to 0 waits on a worklist linked through its
 *   first slot, whose own owner is given up first, and `release_slots`
 *   drains the list, so the last drop of an array nested however deep
 *   takes no call per level.
 * - **No copy crosses into NaNVM** (S2 step 2b): an array used to cross
 *   as a NaNVM copy that it parked in a word of its own (choices 4 and
 *   9); a host now reads an array in place through the `host_*` readers.
 * - **An object is a key list** (the objects PR's layout, option A,
 *   picked 2026-12-05): a block of type `0x70` whose box is
 *   `0x7FFC_0000_0000_0002 | p`, kind nibble 12, laid out as an array's,
 *   with two slots per property, the key and then its value, in insertion
 *   order, so the recount, the release and the worklist walk its slots as
 *   an array's. `object_push` keeps a key's first place and takes its last
 *   value, as L0's builder does; `object_append` pushes the properties of
 *   an object, which it borrows, and copies its slots at once into an
 *   empty builder, as `{ ...o, k: v }` needs, with no key looked up; and `find` walks the keys: the same bits
 *   first, and where either key is not a short box, its units through L0's
 *   String `length` and `unit`, which `linkString` sends to String's IR
 *   path. `length`, `item` and `key` read an object's properties. A host
 *   object at entry is copied in by the host itself, through the builders
 *   (no-Rust 7c2); `ir_object` answers an object of the IR heap, and linked
 *   programs export it as `any.ir_object`
 *   ([containers.md, OQ1](../../../../doc/sasha-gil/ir/containers.md#open-questions)).
 *   No hash index: a header word can take one later without a new layout.
 * - **`join` of an array of the IR heap joins in the IR heap** (the
 *   roadmap's `join` step): a first walk checks that each item is a
 *   string and sums the units, and a result of more than 2 units is one
 *   new long-string block, of type `0x40`, that a second walk writes each
 *   part and separator into once, a long string's units by one `copy` and
 *   a short box's unit by unit. A result of 2 units at most is the
 *   `concat` of the parts, a short box or empty, as NaNVM's emit policy B
 *   makes it.
 * - **Misuse traps, and L0's failures fail.** A capacity past what a
 *   block holds is out of memory, a header whose length is past its
 *   capacity is no value, and `item` at or past the end fails as L0's does,
 *   `not an index`.
 *
 * @module
 *
 * @import { Code, Fn, Interface, Module, Param, Sealed, Term } from '../../types.ts'
 * @import { StringForm, StringRep } from '../string/types.ts'
 */

import { container, func, memory, object, string } from '../../l0/module.f.js'
import {
    add, and, assumed, bool, call, cast, code, eq, f64, false_, float, fn, get, hint, i, if_, int, le, lends, let_, lit, loop, lt, make, mayFail, misuse, n, ne, next, only, or, own, seal, shl,
    shr, signature, slot, sub, throw_, trap, true_, trunc_sat, u, unit, unseal,
} from '../../module.f.js'
import { any, heapModules } from '../any/module.f.js'
import { EMPTY, NAN, blockTerm, isRefTerm, isShortBigintTerm } from '../box/module.f.js'
import { functionsOf as bigintFunctionsOf, imports as bigintImports, isIrBigintTerm, rows as bigintRows } from '../bigint/module.f.js'
import { functionsOf as numberFunctionsOf, rows as numberRows } from '../number/module.f.js'
import { claim as bigintClaim } from '../bigint/claim.f.js'
import { boxOf, pairsOf } from '../claims/module.f.js'
import { claim as stringClaim } from '../string/claim.f.js'
import { arrayBlock, arrayClaim, objectBlock, objectClaim } from './claim.f.js'
import { isShortBits, stringImport } from '../string/ir.f.js'

/**
 * The box of an array in the IR heap whose block is at address 0: a
 * reference whose kind nibble is 11
 * ([long-strings.md, choice 3](../../../../doc/sasha-gil/ir/long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)).
 */
export const IR_ARRAY = boxOf(arrayBlock.nibble)

/**
 * The box of an object in the IR heap whose block is at address 0: a
 * reference whose kind nibble is 12.
 */
export const IR_OBJECT = boxOf(objectBlock.nibble)

/** The type of an object's block, which `alloc` takes: L0's kind 7 in the high nibble. */
export const objectType = objectBlock.type

/** The kind nibble of a reference, in bits 48 to 51. */
const KIND = 0x000F_0000_0000_0000n

/** The type of an array's block, which `alloc` takes: L0's kind 6 in the high nibble. */
export const arrayType = arrayBlock.type

/**
 * The most items that a block holds: its 8 bytes of header and 8 bytes
 * per item fit the Heap's largest block, `0xFFFF_FFF8` bytes.
 */
export const most = /** @type {const} */ (0x1FFF_FFFDn)

/** An array of `any`. */
const array = only(any, 'array')

/** What `arrayIndexOf` looks for: any value but a bigint and a function. */
const sought = only(any, 'undefined', 'null', 'boolean', 'number', 'string', 'array', 'object')

/** Whether the bits of a box are a string's: a short one's, or one's of module data or of the IR heap, as `rep` tells them. @type {(rep: StringRep, b: Term) => Term} */
const isStringBits = (rep, b) => if_(isRefTerm(b), rep.isBlock(b), if_(isShortBits(b), true_, rep.isStatic(b)))

/** L0's index. */
const index = u(31)

/** An address in the memory. */
const address = u(32)

/**
 * The slots of an object that `find` looks for the box of a key in before
 * its units: those of eight properties, since of 100 reads of a property by a
 * literal that the compiler makes, 99 find it there, and a key that a
 * program makes, whose box is in no slot, costs no more than those loads.
 */
const boxed = /** @type {const} */ (16n)

/** The arities of a function of fixed code, whose code takes its arguments one by one (M4): 0 to 3. */
export const arities = /** @type {const} */ ([0, 1, 2, 3])

/** The code of a function value of `p` parameters, fixed: it borrows the function itself and each argument. @type {(p: number) => Code} */
export const fixedCode = p => code([['borrow', func], ...arities.slice(0, p).map(() => /** @type {const} */ (['borrow', any]))], any)

/** A count of items that a block holds. */
const items = int(0n, most)

/** A slot of a key in an object's block, as a walk two slots at a time takes it: one past the last item at most. */
const keySlot = int(0n, most + 1n)

/** The value of a key that is an array index, or -1 for any other key: JavaScript lists array indexes first, in their order. */
const indexValue = int(-1n, 0xFFFF_FFFEn)

/** An array index's value as its digits give it. */
const digitsValue = int(0n, 0xFFFF_FFFEn)

/** A string's length in units, which a block of the IR heap holds at most `rep.most` of. @type {(rep: StringRep) => import('../../types.ts').Type} */
const textLength = rep => int(0n, rep.most)

/** L0's Memory's function `name` of `args`, which the emitter writes as an instruction. @type {(name: string, args: readonly Term[]) => Term} */
export const memoryOf = (name, args) => call('Memory', name, args)

/** The address `offset` bytes past `base`, which the mask keeps a `u(32)`. @type {(base: Term, offset: Term) => Term} */
export const past = (base, offset) => and(add(base, offset), n(0xFFFF_FFFFn))

/** The address of slot `i` of the block at `p`. @type {(p: Term, i: Term) => Term} */
export const slotOf = (p, i) => past(p, add(n(8n), shl(i, n(3n))))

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
    let_('made', seal(t, or(n(box), call('Heap', 'alloc', [n(type), add(n(8n), shl(cap, n(3n)))]))), a =>
        let_('q', blockTerm(unseal(a)), q =>
            let_('header', memoryOf('store64', [q, header(cap, len)]), () => body(a, q))))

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
 * A function that reads two blocks gives the names of one a prefix `k`.
 *
 * @type {(p: Term, body: (len: Term, cap: Term) => Term, k?: string) => Term}
 */
export const sizes = (p, body, k = '') => let_(`${k}word`, memoryOf('load64', [p]), w =>
    let_(`${k}cap`, shr(w, n(32n)), cap => let_(`${k}len`, and(w, n(0xFFFF_FFFFn)), len =>
        if_(le(cap, n(most)), if_(le(len, cap), body(len, cap), assumed('not a value')), assumed('not a value')))))

/** The capacity past `cap` that holds `need` items: the largest of twice `cap`, `need` and 4. @type {(cap: Term, need: Term) => Term} */
const grown = (cap, need) => let_('twice', shl(cap, n(1n)), d => let_('wide', if_(lt(d, need), need, d), m =>
    if_(lt(m, n(4n)), n(4n), m)))


/**
 * The lengths of the arrays that a program makes whole, each by its
 * `array_of_k`, which takes the `k` items at once, and the numbers of
 * properties of the objects that it makes so by `object_of_k`: 1 to 8. All but
 * one in forty of the arrays of known length that the compiler's own source
 * makes have 4 items at most, and a node of a reference map's trie has 6.
 */
export const wholes = /** @type {const} */ ([1, 2, 3, 4, 5, 6, 7, 8])

/** The parameters of `array_of_k`: its `k` items, each owned. @type {(k: number) => readonly Param[]} */
const itemsOf = k => wholes.slice(0, k).map(j => own(`v${j}`, any))

/** The parameters of `object_of_k`: its `k` properties, the key and then the value of each, each owned. @type {(k: number) => readonly Param[]} */
const propertiesOf = k => wholes.slice(0, k).flatMap(j => [own(`k${j}`, string), own(`v${j}`, any)])

/**
 * The functions that a program's arrays of the IR heap call, which the
 * lowering writes, and which Any's module that
 * holds arrays defines, so that its bodies may `unseal` a value and its
 * hooks may drop an array's items: `array_begin(n)`, a builder of
 * capacity `n`; `array_push`, which takes the builder and an item and
 * answers the builder, a new box once the block grows; `array_append`,
 * which takes the builder and borrows an array, of either heap, and
 * answers the builder with its items pushed; and `array_seal`, which
 * answers the builder as the array. A builder is the array's own owned
 * box (choice 7), so nothing is linear, and a builder that a failure
 * leaves behind is dropped as any value is. Where Any holds function
 * values too, a function is built as an array is, in its own block, with
 * no frame array (M2B): `function_begin(c, n, length, text)`, a function
 * of the code `c` with room for `n` captures and none yet, and
 * `function_push`, which takes it and a capture and answers it, the
 * capture in the next slot of its frame.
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
        ...wholes.map(k => /** @type {const} */ ([`array_of_${k}`, signature(itemsOf(k), array)])),
        ['object_begin', signature([['n', index]], object)],
        ['object_push', mayFail(signature([own('b', object), own('k', string), own('v', any)], object))],
        ['object_append', mayFail(signature([own('b', object), ['o', object]], object))],
        ['object_seal', signature([own('b', object)], object)],
        ...wholes.map(k => /** @type {const} */ ([`object_of_${k}`, signature(propertiesOf(k), object)])),
        ['function_begin', signature([['c', code([['borrow', func], ['borrow', array]], any)], ['n', index], ['length', index], own('text', only(any, 'string', 'undefined'))], func)],
        ['function_push', signature([own('f', func), own('v', any)], func)],
        // M4: a function of fixed code of `p` parameters, begun as `function_begin` begins one, and a call of a function
        // on `k` arguments, which it borrows.
        ...arities.map(p => /** @type {const} */ ([`fixed_begin_${p}`, signature([['c', fixedCode(p)], ['n', index], ['length', index], own('text', only(any, 'string', 'undefined'))], func)])),
        ...arities.map(k => /** @type {const} */ ([`call_${k}`, mayFail(signature([['f', func], ...arities.slice(0, k).map(j => /** @type {const} */ ([`a${j}`, any]))], any))])),
    ],
}

/**
 * Whether the bits `x` of a value name a block that holds slots, as
 * `holder` tells it of a reference: a number's bits may carry any nibble,
 * so only a reference is asked.
 *
 * @type {(holder: (b: Term) => Term, x: Term) => Term}
 */
const holds = (holder, x) => if_(call('self', 'isRef', [x]), holder(x), false_)

/**
 * The function `name`: the units of the string `t`, of `len` units, written at `to` in the form `form` of `rep`: a
 * block's of that form, of the heap or a literal's, by one `copy`, and any other string's one by one.
 *
 * @type {(rep: StringRep, form: StringForm, name: string) => Module['functions'][number]}
 */
const putText = (rep, form, name) => [name, fn([['to', address], ['t', string], ['len', index]], unit, (to, t, len) => let_('tb', unseal(t), tb =>
    if_(if_(rep.isStatic(tb), form.staticCopies(tb), if_(call('self', 'isRef', [tb]), form.copies(tb), false_)), memoryOf('copy', [to, form.first(rep.block(tb)), form.bytes(len)]),
        loop('put', [['u', index, n(0n)]], u_ => if_(lt(u_, len),
            let_('put_unit', form.store(past(to, form.bytes(u_)), call('String', 'unit', [t, u_])), () =>
                next('put', [['u', add(u_, n(1n))]])),
            make([]))))))]

/**
 * The function `name`: `join` in a new block of `total` units, of 3 or more, of the form `form`, that each
 * item and separator is written into once, by the function `put`.
 *
 * @type {(rep: StringRep, form: StringForm, name: string, put: string) => Module['functions'][number]}
 */
const joinBlock = (rep, form, name, put) => [name, fn([['p', address], ['len', items], ['s', string], ['gap', index], ['total', textLength(rep)]], string, (p, len, s, gap, total) =>
    let_('made', form.fresh(total), r =>
        let_('q', form.writable(r), q => let_('sized', form.setLength(q, total), () =>
            let_('written', loop('write', [['j', items, n(0n)], ['at', address, form.first(q)]], (j, at) => if_(lt(j, len),
                let_('gapped', if_(eq(j, n(0n)), at, let_('sep', call('self', put, [at, s, gap]), () => past(at, form.bytes(gap)))), g =>
                    let_('write_part', call('self', 'load_dup', [slotOf(p, j)]), x => cast(string, x, 'write_text', t =>
                        let_('plen', call('String', 'length', [t]), plen =>
                            let_('wrote', call('self', put, [g, t, plen]), () =>
                                next('write', [['j', add(j, n(1n))], ['at', past(g, form.bytes(plen))]])))))),
                make([]))), () => r)))))]

/**
 * What `join` calls of a representation with a form that takes less room: `join_fit` writes the string in
 * that form where each unit of every item fits, and of the separator where it writes one, which it reads first, and else in the
 * representation's own.
 *
 * @type {(rep: StringRep, thin: NonNullable<StringRep['thin']>) => Module['functions']}
 */
const thinJoin = (rep, thin) => [
    putText(rep, thin, 'put_thin'),
    joinBlock(rep, thin, 'join_thin', 'put_thin'),
    ['text_fits', fn([['t', string], ['len', index]], bool, (t, len) => thin.fits(t, len, i => call('String', 'unit', [t, i])))],
    ['items_fit', fn([['p', address], ['len', items]], bool, (p, len) =>
        loop('all', [['j', items, n(0n)]], j => if_(lt(j, len),
            let_('fit_part', call('self', 'load_dup', [slotOf(p, j)]), x => cast(string, x, 'fit_text', t =>
                if_(call('self', 'text_fits', [t, call('String', 'length', [t])]), next('all', [['j', add(j, n(1n))]]), false_))),
            true_)))],
    ['join_fit', fn([['p', address], ['len', items], ['s', string], ['gap', index], ['total', textLength(rep)]], string, (p, len, s, gap, total) =>
        if_(if_(if_(le(len, n(1n)), true_, call('self', 'text_fits', [s, gap])), call('self', 'items_fit', [p, len]), false_),
            call('self', 'join_thin', [p, len, s, gap, total]),
            call('self', 'join_block', [p, len, s, gap, total])))],
]

/**
 * The functions of the arrays of the IR heap, of the box check `block`
 * that the hooks take and the test `holder` of the bits of a reference
 * whose block holds slots, in Any's module that holds them: the slot
 * functions; the builder's, {@link iface}; and in place of L0's
 * Containers' `length`, `item`, `find`, `key` and `join`, which a program
 * and L1's bodies call, functions of the same names that take a container
 * of the IR heap: any other value is misuse (S2), since every value that
 * a host hands in is copied into the IR (no-Rust 7e5).
 *
 * @type {(rep: StringRep, block: (b: Term) => Term, holder: (b: Term) => Term) => readonly (readonly [string, Fn])[]}
 */
const functionsOf = (rep, block, holder) => [
    // An item's owner, moved into the slot at `a`.
    ['store_owned', slot('store', fn([['a', address], own('v', any)], unit, (a, v) => call('Memory', 'store64', [a, ['op', 'release', [v]]])))],
    // A new owner of the item in the slot at `a`.
    ['load_dup', slot('load', fn([['a', address]], any, a => seal(any, call('self', 'dup', [memoryOf('load64', [a])]))))],
    // The item in the slot at `a`, lent: the block that holds it keeps owning it, and a caller that keeps it copies it.
    ['load_lend', hint({ inline: 'units' }, slot('lend', lends(fn([['a', address]], any, a => seal(any, memoryOf('load64', [a]))))))],
    // The key in the slot at `a` of an object's block, lent: the block keeps owning it while the caller reads it.
    ['lend_key', slot('lend', lends(fn([['a', address]], string, a => seal(string, memoryOf('load64', [a])))))],
    // A new owner of the key in the slot at `a` of an object's block.
    ['load_key', slot('load', fn([['a', address]], string, a => seal(string, call('self', 'dup', [memoryOf('load64', [a])]))))],
    // The owner in the slot at `a`, given up, before the slot takes another.
    ['drop_owned', slot('drop', fn([['a', address]], unit, a => call('self', 'drop', [memoryOf('load64', [a])])))],
    // The owner in the slot at `a`, given up onto the worklist `head`: a block that holds slots whose count that takes
    // to 0 goes on top of the list, linked through its first slot, whose own owner is given up before the link takes
    // its place, in the same way, and any other owner is dropped. A block of no slots, which has no place for a link,
    // is freed at once.
    ['release_slot', slot('drop', fn([['a', address], ['head', u(64)]], u(64), (a, head) =>
        let_('item', memoryOf('load64', [a]), item => if_(holds(holder, item),
            loop('first', [['x', u(64), item], ['top', u(64), head]], (x, h) => let_('q', block(x), q => if_(call('Heap', 'drop', [q]),
                sizes(blockTerm(q), len => if_(eq(len, n(0n)),
                    let_('freed', call('Heap', 'free', [q]), () => h),
                    let_('link', slotOf(blockTerm(q), n(0n)), at => let_('inner', memoryOf('load64', [at]), y => if_(holds(holder, y),
                        let_('linked', memoryOf('store64', [at, h]), () => next('first', [['x', y], ['top', q]])),
                        let_('dropped', call('self', 'drop', [memoryOf('load64', [at])]), () =>
                            let_('last', memoryOf('store64', [at, h]), () => q))))))),
                h))),
            let_('given', call('self', 'drop', [memoryOf('load64', [a])]), () => head)))))],
    // Each owner that the block at `p` holds from its slot `from` on, given up onto the worklist `head`.
    ['release_items', fn([['p', address], ['from', items], ['head', u(64)]], u(64), (p, from, head) => sizes(p, len =>
        loop('slot', [['j', items, from], ['top', u(64), head]], (j, h) => if_(lt(j, len),
            let_('rest', call('self', 'release_slot', [slotOf(p, j), h]), rest =>
                next('slot', [['j', add(j, n(1n))], ['top', rest]])),
            h))))],
    // Each owner that the block at `p` holds, given up, and each array that only these held, freed in turn
    // through the worklist, so a release takes no call per level of nesting.
    ['release_slots', fn([['p', address]], unit, p =>
        loop('tree', [['head', u(64), call('self', 'release_items', [p, n(0n), n(0n)])]], h => if_(eq(h, n(0n)), make([]),
            let_('next', memoryOf('load64', [slotOf(blockTerm(h), n(0n))]), nx =>
                let_('rest', call('self', 'release_items', [blockTerm(h), n(1n), nx]), rest =>
                    let_('freed', call('Heap', 'free', [h]), () => next('tree', [['head', rest]])))))))],
    ['array_begin', fn([['n', index]], array, k => if_(le(k, n(most)), fresh(k, n(0n), a => a), misuse('out of memory')))],
    // The builder `b` with room for `more` items past its own: `b` itself where it has it, and else a new block that
    // takes them over.
    ['array_room', hint({ inline: 'never' }, fn([own('b', array), ['more', items]], array, (b, more) => let_('p', call('Heap', 'check', [block(unseal(b))]), p => sizes(p, (len, cap) =>
        let_('need', add(len, more), need => if_(le(need, cap), b, let_('cap2', grown(cap, need), cap2 =>
            if_(le(cap2, n(most)),
                fresh(cap2, len, (c, q) =>
                    let_('moved', memoryOf('copy', [past(q, n(8n)), past(p, n(8n)), shl(len, n(3n))]), () =>
                        // the old block keeps no owner: its drop frees it alone
                        let_('emptied', memoryOf('store32', [p, n(0n)]), () => c))),
                misuse('out of memory')))))))))],
    // A full builder grows in a function of its own, so that this one, which pushes, stays small.
    ['array_push', fn([own('b', array), own('v', any)], array, (b, v) => let_('p', call('Heap', 'check', [block(unseal(b))]), p => sizes(p, (len, cap) =>
        if_(lt(len, cap),
            let_('stored', call('self', 'store_owned', [slotOf(p, len), v]), () =>
                let_('counted', memoryOf('store32', [p, add(len, n(1n))]), () => b)),
            call('self', 'array_push', [call('self', 'array_room', [b, n(1n)]), v])))))],
    // The items of `a`, an array of the IR heap, put after those of `b` in their order, the length written once; any
    // other value is misuse (S2).
    ['array_append', fn([own('b', array), ['a', array]], array, (b, a) => if_(isIrArrayTerm(unseal(a)),
        let_('pa', call('Heap', 'check', [block(unseal(a))]), pa => sizes(pa, alen =>
            let_('roomy', call('self', 'array_room', [b, alen]), c =>
                let_('pc', call('Heap', 'check', [block(unseal(c))]), pc => sizes(pc, len =>
                    loop('item', [['j', items, n(0n)]], j => if_(lt(j, alen),
                        let_('stored', call('self', 'store_owned', [slotOf(pc, add(len, j)), call('self', 'load_dup', [slotOf(pa, j)])]), () =>
                            next('item', [['j', add(j, n(1n))]])),
                        let_('counted', memoryOf('store32', [pc, add(len, alen)]), () => c))), 'b'))))),
        assumed('not a value')))],
    ['array_seal', fn([own('b', array)], array, b => b)],
    // An array of `k` items, made whole: a block of that capacity and length, and each item stored in its slot with no
    // read of the header, which `array_push` reads and writes once per item.
    ...wholes.map(k => /** @type {const} */ ([`array_of_${k}`, fn(itemsOf(k), array, fresh(n(BigInt(k)), n(BigInt(k)), (a, q) =>
        itemsOf(k).reduceRight((rest, [x], j) => let_(`stored${j}`, call('self', 'store_owned', [slotOf(q, n(BigInt(j))), get(x)]), rest), a)))])),
    // Whether the key in the slot at `a` has the units of `k`.
    ['same_key', fn([['a', address], ['k', string]], bool, (a, k) => let_('key', call('self', 'lend_key', [a]), key => call('self', 'same_units', [key, k])))],
    // L1's native row `arrayIndexOf`: the first index from `from` on whose item of `a` is `x` by `===`, or -1. The box
    // of any value that the row takes tells it from every other, but for a string, which `text_index` looks for, a zero,
    // whose two boxes are one but for the sign, and `NaN`, which is equal to no item.
    ['arrayIndexOf', fn([['a', array], ['x', sought], ['from', f64]], f64, (a, x, from) => if_(isIrArrayTerm(unseal(a)),
        let_('p', call('Heap', 'check', [block(unseal(a))]), p => sizes(p, len => let_('sought', unseal(x), b =>
            let_('start', trunc_sat(items, from), start =>
                let_('found', if_(isStringBits(rep, b), call('self', 'text_index', [p, len, cast(string, x, 'text', t => t), start]),
                    if_(eq(b, n(NAN)), len,
                        if_(eq(and(b, n(0x7FFF_FFFF_FFFF_FFFFn)), n(0n)), call('self', 'box_index', [p, len, n(0n), n(0x7FFF_FFFF_FFFF_FFFFn), start]),
                            call('self', 'box_index', [p, len, b, n(0xFFFF_FFFF_FFFF_FFFFn), start])))), j =>
                    if_(lt(j, len), float(j), lit(f64, -1))))))),
        assumed('not a value')))],
    // The first index from `start` on of an item of the block at `p`, of `len` items, whose bits under `mask` are
    // `bits`, or `len` or more where none is.
    ['box_index', fn([['p', address], ['len', items], ['bits', u(64)], ['mask', u(64)], ['start', items]], items, (p, len, bits_, mask, start) =>
        loop('box', [['j', items, start]], j => if_(lt(j, len),
            if_(eq(and(memoryOf('load64', [slotOf(p, j)]), mask), bits_), j, next('box', [['j', add(j, n(1n))]])),
            j)))],
    // The same of an item that is a string of the units of `t`: its box, or, where one of the two is a block, its units.
    ['text_index', fn([['p', address], ['len', items], ['t', string], ['start', items]], items, (p, len, t, start) => let_('tb', unseal(t), b =>
        loop('text', [['j', items, start]], j => if_(lt(j, len),
            let_('at', memoryOf('load64', [slotOf(p, j)]), y => if_(eq(y, b), j,
                if_(if_(isStringBits(rep, y), if_(if_(isShortBits(y), isShortBits(b), false_), false_, call('self', 'same_key', [slotOf(p, j), t])), false_),
                    j, next('text', [['j', add(j, n(1n))]])))),
            j))))],
    // Whether two strings have the same units. The same bits are the same string, and two short boxes of other bits
    // are not, since a short box is the one box of its units; the rest is `long_units`'s, so that these tests are
    // small enough for a compiler of the emitted code to write them at each comparison.
    ['same_units', fn([['a', string], ['b', string]], bool, (a, b) => let_('x', unseal(a), x => let_('y', unseal(b), y =>
        if_(eq(x, y), true_, if_(if_(isShortBits(x), isShortBits(y), false_), false_, call('self', 'long_units', [a, b]))))))],
    // The same of two strings of which one at least is a block: two blocks are compared by `blocks_alike`, and a short
    // box and a block, which may hold the same units, unit by unit.
    ['long_units', fn([['a', string], ['b', string]], bool, (a, b) => let_('x', unseal(a), x => let_('y', unseal(b), y =>
        if_(if_(isShortBits(x), true_, isShortBits(y)), call('self', 'units_alike', [a, b]),
            call('self', 'blocks_alike', [rep.block(x), rep.block(y)])))))],
    ['units_alike', fn([['a', string], ['b', string]], bool, (a, b) =>
        let_('size', call('String', 'length', [a]), size => if_(ne(size, call('String', 'length', [b])), false_,
            loop('unit', [['u', index, n(0n)]], u_ => if_(lt(u_, size),
                if_(eq(call('String', 'unit', [a, u_]), call('String', 'unit', [b, u_])), next('unit', [['u', add(u_, n(1n))]]), false_),
                true_)))))],
    // Whether the blocks at `p` and `q` of two long strings hold the same units, as the representation compares them.
    ['blocks_alike', fn([['p', address], ['q', address]], bool, rep.alike)],
    // Whether the units of `a` come before those of `b`, as `<` of two strings orders them: at the first unit that
    // differs the lesser one decides, and where neither has one the shorter string is before. Two blocks are
    // compared by `blocks_before`, and a short box with any string unit by unit.
    ['units_before', fn([['a', string], ['b', string]], bool, (a, b) => let_('x', unseal(a), x => let_('y', unseal(b), y =>
        if_(eq(x, y), false_,
            if_(if_(isShortBits(x), true_, isShortBits(y)), call('self', 'units_before_each', [a, b]),
                call('self', 'blocks_before', [rep.block(x), rep.block(y)]))))))],
    ['units_before_each', fn([['a', string], ['b', string]], bool, (a, b) =>
        let_('la', call('String', 'length', [a]), la => let_('lb', call('String', 'length', [b]), lb =>
            let_('least', if_(lt(la, lb), la, lb), least =>
                loop('unit', [['u', index, n(0n)]], u_ => if_(lt(u_, least),
                    let_('ua', call('String', 'unit', [a, u_]), ua => let_('ub', call('String', 'unit', [b, u_]), ub =>
                        if_(eq(ua, ub), next('unit', [['u', add(u_, n(1n))]]), lt(ua, ub)))),
                    lt(la, lb)))))))],
    // The same of the blocks at `p` and `q` of two long strings, as the representation orders them.
    ['blocks_before', fn([['p', address], ['q', address]], bool, rep.before)],
    // The slot of the key `k` among the first `len` slots of the object's block at `p`, or `len` where it has none:
    // the same bits first, and the units where either key is not a short box, since a short box is the one box of
    // its units (#4315's literals keep that). A long key is told from most other long keys with no call, by `head`,
    // the first eight bytes of its block: `find_long`.
    ['find_slot', fn([['p', address], ['len', items], ['k', string]], items, (p, len, k) => let_('probe', unseal(k), kb =>
        if_(isShortBits(kb),
            loop('key', [['j', keySlot, n(0n)]], j => if_(lt(j, len),
                let_('at', memoryOf('load64', [slotOf(p, j)]), x => if_(eq(x, kb), j,
                    if_(isShortBits(x), next('key', [['j', add(j, n(2n))]]),
                        if_(call('self', 'same_key', [slotOf(p, j), k]), j, next('key', [['j', add(j, n(2n))]]))))),
                len)),
            let_('q', rep.block(kb), q => rep.head(q, (mask, head) => call('self', 'find_long', [p, len, k, mask, head]))))))],
    // The same for a long key `k`, whose block begins with the bytes `head` under `mask`, as the string's
    // representation says them: its length, and with it the first units that the first eight bytes hold. A long
    // key in a slot that begins otherwise is another key: its length is in those bytes, so that what a shorter
    // block has past its units never makes two keys look alike.
    ['find_long', fn([['p', address], ['len', items], ['k', string], ['mask', u(64)], ['head', u(64)]], items, (p, len, k, mask, head) => let_('probe', unseal(k), kb =>
        loop('key', [['j', keySlot, n(0n)]], j => if_(lt(j, len),
            let_('at', memoryOf('load64', [slotOf(p, j)]), x => if_(eq(x, kb), j,
                if_(if_(isShortBits(x), true_, rep.begins(x, mask, head)),
                    if_(call('self', 'same_key', [slotOf(p, j), k]), j, next('key', [['j', add(j, n(2n))]])),
                    next('key', [['j', add(j, n(2n))]])))),
            len))))],
    // The value of `k` as an array index, an integer from 0 to 2³² − 2 written as JavaScript writes it (digits, no
    // leading zero), or -1 for any other key.
    ['index_value', fn([['k', string]], indexValue, k => let_('size', call('String', 'length', [k]), size =>
        if_(if_(lt(n(0n), size), le(size, n(10n)), false_),
            if_(if_(lt(n(1n), size), eq(call('String', 'unit', [k, n(0n)]), n(0x30n)), false_), n(-1n),
                loop('digit', [['u', index, n(0n)], ['v', digitsValue, n(0n)]], (u_, v) => if_(lt(u_, size),
                    let_('c', call('String', 'unit', [k, u_]), c => if_(le(n(0x30n), c), if_(le(c, n(0x39n)),
                        let_('w', add(add(shl(v, n(3n)), shl(v, n(1n))), sub(c, n(0x30n))), w => if_(lt(w, n(0xFFFF_FFFFn)),
                            next('digit', [['u', add(u_, n(1n))], ['v', w]]), n(-1n))),
                        n(-1n)), n(-1n))),
                    v))),
            n(-1n))))],
    // The property just pushed at slot `j`, whose key is the array index `kv`, moved before the first property whose
    // key is no smaller index: the keys that are array indexes come first, in their order, as JavaScript lists them.
    // The words move as they are, so no owner changes.
    ['place_index', fn([own('o', object), ['j', items], ['kv', indexValue]], object, (o, j, kv) => let_('p', call('Heap', 'check', [block(unseal(o))]), p =>
        let_('at', loop('before', [['i', keySlot, n(0n)]], i => if_(lt(i, j),
            let_('iv', call('self', 'index_value', [call('self', 'lend_key', [slotOf(p, i)])]), iv =>
                if_(if_(le(n(0n), iv), lt(iv, kv), false_), next('before', [['i', add(i, n(2n))]]), i)),
            j)), at => let_('gap', sub(j, at), gap => if_(lt(n(0n), gap),
            let_('kw', memoryOf('load64', [slotOf(p, j)]), kw => let_('vw', memoryOf('load64', [slotOf(p, add(j, n(1n)))]), vw =>
                let_('moved', memoryOf('copy', [slotOf(p, add(at, n(2n))), slotOf(p, at), shl(gap, n(3n))]), () =>
                    let_('keyed', memoryOf('store64', [slotOf(p, at), kw]), () =>
                        let_('valued', memoryOf('store64', [slotOf(p, add(at, n(1n))), vw]), () => o))))),
            o)))))],
    ['object_begin', fn([['n', index]], object, k => if_(le(k, n(mostProperties)), freshObject(shl(k, n(1n)), n(0n), o => o), misuse('out of memory')))],
    // The property `k` of the value `v`: a key that the object has keeps its place and takes `v`, as L0's builder
    // keeps a key's first place and its last value, and a new key goes last, the block growing as an array's does,
    // except a key that is an array index, which goes after the smaller ones (`place_index`).
    ['object_push', fn([own('b', object), own('k', string), own('v', any)], object, (b, k, v) => let_('p', call('Heap', 'check', [block(unseal(b))]), p => sizes(p, (len, cap) =>
        let_('slot', call('self', 'find_slot', [p, len, k]), j => if_(lt(j, len),
            let_('dropped', call('self', 'drop_owned', [slotOf(p, add(j, n(1n)))]), () =>
                let_('stored', call('self', 'store_owned', [slotOf(p, add(j, n(1n))), v]), () => b)),
            let_('kv', call('self', 'index_value', [k]), kv => let_('appended', let_('need', add(len, n(2n)), need => if_(le(need, cap),
                let_('keyed', call('self', 'store_owned', [slotOf(p, len), k]), () =>
                    let_('stored', call('self', 'store_owned', [slotOf(p, add(len, n(1n))), v]), () =>
                        let_('counted', memoryOf('store32', [p, need]), () => b))),
                let_('cap2', grown(cap, need), cap2 => if_(le(cap2, n(most)),
                    freshObject(cap2, need, (c, q) =>
                        let_('moved', memoryOf('copy', [past(q, n(8n)), past(p, n(8n)), shl(len, n(3n))]), () =>
                            let_('keyed', call('self', 'store_owned', [slotOf(q, len), k]), () =>
                                let_('stored', call('self', 'store_owned', [slotOf(q, add(len, n(1n))), v]), () =>
                                    // the old block keeps no owner: its drop frees it alone
                                    let_('emptied', memoryOf('store32', [p, n(0n)]), () => c))))),
                    misuse('out of memory'))))),
                o => if_(le(n(0n), kv), call('self', 'place_index', [o, len, kv]), o))))))))],
    // Whether the block at `p`, a builder's, is empty and has room for the `count` slots of the object's block at `q`,
    // which it then takes as they are, each owner copied: the keys of an object differ, and are in their order already.
    ['copy_slots', fn([['p', address], ['q', address], ['count', items]], bool, (p, q, count) => sizes(p, (len, cap) =>
        if_(if_(eq(len, n(0n)), le(count, cap), false_),
            loop('slot', [['j', items, n(0n)]], j => if_(lt(j, count),
                let_('stored', call('self', 'store_owned', [slotOf(p, j), call('self', 'load_dup', [slotOf(q, j)])]), () =>
                    next('slot', [['j', add(j, n(1n))]])),
                let_('counted', memoryOf('store32', [p, count]), () => true_))),
            false_)))],
    // The properties of `o`, an object of the IR heap, each pushed in its order, or all copied at once into an empty
    // builder; any other value is misuse (S2).
    ['object_append', fn([own('b', object), ['o', object]], object, (b, o) => if_(isIrObjectTerm(unseal(o)),
        let_('po', call('Heap', 'check', [block(unseal(o))]), po => sizes(po, olen =>
            if_(call('self', 'copy_slots', [call('Heap', 'check', [block(unseal(b))]), po, olen]), b,
                loop('property', [['j', keySlot, n(0n)], ['acc', object, b]], (j, acc) => if_(lt(j, olen),
                    let_('key', call('self', 'load_key', [slotOf(po, j)]), k =>
                        let_('loaded', call('self', 'load_dup', [slotOf(po, add(j, n(1n)))]), x =>
                            let_('pushed', call('self', 'object_push', [acc, k, x]), next_ => next('property', [['j', add(j, n(2n))], ['acc', next_]])))),
                    acc))))),
        assumed('not a value')))],
    ['object_seal', fn([own('b', object)], object, b => b)],
    // An object of `k` properties, made whole: a block of two slots per property, and each key and value stored in its
    // slot. Its caller answers for what `object_push` tests per property: the keys differ from one another, and none
    // is an array index.
    ...wholes.map(k => /** @type {const} */ ([`object_of_${k}`, fn(propertiesOf(k), object, freshObject(n(BigInt(2 * k)), n(BigInt(2 * k)), (o, q) =>
        propertiesOf(k).reduceRight((rest, [x], j) => let_(`stored${j}`, call('self', 'store_owned', [slotOf(q, n(BigInt(j))), get(x)]), rest), o)))])),
    // A host object at entry, which the host admits deep itself (no-Rust 7c2, D9): one of the IR heap answers itself,
    // and any other is misuse (S2). Linked programs export it as `any.ir_object`, which the host looks for.
    ['ir_object', fn([own('o', object)], object, o => if_(isIrObjectTerm(unseal(o)), o, misuse('not a value')))],
    // L0's Containers' `find` and `key`, over an object of the IR heap: since every value that a host hands in is
    // copied into the IR (no-Rust 7e5), any other is misuse (S2). The box of the key is looked for first, among the
    // slots of the first `boxed` properties, with no load of a key's units: a program's key is most often the literal
    // that the object was made with, so its box is there, and an object has one property of a key, so its slot is the
    // one that `find_slot` answers, which looks for the units, from the first slot, where the box is in none of those.
    ['find', fn([['o', object], ['k', string]], i(32), (o, k) => if_(isIrObjectTerm(unseal(o)),
        let_('p', call('Heap', 'check', [block(unseal(o))]), p => sizes(p, len => let_('bits', unseal(k), kb => let_('near', if_(lt(len, n(boxed)), len, n(boxed)), near =>
            loop('box', [['s', keySlot, n(0n)]], s => if_(lt(s, near),
                if_(eq(memoryOf('load64', [slotOf(p, s)]), kb), shr(s, n(1n)), next('box', [['s', add(s, n(2n))]])),
                let_('slot', call('self', 'find_slot', [p, len, k]), j => if_(lt(j, len), shr(j, n(1n)), n(-1n))))))))),
        assumed('not a value')))],
    ['key', fn([['o', object], ['i', index]], string, (o, i_) => if_(isIrObjectTerm(unseal(o)),
        let_('p', call('Heap', 'check', [block(unseal(o))]), p => sizes(p, len =>
            if_(lt(shl(i_, n(1n)), len), call('self', 'load_key', [slotOf(p, shl(i_, n(1n)))]), trap('not an index')))),
        assumed('not a value')))],
    putText(rep, rep, 'put_text'),
    // The units that `join` makes of the `len` items of the array's block at `p` and a separator of `gap` units: each
    // item is a string, and more than a block holds is out of memory.
    ['join_length', fn([['p', address], ['len', items], ['gap', index]], textLength(rep), (p, len, gap) =>
        loop('measure', [['j', items, n(0n)], ['total', textLength(rep), n(0n)]], (j, total) => if_(lt(j, len),
            let_('part', call('self', 'load_dup', [slotOf(p, j)]), x => cast(string, x, 'text', t =>
                // each length is checked against the room left before it is added, so no sum passes 32 bits
                let_('room', sub(n(rep.most), total), room => let_('spacing', if_(eq(j, n(0n)), n(0n), gap), sp =>
                    if_(le(sp, room), let_('plen', call('String', 'length', [t]), l => if_(le(l, sub(room, sp)),
                        // the sum is within `rep.most` now, and the test only narrows its type
                        let_('sum', add(add(total, sp), l), sum => if_(le(sum, n(rep.most)), next('measure', [['j', add(j, n(1n))], ['total', sum]]),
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
    joinBlock(rep, rep, 'join_block', 'put_text'),
    ...(rep.thin === undefined ? [] : thinJoin(rep, rep.thin)),
    // L0's `join` over an array of the IR heap: a string of 2 units at most is `join_few`'s and a longer one
    // `join_block`'s; any other value is misuse (S2).
    ['join', fn([['parts', array], ['separator', string]], string, (a, s) => if_(isIrArrayTerm(unseal(a)),
        let_('jp', call('Heap', 'check', [block(unseal(a))]), p => sizes(p, len =>
            let_('gap', call('String', 'length', [s]), gap => let_('total', call('self', 'join_length', [p, len, gap]), total =>
                if_(le(total, n(2n)), call('self', 'join_few', [p, len, s]), call('self', rep.thin === undefined ? 'join_block' : 'join_fit', [p, len, s, gap, total])))))),
        assumed('not a value')))],
    // L0's Containers' `length` and `item`, over an array or an object of the IR heap; any other value is misuse (S2).
    ['length', hint({ inline: 'units' }, fn([['c', container]], index, c => if_(isIrArrayTerm(unseal(c)),
        let_('p', call('Heap', 'check', [block(unseal(c))]), p => sizes(p, len => len)),
        if_(isIrObjectTerm(unseal(c)),
            let_('po', call('Heap', 'check', [block(unseal(c))]), po => sizes(po, slots => shr(slots, n(1n)))),
            assumed('not a value')))))],
    // An object's item `i` is the value of its property `i`. The item is lent: `c` keeps it while the caller uses it.
    ['item', hint({ inline: 'units' }, lends(fn([['c', container], ['i', index]], any, (c, i_) => if_(isIrArrayTerm(unseal(c)),
        let_('p', call('Heap', 'check', [block(unseal(c))]), p => sizes(p, len =>
            if_(lt(i_, len), call('self', 'load_lend', [slotOf(p, i_)]), trap('not an index')))),
        if_(isIrObjectTerm(unseal(c)),
            let_('po', call('Heap', 'check', [block(unseal(c))]), po => sizes(po, slots =>
                if_(lt(shl(i_, n(1n)), slots), call('self', 'load_lend', [slotOf(po, add(shl(i_, n(1n)), n(1n)))]), trap('not an index')))),
            assumed('not a value'))))))],
    // The readers of a value that the host reads as it is (no-Rust 7c1, host-boundary-inventory.md D1 B): what kind
    // of the IR's it is, 0 for none, which the host reads itself (a scalar, a short string, a host's reference), 1 for
    // a string of the IR's units (static or of the IR heap), 2 for an array and 3 for an object of the IR heap, 5 for
    // a long bigint of the IR heap, whose limbs the host reads in place (no-Rust 7e5), and 4 for any other reference
    // of the IR heap, a function, which the host reads itself through Any's `host_call` and frame readers. A short
    // bigint is the host's to read from its bits (S2).
    ['host_kind', fn([['v', any]], int(0n, 5n), v => let_('kb', unseal(v), b => if_(isShortBigintTerm(b), n(0n),
        if_(rep.isStatic(b), n(1n),
            if_(call('self', 'isRef', [b]),
                if_(rep.isBlock(b), n(1n), if_(isIrArrayTerm(b), n(2n), if_(isIrObjectTerm(b), n(3n), if_(isIrBigintTerm(b), n(5n), n(4n))))),
                n(0n))))))],
    // The address of the first unit of a string of the IR's units, which the host reads from the memory, and their
    // count: a length past the most units is forged.
    ['host_units', fn([['s', any]], address, s => let_('ub', unseal(s), b =>
        rep.hostUnits(b, block(b))))],
    ['host_units_length', fn([['s', any]], u(32), s => let_('lb', unseal(s), b =>
        let_('lp', rep.block(b, block(b)), ps =>
            let_('lu', rep.length(ps), len => if_(le(len, n(rep.most)), len, misuse('not a value'))))))],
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
    // The host's admission of its values (no-Rust 7c2, host-boundary-inventory.md D3, D9): a new string of the IR
    // heap of `len` units, which the host writes at `host_units` before the string is read, and a new owner of `v`,
    // for a value that the host admits again in the same pass. A length past the most units is out of memory.
    ['host_string', fn([['len', u(32)]], string, len => if_(le(len, n(rep.most)),
        let_('hs', rep.fresh(len), r =>
            let_('hsized', rep.setLength(rep.writable(r), len), () => r)),
        misuse('out of memory')))],
    ['host_dup', fn([['v', any]], any, v => call('self', 'keep', [v]))],
]

/**
 * What the IR heap holds where it holds arrays, and `more`: long strings,
 * of nibble 9, and arrays and objects, of nibbles 11 and 12, whose last
 * drop gives up each item first, and whose identity is their box, then
 * `more`'s nibbles, interfaces, functions and exports. `holder` tests the
 * bits of a reference whose block holds slots, as an array's does.
 * `thrown` throws a bigint row's error text: L0's `Functions.throw` of the
 * IR string by default, and Any's own `throw` where Any holds throws
 * (no-Rust 7d2).
 *
 * @type {(rep: StringRep) => (holder: (b: Term) => Term, more: Omit<import('../any/module.f.js').HeapHolds, 'released' | 'same'>, thrown?: (v: Term) => Term) => import('../any/module.f.js').HeapHolds}
 */
export const holdsOf = rep => (holder, more, thrown = throw_) => ({
    ...(more.members === true ? { members: true } : {}),
    // a static block is laid out as the representation says, where it says
    ...(rep.staticBlock === undefined ? {} : { staticBlock: rep.staticBlock }),
    pairs: [...pairsOf([stringClaim, bigintClaim, arrayClaim, objectClaim]), ...more.pairs],
    released: (b, p) => if_(holder(b), call('self', 'release_slots', [blockTerm(p)]), make([])),
    same: true,
    imports: [memory, stringImport, ...bigintImports, ...more.imports],
    functions: block => [...functionsOf(rep, block, holder), ...bigintFunctionsOf(rep)(block, thrown), ...numberFunctionsOf(rep)(block), ...more.functions(block)],
    exports: [
        'root_constant', 'ir_object', 'array_begin', 'array_push', 'array_append', 'array_seal', ...wholes.map(k => `array_of_${k}`),
        'object_begin', 'object_push', 'object_append', 'object_seal', ...wholes.map(k => `object_of_${k}`), 'length', 'item', 'host_kind', 'host_units', 'host_units_length', 'host_raw_item', 'host_raw_key', 'host_string', 'host_dup', 'find', 'key', 'join', 'arrayIndexOf', ...bigintRows, 'bigint_length',
        'big_alloc', 'big_finish', 'host_big_count', 'host_big_sign', 'host_big_limbs',
        ...numberRows,
        ...more.exports,
    ],
})

/**
 * Any's modules where the IR heap holds long strings, in the
 * representation `rep`, and arrays, and nothing more: the one that a
 * program links, and the one for a debug build, whose heap's `type_of`
 * checks the block of each reference into the IR heap before the hooks
 * count it. The stock ones are in [stock.f.js](./stock.f.js).
 *
 * @type {(rep: StringRep) => { readonly plain: Module, readonly checked: Module }}
 */
export const modulesOf = rep => heapModules(holdsOf(rep)(isIrContainerTerm, { pairs: [], imports: [], functions: () => [], exports: [] }))
