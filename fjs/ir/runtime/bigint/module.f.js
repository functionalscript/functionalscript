/**
 * Bigints in the IR
 * ([bigint.md](../../../../doc/sasha-gil/ir/bigint.md), PRs 2 and 3 of its
 * order): the rows of `fjs:l1-native` that take and answer bigints, written
 * over the short box and the long block, which Any's module that holds
 * containers defines beside them, and which `linkAny` sends a program's
 * `Native.*` calls of the same names to.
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
 * - **A long bigint is a block of the IR heap** (choices 3 and 4): type
 *   `0x50`, boxed `IR_BIGINT | t` (kind nibble 10); its first word holds
 *   the limb count in its low 32 bits and the sign, 0 or 1, in its high
 *   32, then the magnitude's 32-bit limbs, lowest first, with no zero limb
 *   at the top, and where the count is odd the upper half of the last word
 *   0. A value that fits the short box is never long (choice 2). Add,
 *   subtract and multiply of two bigints of the IR, short or long, and
 *   negate, compare and `length` of one, are written over limbs here; a
 *   short result past the short range becomes long. A long bigint holds no
 *   reference, so its last drop frees it and the recount reads none of it.
 * - **Anything else falls back to NaNVM's row**: a NaNVM bigint that the
 *   host made, a row that this module does not answer, `bigintToNumber` of
 *   a long bigint, and a result that may pass NaNVM's limit of `2^14`
 *   words (`2^15` limbs, choice 5), so that NaNVM answers or throws its
 *   `RangeError` as it does. Each bigint of the IR crosses into NaNVM
 *   first, as Any's `nanvm_item` crosses one, by `Words.make_bigint` of
 *   its words: a short one's word written in a scratch block of the IR
 *   heap, a long one's limbs read in place. NaNVM's result comes back
 *   short where it fits, read as NaNVM's `bigintToNumber` answers it,
 *   which is exact in the short range (NaNVM writes words only into a
 *   region that its host reserved, so `read_words` cannot write into the
 *   IR heap), and stays NaNVM's otherwise.
 *
 * @module
 *
 * @import { Fn, Interface, Term } from '../../types.ts'
 */

import { l0, string, words } from '../../l0/module.f.js'
import { native } from '../../native/module.f.js'
import {
    abs, add, and, bool, call, eq, f64, false_, float, fn, if_, int, let_, lit, loop, lt, le, make, misuse, mul, n, neg, next, only, or, own, seal, shl, shr, sub, true_, trunc_sat, u, unseal, xor,
} from '../../module.f.js'
import { any } from '../any/module.f.js'
import { IR_STRING, KIND, REF_TAG, SHORT_BIGINT, SHORT_MOST, blockTerm, isShortBigintTerm } from '../box/module.f.js'

/** A bigint. */
const bigint = only(any, 'bigint')

/** The type of a block of the IR heap that holds a long string, which a scratch block borrows. */
const stringType = /** @type {const} */ (0x40n)

/**
 * The box of a long bigint in the IR heap whose block is at address 0: a
 * reference whose kind nibble is 10 (choice 3).
 */
export const IR_BIGINT = /** @type {const} */ (0x7FFA_0000_0000_0002n)

/** The type of a long bigint's block: kind 5, as Any's `kind` answers, in its high nibble. */
const bigintType = /** @type {const} */ (0x50n)

/** NaNVM's limit, `2^14` words of 64 bits, in limbs of 32 (choice 5). */
const LIMBS_MOST = /** @type {const} */ (0x8000n)

/** A limb count, of a short bigint or a long one, which is NaNVM's limit and one more limb at most. */
const limbs = int(0n, LIMBS_MOST + 1n)

/** Whether the bits of a value are a long bigint of the IR heap: a reference of kind nibble 10. @type {(b: Term) => Term} */
export const isIrBigintTerm = b => eq(and(b, n(REF_TAG | KIND)), n(IR_BIGINT))

