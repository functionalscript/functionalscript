/**
 * String IR module where the IR heap holds long strings
 * ([long-strings.md](../../../../doc/sasha-gil/ir/long-strings.md), H3b):
 * `length`, `unit`, `concat`, `substring` and `from_unit` over the two
 * forms that a string of the IR takes under the note's choice 2: a short
 * box, and a long string in the IR heap, whose box is
 * `0x7FF9_0000_0000_0002 | p`. It defines Any, with the hooks of Any's
 * `withHeap`, so that its bodies may `unseal` under check, and imports the
 * Heap interface, L0's `Memory`, and L0's String, whose rows it
 * answers.
 *
 * - **A long string's block** is a `u32` length, then the UTF-16 units, of
 *   type `0x40` (choice 4). A block holds at most `0x1FFF_FFE8` units, the
 *   lowest host ceiling that dual-host proofs must clear (V8's max JS
 *   string length; [crossing.md](../../../../doc/sasha-gil/ir/crossing.md)),
 *   and a length past that is a misuse, as a forged box is.
 * - **The IR's own results are short, or in the IR heap.** `concat` of two
 *   strings that are short or in the IR heap, and `substring` of one,
 *   answer a short box where the result has 2 units at most, as NaNVM makes
 *   one under its emit policy, B, and a new block otherwise, whose units
 *   `Memory`'s `copy` writes, or the stores of a short box's units. An empty
 *   operand of `concat` answers the other, and a `substring` of every unit
 *   the string itself.
 * - **A string of the host's is misuse** (no-Rust 7e5): every string that
 *   a program holds is the IR's, since a host admits its own at entry, so
 *   no row falls back to L0's String. `from_unit` makes the short box of
 *   one unit.
 * - **Misuse traps, and L0's failures fail.** A sum of lengths past what a
 *   block holds is out of memory, and a short box of no tag in `concat` or
 *   `substring` is no value, both misuses. `unit` past the end and
 *   `substring` where `0 <= start <= end <= length` does not hold fail as
 *   L0's do, `not an index`.
 *
 * @module
 *
 * @import { Module, Term } from '../../types.ts'
 * @import { Made, ShortTag, StringRep } from './types.ts'
 */

import { assertOk } from '../../../asserts/module.f.js'
import { memory, ref, string } from '../../l0/module.f.js'
import {
    add, and, assumed, call, codeUnit, code_unit_of, eq, extractsCodeUnits, false_, fn, hint, if_, int, le, lends, let_, loop, lt, make, misuse, n, next, or, seal, shl, shr, sub,
    trap, u, unit, unseal,
} from '../../module.f.js'
import { definesOf, hookNames, hostKinds, stringNibbles, withHeap as anyWithHeap, wordTests } from '../any/module.f.js'
import { EMPTY } from '../box/module.f.js'
import { iface as heap } from '../heap/module.f.js'
import { byTag, fields, isShortBits, shortUnits, stringImport, unitOfTag } from './ir.f.js'
import { rep } from './rep.f.js'
import { allTags, pack } from './short.f.js'

/**
 * The most units that a block holds: V8's max JavaScript string length, so
 * every IR string can cross on both hosts
 * ([crossing.md](../../../../doc/sasha-gil/ir/crossing.md)).
 */
export const most = rep.most

/** L0's index of a string's unit, and its length. */
const index = u(31)

/** An address in the memory. */
const address = u(32)

/** The length of a short box's string: a tag holds 8 units at most. */
const shortLength = int(0n, 8n)

/** Which form a string's box has: 0 a short box, 1 a long string in the IR heap. */
const form = int(0n, 1n)

/** The box of a short string of one unit, and of two, whose units are 0: a unit's bits are `or`ed in. */
const one = assertOk(pack([0]))
const two = assertOk(pack([0, 0]))

/** L0's `Memory`'s function `name` of `args`, which the emitter writes as an instruction. @type {(name: string, args: readonly Term[]) => Term} */
const memoryOf = (name, args) => call('Memory', name, args)

