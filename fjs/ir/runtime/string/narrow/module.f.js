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
 * forms it reads. The record's `fresh` answers a wide block: Number, BigInt
 * and Containers write digits and joined texts into one, which is so wide
 * also where a narrow one would hold it.
 *
 * @module
 *
 * @import { Term } from '../../../types.ts'
 * @import { Made, StringRep } from '../types.ts'
 */

import {
    add, and, assumed, bool, call, eq, false_, fn, if_, int, le, let_, loop, lt, make, n, ne, next, or, shl, true_, u, unit, unseal,
} from '../../../module.f.js'
import { blockTerm } from '../../box/module.f.js'
import { modulesOf as functionsOf } from '../../functions/module.f.js'
import { withHeapOf } from '../heap.f.js'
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

/** The count of units of the block at `p`, of either form. @type {(p: Term) => Term} */
const length = p => and(memoryOf('load32', [p]), n(COUNT))

/** The unit `i` of the block at `p`, of either form. @type {(p: Term, i?: Term) => Term} */
const unitOf = (p, i) => if_(isWide(p),
    memoryOf('load16', [i === undefined ? or(p, n(stock.header)) : past(or(p, n(stock.header)), shl(i, n(1n)))]),
    memoryOf('load8', [i === undefined ? past(p, n(narrowHeader)) : past(p, add(i, n(narrowHeader)))]))

/** Where the units of the block at `p`, of either form, start. @type {(p: Term) => Term} */
const startOf = p => past(p, if_(isWide(p), n(stock.header), n(narrowHeader)))

/** A place among the units of a block, or one past them. */
const place = int(0n, stock.most)

/**
 * Whether the blocks at `p` and `q` hold the same units, of whatever forms:
 * the same count, and then each unit.
 *
 * @type {(p: Term, q: Term) => Term}
 */
const alike = (p, q) => let_('len', length(p), len =>
    if_(ne(len, length(q)), false_, if_(le(len, n(stock.most)),
        loop('unit', [['i', place, n(0n)]], i => if_(lt(i, len),
            if_(eq(unitOf(p, i), unitOf(q, i)), next('unit', [['i', add(i, n(1n))]]), false_),
            true_)),
        assumed('not a value'))))

/**
 * Whether the units of the block at `p` come before those of the block at
 * `q`, of whatever forms: the first unit that differs decides, and with
 * none, the shorter block is before.
 *
 * @type {(p: Term, q: Term) => Term}
 */
const before = (p, q) => let_('la', length(p), la => let_('lb', length(q), lb =>
    if_(le(la, n(stock.most)), if_(le(lb, n(stock.most)),
        let_('both', if_(lt(la, lb), la, lb), both =>
            loop('unit', [['i', place, n(0n)]], i => if_(lt(i, both),
                let_('ua', unitOf(p, i), ua => let_('ub', unitOf(q, i), ub =>
                    if_(eq(ua, ub), next('unit', [['i', add(i, n(1n))]]), lt(ua, ub)))),
                lt(la, lb)))),
        assumed('not a value')), assumed('not a value'))))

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
    length,
    // a new block is wide, and its word says so
    setLength: (p, units) => memoryOf('store32', [p, or(units, n(WIDE))]),
    unitOf,
    // the units of either form are the hosts' where they lie: two bytes each after 4 bytes, one byte each after 8
    hostUnits: (b, held) => let_('hp', stock.block(b, held), startOf),
    // a wide block of the heap lies as a new one does
    copies: b => if_(stock.isBlock(b), isWide(call('Heap', 'check', [b])), false_),
    // a static block is narrow, so no copy of its memory writes units of two bytes
    staticCopies: () => false_,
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

/**
 * The string of a new block of `k` units, narrow where `narrow`: its word,
 * and its units, which `write` writes from where they start.
 *
 * @type {(k: Term, narrow: Term, write: (to: Term) => Term) => Term}
 */
const made = (k, narrow, write) => if_(narrow,
    let_('thin', allocated(add(k, n(narrowHeader))), s =>
        let_('tq', blockTerm(unseal(s)), q =>
            let_('tlen', memoryOf('store32', [q, k]), () =>
                let_('tunits', write(past(q, n(narrowHeader))), () => s)))),
    let_('broad', rep.fresh(k), s =>
        let_('bq', rep.writable(s), q =>
            let_('blen', rep.setLength(q, k), () =>
                let_('bunits', write(rep.first(q)), () => s)))))

/**
 * What String's module makes otherwise for this representation: the block
 * of a `concat` and of a `substring` is narrow where every unit of it fits
 * a byte, which `fits` reads, and `fill` writes its units one by one, a
 * byte each after a test that the unit is one.
 *
 * @type {Made}
 */
export const parts = {
    whole: (total, x, fa, la, y, fb, lb) =>
        let_('narrow', if_(call('self', 'fits', [x, fa, n(0n), la]), call('self', 'fits', [y, fb, n(0n), lb]), false_), narrow =>
            made(total, narrow, to => let_('first', call('self', 'fill', [to, x, fa, n(0n), la, narrow]), () =>
                call('self', 'fill', [past(to, if_(narrow, la, shl(la, n(1n)))), y, fb, n(0n), lb, narrow])))),
    part: (k, x, f, start) =>
        let_('narrow', call('self', 'fits', [x, n(f), start, k]), narrow =>
            made(k, narrow, to => call('self', 'fill', [to, x, n(f), start, k, narrow]))),
    functions: [
        // Whether each of the `len` units from `start` of the string of the bits `b` and the form `f` fits a byte.
        ['fits', fn([['b', u(64)], ['f', form], ['start', count], ['len', count]], bool, (b, f, start, len) =>
            loop('fit', [['i', count, n(0n)]], i => if_(lt(i, len),
                if_(le(unitAt(b, f, add(start, i)), n(0xFFn)), next('fit', [['i', add(i, n(1n))]]), false_),
                true_)))],
        // The `len` units from `start` of the string of the bits `b` and the form `f`, written at `to`: a byte each
        // where `narrow`, of a unit that is tested to be one, and else two bytes each.
        ['fill', fn([['to', u(32)], ['b', u(64)], ['f', form], ['start', count], ['len', count], ['narrow', bool]], unit, (to, b, f, start, len, narrow) =>
            loop('put', [['i', count, n(0n)]], i => if_(lt(i, len),
                let_('one', unitAt(b, f, add(start, i)), one =>
                    let_('put', if_(narrow,
                        if_(le(one, n(0xFFn)), memoryOf('store8', [past(to, i), and(one, n(0xFFn))]), assumed('not a value')),
                        memoryOf('store16', [past(to, shl(i, n(1n))), one])), () =>
                        next('put', [['i', add(i, n(1n))]]))),
                make([]))))],
    ],
}

/** Any's modules that hold arrays, objects and functions, built from this representation. */
export const modules = functionsOf(rep)

/** String of this representation, where the IR heap holds long strings. */
export const withHeap = withHeapOf(rep, parts)