/** Whether the bits of a value are a bigint of the IR, short or long. @type {(b: Term) => Term} */
const isIrBigTerm = b => if_(isShortBigintTerm(b), true_, isIrBigintTerm(b))

/** The address of the limb `i` of the long bigint at `p`, which the mask keeps a `u(32)`. @type {(p: Term, i: Term) => Term} */
const limbAt = (p, i) => and(add(p, add(n(8n), shl(i, n(2n)))), n(0xFFFF_FFFFn))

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
 * Whether the short bigint of the bits `a` is less than the one of `b`:
 * two positive by magnitude, two negative by magnitude the other way, and
 * a negative one, never zero, less than a positive one.
 *
 * @type {(a: Term, b: Term) => Term}
 */
const lessShort = (a, b) => parts('c', a, b, (sa, ma, sb, mb) => if_(eq(sa, sb),
    if_(eq(sa, n(0n)), lt(ma, mb), lt(mb, ma)),
    eq(sa, n(1n))))

/** A row's call of the function `name` of this module on two bigints, `a` and `b`, which it borrows. @type {(name: string, a: Term, b: Term) => Term} */
const own2 = (name, a, b) => call('self', name, [a, b])

/**
 * A row of two bigints: `short` of their bits where both are short, which
 * answers `long` past the short range, `long`, this module's function of
 * them over limbs, where both are bigints of the IR, and NaNVM's row
 * `name` otherwise.
 *
 * @type {(name: string, long: string, short: (a: Term, b: Term, long: Term) => Term) => readonly [string, Fn]}
 */
const row2 = (name, long, short) => [name, fn([['a', bigint], ['b', bigint]], bigint, (a, b) =>
    let_('ab', unseal(a), ab => let_('bb', unseal(b), bb =>
        if_(isShortBigintTerm(ab), if_(isShortBigintTerm(bb), short(ab, bb, own2(long, a, b)), if_(isIrBigintTerm(bb), own2(long, a, b), fallback('o', name, a, b))),
            if_(isIrBigintTerm(ab), if_(isIrBigTerm(bb), own2(long, a, b), fallback('i', name, a, b)), fallback('f', name, a, b))))))]

/**
 * A function of two bigints of the IR, `a` and `b`, which it borrows: `body`
 * of the bits, the address (0 of a short one), the limb count and the sign
 * of each, where `limit` of the two counts may not pass NaNVM's limit, and
 * NaNVM's row `name` otherwise, which answers or throws as NaNVM does.
 *
 * @type {(name: string, limit: (ca: Term, cb: Term) => Term, body: (x: readonly [Term, Term, Term, Term], y: readonly [Term, Term, Term, Term]) => Term) => Fn}
 */
const overLimbs = (name, limit, body) => fn([['a', bigint], ['b', bigint]], bigint, (a, b) =>
    let_('xb', unseal(a), xb => let_('yb', unseal(b), yb =>
        let_('xp', call('self', 'big_at', [xb]), xp => let_('yp', call('self', 'big_at', [yb]), yp =>
            let_('xc', call('self', 'big_count', [xb, xp]), xc => let_('yc', call('self', 'big_count', [yb, yp]), yc =>
                if_(le(limit(xc, yc), n(LIMBS_MOST)),
                    let_('xs', call('self', 'big_sign', [xb, xp]), xs => let_('ys', call('self', 'big_sign', [yb, yp]), ys =>
                        body([xb, xp, xc, xs], [yb, yp, yc, ys]))),
                    fallback('n', name, a, b)))))))))

/** The larger of two counts, plus one: the most limbs of a sum. @type {(a: Term, b: Term) => Term} */
const sumLimbs = (a, b) => add(if_(lt(a, b), b, a), n(1n))

/**
 * The functions that Any's module defines for bigints, of the box check
 * `block`: the scratch and limb helpers and the {@link rows}.
 *
 * @type {(block: (b: Term) => Term) => readonly (readonly [string, Fn])[]}
 */