/** The address `offset` bytes past `base`, which the mask keeps a `u(32)`. @type {(base: Term, offset: Term) => Term} */
const past = (base, offset) => and(add(base, offset), n(0xFFFF_FFFFn))

/**
 * The stores at `to` of the units of a short box of `tag`, from its
 * {@link fields}, in their order: `store` writes one of them, and each
 * takes `size` bytes. `fields` lists the tags in the order of `allTags`.
 *
 * @type {(size: bigint, store: StringRep['store']) => (to: Term, b: Term, tag: ShortTag) => Term}
 */
export const storesOf = (size, store) => (to, b, tag) => {
    const [, shifts, mask, of] = fields[Number(allTags.indexOf(tag))]
    return shifts.reduceRight(
        (rest, shift, k) => let_(`unit${k}`, store(k === 0 ? to : past(to, n(size * BigInt(k))), of(and(shr(b, n(shift)), n(mask)))), () => rest),
        make([]))
}

/** The string whose box is the bits `b`. @type {(b: Term) => Term} */
const boxed = b => seal(string, b)

/**
 * The short box of branded `CodeUnit` leaves `c0`, and of `c0` and `c1`, as
 * NaNVM's emit policy B makes them. Leaves come from marked extractors
 * (`unit` / `short_unit`); the seal is the String pack rule's shape.
 *
 * @type {(c0: Term, c1?: Term) => Term}
 */
const short = (c0, c1) => c1 === undefined
    ? seal(string, or(n(one), shl(c0, n(8n))))
    : seal(string, or(or(n(two), shl(c0, n(8n))), shl(c1, n(24n))))

/**
 * Marked extractors used by concat/substring short arms. Not the exported
 * `unit` (that opens to `u(16)` at `linkString`); these stay `CodeUnit` so
 * String-pack seals keep branded leaves.
 *
 * @type {(b: Term, f: Term) => Term}
 */
const firstUnit = (b, f) => call('self', 'first_unit', [b, f])

/** @type {(b: Term, f: 0n | 1n, i: Term) => Term} */
const unitFrom = (b, f, i) => call('self', 'unit_at', [b, n(f), i])

/**
 * The hooks that Any's `defines` names, with the function they call, from
 * Any's `withHeap`: a long string in the IR heap counts through the Heap.
 *
 * @type {Module['functions']}
 */
const hooks = anyWithHeap.functions.filter(([k]) => hookNames.includes(k))

/** The tests of a word that Any declares where long strings alone are of the IR heap. */
const tests = wordTests([...hostKinds, ...stringNibbles])

/**
 * String where the IR heap holds long strings of the representation `rep`.
 * `made` says what a representation with blocks of its own makes otherwise
 * than the stock one.
 *
 * @type {(rep: StringRep, made?: Made) => Module}
 */
