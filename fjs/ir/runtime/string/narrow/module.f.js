/**
 * A second representation of a long string, the witness that a provider of
 * strings is chosen and not written into the other components
 * ([declared-shapes.md](../../../../../doc/sasha-gil/ir/declared-shapes.md), step 8).
 * A long string lies in one of two forms, under the stock claim: the same
 * variant, nibble, kind and block type.
 *
 * - **narrow**: the count of units in 4 bytes, 4 bytes that hold nothing,
 *   and then one byte for each unit, for a string whose units are all
 *   `0xff` at most. So the units start at a multiple of 8, which tells a
 *   host that reads them there that they are of one byte (`hostUnitAt` of
 *   [any](../../any/module.f.js)).
 * - **wide**: the stock layout, the count in 4 bytes and two bytes for each
 *   unit, with bit 31 of the count's word set.
 *
 * The word that a block's first four bytes hold is so not its length:
 * every reader masks it. A narrow block's word is the plain count, a static
 * one's as one's of the heap, and a wide block's has the bit, a static
 * one's too, as the data segment is written, so a reader that has a
 * block's address alone tells the forms apart.
 *
 * A string is not canonical: a wide block may hold units that all fit a
 * byte, as one that a host admits does, since a host writes units of two
 * bytes. So two strings are compared by their units, across the forms. A
 * narrow block is written only with units that are tested to fit, and a
 * `concat` or a `substring` whose units all fit makes a narrow one, whatever
 * forms it reads. So does Containers' `join`, by the record's `thin`. The
 * record's `fresh` answers a wide block: Number and BigInt write digits into
 * one, which is so wide also where a narrow one would hold it.
 *
 * @module
 *
 * @import { Term } from '../../../types.ts'
 * @import { Made, StringForm, StringRep } from '../types.ts'
 */

import {
    add, and, assumed, bool, call, eq, false_, fn, if_, int, le, let_, loop, lt, make, n, ne, next, or, shl, shr, sub, true_, u, unit, unseal,
} from '../../../module.f.js'
import { blockTerm } from '../../box/module.f.js'
import { modulesOf as functionsOf } from '../../functions/module.f.js'
import { storesOf, withHeapOf } from '../heap.f.js'
import { byTag, isShortBits } from '../ir.f.js'
import { allocated, memoryOf, past, rep as stock } from '../rep.f.js'

/** The bit of a block's first word that says wide. */
const WIDE = /** @type {const} */ (0x8000_0000n)

/** The bits of a block's first word that are its count of units. */
const COUNT = /** @type {const} */ (0x7FFF_FFFFn)

/** The bytes of a narrow block before its units: its count, and 4 bytes that put the units at a multiple of 8. */
const narrowHeader = /** @type {const} */ (8n)

/**
 * The layouts of a static block, for the literal encoding of the type: narrow, and for a literal with a unit that
 * fits no byte wide, as a wide block of the heap lies, its word with {@link WIDE}. The hosts read the units of
 * a wide one where they lie.
 */
export const staticBlock = /** @type {const} */ ({
    header: narrowHeader, length: 4n, unit: 1n, most: stock.most,
    wide: { header: stock.header, length: stock.lengthBytes, unit: stock.unit, mark: WIDE },
})

/** Whether the block at `p` is wide. @type {(p: Term) => Term} */
const isWide = p => ne(and(memoryOf('load32', [p]), n(WIDE)), n(0n))

/** Whether `b` is false. @type {(b: Term) => Term} */
const not = b => if_(b, false_, true_)

/** The count of units of the block at `p`, of either form. @type {(p: Term) => Term} */
const length = p => and(memoryOf('load32', [p]), n(COUNT))

/** The unit `i` of the block at `p`, of either form. @type {(p: Term, i?: Term) => Term} */
const unitOf = (p, i) => if_(isWide(p),
    memoryOf('load16', [i === undefined ? or(p, n(stock.header)) : past(or(p, n(stock.header)), shl(i, n(1n)))]),
    memoryOf('load8', [i === undefined ? past(p, n(narrowHeader)) : past(p, add(i, n(narrowHeader)))]))