export const functions = block => [
    // A scratch block of the IR heap, a long string of 4 units, whose 8 bytes at `+4` a word is written in or read
    // from; the lifetime pass drops it once its use is done.
    ['bigint_scratch', fn([], string, () => let_('scratch', seal(string, or(n(IR_STRING), call('Heap', 'alloc', [n(stringType), n(12n)]))), s =>
        let_('sized', call('Memory', 'store32', [blockTerm(unseal(s)), n(4n)]), () => s)))],
    // The NaNVM bigint of a bigint of the IR's bits, owned: a short one's word written in a scratch block, a long
    // one's limbs read in place, two to a word.
    ['nanvm_bigint', fn([['b', u(64)]], bigint, b => if_(isShortBigintTerm(b),
        let_('bm', magnitudeOf(b), m =>
            let_('bs', call('self', 'bigint_scratch', []), s => let_('bq', or(blockTerm(unseal(s)), n(4n)), q =>
                let_('bw', call('Memory', 'store64', [q, m]), () =>
                    call('Words', 'make_bigint', [
                        if_(eq(m, n(0n)), n(0n), if_(eq(signOf(b), n(0n)), n(1n), n(-1n))),
                        q,
                        if_(eq(m, n(0n)), n(0n), n(1n)),
                    ]))))),
        let_('lp', call('self', 'big_at', [b]), p => let_('lc', call('self', 'big_count', [b, p]), c =>
            call('Words', 'make_bigint', [
                if_(eq(call('self', 'big_sign', [b, p]), n(0n)), n(1n), n(-1n)),
                limbAt(p, n(0n)),
                shr(add(c, n(1n)), n(1n)),
            ])))))],
    // A bigint as NaNVM's row takes it, owned: one of the IR as a NaNVM bigint, and a NaNVM one as itself.
    ['nanvm_arg', fn([['v', bigint]], bigint, v => let_('ab', unseal(v), b => if_(isIrBigTerm(b), call('self', 'nanvm_bigint', [b]), v)))],
    // The same of a value of any kind, as `bigintLess` takes one, crossed as Any's `nanvm_item` crosses it.
    ['nanvm_any', fn([['v', any]], any, v => call('self', 'nanvm_item', [v]))],
    // An owned bigint, short where it fits: a NaNVM one of no word is zero, and one of one word whose magnitude is
    // {@link SHORT_MOST} at most is read as NaNVM's `bigintToNumber` answers it, which is exact below `2^53`.
    ['bigint_short', fn([own('r', bigint)], bigint, r => let_('rb', unseal(r), rb => if_(isShortBigintTerm(rb), r,
        let_('words', call('BigInt', 'length', [r]), w => if_(eq(w, n(0n)), seal(bigint, n(SHORT_BIGINT)),
            if_(eq(w, n(1n)), let_('float', call('Native', 'bigintToNumber', [r]), x => let_('size', abs(x), m =>
                if_(le(m, lit(f64, Number(SHORT_MOST))),
                    shortOf('back', if_(lt(x, lit(f64, 0)), n(1n), n(0n)), trunc_sat(int(0n, SHORT_MOST), m)),
                    r))),
                r))))))],
    // The address of a bigint of the IR's block, or 0 of a short one.
    ['big_at', fn([['b', u(64)]], u(32), b => if_(isShortBigintTerm(b), n(0n), call('Heap', 'check', [block(b)])))],
    // The limb count of a bigint of the IR, of its bits and its address: of a short one, from its magnitude; of a
    // long one, its first word's, which past NaNVM's limit and one more limb is forged.
    ['big_count', fn([['b', u(64)], ['p', u(32)]], limbs, (b, p) => if_(isShortBigintTerm(b),
        let_('cm', magnitudeOf(b), m => if_(eq(m, n(0n)), n(0n), if_(eq(shr(m, n(32n)), n(0n)), n(1n), n(2n)))),
        let_('cw', call('Memory', 'load32', [p]), w => if_(le(w, n(LIMBS_MOST + 1n)), w, misuse('not a value')))))],
    // The sign of a bigint of the IR, 0 or 1, of its bits and its address.
    ['big_sign', fn([['b', u(64)], ['p', u(32)]], int(0n, 1n), (b, p) => if_(isShortBigintTerm(b), signOf(b),
        let_('sw', call('Memory', 'load32', [and(add(p, n(4n)), n(0xFFFF_FFFFn))]), w => if_(le(w, n(1n)), w, misuse('not a value')))))],
    // The limb `i` of a bigint of the IR's magnitude, of its bits and its address, and 0 past its count.
    ['big_limb', fn([['b', u(64)], ['p', u(32)], ['i', u(32)]], u(32), (b, p, i) => if_(isShortBigintTerm(b),
        let_('lm', magnitudeOf(b), m => if_(eq(i, n(0n)), and(m, n(0xFFFF_FFFFn)), if_(eq(i, n(1n)), shr(m, n(32n)), n(0n)))),
        if_(lt(i, call('Memory', 'load32', [p])), call('Memory', 'load32', [limbAt(p, i)]), n(0n))))],
    // A new long bigint's block of `c` limbs, which `big_finish` makes a value.
    ['big_alloc', fn([['c', u(32)]], bigint, c => if_(le(c, n(LIMBS_MOST + 1n)),
        seal(bigint, or(n(IR_BIGINT), call('Heap', 'alloc', [n(bigintType), add(n(8n), shl(shr(add(c, n(1n)), n(1n)), n(3n)))]))),
        misuse('out of memory')))],
    // The value of the block `r` of `c` limbs, whose sign is `s`, written: its top zero limbs dropped, short where it
    // fits, which drops `r`, and else its first word and the upper half of its last word written.
    ['big_finish', fn([own('r', bigint), ['s', int(0n, 1n)], ['c', u(32)]], bigint, (r, s_, c) =>
        let_('fp', call('Heap', 'check', [block(unseal(r))]), p =>
            let_('top', loop('trim', [['k', u(32), c]], k => if_(le(k, n(0n)), k,
                let_('below', sub(k, n(1n)), j => if_(eq(call('Memory', 'load32', [limbAt(p, j)]), n(0n)), next('trim', [['k', j]]), k)))), t =>
                let_('low', if_(lt(n(0n), t), call('Memory', 'load32', [limbAt(p, n(0n))]), n(0n)), l0 =>
                    let_('high', if_(lt(n(1n), t), call('Memory', 'load32', [limbAt(p, n(1n))]), n(0n)), l1 =>
                        let_('fm', if_(le(t, n(2n)), or(l0, shl(l1, n(32n))), n(SHORT_MOST + 1n)), m =>
                            if_(le(m, n(SHORT_MOST)), shortOf('fin', s_, m),
                                let_('counted', call('Memory', 'store32', [p, t]), () =>
                                    let_('signed', call('Memory', 'store32', [and(add(p, n(4n)), n(0xFFFF_FFFFn)), s_]), () =>
                                        let_('padded', if_(eq(and(t, n(1n)), n(1n)), call('Memory', 'store32', [limbAt(p, t), n(0n)]), make([])), () =>
                                            r))))))))))],
    // How the magnitude of `a` compares with that of `b`, of their bits, addresses and counts: -1, 0 or 1.
    ['big_compare', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['b', u(64)], ['pb', u(32)], ['cb', limbs]], int(-1n, 1n), (a, pa, ca, b, pb, cb) =>
        if_(lt(ca, cb), n(-1n), if_(lt(cb, ca), n(1n),
            loop('down', [['k', u(32), ca]], k => if_(le(k, n(0n)), n(0n),
                let_('ck', sub(k, n(1n)), j => let_('cx', call('self', 'big_limb', [a, pa, j]), x => let_('cy', call('self', 'big_limb', [b, pb, j]), y =>
                    if_(lt(x, y), n(-1n), if_(lt(y, x), n(1n), next('down', [['k', j]])))))))))))],
    // The bigint of the sign `s` and the sum of the magnitudes of `a` and `b`, of their bits, addresses and counts.
    ['big_add_magnitudes', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['b', u(64)], ['pb', u(32)], ['cb', limbs], ['s', int(0n, 1n)]], bigint,
        (a, pa, ca, b, pb, cb, s_) => let_('ac', sumLimbs(ca, cb), c => let_('ar', call('self', 'big_alloc', [c]), r =>
            let_('ap', call('Heap', 'check', [block(unseal(r))]), p =>
                let_('added', loop('carry', [['i', u(32), n(0n)], ['up', int(0n, 1n), n(0n)]], (i, up) => if_(lt(i, c),
                    let_('at', add(add(call('self', 'big_limb', [a, pa, i]), call('self', 'big_limb', [b, pb, i])), up), t =>
                        let_('as', call('Memory', 'store32', [limbAt(p, i), and(t, n(0xFFFF_FFFFn))]), () =>
                            next('carry', [['i', add(i, n(1n))], ['up', shr(t, n(32n))]]))),
                    make([]))), () => call('self', 'big_finish', [r, s_, c]))))))],
    // The bigint of the sign `s` and the magnitude of `a` less that of `b`, which is not larger, of their bits,
    // addresses and counts.
    ['big_sub_magnitudes', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['b', u(64)], ['pb', u(32)], ['cb', limbs], ['s', int(0n, 1n)]], bigint,
        (a, pa, ca, b, pb, cb, s_) => let_('sr', call('self', 'big_alloc', [ca]), r =>
            let_('sp', call('Heap', 'check', [block(unseal(r))]), p =>
                let_('subtracted', loop('borrow', [['i', u(32), n(0n)], ['down', int(0n, 1n), n(0n)]], (i, down) => if_(lt(i, ca),
                    let_('sd', sub(sub(call('self', 'big_limb', [a, pa, i]), call('self', 'big_limb', [b, pb, i])), down), d =>
                        if_(lt(d, n(0n)),
                            let_('sl', call('Memory', 'store32', [limbAt(p, i), add(d, n(0x1_0000_0000n))]), () =>
                                next('borrow', [['i', add(i, n(1n))], ['down', n(1n)]])),
                            let_('sh', call('Memory', 'store32', [limbAt(p, i), d]), () =>
                                next('borrow', [['i', add(i, n(1n))], ['down', n(0n)]])))),
                    make([]))), () => call('self', 'big_finish', [r, s_, ca])))))],
    // The sum of `a` of the sign `sa` and `b` of the sign `sb`, of their bits, addresses and counts: of one sign, the
    // sum of the magnitudes; of two, the difference of the larger and the smaller, of the larger's sign.
    ['big_add_signed', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['sa', int(0n, 1n)], ['b', u(64)], ['pb', u(32)], ['cb', limbs], ['sb', int(0n, 1n)]], bigint,
        (a, pa, ca, sa, b, pb, cb, sb) => if_(eq(sa, sb), call('self', 'big_add_magnitudes', [a, pa, ca, b, pb, cb, sa]),
            let_('order', call('self', 'big_compare', [a, pa, ca, b, pb, cb]), o => if_(eq(o, n(0n)), seal(bigint, n(SHORT_BIGINT)),
                if_(lt(n(0n), o), call('self', 'big_sub_magnitudes', [a, pa, ca, b, pb, cb, sa]), call('self', 'big_sub_magnitudes', [b, pb, cb, a, pa, ca, sb]))))))],
    ['bigint_add_ir', overLimbs('bigintAdd', sumLimbs, ([a, pa, ca, sa], [b, pb, cb, sb]) =>
        call('self', 'big_add_signed', [a, pa, ca, sa, b, pb, cb, sb]))],
    ['bigint_subtract_ir', overLimbs('bigintSubtract', sumLimbs, ([a, pa, ca, sa], [b, pb, cb, sb]) =>
        call('self', 'big_add_signed', [a, pa, ca, sa, b, pb, cb, xor(sb, n(1n))]))],
    // The product of two bigints of the IR, limb by limb into a block of as many limbs as both, each partial sum a
    // 64-bit word: a limb plus a product of two limbs plus a carry is `2^64 - 1` at most.
    ['bigint_multiply_ir', overLimbs('bigintMultiply', (ca, cb) => add(ca, cb), ([a, pa, ca, sa], [b, pb, cb, sb]) =>
        if_(eq(ca, n(0n)), seal(bigint, n(SHORT_BIGINT)), if_(eq(cb, n(0n)), seal(bigint, n(SHORT_BIGINT)),
            let_('mc', add(ca, cb), c => let_('mr', call('self', 'big_alloc', [c]), r =>
                let_('mp', call('Heap', 'check', [block(unseal(r))]), p =>
                    let_('zeroed', loop('zero', [['z', u(32), n(0n)]], z => if_(lt(z, c),
                        let_('mz', call('Memory', 'store32', [limbAt(p, z), n(0n)]), () => next('zero', [['z', add(z, n(1n))]])),
                        make([]))), () =>
                        let_('rows', loop('row', [['i', u(32), n(0n)]], i => if_(lt(i, ca),
                            let_('ai', call('self', 'big_limb', [a, pa, i]), x =>
                                let_('last', loop('column', [['j', u(32), n(0n)], ['up', u(32), n(0n)]], (j, up) => if_(lt(j, cb),
                                    let_('mt', add(add(call('Memory', 'load32', [limbAt(p, add(i, j))]), mul(x, call('self', 'big_limb', [b, pb, j]))), up), t =>
                                        let_('ms', call('Memory', 'store32', [limbAt(p, add(i, j)), and(t, n(0xFFFF_FFFFn))]), () =>
                                            next('column', [['j', add(j, n(1n))], ['up', shr(t, n(32n))]]))),
                                    up)), top =>
                                    let_('mtop', call('Memory', 'store32', [limbAt(p, add(i, cb)), top]), () => next('row', [['i', add(i, n(1n))]])))),
                            make([]))), () => call('self', 'big_finish', [r, xor(sa, sb), c])))))))))],
    // The negation of a long bigint of the IR: its limbs copied into a new block of the other sign.
    ['bigint_negate_ir', fn([['a', bigint]], bigint, a => let_('nb', unseal(a), b => let_('np', call('self', 'big_at', [b]), pa =>
        let_('nc', call('self', 'big_count', [b, pa]), c => let_('nr', call('self', 'big_alloc', [c]), r =>
            let_('nq', call('Heap', 'check', [block(unseal(r))]), q =>
                let_('copied', loop('copy', [['i', u(32), n(0n)]], i => if_(lt(i, c),
                    let_('nl', call('Memory', 'store32', [limbAt(q, i), call('self', 'big_limb', [b, pa, i])]), () => next('copy', [['i', add(i, n(1n))]])),
                    make([]))), () => call('self', 'big_finish', [r, xor(call('self', 'big_sign', [b, pa]), n(1n)), c]))))))))],
    // How two bigints of the IR compare as values, of their bits: -1, 0 or 1. Two signs order by sign, and one by
    // magnitude, the other way where negative.
    ['big_order', fn([['a', u(64)], ['b', u(64)]], int(-1n, 1n), (a, b) => let_('op', call('self', 'big_at', [a]), pa => let_('oq', call('self', 'big_at', [b]), pb =>
        let_('os', call('self', 'big_sign', [a, pa]), sa => let_('ot', call('self', 'big_sign', [b, pb]), sb =>
            if_(lt(sa, sb), n(1n), if_(lt(sb, sa), n(-1n),
                let_('om', call('self', 'big_compare', [a, pa, call('self', 'big_count', [a, pa]), b, pb, call('self', 'big_count', [b, pb])]), m =>
                    if_(eq(sa, n(0n)), m, sub(n(0n), m))))))))))],
    row2('bigintAdd', 'bigint_add_ir', (a, b, long) => parts('a', a, b, (sa, ma, sb, mb) => sumOf(sa, ma, sb, mb, long))),
    row2('bigintSubtract', 'bigint_subtract_ir', (a, b, long) => parts('s', a, b, (sa, ma, sb, mb) => sumOf(sa, ma, xor(sb, n(1n)), mb, long))),
    row2('bigintMultiply', 'bigint_multiply_ir', (a, b, long) => parts('m', a, b, (sa, ma, sb, mb) => if_(le(ma, n(FACTOR_MOST)), if_(le(mb, n(FACTOR_MOST)),
        let_('product', mul(ma, mb), p => if_(le(p, n(SHORT_MOST)), shortOf('mul', xor(sa, sb), p), long)),
        long), long))),
    ['bigintNegate', fn([['a', bigint]], bigint, a => let_('nb', unseal(a), b => if_(isShortBigintTerm(b),
        shortOf('neg', xor(signOf(b), n(1n)), magnitudeOf(b)),
        if_(isIrBigintTerm(b), call('self', 'bigint_negate_ir', [a]),
            let_('nn', call('self', 'nanvm_arg', [a]), x => call('self', 'bigint_short', [call('Native', 'bigintNegate', [x])]))))))],
    // Two bigints of the IR are equal where their bits are, both short, or where both are long and their counts, signs
    // and limbs are, since a short one and a long one are never equal (choice 2).
    ['bigintEquals', fn([['a', bigint], ['b', bigint]], bool, (a, b) =>
        let_('eb', unseal(a), ab => let_('ebb', unseal(b), bb => if_(bothShort(ab, bb), eq(ab, bb),
            if_(isIrBigTerm(ab), if_(isIrBigTerm(bb), eq(call('self', 'big_order', [ab, bb]), n(0n)), call('self', 'bigint_equals_nanvm', [a, b])),
                call('self', 'bigint_equals_nanvm', [a, b]))))))],
    ['bigint_equals_nanvm', fn([['a', bigint], ['b', bigint]], bool, (a, b) =>
        let_('ena', call('self', 'nanvm_arg', [a]), na =>
            let_('enb', call('self', 'nanvm_arg', [b]), nb => call('Native', 'bigintEquals', [na, nb]))))],
    ['bigintLess', fn([['a', any], ['b', any]], f64, (a, b) => let_('lb', unseal(a), ab => let_('lbb', unseal(b), bb =>
        if_(bothShort(ab, bb), if_(lessShort(ab, bb), lit(f64, 1), lit(f64, 0)),
            if_(isIrBigTerm(ab), if_(isIrBigTerm(bb), if_(lt(call('self', 'big_order', [ab, bb]), n(0n)), lit(f64, 1), lit(f64, 0)), call('self', 'bigint_less_nanvm', [a, b])),
                call('self', 'bigint_less_nanvm', [a, b]))))))],
    ['bigint_less_nanvm', fn([['a', any], ['b', any]], f64, (a, b) =>
        let_('lna', call('self', 'nanvm_any', [a]), na => let_('lnb', call('self', 'nanvm_any', [b]), nb =>
            call('Native', 'bigintLess', [na, nb]))))],
    ['bigintToNumber', fn([['b', bigint]], f64, b => let_('tb', unseal(b), bits => if_(isShortBigintTerm(bits),
        let_('tm', float(magnitudeOf(bits)), m => if_(eq(signOf(bits), n(0n)), m, neg(m))),
        let_('tn', call('self', 'nanvm_arg', [b]), x => call('Native', 'bigintToNumber', [x])))))],
    // L0's `length` of a bigint, in 64-bit words, of either heap: a short one's is 0 or 1, a long one's its limb count
    // halved and rounded up, and a NaNVM one's NaNVM's.
    ['bigint_length', fn([['b', bigint]], u(31), b => let_('gb', unseal(b), bits => if_(isShortBigintTerm(bits),
        if_(eq(magnitudeOf(bits), n(0n)), n(0n), n(1n)),
        if_(isIrBigintTerm(bits),
            let_('gp', call('self', 'big_at', [bits]), p => shr(add(call('self', 'big_count', [bits, p]), n(1n)), n(1n))),
            call('BigInt', 'length', [b])))))],
]
