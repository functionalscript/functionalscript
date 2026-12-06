/**
 * Short bigints in the IR
 * ([bigint.md](../../../../doc/sasha-gil/ir/bigint.md), PR 2 of its
 * order): the rows of `fjs:l1-native` that take and answer bigints, written
 * over the short box, which Any's module that holds containers defines
 * beside them, and which `linkAny` sends a program's `Native.*` calls of
 * the same names to.
 *
 * - **A short bigint is a box**, `s111_1111_1111_…_vvv1`: bit 63 the sign,
 *   bits 1 to 51 the magnitude, bit 0 set, and zero positive (choice 1).
 *   A value whose magnitude is below `2^51` is short wherever a row of
 *   this module makes it (choice 2), so two short bigints are equal where
 *   their bits are.
 * - **Each row computes on two short operands**: `bigintAdd` and
 *   `bigintSubtract` by sign and magnitude, `bigintMultiply` where each
 *   magnitude is below `2^26`, so the product fits 52 bits, and
 *   `bigintNegate`, `bigintEquals`, `bigintLess` and `bigintToNumber`
 *   always.
 * - **Anything else falls back to NaNVM's row**: a long operand, a NaNVM
 *   bigint that the host made, or a result past the short range. Each
 *   short operand crosses into NaNVM first, as Any's `nanvm_item` crosses
 *   one, by `Words.make_bigint` of a word written in a scratch block of
 *   the IR heap, and NaNVM's result comes back short where it fits, read
 *   as NaNVM's `bigintToNumber` answers it, which is exact in the short
 *   range (NaNVM writes words only into a region that its host reserved,
 *   so `read_words` cannot write into the IR heap).
 *
 * Long bigints of the IR heap are PR 3; until then NaNVM holds each one.
 *
 * @module
 *
 * @import { Fn, Interface, Term } from '../../types.ts'
 */

import { l0, string, words } from '../../l0/module.f.js'
import { native } from '../../native/module.f.js'
import {
    abs, add, and, bool, call, cast, eq, f64, false_, float, fn, if_, int, let_, lit, lt, le, mul, n, neg, only, or, own, seal, shl, shr, sub, trunc_sat, u, unseal, xor,
} from '../../module.f.js'
import { any } from '../any/module.f.js'
import { IR_STRING, SHORT_BIGINT, SHORT_MOST, blockTerm, isShortBigintTerm } from '../box/module.f.js'

/** A bigint. */
const bigint = only(any, 'bigint')

/** The type of a block of the IR heap that holds a long string, which a scratch block borrows. */
const stringType = /** @type {const} */ (0x40n)

/** The largest magnitude of a factor of a short product: `2^26 - 1`, so that two make no more than 52 bits. */
const FACTOR_MOST = /** @type {const} */ (0x3FF_FFFFn)

/** L0's BigInt, whose `length` counts a NaNVM bigint's words. */
const bigintImport = /** @type {readonly [string, Interface]} */ (l0.find(([k]) => k === 'BigInt'))

/** The interfaces that the rows import besides Any's own: L0's BigInt and Words, and L1's native rows. @type {readonly (readonly [string, Interface])[]} */
export const imports = [bigintImport, words, ['Native', native]]

/**
 * The rows that this module answers in place of NaNVM's, by their names in
 * `fjs:l1-native`.
 *
 * @type {readonly string[]}
 */
export const rows = ['bigintAdd', 'bigintSubtract', 'bigintMultiply', 'bigintNegate', 'bigintEquals', 'bigintLess', 'bigintToNumber']

/** The sign of a short bigint's bits: 0 or 1. @type {(b: Term) => Term} */
const signOf = b => shr(b, n(63n))

/** The magnitude of a short bigint's bits. @type {(b: Term) => Term} */
const magnitudeOf = b => and(shr(b, n(1n)), n(SHORT_MOST))

/** Bits of 16 at most, which the checker takes as holding no address: `x`'s from `from`, of `width` bits. @type {(x: Term, from: bigint, width: bigint) => Term} */
const chunk = (x, from, width) => and(shr(x, n(from)), n((1n << width) - 1n))

/**
 * The short bigint of a sign, 0 or 1, and a magnitude of
 * {@link SHORT_MOST} at most, both bound under names that start with `k`:
 * zero is positive. The box is joined of integers of 16 bits at most by
 * `or` and `shl`, which the checker takes as bits that hold no address,
 * as a short string's units are.
 *
 * @type {(k: string, s: Term, m: Term) => Term}
 */