/** A place among the units of a block, or one past them. */
const place = int(0n, stock.most)

/** Where the units of the block at `p`, of either form, start. @type {(p: Term) => Term} */
const startOf = p => past(p, if_(isWide(p), n(stock.header), n(narrowHeader)))

/** The bytes of `len` units of the block at `p`. @type {(p: Term, len: Term) => Term} */
const sizeOf = (p, len) => if_(isWide(p), shl(len, n(1n)), len)

/** An offset among the bytes of a block's units, or one step past them. */
const offset = int(0n, stock.unit * stock.most + 7n)

/** Whether the bytes at `x` and `y`, which `load` reads, are the same. @type {(load: 'load8' | 'load64', x: Term, y: Term) => Term} */
const same = (load, x, y) => eq(memoryOf(load, [x]), memoryOf(load, [y]))

/**
 * Whether the `size` bytes at `ps` and `qs` are the same: eight at a time,
 * and then the last eight, which may lie over some that were read, so that
 * no load reads past the units; fewer than eight one at a time.
 *
 * @type {(ps: Term, qs: Term, size: Term) => Term}
 */
const sameBytes = (ps, qs, size) => if_(lt(size, n(8n)),
    loop('byte', [['o', offset, n(0n)]], o => if_(lt(o, size),
        if_(same('load8', past(ps, o), past(qs, o)), next('byte', [['o', add(o, n(1n))]]), false_),
        true_)),
    let_('last', sub(size, n(8n)), last =>
        loop('word', [['o', offset, n(0n)]], o => if_(lt(o, last),
            if_(same('load64', past(ps, o), past(qs, o)), next('word', [['o', add(o, n(8n))]]), false_),
            same('load64', past(ps, last), past(qs, last))))))

/**
 * Whether the blocks at `p` and `q` hold the same units, of whatever forms:
 * the same count, and then the same bytes where the words are the same, so
 * the forms too, and else each unit.
 *
 * @type {(p: Term, q: Term) => Term}
 */
const alike = (p, q) => let_('len', length(p), len =>
    if_(ne(len, length(q)), false_, if_(le(len, n(stock.most)),
        if_(eq(memoryOf('load32', [p]), memoryOf('load32', [q])),
            let_('size', sizeOf(p, len), size => let_('ps', startOf(p), ps => let_('qs', startOf(q), qs => sameBytes(ps, qs, size)))),
            loop('unit', [['i', place, n(0n)]], i => if_(lt(i, len),
                if_(eq(unitOf(p, i), unitOf(q, i)), next('unit', [['i', add(i, n(1n))]]), false_),
                true_))),
        assumed('not a value'))))

/**
 * How many of the first `len` units of the blocks at `p` and `q`, of one
 * form, are the same for certain: eight bytes at a time, up to the first
 * eight that differ or the last few.
 *
 * @type {(p: Term, q: Term, len: Term) => Term}
 */
const sameUnits = (p, q, len) => let_('whole', and(sizeOf(p, len), n(0xFFFF_FFF8n)), whole =>
    let_('ps', startOf(p), ps => let_('qs', startOf(q), qs =>
        let_('at', loop('word', [['o', offset, n(0n)]], o => if_(lt(o, whole),
            if_(same('load64', past(ps, o), past(qs, o)), next('word', [['o', add(o, n(8n))]]), o),
            o)), at => if_(isWide(p), shr(at, n(1n)), at)))))

/**
 * Whether the units of the block at `p` come before those of the block at
 * `q`, of whatever forms: the first unit that differs decides, and with
 * none, the shorter block is before. Two blocks of one form are passed over
 * eight bytes at a time while they are the same.
 *
 * @type {(p: Term, q: Term) => Term}
 */
