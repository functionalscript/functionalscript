/**
 * How a long string lies in a block of the IR heap, as term builders: a
 * block of type `0x40` that holds the length in units in its first 4
 * bytes and then the units, 2 bytes each
 * ([declared-shapes.md](../../../../doc/sasha-gil/ir/declared-shapes.md), decision 4).
 * String's own functions are written with them, and so are those of
 * Containers, BigInt and Number that make or read a string's block, so
 * that the layout is spelled here and nowhere else. A builder answers a
 * term and no more: what it builds is checked where it lands, in the
 * function that uses it, as any term of that function is.
 *
 * @module
 *
 * @import { Term } from '../../types.ts'
 * @import { StringRep } from './types.ts'
 */

import { string } from '../../l0/module.f.js'
import { add, and, assumed, call, eq, false_, if_, int, le, let_, loop, lt, n, ne, next, or, seal, shl, true_, unseal } from '../../module.f.js'
import { IR_STRING, blockTerm, isIrStringTerm, isStaticStringTerm } from '../box/module.f.js'
import { block } from './claim.f.js'

/** The type of a long string's block, which `alloc` takes: L0's kind 4 in the high nibble and form 0 in the low, as String claims it. */
const type = block.type

/** The bytes of a block before its units: its length. */
const header = /** @type {const} */ (4n)

/** L0's `Memory`'s function `name` of `args`, which the emitter writes as an instruction. @type {(name: string, args: readonly Term[]) => Term} */
export const memoryOf = (name, args) => call('Memory', name, args)

/** The bytes of `units` units. @type {(units: Term) => Term} */
const bytes = units => shl(units, n(1n))

/** The most units of a long string: V8's most, so every string of the IR crosses on both hosts. */
const most = /** @type {const} */ (0x1FFF_FFE8n)

/** The bytes of one unit. */
const unit = /** @type {const} */ (2n)

/** The address `offset` bytes past `base`, which the mask keeps a `u(32)`. @type {(base: Term, offset: Term) => Term} */
export const past = (base, offset) => and(add(base, offset), n(0xFFFF_FFFFn))

/** The length in units of the block at `p`. @type {(p: Term) => Term} */
const length = p => memoryOf('load32', [p])

/** The unit at the address `at`. @type {(at: Term) => Term} */
const load = at => memoryOf('load16', [at])

/** An offset among the bytes of a block, its length and its units, or one step past them. */
const offset = int(0n, header + unit * most + 7n)

/**
 * Whether the blocks at `p` and `q` hold the same units: the same length,
 * then the bytes of the length and the units eight at a time, of which
 * the first eight hold the length, and the units that are left, three at
 * most, one at a time, so that no load reads past the units. The bytes
 * before the units are the length's alone, which `setLength` writes whole,
 * so two blocks of one length have them the same.
 *
 * @type {(p: Term, q: Term) => Term}
 */
const alike = (p, q) => let_('len', length(p), len =>
    if_(ne(len, length(q)), false_, if_(le(len, n(most)),
        let_('total', add(n(header), bytes(len)), total => let_('whole', and(total, n(0xFFFF_FFF8n)), whole =>
            loop('word', [['o', offset, n(0n)]], o => if_(lt(o, whole),
                if_(eq(memoryOf('load64', [past(p, o)]), memoryOf('load64', [past(q, o)])), next('word', [['o', add(o, n(8n))]]), false_),
                loop('rest', [['t', offset, o]], t => if_(lt(t, total),
                    if_(eq(load(past(p, t)), load(past(q, t))), next('rest', [['t', add(t, n(unit))]]), false_),
                    true_)))))),
        assumed('not a value'))))

/**
 * Whether the units of the block at `p` come before those of the block at
 * `q`, as `<` of two strings orders them: the units that both have eight
 * bytes at a time while they are the same, then from the first eight that
 * differ, or the last few, one unit at a time, where the lesser unit
 * decides; with none that differs, the shorter block is before.
 *
 * @type {(p: Term, q: Term) => Term}
 */
const before = (p, q) => let_('la', length(p), la => let_('lb', length(q), lb =>
    if_(le(la, n(most)), if_(le(lb, n(most)),
        let_('both', bytes(if_(lt(la, lb), la, lb)), both => let_('whole', and(both, n(0xFFFF_FFF8n)), whole =>
            let_('from', loop('word', [['o', offset, n(0n)]], o => if_(lt(o, whole),
                if_(eq(memoryOf('load64', [past(p, add(o, n(header)))]), memoryOf('load64', [past(q, add(o, n(header)))])), next('word', [['o', add(o, n(8n))]]), o),
                o)), from =>
                loop('rest', [['t', offset, from]], t => if_(lt(t, both),
                    let_('ua', load(past(p, add(t, n(header)))), ua => let_('ub', load(past(q, add(t, n(header)))), ub =>
                        if_(eq(ua, ub), next('rest', [['t', add(t, n(unit))]]), lt(ua, ub)))),
                    lt(la, lb)))))),
        assumed('not a value')), assumed('not a value'))))

/**
 * A new string of a block of `size` bytes, sealed from its first owner. The
 * type that `alloc` takes is the one that String claims, here and nowhere
 * else, so every block of a long string, of whatever representation, is of
 * the claimed type.
 *
 * @type {(size: Term) => Term}
 */
export const allocated = size => seal(string, or(n(IR_STRING), call('Heap', 'alloc', [n(type), size])))

/** The address of the block that the bits `b` name, for a read, which the Heap checks by `held`. @type {(b: Term, held?: Term) => Term} */
const readable = (b, held = b) => if_(isStaticStringTerm(b), blockTerm(b), call('Heap', 'check', [held]))

/**
 * The representation of a long string in 16-bit units.
 *
 * @type {StringRep}
 */
export const rep = {
    most,
    header,
    lengthBytes: header,
    unit,
    isBlock: isIrStringTerm,
    isStatic: isStaticStringTerm,
    block: readable,
    fresh: units => allocated(add(bytes(units), n(header))),
    unitOf: (p, i) => load(i === undefined ? or(p, n(header)) : past(or(p, n(header)), bytes(i))),
    copies: isIrStringTerm,
    // the compiler lays a literal out as a block of the heap
    staticCopies: () => true_,
    hostUnits: (b, held) => or(readable(b, held), n(header)),
    length,
    setLength: (p, units) => memoryOf('store32', [p, units]),
    first: p => or(p, n(header)),
    bytes,
    unitAt: (p, i) => and(add(p, add(n(header), bytes(i))), n(0xFFFF_FFFFn)),
    writable: s => blockTerm(unseal(s)),
    // the length is 4 of the first eight bytes, and the first two units are the others: a block of one unit or of
    // none has bytes there that are none of its own, so its length alone is its head. Two blocks of the same units
    // have the same length, so the same mask, and the same bytes under it
    head: (p, found) => if_(lt(length(p), n(2n)),
        found(n(0xFFFF_FFFFn), length(p)),
        found(n(0xFFFF_FFFF_FFFF_FFFFn), memoryOf('load64', [p]))),
    // the first eight bytes of a block are the block's own: the Heap gives a block in eights and never none, and a
    // static block holds a string that no short box holds, of three units at least, so of ten bytes
    begins: (b, mask, head) => eq(and(memoryOf('load64', [readable(b)]), mask), head),
    alike,
    before,
    load,
    store: (at, unit_) => memoryOf('store16', [at, unit_]),
}