const shortOf = (k, s, m) => let_(`${k}m`, m, mm => let_(`${k}s`, if_(eq(mm, n(0n)), n(0n), s), ss => seal(bigint, or(or(or(or(or(
    n(SHORT_BIGINT),
    shl(chunk(mm, 0n, 16n), n(1n))),
    shl(chunk(mm, 16n, 16n), n(17n))),
    shl(chunk(mm, 32n, 16n), n(33n))),
    shl(chunk(mm, 48n, 3n), n(49n))),
    shl(ss, n(63n))))))

/**
 * `body` of the sign and the magnitude of each of two short bigints' bits,
 * bound under names that start with `k`.
 *
 * @type {(k: string, a: Term, b: Term, body: (sa: Term, ma: Term, sb: Term, mb: Term) => Term) => Term}
 */
const parts = (k, a, b, body) => let_(`${k}sa`, signOf(a), sa => let_(`${k}ma`, magnitudeOf(a), ma =>
    let_(`${k}sb`, signOf(b), sb => let_(`${k}mb`, magnitudeOf(b), mb => body(sa, ma, sb, mb)))))

/**
 * The bits of the sum of two short bigints, a sign and a magnitude each,
 * or `long` where its magnitude is past {@link SHORT_MOST}. Of two signs,
 * the difference of the magnitudes takes the sign of the larger.
 *
 * @type {(sa: Term, ma: Term, sb: Term, mb: Term, long: Term) => Term}
 */
const sumOf = (sa, ma, sb, mb, long) => if_(eq(sa, sb),
    let_('sum', add(ma, mb), m => if_(le(m, n(SHORT_MOST)), shortOf('same', sa, m), long)),
    let_('diff', sub(ma, mb), d => if_(lt(d, n(0n)), shortOf('lo', sb, sub(n(0n), d)), shortOf('hi', sa, d))))

/**
 * NaNVM's row `name` of two borrowed bigints, each crossed into NaNVM
 * first, and its result made short where it fits. Names start with `k`.
 *
 * @type {(k: string, name: string, a: Term, b: Term) => Term}
 */
const fallback = (k, name, a, b) =>
    let_(`${k}na`, call('self', 'nanvm_arg', [a]), na =>
        let_(`${k}nb`, call('self', 'nanvm_arg', [b]), nb =>
            call('self', 'bigint_short', [call('Native', name, [na, nb])])))

/** Whether the bits of two values are both short bigints. @type {(a: Term, b: Term) => Term} */
const bothShort = (a, b) => if_(isShortBigintTerm(a), isShortBigintTerm(b), false_)

/**
 * A row of two bigints: `short` of their bits where both are short, which
 * answers `long` past the short range, and NaNVM's row `name` otherwise.
 *
 * @type {(name: string, short: (a: Term, b: Term, long: Term) => Term) => readonly [string, Fn]}
 */
const row2 = (name, short) => [name, fn([['a', bigint], ['b', bigint]], bigint, (a, b) =>
    let_('ab', unseal(a), ab => let_('bb', unseal(b), bb =>
        if_(isShortBigintTerm(ab), if_(isShortBigintTerm(bb), short(ab, bb, fallback('l', name, a, b)), fallback('o', name, a, b)),
            fallback('f', name, a, b)))))]

/**
 * Whether the short bigint of the bits `a` is less than the one of `b`:
 * two positive by magnitude, two negative by magnitude the other way, and
 * a negative one, never zero, less than a positive one.
 *
 * @type {(a: Term, b: Term) => Term}
 */
const lessShort = (a, b) => parts('c', a, b, (sa, ma, sb, mb) => if_(eq(sa, sb),
    if_(eq(sa, n(0n)), lt(ma, mb), lt(mb, ma)),
    eq(sa, n(1n))))

/**
 * The functions that Any's module defines for bigints: the scratch
 * helpers and the {@link rows}.
 *
 * @type {readonly (readonly [string, Fn])[]}
 */