const before = (p, q) => let_('la', length(p), la => let_('lb', length(q), lb =>
    if_(le(la, n(stock.most)), if_(le(lb, n(stock.most)),
        let_('both', if_(lt(la, lb), la, lb), both =>
            let_('from', if_(if_(isWide(p), isWide(q), not(isWide(q))), sameUnits(p, q, both), n(0n)), from =>
                loop('unit', [['i', offset, from]], i => if_(lt(i, both),
                    let_('ua', unitOf(p, i), ua => let_('ub', unitOf(q, i), ub =>
                        if_(eq(ua, ub), next('unit', [['i', add(i, n(1n))]]), lt(ua, ub)))),
                    lt(la, lb))))),
        assumed('not a value')), assumed('not a value'))))

/** Whether the bits `b` are a long string, static or of the heap, whose block is narrow. @type {(b: Term) => Term} */
const isNarrow = b => if_(if_(isShortBits(b), false_, if_(stock.isStatic(b), true_, stock.isBlock(b))), not(isWide(stock.block(b))), false_)

/** The tags of short boxes whose units are of 16 bits: those of every other tag fit a byte. @type {readonly string[]} */
const wideTags = ['s1x16', 's2x16', 's3x16']

/**
 * Whether each of the `len` units that `unitAt_` reads of the string of the
 * bits `b` fits a byte: a narrow block's do, and so do a short box's of a
 * tag of fewer bits, and any other string's are read.
 *
 * @type {(b: Term, len: Term, unitAt_: (i: Term) => Term) => Term}
 */
const allFit = (b, len, unitAt_) =>
    if_(if_(isShortBits(b), byTag(b, tag => wideTags.includes(tag) ? false_ : true_, false_), isNarrow(b)), true_,
        if_(le(len, n(stock.most)), loop('fit', [['i', place, n(0n)]], i => if_(lt(i, len),
            if_(le(unitAt_(i), n(0xFFn)), next('fit', [['i', add(i, n(1n))]]), false_),
            true_)), assumed('not a value')))

/**
 * The narrow form of a new block: the plain count, and a byte for
 * each unit, stored after a test that the unit is one.
 *
 * @type {StringForm}
 */
const narrow = {
    fresh: units => allocated(add(units, n(narrowHeader))),
    writable: stock.writable,
    setLength: (p, units) => memoryOf('store32', [p, units]),
    first: p => past(p, n(narrowHeader)),
    bytes: units => units,
    store: (at, unit_) => let_('byte', unit_, one => if_(le(one, n(0xFFn)), memoryOf('store8', [at, and(one, n(0xFFn))]), assumed('not a value'))),
    copies: b => if_(stock.isBlock(b), not(isWide(call('Heap', 'check', [b]))), false_),
    staticCopies: b => not(isWide(blockTerm(b))),
}

/**
 * The representation of a long string in narrow and wide blocks. The
 * builders of addresses are of a block that `fresh` made, which is wide,
 * so they are the stock's but for the count's word.
 *
 * @type {StringRep}
 */
export const rep = {
    ...stock,
    staticBlock,
    thin: { ...narrow, fits: (s, len, unitOf_) => let_('fb', unseal(s), b => allFit(b, len, unitOf_)) },
    length,
    // a new block is wide, and its word says so
    setLength: (p, units) => memoryOf('store32', [p, or(units, n(WIDE))]),
    unitOf,
    // the units of either form are the hosts' where they lie: two bytes each after 4 bytes, one byte each after 8
    hostUnits: (b, held) => let_('hp', stock.block(b, held), startOf),
    // a wide block of the heap lies as a new one does
    copies: b => if_(stock.isBlock(b), isWide(call('Heap', 'check', [b])), false_),
    // and so does a wide static one
    staticCopies: b => isWide(blockTerm(b)),
    // the count is the head: two blocks of the same units may be of two forms, so no byte of the units is one
    head: (p, found) => found(n(COUNT), length(p)),
    alike,
    before,
}

/** A string's form to String's functions: 0 a short box, 1 a block. */
const form = int(0n, 1n)

/** A count of units of a string. */
const count = int(0n, stock.most)

/** `unit_at` of String's module, as a plain unit. @type {(b: Term, f: Term, i: Term) => Term} */
const unitAt = (b, f, i) => call('self', 'unit_at', [b, f, i])