export const withHeapOf = (rep, made = {}) => {
    const { most } = rep

    /** The length of a block's string. */
    const blockLength = int(0n, most)

    /** Where the units of the block at `p` start, 4 bytes in: a block is 8-aligned, so an `or` adds them. @type {(p: Term) => Term} */
    const unitsOf = rep.first

    /**
     * The form of a string's bits: a short box is tested first, since an `s7x7`
     * box may hold any nibble. Any other string is misuse: no string of
     * NaNVM's form is left (S2 step 3).
     *
     * @type {(b: Term) => Term}
     */
    const formOf = b => if_(isShortBits(b), n(0n), if_(rep.isBlock(b), n(1n), assumed('not a value')))

    /**
     * The address of the block that the box `b` of a long string names, for a
     * read, which the Heap's `check` answers after it checks the box's tag
     * against its block's (H4d).
     *
     * @type {(b: Term) => Term}
     */
    const checked = rep.block

    /** The length of a string of form 0 or 1 by its bits. @type {(b: Term, f: Term) => Term} */
    const lengthOf = (b, f) => if_(eq(f, n(0n)), call('self', 'short_length', [b]), call('self', 'block_length', [checked(b)]))

    /**
     * The string of a new block of `k` units, of 3 to {@link most}, which
     * `write` writes from where the block's units start, after the length. The
     * string is sealed straight from `alloc`, which answers its first owner,
     * and the writes go through its bits.
     *
     * @type {(k: Term, write: (to: Term) => Term) => Term}
     */
    const block = (k, write) => let_('made', rep.fresh(k), s =>
        let_('q', rep.writable(s), q =>
            let_('length', rep.setLength(q, k), () =>
                let_('units', write(unitsOf(q)), () => s))))

    /**
     * `concat` of two strings of the IR: an empty one answers the other,
     * two of one unit each a short box, and any other two a new block of both
     * strings' units, where a block holds them.
     *
     * @type {(a: Term, b: Term, x: Term, y: Term, fa: Term, fb: Term) => Term}
     */
    const joined = (a, b, x, y, fa, fb) => let_('la', lengthOf(x, fa), la => let_('lb', lengthOf(y, fb), lb =>
        if_(eq(la, n(0n)), b,
            if_(eq(lb, n(0n)), a,
                let_('total', add(la, lb), total =>
                    // Two length-1 operands: brand via marked `first_unit`, then String-pack seal.
                    if_(eq(total, n(2n)), short(firstUnit(x, fa), firstUnit(y, fb)),
                        if_(le(total, n(most)),
                            made.whole !== undefined ? made.whole(total, x, fa, la, y, fb, lb) : block(total, to => let_('first', call('self', 'put', [to, x, fa, la]), () =>
                                call('self', 'put', [past(to, rep.bytes(la)), y, fb, lb]))),
                            misuse('out of memory'))))))))

    /**
     * `substring` of a string of form `f`, 0 or 1, of length `len`, whose bits
     * are `x`: every unit is the string itself, 2 units at most a short box,
     * and more a new block, which `copy` writes from a block and the stores of
     * each unit from a short box.
     *
     * @type {(s: Term, x: Term, f: 0n | 1n, len: Term, start: Term, end: Term) => Term}
     */
    const sliced = (s, x, f, len, start, end) =>
        if_(le(end, len),
            if_(le(start, end),
                if_(if_(eq(start, n(0n)), eq(end, len), false_), s,
                    let_('k', sub(end, start), k =>
                        if_(le(k, n(2n)),
                            if_(eq(k, n(0n)), boxed(n(EMPTY)),
                                // Short results: brand via marked `unit_at`, then String-pack seal.
                                if_(eq(k, n(1n)), short(unitFrom(x, f, start)),
                                    short(unitFrom(x, f, start), unitFrom(x, f, add(start, n(1n)))))),
                            made.part !== undefined ? made.part(k, x, f, start) : block(k, to => f === 1n
                                ? memoryOf('copy', [to, past(unitsOf(checked(x)), rep.bytes(start)), rep.bytes(k)])
                                : loop('unit', [['j', shortLength, n(0n)]], j => if_(lt(j, k),
                                    let_('stored', rep.store(past(to, rep.bytes(j)), call('self', 'short_unit', [x, add(start, j)])), () =>
                                        next('unit', [['j', add(j, n(1n))]])),
                                    make([]))))))),
                trap('not an index')),
            trap('not an index'))

    // String where the IR heap holds long strings, which `linkHeap` links from H3d on: it exports String's `length`,
    // `unit`, `from_unit`, `concat` and `substring`.
    return {
        imports: [ref, ['Heap', heap], memory, stringImport],
        defines: definesOf(rep.staticBlock, tests),
        functions: [
            ...hooks,
            ...shortUnits,
            // A block's length, which a block holds at most `most` of: a longer one is forged.
            ['block_length', hint({ inline: 'always' }, fn([['p', address]], blockLength, p =>
                let_('n', rep.length(p), k => if_(le(k, n(most)), k, assumed('not a value')))))],
            // A short box's length by its tag, whose index in `allTags` is its units.
            ['short_length', fn([['b', u(64)]], shortLength, b => byTag(b, tag => n(BigInt(allTags.indexOf(tag))), assumed('not a value')))],
            // Marked short-box extractor: brands through `unitOfTag` / `unit_*`.
            ['short_unit', extractsCodeUnits(fn([['b', u(64)], ['i', index]], codeUnit, (b, i) =>
                byTag(b, tag => unitOfTag(tag, b, i), assumed('not a value'))))],
            // Concat's length-1 arm: brand the sole unit of a short box or IR block (no OOB).
            ['first_unit', extractsCodeUnits(fn([['b', u(64)], ['f', form]], codeUnit, (b, f) =>
                if_(eq(f, n(0n)),
                    code_unit_of(and(shr(b, n(8n)), n(0xFFFFn))),
                    code_unit_of(rep.unitOf(checked(b))))))],
            // Substring short arms: brand unit `i` of form 0 or 1 (short_unit may fail past end).
            ['unit_at', extractsCodeUnits(fn([['b', u(64)], ['f', form], ['i', index]], codeUnit, (b, f, i) =>
                if_(eq(f, n(0n)), call('self', 'short_unit', [b, i]),
                    code_unit_of(rep.unitOf(checked(b), i)))))],
            // The stores of a short box's units at `to`, each tag's own.
            ['short_store', fn([['to', address], ['b', u(64)]], unit, (to, b) =>
                byTag(b, tag => storesOf(rep.unit, rep.store)(to, b, tag), assumed('not a value')))],
            // The units of a string of form 0 or 1 at `to`: a block's by one `copy`, a short box's by their stores.
            ['put', fn([['to', address], ['b', u(64)], ['f', form], ['len', blockLength]], unit, (to, b, f, len) =>
                if_(eq(f, n(1n)), memoryOf('copy', [to, unitsOf(checked(b)), rep.bytes(len)]), call('self', 'short_store', [to, b])))],
            // A unit as it is a code unit: every 16-bit unit is one (no-Rust 7e5).
            ['unit_of', extractsCodeUnits(fn([['c', u(16)]], codeUnit, c => code_unit_of(c)))],
            // The string of one unit, a short box: L0's `from_unit` in the IR, so no string of the host's is made
            // (no-Rust 7e5). The box holds no block, so it is lent: a caller that only reads it drops nothing.
            ['from_unit', lends(fn([['c', u(16)]], string, c => short(call('self', 'unit_of', [c]))))],
            ['length', hint({ inline: 'units' }, fn([['s', string]], index, s => let_('b', unseal(s), b =>
                if_(isShortBits(b), byTag(b, tag => n(BigInt(allTags.indexOf(tag))), assumed('not a value')),
                    if_(rep.isBlock(b), call('self', 'block_length', [checked(b)]), assumed('not a value'))))))],
            // Marked extractor: short / load16 / L0 arms all brand; export is CodeUnit.
            ['unit', extractsCodeUnits(fn([['s', string], ['i', index]], codeUnit, (s, i) => let_('b', unseal(s), b =>
                if_(isShortBits(b), byTag(b, tag => unitOfTag(tag, b, i), assumed('not a value')),
                    if_(rep.isBlock(b),
                        let_('p', checked(b), p => if_(lt(i, call('self', 'block_length', [p])),
                            code_unit_of(rep.unitOf(p, i)),
                            call('self', 'oob', []))),
                        assumed('not a value'))))))],
            ['concat', fn([['a', string], ['b', string]], string, (a, b) => let_('x', unseal(a), x => let_('y', unseal(b), y =>
                let_('fa', formOf(x), fa => let_('fb', formOf(y), fb => joined(a, b, x, y, fa, fb))))))],
            ['substring', fn([['s', string], ['start', index], ['end', index]], string, (s, start, end) => let_('x', unseal(s), x =>
                if_(isShortBits(x), let_('len', call('self', 'short_length', [x]), len => sliced(s, x, 0n, len, start, end)),
                    if_(rep.isBlock(x), let_('len', call('self', 'block_length', [checked(x)]), len => sliced(s, x, 1n, len, start, end)),
                        assumed('not a value')))))],
            ...(made.functions ?? []),
        ],
        exports: ['length', 'unit', 'concat', 'substring', 'from_unit'],
    }
}

/**
 * String of the stock representation.
 *
 * @type {Module}
 */
export const withHeap = withHeapOf(rep)