export const functions = [
    // A scratch block of the IR heap, a long string of 4 units, whose 8 bytes at `+4` a word is written in or read
    // from; the lifetime pass drops it once its use is done.
    ['bigint_scratch', fn([], string, () => let_('scratch', seal(string, or(n(IR_STRING), call('Heap', 'alloc', [n(stringType), n(12n)]))), s =>
        let_('sized', call('Memory', 'store32', [blockTerm(unseal(s)), n(4n)]), () => s)))],
    // The NaNVM bigint of a short bigint's bits, owned.
    ['nanvm_bigint', fn([['b', u(64)]], bigint, b => let_('bm', magnitudeOf(b), m =>
        let_('bs', call('self', 'bigint_scratch', []), s => let_('bq', or(blockTerm(unseal(s)), n(4n)), q =>
            let_('bw', call('Memory', 'store64', [q, m]), () =>
                call('Words', 'make_bigint', [
                    if_(eq(m, n(0n)), n(0n), if_(eq(signOf(b), n(0n)), n(1n), n(-1n))),
                    q,
                    if_(eq(m, n(0n)), n(0n), n(1n)),
                ]))))))],
    // A bigint as NaNVM's row takes it, owned: a short one as a NaNVM bigint, and a NaNVM one as itself.
    ['nanvm_arg', fn([['v', bigint]], bigint, v => let_('ab', unseal(v), b => if_(isShortBigintTerm(b), call('self', 'nanvm_bigint', [b]), v)))],
    // The same of a value of any kind, as `bigintLess` takes one.
    ['nanvm_any', fn([['v', any]], any, v => let_('vb', unseal(v), b => if_(isShortBigintTerm(b), call('self', 'nanvm_bigint', [b]), v)))],
    // An owned bigint, short where it fits: a NaNVM one of no word is zero, and one of one word whose magnitude is
    // {@link SHORT_MOST} at most is read as NaNVM's `bigintToNumber` answers it, which is exact below `2^53`.
    ['bigint_short', fn([own('r', bigint)], bigint, r => let_('rb', unseal(r), rb => if_(isShortBigintTerm(rb), r,
        let_('words', call('BigInt', 'length', [r]), w => if_(eq(w, n(0n)), seal(bigint, n(SHORT_BIGINT)),
            if_(eq(w, n(1n)), let_('float', call('Native', 'bigintToNumber', [r]), x => let_('size', abs(x), m =>
                if_(le(m, lit(f64, Number(SHORT_MOST))),
                    shortOf('back', if_(lt(x, lit(f64, 0)), n(1n), n(0n)), trunc_sat(int(0n, SHORT_MOST), m)),
                    r))),
                r))))))],
    row2('bigintAdd', (a, b, long) => parts('a', a, b, (sa, ma, sb, mb) => sumOf(sa, ma, sb, mb, long))),
    row2('bigintSubtract', (a, b, long) => parts('s', a, b, (sa, ma, sb, mb) => sumOf(sa, ma, xor(sb, n(1n)), mb, long))),
    row2('bigintMultiply', (a, b, long) => parts('m', a, b, (sa, ma, sb, mb) => if_(le(ma, n(FACTOR_MOST)), if_(le(mb, n(FACTOR_MOST)),
        let_('product', mul(ma, mb), p => if_(le(p, n(SHORT_MOST)), shortOf('mul', xor(sa, sb), p), long)),
        long), long))),
    ['bigintNegate', fn([['a', bigint]], bigint, a => let_('nb', unseal(a), b => if_(isShortBigintTerm(b),
        shortOf('neg', xor(signOf(b), n(1n)), magnitudeOf(b)),
        let_('nn', call('self', 'nanvm_arg', [a]), x => call('self', 'bigint_short', [call('Native', 'bigintNegate', [x])])))))],
    ['bigintEquals', fn([['a', bigint], ['b', bigint]], bool, (a, b) =>
        let_('eb', unseal(a), ab => let_('ebb', unseal(b), bb => if_(bothShort(ab, bb), eq(ab, bb),
            let_('ena', call('self', 'nanvm_arg', [a]), na =>
                let_('enb', call('self', 'nanvm_arg', [b]), nb => call('Native', 'bigintEquals', [na, nb])))))))],
    ['bigintLess', fn([['a', any], ['b', any]], f64, (a, b) => let_('lb', unseal(a), ab => let_('lbb', unseal(b), bb =>
        if_(bothShort(ab, bb), if_(lessShort(ab, bb), lit(f64, 1), lit(f64, 0)),
            let_('lna', call('self', 'nanvm_any', [a]), na => let_('lnb', call('self', 'nanvm_any', [b]), nb =>
                call('Native', 'bigintLess', [na, nb])))))))],
    ['bigintToNumber', fn([['b', bigint]], f64, b => let_('tb', unseal(b), bits => if_(isShortBigintTerm(bits),
        let_('tm', float(magnitudeOf(bits)), m => if_(eq(signOf(bits), n(0n)), m, neg(m))),
        let_('tn', call('self', 'nanvm_arg', [b]), x => call('Native', 'bigintToNumber', [x])))))],
]