/** A new block of `k` units of the form `to_`, whose units `write` writes from where they start. @type {(to_: StringForm, k: Term, write: (to: Term) => Term) => Term} */
const madeIn = (to_, k, write) => let_('new', to_.fresh(k), s =>
    let_('q', to_.writable(s), q =>
        let_('sized', to_.setLength(q, k), () =>
            let_('units', write(to_.first(q)), () => s))))

/** The string of a new block of `k` units, narrow where `thin`. @type {(k: Term, thin: Term, write: (to: Term) => Term) => Term} */
const made = (k, thin, write) => if_(thin, madeIn(narrow, k, write), madeIn(rep, k, write))

/** The `len` units from `start` of the string of the bits `b` and the form `f`, written at `to` in the form `to_`. @type {(to_: StringForm, to: Term, b: Term, f: Term, start: Term, len: Term) => Term} */
const filled = (to_, to, b, f, start, len) =>
    if_(if_(eq(f, n(1n)), to_ === narrow ? isNarrow(b) : isWide(stock.block(b)), false_),
        memoryOf('copy', [to, past(to_.first(stock.block(b)), to_.bytes(start)), to_.bytes(len)]),
        loop('put', [['i', count, n(0n)]], i => if_(lt(i, len),
            let_('put', to_.store(past(to, to_.bytes(i)), unitAt(b, f, add(start, i))), () => next('put', [['i', add(i, n(1n))]])),
            make([]))))

/**
 * What String's module makes otherwise for this representation: the block
 * of a `concat` and of a `substring` is narrow where every unit of it fits
 * a byte, which `fits` tells, and `fill` writes its units, by one copy from
 * a block of the same form and else one by one.
 *
 * @type {Made}
 */
export const parts = {
    whole: (total, x, fa, la, y, fb, lb) =>
        let_('thin', if_(call('self', 'fits', [x, fa, n(0n), la]), call('self', 'fits', [y, fb, n(0n), lb]), false_), thin =>
            made(total, thin, to => let_('first', call('self', 'put_all', [to, x, fa, la, thin]), () =>
                call('self', 'put_all', [past(to, if_(thin, la, shl(la, n(1n)))), y, fb, lb, thin])))),
    part: (k, x, f, start) =>
        let_('thin', call('self', 'fits', [x, n(f), start, k]), thin =>
            made(k, thin, to => call('self', 'fill', [to, x, n(f), start, k, thin]))),
    functions: [
        // Whether each of the `len` units from `start` of the string of the bits `b` and the form `f` fits a byte.
        ['fits', fn([['b', u(64)], ['f', form], ['start', count], ['len', count]], bool, (b, f, start, len) =>
            allFit(b, len, i => unitAt(b, f, add(start, i))))],
        // The `len` units from `start` of the string of the bits `b` and the form `f`, written at `to`: a byte each
        // where `thin`, and else two bytes each.
        ['fill', fn([['to', u(32)], ['b', u(64)], ['f', form], ['start', count], ['len', count], ['thin', bool]], unit, (to, b, f, start, len, thin) =>
            if_(thin, filled(narrow, to, b, f, start, len), filled(rep, to, b, f, start, len)))],
        // The stores of a short box's units at `to`, a byte each.
        ['short_bytes', fn([['to', u(32)], ['b', u(64)]], unit, (to, b) =>
            byTag(b, tag => storesOf(1n, narrow.store)(to, b, tag), assumed('not a value')))],
        // All the `len` units of the string of the bits `b` and the form `f`, written at `to` as `fill` writes them.
        ['put_all', fn([['to', u(32)], ['b', u(64)], ['f', form], ['len', count], ['thin', bool]], unit, (to, b, f, len, thin) =>
            if_(eq(f, n(1n)), call('self', 'fill', [to, b, f, n(0n), len, thin]),
                if_(thin, call('self', 'short_bytes', [to, b]), call('self', 'short_store', [to, b]))))],
    ],
}

/** Any's modules that hold arrays, objects and functions, built from this representation. */
export const modules = functionsOf(rep)

/** String of this representation, where the IR heap holds long strings. */
export const withHeap = withHeapOf(rep, parts)
