/**
 * Bigints in the IR
 * ([bigint.md](../../../../doc/sasha-gil/ir/bigint.md), PRs 2 to 5 of its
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
 *   always. `bigintLess` of a bigint and a number is exact, from the
 *   number's bits, and of a bigint and a string reads the string as
 *   `StringToBigInt` does (white space, `0x` / `0o` / `0b`, a sign only
 *   before decimal digits), with no Native row (no-Rust 7d4).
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
 * - **Divide, remainder, shift and `and`** of bigints of the IR are written
 *   here too: on two short operands by the IR's unsigned `div` and `rem`
 *   of the magnitudes, and by shifts and `and` of the 52-bit two's
 *   complement; on a long one, by one limb in one pass, by more with
 *   Knuth's algorithm D, a shift by whole limbs and a shift of bits, and
 *   `and` limb by limb in two's complement. A quotient rounds toward
 *   zero, a remainder has the dividend's sign, `>>` rounds down, and a
 *   zero divisor is an IR `Functions.throw` of NaNVM's
 *   `RangeError: Division by zero` (same observable as Native's channel),
 *   with no Native call.
 * - **Conversions are written here too.** `bigintToNumber` of a long
 *   bigint is the nearest number, ties to even, of its top 64 bits with
 *   every lower bit as a sticky bit. `bigintToString` writes a string of
 *   the IR: a short box of 2 units at most, and otherwise a long string's
 *   block, whose digits are the remainders of dividing in place by `10^9`,
 *   or by the largest power of another radix that a limb holds; of a radix
 *   that is a power of two, each digit is read from its bits.
 *   `stringToBigInt`, which makes each bigint literal at start-up, reads a
 *   decimal text of 15 digits at most into a short bigint, and a longer
 *   one nine digits at a time into limbs, so literals are bigints of the
 *   IR.
 * - **Every bigint that a row reads is the IR's** (no-Rust 7e5, D9): a
 *   host admits its own at entry, writing a long one's limbs into a block
 *   of the IR heap, and refuses one past NaNVM's limit of `2^14` words
 *   (`2^15` limbs, choice 5) there, so a row misuses any other. A result
 *   past that limit throws NaNVM's `RangeError` by the module's
 *   `bigint_throw`. No bigint of the IR crosses into NaNVM (S2 step 2b):
 *   a host reads a short one from its bits and a long one's limbs in place.
 *
 * @module
 *
 * @import { Fn, Interface, Term, Type } from '../../types.ts'
 * @import { StringRep } from '../string/types.ts'
 */

import { l0, string } from '../../l0/module.f.js'
import {
    abs, add, and, bool, call, canon, cast, codeUnit, code_unit_of, div, eq, extractsCodeUnits, f64, false_, float, fn, from_bits, hint, if_, int, let_, lit, loop, lt, le, make, misuse, mul, n, ne, neg, never, next, only, or, own, rem, seal, shl, shr, sub, to_bits, true_, trunc_sat, u, unseal, xor,
} from '../../module.f.js'
import { any } from '../any/module.f.js'
import { KIND, REF_TAG, SHORT_BIGINT, SHORT_MOST, isShortBigintTerm } from '../box/module.f.js'
import { boxOf } from '../claims/module.f.js'
import { block as bigintBlock } from './claim.f.js'
import { pack } from '../string/short.f.js'
import { assertOk } from '../../../asserts/module.f.js'
import { error } from '../../../wasm/runtime/l1/error/module.f.js'

/** A bigint. */
const bigint = only(any, 'bigint')

/**
 * The box of a long bigint in the IR heap whose block is at address 0: a
 * reference whose kind nibble is 10 (choice 3).
 */
export const IR_BIGINT = boxOf(bigintBlock.nibble)

/** The type of a long bigint's block: kind 5, as Any's `kind` answers, in its high nibble. */
const bigintType = bigintBlock.type

/** NaNVM's limit, `2^14` words of 64 bits, in limbs of 32 (choice 5). */
const LIMBS_MOST = /** @type {const} */ (0x8000n)

/** The most limbs of a bigint that a host admits: {@link LIMBS_MOST}, which the host reads here (no-Rust 7e5, D7). */
export const limbsMost = Number(LIMBS_MOST)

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

/** L0's Functions, whose `throw` is the IR zero-divisor channel. */
const functionsImport = /** @type {readonly [string, Interface]} */ (l0.find(([k]) => k === 'Functions'))

/** The interfaces that the rows import besides Any's own: L0's Functions. @type {readonly (readonly [string, Interface])[]} */
export const imports = [functionsImport]

/**
 * The rows that this module answers in place of NaNVM's, by their names in
 * `fjs:l1-native`.
 *
 * @type {readonly string[]}
 */
export const rows = ['bigintAdd', 'bigintSubtract', 'bigintMultiply', 'bigintDivide', 'bigintRemainder', 'bigintShiftRight', 'bigintAnd', 'bigintOr', 'bigintXor', 'bigintNot', 'bigintNegate', 'bigintEquals', 'bigintLess', 'bigintToNumber', 'bigintToString', 'stringToBigInt', 'numberToBigInt', 'stringParseBigInt']

/** The sign of a short bigint's bits: 0 or 1. @type {(b: Term) => Term} */
const signOf = b => shr(b, n(63n))

/** The magnitude of a short bigint's bits. @type {(b: Term) => Term} */
const magnitudeOf = b => and(shr(b, n(1n)), n(SHORT_MOST))

/** Bits of 16 at most, which the checker takes as holding no address: `x`'s from `from`, of `width` bits. @type {(x: Term, from: bigint, width: bigint) => Term} */
const chunk = (x, from, width) => and(shr(x, n(from)), n((1n << width) - 1n))

/**
 * The short bigint of a sign, 0 or 1, and a magnitude of
 * {@link SHORT_MOST} at most, both bound under names that start with `k`:
 * zero is positive. The magnitude is masked to {@link SHORT_MOST} so the
 * bound local's type fits the short-BigInt pack's 51-bit width (callers may
 * pass a wider term after a runtime range check). The sign leaf keeps the
 * zero-normalizing `if_` in the seal operand so the checker sees the pack
 * form ([addressless.md](../../../../doc/sasha-gil/ir/addressless.md) A2).
 *
 * @type {(k: string, s: Term, m: Term) => Term}
 */
const shortOf = (k, s, m) => let_(`${k}m`, and(m, n(SHORT_MOST)), mm => seal(bigint, or(or(or(or(or(
    n(SHORT_BIGINT),
    shl(chunk(mm, 0n, 16n), n(1n))),
    shl(chunk(mm, 16n, 16n), n(17n))),
    shl(chunk(mm, 32n, 16n), n(33n))),
    shl(chunk(mm, 48n, 3n), n(49n))),
    shl(if_(eq(mm, n(0n)), n(0n), s), n(63n)))))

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
 * `body` of a borrowed bigint `v` of the IR: every bigint that a program
 * holds is the IR's, as the host admits its own at entry (no-Rust 7e5,
 * D9), so one that is not is a misuse. Names start with `k`.
 *
 * @type {(k: string, v: Term, body: (v: Term, bits: Term) => Term) => Term}
 */
const ensureIr = (k, v, body) => let_(`${k}bits`, unseal(v), bits =>
    if_(isIrBigTerm(bits), body(v, bits), misuse('not a value')))

/**
 * A zero-divisor throw: the same `RangeError: Division by zero` text
 * Native records via `fail`, thrown by the module's `bigint_throw`
 * ({@link functions}), with no Native call and no `make_bigint` for the
 * operands.
 *
 * @type {() => Term}
 */
const div0 = () => call('self', 'bigint_throw', [lit(string, error.divisionByZero)])

/**
 * A result past NaNVM's limit of `2^14` words, one limb past
 * {@link LIMBS_MOST}: the same `RangeError: Maximum BigInt size exceeded`
 * that NaNVM's `within_limit` throws, by the module's `bigint_throw`, with
 * no Native call (no-Rust 7c3, host-boundary-inventory.md D5).
 *
 * @type {() => Term}
 */
const tooLarge = () => call('self', 'bigint_throw', [lit(string, error.bigintTooLarge)])

/**
 * The bigint `r`, a row's result of {@link LIMBS_MOST} limbs and one more
 * at most, where it is within NaNVM's limit, and else {@link tooLarge}:
 * NaNVM checks the result, not a bound of it. Names start with `k`.
 *
 * @type {(k: string, r: Term) => Term}
 */
const within = (k, r) => let_(`${k}within`, r, v => let_(`${k}wb`, unseal(v), b => if_(isShortBigintTerm(b), v,
    if_(le(call('self', 'big_count', [b, call('self', 'big_at', [b])]), n(LIMBS_MOST)), v, tooLarge()))))

/**
 * A row of two bigints: admit each host / NaNVM operand into the IR, then
 * `short` of their bits where both are short, which answers `long` past
 * the short range, and `long` over limbs where both are of the IR, which
 * throws past NaNVM's limit (no-Rust 7c3, D5).
 *
 * @type {(name: string, long: string, short: (a: Term, b: Term, long: Term) => Term) => readonly [string, Fn]}
 */
const row2 = (name, long, short) => [name, fn([['a', bigint], ['b', bigint]], bigint, (a, b) =>
    ensureIr('x', a, (a1, ab) =>
        ensureIr('y', b, (b1, bb) =>
            if_(bothShort(ab, bb), short(ab, bb, own2(long, a1, b1)),
                if_(isIrBigTerm(ab), if_(isIrBigTerm(bb), own2(long, a1, b1), misuse('not a value')),
                    misuse('not a value'))))))]

/**
 * A function of two bigints of the IR, `a` and `b`, which it borrows: `body`
 * of the bits, the address (0 of a short one), the limb count and the sign
 * of each, where `limit` of the two counts may not pass NaNVM's limit; one
 * limb past it, the result is checked, and past that the row throws, as
 * NaNVM does. `body` takes the two bigints too, to answer one itself.
 *
 * @type {(limit: (ca: Term, cb: Term) => Term, body: (x: readonly [Term, Term, Term, Term], y: readonly [Term, Term, Term, Term], a: Term, b: Term) => Term) => Fn}
 */
const overLimbs = (limit, body) => fn([['a', bigint], ['b', bigint]], bigint, (a, b) =>
    let_('xb', unseal(a), xb => let_('yb', unseal(b), yb =>
        let_('xp', call('self', 'big_at', [xb]), xp => let_('yp', call('self', 'big_at', [yb]), yp =>
            let_('xc', call('self', 'big_count', [xb, xp]), xc => let_('yc', call('self', 'big_count', [yb, yp]), yc =>
                let_('lim', limit(xc, yc), lim => {
                    /** @type {() => Term} */
                    const run = () => let_('xs', call('self', 'big_sign', [xb, xp]), xs => let_('ys', call('self', 'big_sign', [yb, yp]), ys =>
                        body([xb, xp, xc, xs], [yb, yp, yc, ys], a, b)))
                    // a bound one limb past the limit may still give a result within it, which NaNVM's row would
                    // answer: the result is checked; past that, every result is past the limit (no-Rust 7c3, D5)
                    return if_(le(lim, n(LIMBS_MOST)), run(), if_(le(lim, n(LIMBS_MOST + 1n)), within('ol', run()), tooLarge()))
                }))))))))

/** The bits of one limb. */
const LIMB = /** @type {const} */ (0xFFFF_FFFFn)

/** The bits of one word. */
const ONES = /** @type {const} */ (0xFFFF_FFFF_FFFF_FFFFn)

/** A count of chunks of digits of a bigint of {@link limbs}: `c + c / 4 + 2` at most. */
const chunks = int(0n, LIMBS_MOST + 1n + (LIMBS_MOST + 1n) / 4n + 2n)

/** A chunk of nine decimal digits: the largest power of 10 below a limb. */
const TEN9 = /** @type {const} */ (1_000_000_000n)

/** The short boxes of one unit and of two whose units are 0, as NaNVM's emit policy B makes them: a unit's bits are `or`ed in. */
const ONE_UNIT = assertOk(pack([0]))
const TWO_UNITS = assertOk(pack([0, 0]))

/** The unit of a decimal digit `d` as a plain int (Memory stores). @type {(d: Term) => Term} */
const digitUnit = d => add(n(0x30n), d)

/** A decimal digit branded as a `CodeUnit` for String short-box packs. @type {(d: Term) => Term} */
const digitCodeUnit = d => call('self', 'digit_unit', [d])

/** A radix of a bigint's text. */
const radixType = int(2n, 36n)

/** A digit of a {@link radixType}. */
const radixDigit = int(0n, 35n)

/** The unit of the digit `d` of a radix, a term that is read twice. @type {(d: Term) => Term} */
const radixUnit = d => if_(lt(d, n(10n)), add(n(0x30n), d), add(n(0x57n), d))

/** The most digits of a limb, which radix 2 takes. */
const LIMB_DIGITS = /** @type {const} */ (32n)

/**
 * The count of the digits of `x` in the radix `radix`, 1 of 0, which is `most`
 * at most.
 *
 * @type {(radix: Term, most: bigint, x: Term) => Term}
 */
const digitCount = (radix, most, x) => loop('dd', [['dv', u(32), x], ['dn', int(1n, most), n(1n)]], (v, k) =>
    if_(lt(v, radix), k, if_(lt(k, n(most)), next('dd', [['dv', div(v, radix)], ['dn', add(k, n(1n))]]), misuse('not a value'))))

/**
 * The string of one unit or two, a short box, as NaNVM makes one: `u1`, after
 * `u0` where `len` is 2, both branded.
 *
 * @type {(len: Term, u0: Term, u1: Term) => Term}
 */
const shortText = (len, u0, u1) => if_(eq(len, n(1n)), seal(string, or(n(ONE_UNIT), shl(u1, n(8n)))),
    seal(string, or(or(n(TWO_UNITS), shl(u0, n(8n))), shl(u1, n(24n)))))

/** Zero, a short bigint. */
const zero = seal(bigint, n(SHORT_BIGINT))

/** -1, a short bigint, whose names start with `k`. @type {(k: string) => Term} */
const minusOne = k => shortOf(k, n(1n), n(1n))

/** The limb `i` of the block at `p`. @type {(p: Term, i: Term) => Term} */
const limbOf = (p, i) => call('Memory', 'load32', [limbAt(p, i)])

/** The limb `i` of the block at `p` written as `v`. @type {(p: Term, i: Term, v: Term) => Term} */
const setLimb = (p, i, v) => call('Memory', 'store32', [limbAt(p, i), v])

/** The two limbs `i` and `i + 1` of the block at `p` as one word, both of which are in the block. @type {(p: Term, i: Term) => Term} */
const limbsOf = (p, i) => call('Memory', 'load64', [limbAt(p, i)])

/** The two limbs `i` and `i + 1` of the block at `p` written as the word `v`. @type {(p: Term, i: Term, v: Term) => Term} */
const setLimbs = (p, i, v) => call('Memory', 'store64', [limbAt(p, i), v])

/**
 * The limb `i` of a bigint of the IR's magnitude, of its bits and its
 * address, where `i` is below its count, which is not checked: of a long one
 * the load alone, with no call.
 *
 * @type {(b: Term, p: Term, i: Term) => Term}
 */
const limbWithin = (b, p, i) => if_(eq(p, n(0n)), call('self', 'big_limb', [b, p, i]), limbOf(p, i))

/** {@link limbWithin} where `i` is below the count `c`, and else 0. @type {(b: Term, p: Term, c: Term, i: Term) => Term} */
const limbOrZero = (b, p, c, i) => if_(lt(i, c), limbWithin(b, p, i), n(0n))

/**
 * `x - y - down` of two limbs and a borrow, 0 or 1, and `2^32`, so that it is
 * never negative: its low half is the limb of the difference, and
 * {@link borrowOf} the next borrow. No branch chooses, as a borrow is as
 * likely as not and a processor guesses it wrong half the time.
 *
 * @type {(x: Term, y: Term, down: Term) => Term}
 */
const lessLimb = (x, y, down) => sub(sub(add(x, n(LIMB + 1n)), y), down)

/** The borrow, 0 or 1, that {@link lessLimb} answered with its limb. @type {(d: Term) => Term} */
const borrowOf = d => sub(n(1n), shr(d, n(32n)))

/**
 * The zero bits above the top bit of a limb `v`, which is not 0: 31 less the
 * exponent of `v` as a number, whose bias of 1023 is -1 in the low 5 bits.
 *
 * @type {(v: Term) => Term}
 */
const zerosAbove = v => sub(n(31n), and(add(shr(to_bits(float(v)), n(52n)), n(1n)), n(31n)))

/** What `big_quotient` answers where it finds no quotient. */
const NO_QUOTIENT = LIMB + 1n

/** The words of two limbs that `c` limbs take. @type {(c: Term) => Term} */
const wordsIn = c => shr(add(c, n(1n)), n(1n))

/** A limb index of a sum of indices, which the mask keeps a `u(32)`: below NaNVM's limit and one more limb, it is the sum. @type {(x: Term) => Term} */
const index = x => and(x, n(LIMB))

/** The address of the block of an owned bigint of the IR heap, of the box check `block`. @type {(block: (b: Term) => Term) => (r: Term) => Term} */
const addressOf = block => r => call('Heap', 'check', [block(unseal(r))])

/**
 * The magnitude `m` of a short bigint shifted left by `k`, below 52, where
 * the result is a short magnitude: by 12 bits at a time, each step masked,
 * so that its range stays one word. Names start with `k`.
 *
 * @type {(name: string, m: Term, k: Term) => Term}
 */
const shiftedLeft = (name, m, k) => loop(name, [[`${name}v`, int(0n, SHORT_MOST), m], [`${name}k`, int(0n, 51n), k]], (v, c) =>
    if_(lt(c, n(12n)), and(shl(v, c), n(SHORT_MOST)),
        next(name, [[`${name}v`, and(shl(v, n(12n)), n(SHORT_MOST))], [`${name}k`, sub(c, n(12n))]])))

/**
 * The bits of a short bigint's sign `s` and magnitude `m` as two's
 * complement of 64 bits.
 *
 * @type {(s: Term, m: Term) => Term}
 */
const twos = (s, m) => if_(eq(s, n(0n)), m, if_(lt(m, n(1n)), n(0n), xor(sub(m, n(1n)), n(ONES))))

/** The larger of two counts, plus one: the most limbs of a sum. @type {(a: Term, b: Term) => Term} */
const sumLimbs = (a, b) => add(if_(lt(a, b), b, a), n(1n))

/**
 * {@link bitwiseLong} of two bigints one of which is negative or both: as
 * two's complement of endless width, a negative one's limbs as their
 * complement plus one, carried up, the result's sign `op` of the two signs,
 * and a negative result made a magnitude the same way.
 *
 * @type {(block: (b: Term) => Term, k: string, op: (a: Term, b: Term) => Term, x: readonly [Term, Term, Term, Term], y: readonly [Term, Term, Term, Term]) => Term}
 */
const bitwiseSigned = (block, k, op, [a, pa, ca, sa], [b, pb, cb, sb]) =>
    let_(`${k}c2`, sumLimbs(ca, cb), c => let_(`${k}r2`, call('self', 'big_alloc', [c]), r => let_(`${k}p2`, addressOf(block)(r), p =>
        let_(`${k}w`, loop(`${k}tc`, [[`${k}ti`, u(32), n(0n)], [`${k}tx`, int(0n, 1n), n(1n)], [`${k}ty`, int(0n, 1n), n(1n)]], (i, cx, cy) => if_(lt(i, c),
            let_(`${k}lx`, call('self', 'big_limb', [a, pa, i]), lx => let_(`${k}ly`, call('self', 'big_limb', [b, pb, i]), ly =>
                let_(`${k}ax`, add(xor(lx, n(LIMB)), cx), tx => let_(`${k}ay`, add(xor(ly, n(LIMB)), cy), ty =>
                    let_(`${k}q`, setLimb(p, i, op(if_(eq(sa, n(0n)), lx, and(tx, n(LIMB))), if_(eq(sb, n(0n)), ly, and(ty, n(LIMB))))), () =>
                        next(`${k}tc`, [[`${k}ti`, add(i, n(1n))], [`${k}tx`, shr(tx, n(32n))], [`${k}ty`, shr(ty, n(32n))]])))))),
            make([]))), () =>
            let_(`${k}s2`, op(sa, sb), rs =>
                let_(`${k}neg`, if_(eq(rs, n(1n)), loop(`${k}neg2`, [[`${k}gi`, u(32), n(0n)], [`${k}go`, int(0n, 1n), n(1n)]], (i, co) => if_(lt(i, c),
                    let_(`${k}t2`, add(xor(limbOf(p, i), n(LIMB)), co), t => let_(`${k}w2`, setLimb(p, i, and(t, n(LIMB))), () =>
                        next(`${k}neg2`, [[`${k}gi`, add(i, n(1n))], [`${k}go`, shr(t, n(32n))]]))),
                    make([]))), make([])), () =>
                    call('self', 'big_finish', [r, rs, c])))))))

/**
 * {@link bitwiseLong} of two bigints that are not negative, two limbs at a
 * time: `op` of their words up to the longer one's end.
 *
 * @type {(block: (b: Term) => Term, k: string, op: (a: Term, b: Term) => Term, x: readonly [Term, Term, Term], y: readonly [Term, Term, Term]) => Term}
 */
const bitwiseWords = (block, k, op, [a, pa, ca], [b, pb, cb]) =>
    let_(`${k}c`, if_(lt(ca, cb), cb, ca), c => let_(`${k}r`, call('self', 'big_alloc', [c]), r => let_(`${k}p`, addressOf(block)(r), p =>
        let_(`${k}q`, loop(`${k}l`, [[`${k}i`, u(32), n(0n)]], i => if_(lt(i, wordsIn(c)),
            let_(`${k}s`, setLimbs(p, shl(and(i, n(0xFFFFn)), n(1n)), op(call('self', 'big_word', [a, pa, i]), call('self', 'big_word', [b, pb, i]))), () =>
                next(`${k}l`, [[`${k}i`, add(i, n(1n))]])),
            make([]))), () =>
            call('self', 'big_finish', [r, n(0n), c])))))

/**
 * `op` of two bigints of the IR, `and`, `or` or `xor`, `block` the box check
 * of {@link functions}: by words where neither is negative, as a vector's
 * bits are, and else limb by limb with the carries of two's complement. `k`
 * prefixes the names it binds.
 *
 * @type {(block: (b: Term) => Term, k: string, op: (a: Term, b: Term) => Term) => Fn}
 */
const bitwiseLong = (block, k, op) => overLimbs(sumLimbs, ([a, pa, ca, sa], [b, pb, cb, sb]) =>
    if_(eq(or(sa, sb), n(0n)), bitwiseWords(block, `${k}w`, op, [a, pa, ca], [b, pb, cb]),
        bitwiseSigned(block, k, op, [a, pa, ca, sa], [b, pb, cb, sb])))

/**
 * `op` of two short bigints, `and`, `or` or `xor`, as two's complement of
 * 64 bits: short where the result is, else `long`, which a result of
 * `-2^51`, past the short range, is. `k` prefixes the names it binds.
 *
 * @type {(k: string, op: (a: Term, b: Term) => Term) => (a: Term, b: Term, long: Term) => Term}
 */
const bitwiseShort = (k, op) => (a, b, long) => parts(k, a, b, (sa, ma, sb, mb) =>
    let_(`${k}x`, twos(sa, ma), x => let_(`${k}y`, twos(sb, mb), y => let_(`${k}r`, op(x, y), r =>
        if_(eq(shr(r, n(63n)), n(0n)), if_(le(r, n(SHORT_MOST)), shortOf(`${k}p`, n(0n), r), long),
            let_(`${k}m`, add(and(xor(r, n(ONES)), n(0x7FFF_FFFF_FFFF_FFFFn)), n(1n)), m =>
                if_(le(m, n(SHORT_MOST)), shortOf(`${k}n`, n(1n), m), long)))))))

/** The row `bigintNot`, `~a` as `a ^ -1`, built once. @type {readonly [string, Fn]} */
const bigintNotRow = ['bigintNot', fn([['a', bigint]], bigint, a => call('self', 'bigintXor', [a, minusOne('bn')]))]

/**
 * The rows `bigintAnd`, `bigintOr` and `bigintXor`, built once: short where
 * both are short and the result fits, over limbs otherwise.
 *
 * @type {readonly (readonly [string, Fn])[]}
 */
const shortBitwiseRows = [
    row2('bigintAnd', 'bigint_and_ir', bitwiseShort('n', and)),
    row2('bigintOr', 'bigint_or_ir', bitwiseShort('o', or)),
    row2('bigintXor', 'bigint_xor_ir', bitwiseShort('e', xor)),
]

/**
 * Whether the unit `c` is ECMA-262 white space or a line terminator, which
 * `StringToBigInt` trims at either end of its text.
 *
 * @type {(c: Term) => Term}
 */
const isWhite = c => [0x20n, 0xA0n, 0x1680n, 0x2028n, 0x2029n, 0x202Fn, 0x205Fn, 0x3000n, 0xFEFFn].reduce(
    (rest, u_) => if_(eq(c, n(u_)), true_, rest),
    if_(if_(le(n(0x9n), c), le(c, n(0xDn)), false_), true_, if_(le(n(0x2000n), c), le(c, n(0x200An)), false_)))

/**
 * The value of the unit `c` as a digit of radix 16 at most, of either case,
 * and 16 where it is none.
 *
 * @type {(c: Term) => Term}
 */
const digitOf = c => let_('dc', c, u_ => if_(lt(u_, n(0x30n)), n(16n), if_(le(u_, n(0x39n)), sub(u_, n(0x30n)),
    let_('dl', or(u_, n(0x20n)), l => if_(lt(l, n(0x61n)), n(16n), if_(le(l, n(0x66n)), sub(l, n(0x57n)), n(16n)))))))

/**
 * {@link rows}' `bigintLess` of the order `o` of a bigint against the
 * other operand, -1, 0, 1 or 2 where undefined: 1 where the bigint's
 * operand is less, or, `swapped`, where the other is.
 *
 * @type {(o: Term, swapped: boolean) => Term}
 */
const lessOf = (o, swapped) => let_('lo', o, x => if_(eq(x, n(2n)), lit(f64, -1), if_(eq(x, n(swapped ? 1n : -1n)), lit(f64, 1), lit(f64, 0))))

/**
 * The `k` lowest digits of `x` in the radix `radix`, `most` at most, written
 * as the units before the unit `i` of the long string's block at `q`, the last
 * digit last, padded with zeros: the index of the first unit written. `unitOf`
 * makes a digit's unit.
 *
 * @type {(rep: StringRep, radix: Term, most: bigint, unitOf: (d: Term) => Term, q: Term, i: Term, x: Term, k: Term) => Term}
 */
const digitsPut = (rep, radix, most, unitOf, q, i, x, k) =>
    loop('dp', [['pi', u(32), i], ['px', u(32), x], ['pk', int(0n, most), k]], (pi, px, pk) => if_(lt(n(0n), pk),
        if_(lt(n(0n), pi), let_('pj', sub(pi, n(1n)), j => let_('pd', rem(px, radix), d =>
            let_('pw', rep.store(rep.unitAt(q, j), unitOf(d)), () =>
                next('dp', [['pi', j], ['px', div(px, radix)], ['pk', sub(pk, n(1n))]])))),
            misuse('not a value')),
        pi))

/**
 * The text of a bigint of the IR's bits `b`, of one limb or more and 3 units or
 * more: its magnitude divided by `chunk` in place in a copy, the remainders,
 * each a `rest`, the chunks of `per` digits, lowest first, kept as the limbs of
 * a second block, then written into a new string from its end. `count` counts
 * the digits of the top chunk, and `put` writes a chunk's before a unit, as
 * {@link digitsPut} does.
 *
 * @type {(rep: StringRep, block: (b: Term) => Term, digits: {
 *     readonly chunk: Term
 *     readonly rest: Type
 *     readonly per: Term
 *     readonly count: (x: Term) => Term
 *     readonly put: (q: Term, i: Term, x: Term, k: Term) => Term
 * }, b: Term) => Term}
 */
const dividedText = (rep, block, { chunk, rest, per, count, put }, b) => let_('gp', call('self', 'big_at', [b]), p => let_('gc', call('self', 'big_count', [b, p]), c =>
    let_('gw', call('self', 'big_alloc', [c]), w => let_('gwp', addressOf(block)(w), pw =>
        let_('gcopy', loop('gcp', [['gi', u(32), n(0n)]], i => if_(lt(i, c),
            let_('gcs', setLimb(pw, i, call('self', 'big_limb', [b, p, i])), () => next('gcp', [['gi', add(i, n(1n))]])),
            make([]))), () =>
            // a chunk takes over 27.5 bits (24^6 is the least), so `c + c / 4 + 2` of them hold `c` limbs, in a block of
            // the type of a long bigint, past NaNVM's limit, which the lifetime pass drops as it drops one
            let_('gsize', add(add(c, shr(c, n(2n))), n(2n)), size =>
            let_('gch', seal(bigint, or(n(IR_BIGINT), call('Heap', 'alloc', [n(bigintType), add(n(8n), shl(shr(add(size, n(1n)), n(1n)), n(3n)))]))), ch =>
            let_('gchp', addressOf(block)(ch), pc =>
                let_('gk', loop('chunks', [['gt', limbs, c], ['gn', chunks, n(0n)]], (t, k) => if_(eq(t, n(0n)), k,
                    let_('grem', loop('gdiv', [['gd', limbs, t], ['gr', rest, n(0n)]], (i, r) => if_(lt(n(0n), i),
                        let_('gj', sub(i, n(1n)), j => let_('gx', or(shl(r, n(32n)), limbOf(pw, j)), x =>
                            let_('gq', setLimb(pw, j, and(div(x, chunk), n(LIMB))), () => next('gdiv', [['gd', j], ['gr', rem(x, chunk)]])))),
                        r)), r =>
                        if_(lt(k, size),
                            let_('gput', setLimb(pc, k, r), () =>
                                next('chunks', [['gt', if_(eq(limbOf(pw, sub(t, n(1n))), n(0n)), sub(t, n(1n)), t)], ['gn', add(k, n(1n))]])),
                            misuse('not a value'))))), k =>
                    if_(lt(k, n(1n)), misuse('not a value'),
                        let_('gtop', limbOf(pc, sub(k, n(1n))), top => let_('gtd', count(top), d =>
                            let_('gs', call('self', 'big_sign', [b, p]), s =>
                                let_('glen', add(add(mul(sub(k, n(1n)), per), d), s), len => if_(lt(len, n(3n)), misuse('not a value'),
                                    let_('gr', call('self', 'dec_string', [len]), r => let_('gq', rep.writable(r), q =>
                                        let_('gall', loop('gwrite', [['wj', chunks, n(0n)], ['wi', u(32), len]], (j, i) => if_(lt(j, sub(k, n(1n))),
                                            next('gwrite', [['wj', add(j, n(1n))], ['wi', put(q, i, limbOf(pc, j), per)]]),
                                            put(q, i, top, d))), () =>
                                            let_('gneg', if_(eq(s, n(1n)), rep.store(rep.unitAt(q, n(0n)), n(0x2Dn)), make([])), () => r)))))))))))))))))))

/**
 * The functions that Any's module defines for bigints, of the
 * representation `rep` of a long string, which the decimal text of a
 * bigint is written in, and of the box check `block`: the scratch and limb
 * helpers and the {@link rows}, whose errors `thrown` throws: L0's
 * `Functions.throw`, or Any's own `throw` where Any holds throws in the
 * Heap (no-Rust 7d2).
 *
 * @type {(rep: StringRep) => (block: (b: Term) => Term, thrown: (v: Term) => Term) => readonly (readonly [string, Fn])[]}
 */
export const functionsOf = rep => (block, thrown) => [
    // A row's throw of the error text `v`, a string of the IR.
    ['bigint_throw', fn([own('v', string)], never, thrown)],
    // The address of a bigint of the IR's block, or 0 of a short one.
    ['big_at', hint({ inline: 'always' }, fn([['b', u(64)]], u(32), b => if_(isShortBigintTerm(b), n(0n), call('Heap', 'check', [block(b)]))))],
    // The limb count of a bigint of the IR, of its bits and its address: of a short one, from its magnitude; of a
    // long one, its first word's, which past NaNVM's limit and one more limb is forged.
    ['big_count', hint({ inline: 'always' }, fn([['b', u(64)], ['p', u(32)]], limbs, (b, p) => if_(isShortBigintTerm(b),
        let_('cm', magnitudeOf(b), m => if_(eq(m, n(0n)), n(0n), if_(eq(shr(m, n(32n)), n(0n)), n(1n), n(2n)))),
        let_('cw', call('Memory', 'load32', [p]), w => if_(le(w, n(LIMBS_MOST + 1n)), w, misuse('not a value'))))))],
    // The sign of a bigint of the IR, 0 or 1, of its bits and its address.
    ['big_sign', hint({ inline: 'always' }, fn([['b', u(64)], ['p', u(32)]], int(0n, 1n), (b, p) => if_(isShortBigintTerm(b), signOf(b),
        let_('sw', call('Memory', 'load32', [and(add(p, n(4n)), n(0xFFFF_FFFFn))]), w => if_(le(w, n(1n)), w, misuse('not a value'))))))],
    // The limb `i` of a bigint of the IR's magnitude, of its bits and its address, and 0 past its count.
    ['big_limb', fn([['b', u(64)], ['p', u(32)], ['i', u(32)]], u(32), (b, p, i) => if_(isShortBigintTerm(b),
        let_('lm', magnitudeOf(b), m => if_(eq(i, n(0n)), and(m, n(0xFFFF_FFFFn)), if_(eq(i, n(1n)), shr(m, n(32n)), n(0n)))),
        if_(lt(i, call('Memory', 'load32', [p])), call('Memory', 'load32', [limbAt(p, i)]), n(0n))))],
    // The limbs `2 i` and `2 i + 1` of a bigint of the IR's magnitude as one word, and 0 past its count.
    ['big_word', fn([['b', u(64)], ['p', u(32)], ['i', u(32)]], u(64), (b, p, i) => if_(isShortBigintTerm(b),
        if_(eq(i, n(0n)), magnitudeOf(b), n(0n)),
        let_('wc', call('Memory', 'load32', [p]), c => if_(lt(i, wordsIn(c)), limbsOf(p, shl(and(i, n(0xFFFFn)), n(1n))), n(0n)))))],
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
                let_('ck', sub(k, n(1n)), j => let_('cx', limbWithin(a, pa, j), x => let_('cy', limbWithin(b, pb, j), y =>
                    if_(lt(x, y), n(-1n), if_(lt(y, x), n(1n), next('down', [['k', j]])))))))))))],
    // The bigint of the sign `s` and the sum of the magnitudes of `a` and `b`, of their bits, addresses and counts.
    ['big_add_magnitudes', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['b', u(64)], ['pb', u(32)], ['cb', limbs], ['s', int(0n, 1n)]], bigint,
        (a, pa, ca, b, pb, cb, s_) => let_('ac', sumLimbs(ca, cb), c => let_('ar', call('self', 'big_alloc', [c]), r =>
            let_('ap', call('Heap', 'check', [block(unseal(r))]), p =>
                let_('added', loop('carry', [['i', u(32), n(0n)], ['up', int(0n, 1n), n(0n)]], (i, up) => if_(lt(i, c),
                    let_('at', add(add(limbOrZero(a, pa, ca, i), limbOrZero(b, pb, cb, i)), up), t =>
                        let_('as', call('Memory', 'store32', [limbAt(p, i), and(t, n(0xFFFF_FFFFn))]), () =>
                            next('carry', [['i', add(i, n(1n))], ['up', shr(t, n(32n))]]))),
                    make([]))), () => call('self', 'big_finish', [r, s_, c]))))))],
    // The bigint of the sign `s` and the magnitude of `a` less that of `b`, which is not larger, of their bits,
    // addresses and counts.
    ['big_sub_magnitudes', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['b', u(64)], ['pb', u(32)], ['cb', limbs], ['s', int(0n, 1n)]], bigint,
        (a, pa, ca, b, pb, cb, s_) => let_('sr', call('self', 'big_alloc', [ca]), r =>
            let_('sp', call('Heap', 'check', [block(unseal(r))]), p =>
                let_('subtracted', loop('borrow', [['i', u(32), n(0n)], ['down', int(0n, 1n), n(0n)]], (i, down) => if_(lt(i, ca),
                    let_('sd', lessLimb(limbWithin(a, pa, i), limbOrZero(b, pb, cb, i), down), d =>
                        let_('sl', setLimb(p, i, and(d, n(LIMB))), () =>
                            next('borrow', [['i', add(i, n(1n))], ['down', borrowOf(d)]]))),
                    make([]))), () => call('self', 'big_finish', [r, s_, ca])))))],
    // The sum of `a` of the sign `sa` and `b` of the sign `sb`, of their bits, addresses and counts: of one sign, the
    // sum of the magnitudes; of two, the difference of the larger and the smaller, of the larger's sign.
    ['big_add_signed', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['sa', int(0n, 1n)], ['b', u(64)], ['pb', u(32)], ['cb', limbs], ['sb', int(0n, 1n)]], bigint,
        (a, pa, ca, sa, b, pb, cb, sb) => if_(eq(sa, sb), call('self', 'big_add_magnitudes', [a, pa, ca, b, pb, cb, sa]),
            let_('order', call('self', 'big_compare', [a, pa, ca, b, pb, cb]), o => if_(eq(o, n(0n)), seal(bigint, n(SHORT_BIGINT)),
                if_(lt(n(0n), o), call('self', 'big_sub_magnitudes', [a, pa, ca, b, pb, cb, sa]), call('self', 'big_sub_magnitudes', [b, pb, cb, a, pa, ca, sb]))))))],
    ['bigint_add_ir', overLimbs(sumLimbs, ([a, pa, ca, sa], [b, pb, cb, sb]) =>
        call('self', 'big_add_signed', [a, pa, ca, sa, b, pb, cb, sb]))],
    ['bigint_subtract_ir', overLimbs(sumLimbs, ([a, pa, ca, sa], [b, pb, cb, sb]) =>
        call('self', 'big_add_signed', [a, pa, ca, sa, b, pb, cb, xor(sb, n(1n))]))],
    // The product of two bigints of the IR, limb by limb into a block of as many limbs as both, each partial sum a
    // 64-bit word: a limb plus a product of two limbs plus a carry is `2^64 - 1` at most.
    ['bigint_multiply_ir', overLimbs((ca, cb) => add(ca, cb), ([a, pa, ca, sa], [b, pb, cb, sb]) =>
        if_(eq(ca, n(0n)), seal(bigint, n(SHORT_BIGINT)), if_(eq(cb, n(0n)), seal(bigint, n(SHORT_BIGINT)),
            let_('mc', add(ca, cb), c => let_('mr', call('self', 'big_alloc', [c]), r =>
                let_('mp', call('Heap', 'check', [block(unseal(r))]), p =>
                    let_('zeroed', loop('zero', [['z', u(32), n(0n)]], z => if_(lt(z, wordsIn(c)),
                        let_('mz', setLimbs(p, shl(and(z, n(0xFFFFn)), n(1n)), n(0n)), () => next('zero', [['z', add(z, n(1n))]])),
                        make([]))), () =>
                        let_('rows', loop('row', [['i', u(32), n(0n)]], i => if_(lt(i, ca),
                            let_('ai', limbWithin(a, pa, i), x =>
                                let_('last', loop('column', [['j', u(32), n(0n)], ['up', u(32), n(0n)]], (j, up) => if_(lt(j, cb),
                                    let_('mt', add(add(call('Memory', 'load32', [limbAt(p, add(i, j))]), mul(x, limbWithin(b, pb, j))), up), t =>
                                        let_('ms', call('Memory', 'store32', [limbAt(p, add(i, j)), and(t, n(0xFFFF_FFFFn))]), () =>
                                            next('column', [['j', add(j, n(1n))], ['up', shr(t, n(32n))]]))),
                                    up)), top =>
                                    let_('mtop', call('Memory', 'store32', [limbAt(p, add(i, cb)), top]), () => next('row', [['i', add(i, n(1n))]])))),
                            make([]))), () => call('self', 'big_finish', [r, xor(sa, sb), c])))))))))],
    // The negation of a long bigint of the IR: its limbs copied into a new block of the other sign.
    ['bigint_negate_ir', fn([['a', bigint]], bigint, a => let_('nb', unseal(a), b => let_('np', call('self', 'big_at', [b]), pa =>
        let_('nc', call('self', 'big_count', [b, pa]), c => let_('nr', call('self', 'big_alloc', [c]), r =>
            let_('nq', call('Heap', 'check', [block(unseal(r))]), q =>
                let_('copied', loop('copy', [['i', u(32), n(0n)]], i => if_(lt(i, wordsIn(c)),
                    let_('nl', setLimbs(q, shl(and(i, n(0xFFFFn)), n(1n)), call('self', 'big_word', [b, pa, i])), () => next('copy', [['i', add(i, n(1n))]])),
                    make([]))), () => call('self', 'big_finish', [r, xor(call('self', 'big_sign', [b, pa]), n(1n)), c]))))))))],
    // How two bigints of the IR compare as values, of their bits: -1, 0 or 1. Two signs order by sign, and one by
    // magnitude, the other way where negative.
    ['big_order', fn([['a', u(64)], ['b', u(64)]], int(-1n, 1n), (a, b) => let_('op', call('self', 'big_at', [a]), pa => let_('oq', call('self', 'big_at', [b]), pb =>
        let_('os', call('self', 'big_sign', [a, pa]), sa => let_('ot', call('self', 'big_sign', [b, pb]), sb =>
            if_(lt(sa, sb), n(1n), if_(lt(sb, sa), n(-1n),
                let_('om', call('self', 'big_compare', [a, pa, call('self', 'big_count', [a, pa]), b, pb, call('self', 'big_count', [b, pb])]), m =>
                    if_(eq(sa, n(0n)), m, sub(n(0n), m))))))))))],
    // The quotient of the magnitude of `a`, of its bits, address and count, by one limb `v`, of the sign `s`: limb by
    // limb from the top, each a 64-bit word of the remainder so far and the limb.
    ['big_div_limb', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['v', u(32)], ['s', int(0n, 1n)]], bigint, (a, pa, ca, v, s_) =>
        if_(lt(v, n(1n)), misuse('not a value'),
            let_('qr', call('self', 'big_alloc', [ca]), r => let_('qp', addressOf(block)(r), p =>
                let_('qd', loop('qdown', [['qi', u(32), ca], ['qup', u(32), n(0n)]], (i, up) => if_(le(i, n(0n)), make([]),
                    let_('qj', sub(i, n(1n)), j => let_('qt', or(shl(up, n(32n)), call('self', 'big_limb', [a, pa, j])), t =>
                        let_('qs', setLimb(p, j, and(div(t, v), n(LIMB))), () => next('qdown', [['qi', j], ['qup', rem(t, v)]])))))), () =>
                    call('self', 'big_finish', [r, s_, ca]))))))],
    // The remainder of the magnitude of `a` by one limb `v`, of the sign `s`: short, as it is below `v`.
    ['big_rem_limb', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['v', u(32)], ['s', int(0n, 1n)]], bigint, (a, pa, ca, v, s_) =>
        if_(lt(v, n(1n)), misuse('not a value'),
            let_('wr', loop('wdown', [['wi', u(32), ca], ['wup', u(32), n(0n)]], (i, up) => if_(le(i, n(0n)), up,
                let_('wj', sub(i, n(1n)), j => next('wdown', [['wi', j], ['wup', rem(or(shl(up, n(32n)), call('self', 'big_limb', [a, pa, j])), v)]])))), r =>
                shortOf('wsh', s_, r))))],
    // The 64 bits of the magnitude of a bigint, of its bits and address, whose top one is `sh` bits below the top of
    // the limb `i`: of the limb `i` and the two below it, where they are.
    ['big_bits', fn([['b', u(64)], ['p', u(32)], ['i', limbs], ['sh', int(0n, 31n)]], u(64), (b, p, i, sh) =>
        let_('tr', sub(n(32n), sh), rs =>
            let_('t1', if_(lt(n(0n), i), call('self', 'big_limb', [b, p, sub(i, n(1n))]), n(0n)), mid =>
                let_('t0', if_(lt(n(1n), i), call('self', 'big_limb', [b, p, sub(i, n(2n))]), n(0n)), low =>
                    or(shl(and(or(shl(call('self', 'big_limb', [b, p, i]), sh), shr(mid, rs)), n(LIMB)), n(32n)),
                        and(or(shl(mid, sh), shr(low, rs)), n(LIMB)))))))],
    // The quotient of the magnitude of `a` by that of `b`, which has no more limbs, of their bits, addresses and counts,
    // where it is one limb and the top 64 bits of `a` and the bits of `b` at the same place show it, and
    // `NO_QUOTIENT` otherwise. With `x` and `y` for those bits, cut of what is below them, `a / b` is
    // below `(x + 1) / y` and above `x / (y + 1)`. The first rounds down to `x / y`, and so does the second where
    // the quotient is not past the remainder. No bits are below those of two limbs, so `x / y` is the quotient.
    // The steps of Euclid's algorithm nearly all end here.
    ['big_quotient', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['b', u(64)], ['pb', u(32)], ['cb', limbs]], int(0n, NO_QUOTIENT), (a, pa, ca, b, pb, cb) =>
        if_(lt(add(cb, n(1n)), ca), n(NO_QUOTIENT), if_(lt(ca, n(1n)), n(NO_QUOTIENT),
            let_('ei', sub(ca, n(1n)), i => let_('et', call('self', 'big_limb', [a, pa, i]), top =>
                // a divisor that is past the dividend by their top limbs alone, whose bits at that place may not fit 64
                if_(lt(top, call('self', 'big_limb', [b, pb, i])), n(0n),
                    let_('esh', zerosAbove(top), sh =>
                        let_('ex', call('self', 'big_bits', [a, pa, i, sh]), x => let_('ey', call('self', 'big_bits', [b, pb, i, sh]), y =>
                            if_(lt(y, n(1n)), n(NO_QUOTIENT), let_('eq', div(x, y), q =>
                                if_(if_(le(ca, n(2n)), true_, le(q, rem(x, y))), if_(le(q, n(LIMB)), q, n(NO_QUOTIENT)), n(NO_QUOTIENT)))))))))))))],
    // `a - q b` of the magnitudes, of the sign `s`, where it is not negative and less than `b`, so its limbs past
    // those of `b` are 0.
    ['big_rem_by', fn([['a', u(64)], ['pa', u(32)], ['b', u(64)], ['pb', u(32)], ['cb', limbs], ['q', u(32)], ['s', int(0n, 1n)]], bigint, (a, pa, b, pb, cb, q, s_) =>
        let_('yr', call('self', 'big_alloc', [cb]), r => let_('yp', addressOf(block)(r), p =>
            let_('yf', loop('yl', [['yi', u(32), n(0n)], ['yc', u(32), n(0n)], ['yb', int(0n, 1n), n(0n)]], (i, carry, bw) => if_(lt(i, cb),
                let_('yt', add(mul(q, limbWithin(b, pb, i)), carry), t => let_('yd', lessLimb(limbWithin(a, pa, i), and(t, n(LIMB)), bw), d =>
                    let_('ys', setLimb(p, i, and(d, n(LIMB))), () => next('yl', [['yi', add(i, n(1n))], ['yc', shr(t, n(32n))], ['yb', borrowOf(d)]])))),
                make([]))), () => call('self', 'big_finish', [r, s_, cb])))))],
    // The `c` limbs of a bigint, of its bits and address, shifted left by `sh` into the block at `p`: the bits
    // shifted out of the top one.
    ['big_fill', fn([['p', u(32)], ['b', u(64)], ['pb', u(32)], ['c', limbs], ['sh', int(0n, 31n)]], u(32), (p, b, pb, c, sh) =>
        let_('vr', sub(n(32n), sh), rs => loop('vl', [['vi', u(32), n(0n)], ['vu', u(32), n(0n)]], (i, up) => if_(lt(i, c),
            let_('vx', limbWithin(b, pb, i), x => let_('vs', setLimb(p, i, and(or(shl(x, sh), up), n(LIMB))), () =>
                next('vl', [['vi', add(i, n(1n))], ['vu', shr(x, rs)]]))),
            up))))],
    // The quotient (`want` 0) or the remainder (`want` 1) of the magnitude of `a` by that of `b`, of two limbs or
    // more and not more limbs than `a`, of the sign `s`: Knuth's algorithm D over 32-bit limbs. The divisor and the
    // dividend are shifted left until the divisor's top limb has its top bit, so that each estimate of a quotient limb
    // from the dividend's top two limbs is at most 2 too large; one more limb of the divisor corrects it to at most 1,
    // which the multiply and subtract finds and adds back. The quotient's limbs are kept only where it is wanted.
    ['big_divmod', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['b', u(64)], ['pb', u(32)], ['cb', limbs], ['s', int(0n, 1n)], ['want', int(0n, 1n)]], bigint,
        (a, pa, ca, b, pb, cb, s_, want) => if_(lt(cb, n(2n)), misuse('not a value'),
            let_('gm', sub(ca, cb), m => if_(lt(m, n(0n)), misuse('not a value'),
                let_('gsh', zerosAbove(call('self', 'big_limb', [b, pb, sub(cb, n(1n))])), sh =>
                    let_('grs', sub(n(32n), sh), rs =>
                        let_('gv', call('self', 'big_alloc', [cb]), vn => let_('gvp', addressOf(block)(vn), pv =>
                            let_('gvf', call('self', 'big_fill', [pv, b, pb, cb, sh]), () =>
                                let_('gu', call('self', 'big_alloc', [add(ca, n(1n))]), un => let_('gup', addressOf(block)(un), pu =>
                                    let_('guf', setLimb(pu, ca, call('self', 'big_fill', [pu, a, pa, ca, sh])), () =>
                                        let_('gq', if_(eq(want, n(0n)), call('self', 'big_alloc', [add(m, n(1n))]), zero), q => let_('gqp', call('self', 'big_at', [unseal(q)]), pq => {
                                            /** The quotient's limb `i` written as `v`, where it is wanted. @type {(i: Term, v: Term) => Term} */
                                            const setQuotient = (i, v) => if_(eq(want, n(0n)), setLimb(pq, i, v), make([]))
                                            return let_('gvt', limbOf(pv, sub(cb, n(1n))), vt => let_('gvs2', limbOf(pv, sub(cb, n(2n))), vs =>
                                                if_(lt(vt, n(1n)), misuse('not a value'),
                                                    let_('gloop', loop('dj', [['dj', u(32), add(m, n(1n))]], j => if_(le(j, n(0n)), make([]),
                                                        let_('gjx', sub(j, n(1n)), jx =>
                                                            let_('gti', index(add(jx, cb)), ti =>
                                                                let_('gt0', limbOf(pu, ti), top =>
                                                                    let_('gt1', limbOf(pu, index(add(jx, sub(cb, n(1n))))), nx =>
                                                                        let_('gt2', limbOf(pu, index(add(jx, sub(cb, n(2n))))), th =>
                                                                            let_('gnum', or(shl(top, n(32n)), nx), num =>
                                                                                let_('gq0', if_(lt(top, vt), and(div(num, vt), n(LIMB)), n(LIMB)), q0 =>
                                                                                    let_('gr0', if_(lt(top, vt), rem(num, vt), add(nx, vt)), r0 =>
                                                                                        let_('gqh', loop('fix', [['fq', u(32), q0], ['fr', int(0n, 0x1_FFFF_FFFEn), r0]], (qh, rh) =>
                                                                                            if_(lt(rh, n(0x1_0000_0000n)), if_(lt(n(0n), qh), if_(lt(or(shl(rh, n(32n)), th), mul(qh, vs)),
                                                                                                next('fix', [['fq', sub(qh, n(1n))], ['fr', add(rh, vt)]]), qh), qh), qh)), qh =>
                                                                                            let_('gms', loop('ms', [['mi', u(32), n(0n)], ['mc', u(32), n(0n)], ['mb', int(0n, 1n), n(0n)]], (i, carry, bw) =>
                                                                                                if_(lt(i, cb),
                                                                                                    let_('gp', add(mul(qh, limbOf(pv, i)), carry), pr =>
                                                                                                        let_('gui', index(add(i, jx)), ui =>
                                                                                                            let_('gd', lessLimb(limbOf(pu, ui), and(pr, n(LIMB)), bw), d =>
                                                                                                                let_('gds', setLimb(pu, ui, and(d, n(LIMB))), () =>
                                                                                                                    next('ms', [['mi', add(i, n(1n))], ['mc', shr(pr, n(32n))], ['mb', borrowOf(d)]]))))),
                                                                                                    add(carry, bw))), out =>
                                                                                                let_('gtt', sub(top, out), tt => if_(lt(tt, n(0n)),
                                                                                                    // the estimate was 1 too large: add the divisor back, and drop the carry past the top limb
                                                                                                    let_('gtn', setLimb(pu, ti, add(tt, n(0x1_0000_0000n))), () =>
                                                                                                        let_('gab', loop('ab', [['ai', u(32), n(0n)], ['ac', int(0n, 1n), n(0n)]], (i, c) => if_(lt(i, cb),
                                                                                                            let_('gai', index(add(i, jx)), ai => let_('gas', add(add(limbOf(pu, ai), limbOf(pv, i)), c), sm =>
                                                                                                                let_('gaw', setLimb(pu, ai, and(sm, n(LIMB))), () => next('ab', [['ai', add(i, n(1n))], ['ac', shr(sm, n(32n))]])))),
                                                                                                            c)), c =>
                                                                                                            let_('gtc', setLimb(pu, ti, and(add(limbOf(pu, ti), c), n(LIMB))), () =>
                                                                                                                let_('gqd', setQuotient(jx, if_(lt(n(0n), qh), sub(qh, n(1n)), n(0n))), () => next('dj', [['dj', jx]]))))),
                                                                                                    let_('gtp', setLimb(pu, ti, tt), () =>
                                                                                                        let_('gqs', setQuotient(jx, qh), () => next('dj', [['dj', jx]]))))))))))))))))), () =>
                                                        if_(eq(want, n(0n)), call('self', 'big_finish', [q, s_, add(m, n(1n))]),
                                                            // the remainder is the dividend's low limbs, shifted back right
                                                            let_('gr', call('self', 'big_alloc', [cb]), rr => let_('grp', addressOf(block)(rr), pr =>
                                                                let_('grf', loop('rfill', [['ri', u(32), n(0n)]], i => if_(lt(i, cb),
                                                                    let_('grw', setLimb(pr, i, or(shr(limbOf(pu, i), sh), and(shl(limbOf(pu, index(add(i, n(1n)))), rs), n(LIMB)))), () =>
                                                                        next('rfill', [['ri', add(i, n(1n))]])),
                                                                    make([]))), () => call('self', 'big_finish', [rr, s_, cb])))))))))
                                        }))))))))))))))],
    ['bigint_divide_ir', overLimbs((ca, cb) => add(ca, n(1n)), ([a, pa, ca, sa], [b, pb, cb, sb], _x, _y) =>
        if_(eq(cb, n(0n)), div0(),
            if_(lt(ca, cb), zero,
                if_(eq(cb, n(1n)), call('self', 'big_div_limb', [a, pa, ca, call('self', 'big_limb', [b, pb, n(0n)]), xor(sa, sb)]),
                    let_('dq', call('self', 'big_quotient', [a, pa, ca, b, pb, cb]), q => if_(le(q, n(LIMB)), shortOf('dqs', xor(sa, sb), q),
                        call('self', 'big_divmod', [a, pa, ca, b, pb, cb, xor(sa, sb), n(0n)])))))))],
    // A remainder has the dividend's sign; a dividend of fewer limbs than the divisor, or less than it, is its own
    // remainder.
    ['bigint_remainder_ir', overLimbs((ca, cb) => add(ca, n(1n)), ([a, pa, ca, sa], [b, pb, cb], x, _y) =>
        if_(eq(cb, n(0n)), div0(),
            if_(lt(ca, cb), x,
                if_(eq(cb, n(1n)), call('self', 'big_rem_limb', [a, pa, ca, call('self', 'big_limb', [b, pb, n(0n)]), sa]),
                    let_('rq', call('self', 'big_quotient', [a, pa, ca, b, pb, cb]), q => if_(eq(q, n(0n)), x,
                        if_(le(q, n(LIMB)), call('self', 'big_rem_by', [a, pa, b, pb, cb, q, sa]),
                            call('self', 'big_divmod', [a, pa, ca, b, pb, cb, sa, n(1n)]))))))))],
    // `a >> k` of a bigint of the IR of the sign `s`, a division by `2^k` rounded down: the limbs from `k / 32` on,
    // each joined of two shifted by `k % 32`, two at a time, and of a negative one, rounded down, one more where a bit shifted out
    // is set. A shift past the top is 0, or -1 of a negative one.
    ['big_shr', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['s', int(0n, 1n)], ['k', int(0n, SHORT_MOST)]], bigint, (a, pa, ca, s_, k) =>
        let_('rw', shr(k, n(5n)), w => let_('rbt', and(k, n(31n)), bt =>
            let_('rc', sub(ca, w), c => if_(lt(c, n(1n)), if_(eq(s_, n(0n)), zero, minusOne('rmo')),
                let_('rwm', and(w, n(0xFFFFn)), wm =>
                    let_('rr', call('self', 'big_alloc', [add(c, n(1n))]), r => let_('rp', addressOf(block)(r), p =>
                        let_('rf', loop('rcopy', [['ri', u(32), n(0n)]], i => if_(lt(add(i, n(2n)), c),
                            // two limbs at a time while the limb after them is of the bigint too
                            let_('rlo2', shr(limbsOf(pa, index(add(i, wm))), bt), lo =>
                                let_('rhi2', and(shl(limbOf(pa, index(add(add(i, wm), n(2n)))), sub(n(32n), bt)), n(LIMB)), hi =>
                                    let_('rst2', setLimbs(p, i, or(lo, shl(hi, n(32n)))), () => next('rcopy', [['ri', index(add(i, n(2n)))]])))),
                            if_(lt(i, c),
                            let_('rlo', shr(call('self', 'big_limb', [a, pa, index(add(i, wm))]), bt), lo =>
                                let_('rhi', and(shl(call('self', 'big_limb', [a, pa, index(add(add(i, wm), n(1n)))]), sub(n(32n), bt)), n(LIMB)), hi =>
                                    let_('rst', setLimb(p, i, or(lo, hi)), () => next('rcopy', [['ri', add(i, n(1n))]])))),
                                make([])))), () =>
                            let_('rtop', setLimb(p, c, n(0n)), () =>
                                let_('rlost', if_(eq(s_, n(0n)), false_, loop('rany', [['di', u(32), n(0n)]], i => if_(lt(i, wm),
                                    if_(eq(call('self', 'big_limb', [a, pa, i]), n(0n)), next('rany', [['di', add(i, n(1n))]]), true_),
                                    lt(n(0n), and(call('self', 'big_limb', [a, pa, wm]), sub(shl(n(1n), bt), n(1n))))))), lost =>
                                    let_('rinc', if_(lost, loop('rcarry', [['ci', u(32), n(0n)]], i => if_(le(i, c),
                                        let_('rct', add(limbOf(p, i), n(1n)), t => let_('rcs', setLimb(p, i, and(t, n(LIMB))), () =>
                                            if_(eq(shr(t, n(32n)), n(0n)), make([]), next('rcarry', [['ci', add(i, n(1n))]])))),
                                        make([]))), make([])), () =>
                                        call('self', 'big_finish', [r, s_, add(c, n(1n))])))))))))))))],
    // `a << (32 w + bt)` of a bigint of the IR of the sign `s`: `w` zero limbs, then each two limbs shifted by `bt`
    // as one word with the bits that the word below lost. The caller keeps the count within NaNVM's limit.
    ['big_shl', fn([['a', u(64)], ['pa', u(32)], ['ca', limbs], ['s', int(0n, 1n)], ['w', u(16)], ['bt', int(0n, 31n)]], bigint, (a, pa, ca, s_, w, bt) =>
        let_('lc', add(add(ca, w), n(1n)), c => let_('lr', call('self', 'big_alloc', [c]), r => let_('lp', addressOf(block)(r), p =>
            let_('lz', loop('lzero', [['zi', u(32), n(0n)]], i => if_(lt(i, w),
                let_('lzs', setLimb(p, i, n(0n)), () => next('lzero', [['zi', add(i, n(1n))]])), make([]))), () =>
                let_('lf', loop('lcopy', [['li', u(32), n(0n)], ['lu', u(32), n(0n)]], (i, up) => if_(lt(i, wordsIn(ca)),
                    let_('lx', call('self', 'big_word', [a, pa, i]), x => let_('lxh', shr(x, n(32n)), xh =>
                        // the word shifted by `bt`, whose upper half is cut to the word, and the bits that the one below lost
                        let_('lst', setLimbs(p, index(add(shl(and(i, n(0xFFFFn)), n(1n)), w)), or(or(
                            shl(and(shl(xh, bt), n(LIMB)), n(32n)), shl(and(x, n(LIMB)), bt)), up)), () =>
                            next('lcopy', [['li', add(i, n(1n))], ['lu', shr(xh, sub(n(32n), bt))]])))),
                    // of an even count, the limb after the last word; an odd one's last word had room for it
                    if_(eq(and(ca, n(1n)), n(0n)), setLimb(p, index(add(ca, w)), up), make([])))), () => call('self', 'big_finish', [r, s_, c])))))))],
    // `a & b`, `a | b` and `a ^ b` of two bigints of the IR as two's complement of endless width: a negative one's
    // limbs as their complement plus one, carried up, and a negative result made a magnitude the same way.
    ['bigint_and_ir', bitwiseLong(block, 'n', and)],
    ['bigint_or_ir', bitwiseLong(block, 'o', or)],
    ['bigint_xor_ir', bitwiseLong(block, 'e', xor)],
    row2('bigintDivide', 'bigint_divide_ir', (a, b, _) => parts('d', a, b, (sa, ma, sb, mb) =>
        if_(lt(mb, n(1n)), div0(), shortOf('dq', xor(sa, sb), div(ma, mb))))),
    row2('bigintRemainder', 'bigint_remainder_ir', (a, b, _) => parts('r', a, b, (sa, ma, _sb, mb) =>
        if_(lt(mb, n(1n)), div0(), shortOf('rq', sa, rem(ma, mb))))),
    // Of two short bigints, as two's complement of 64 bits; a result of `-2^51`, past the short range, is long.
    ...shortBitwiseRows,
    // `a >> b`: of a short amount, a shift right of `b`, or left of `-b`, short where both are short and the result
    // fits, over limbs otherwise, and NaNVM's row past its limit; of a long amount, 0 or -1 to the right, and NaNVM's
    // row to the left, which throws but of 0.
    ['bigintShiftRight', fn([['a', bigint], ['b', bigint]], bigint, (a, b) =>
        ensureIr('hs', a, (a1, ab) =>
            ensureIr('ht', b, (b1, bb) =>
                if_(isIrBigTerm(ab), if_(isIrBigTerm(bb),
                    if_(isShortBigintTerm(bb),
                        let_('hsb', signOf(bb), sb => let_('hmb', magnitudeOf(bb), mb =>
                            if_(eq(sb, n(0n)),
                                if_(isShortBigintTerm(ab),
                                    let_('hsa', signOf(ab), sa => let_('hma', magnitudeOf(ab), ma =>
                                        if_(lt(mb, n(52n)),
                                            if_(eq(sa, n(0n)), shortOf('hp', n(0n), shr(ma, mb)), shortOf('hn', n(1n), shr(add(ma, sub(shl(n(1n), mb), n(1n))), mb))),
                                            if_(eq(sa, n(0n)), zero, minusOne('hmo'))))),
                                    let_('hp2', call('self', 'big_at', [ab]), pa =>
                                        call('self', 'big_shr', [ab, pa, call('self', 'big_count', [ab, pa]), call('self', 'big_sign', [ab, pa]), mb]))),
                                // 0 shifted to the left is 0, by any amount (Codex P2 and review on #4511)
                                if_(eq(ab, n(SHORT_BIGINT)), zero, let_('hfit', if_(isShortBigintTerm(ab), if_(lt(mb, n(52n)), le(magnitudeOf(ab), shr(n(SHORT_MOST), mb)), false_), false_), fits =>
                                    if_(fits, shortOf('hl', signOf(ab), shiftedLeft('hsl', magnitudeOf(ab), if_(lt(mb, n(52n)), mb, n(0n)))),
                                        let_('hlp', call('self', 'big_at', [ab]), pa => let_('hlc', call('self', 'big_count', [ab, pa]), ca =>
                                            let_('hw', shr(mb, n(5n)), w => {
                                                /** @type {() => Term} */
                                                const shifted = () => call('self', 'big_shl', [ab, pa, ca, call('self', 'big_sign', [ab, pa]), and(w, n(0xFFFFn)), and(mb, n(31n))])
                                                return if_(le(add(add(ca, w), n(1n)), n(LIMBS_MOST)), shifted(),
                                                    if_(le(add(add(ca, w), n(1n)), n(LIMBS_MOST + 1n)), within('hx', shifted()), tooLarge()))
                                            }))))))))),
                        if_(eq(call('self', 'big_sign', [bb, call('self', 'big_at', [bb])]), n(0n)),
                            if_(eq(call('self', 'big_sign', [ab, call('self', 'big_at', [ab])]), n(0n)), zero, minusOne('hm1')),
                            // to the left by a long amount: 0 stays 0, and any other is past the limit
                            if_(eq(ab, n(SHORT_BIGINT)), zero, tooLarge()))),
                    misuse('not a value')),
                    misuse('not a value')))))],
    row2('bigintAdd', 'bigint_add_ir', (a, b, long) => parts('a', a, b, (sa, ma, sb, mb) => sumOf(sa, ma, sb, mb, long))),
    row2('bigintSubtract', 'bigint_subtract_ir', (a, b, long) => parts('s', a, b, (sa, ma, sb, mb) => sumOf(sa, ma, xor(sb, n(1n)), mb, long))),
    row2('bigintMultiply', 'bigint_multiply_ir', (a, b, long) => parts('m', a, b, (sa, ma, sb, mb) => if_(le(ma, n(FACTOR_MOST)), if_(le(mb, n(FACTOR_MOST)),
        let_('product', mul(ma, mb), p => if_(le(p, n(SHORT_MOST)), shortOf('mul', xor(sa, sb), p), long)),
        long), long))),
    bigintNotRow,
    ['bigintNegate', fn([['a', bigint]], bigint, a =>
        ensureIr('ng', a, (a1, b) => if_(isShortBigintTerm(b),
            shortOf('neg', xor(signOf(b), n(1n)), magnitudeOf(b)),
            if_(isIrBigintTerm(b), call('self', 'bigint_negate_ir', [a1]),
                misuse('not a value')))))],
    // Two bigints of the IR are equal where their bits are, both short, or where both are long and their counts, signs
    // and limbs are, since a short one and a long one are never equal (choice 2). Host / NaNVM operands admit first.
    ['bigintEquals', fn([['a', bigint], ['b', bigint]], bool, (a, b) =>
        ensureIr('ea', a, (a1, ab) =>
            ensureIr('eb', b, (b1, bb) => if_(bothShort(ab, bb), eq(ab, bb),
                if_(isIrBigTerm(ab), if_(isIrBigTerm(bb), eq(call('self', 'big_order', [ab, bb]), n(0n)), misuse('not a value')),
                    misuse('not a value'))))))],
    // `IsLessThan` of two primitives, one a bigint and each a bigint, a number or a string (L1 made any other a number):
    // 1 for less, 0 for not less and -1 for undefined, a `NaN` or a string that spells no bigint, all in the IR
    // (no-Rust 7d4), where Native's `bigintLess` read them before.
    ['bigintLess', fn([['a', any], ['b', any]], f64, (a, b) => let_('lb', unseal(a), ab => let_('lbb', unseal(b), bb =>
        if_(bothShort(ab, bb), if_(lessShort(ab, bb), lit(f64, 1), lit(f64, 0)),
            if_(isIrBigTerm(ab), if_(isIrBigTerm(bb), if_(lt(call('self', 'big_order', [ab, bb]), n(0n)), lit(f64, 1), lit(f64, 0)), call('self', 'bigint_less_mixed', [a, b])),
                call('self', 'bigint_less_mixed', [a, b]))))))],
    // `bigintLess` where an operand is no bigint of the IR: each bigint admitted, a number compared exactly, a string
    // read by `StringToBigInt`. The answer is of `a < b`, from the order of the bigint against the other operand.
    ['bigint_less_mixed', fn([['a', any], ['b', any]], f64, (a, b) => let_('mka', call('self', 'kind', [a]), ka => let_('mkb', call('self', 'kind', [b]), kb =>
        if_(eq(ka, n(5n)),
            cast(bigint, a, 'mba', x => ensureIr('mx', x, (_, bits) => lessOf(call('self', 'bigint_order_any', [bits, b]), false))),
            if_(eq(kb, n(5n)),
                cast(bigint, b, 'mbb', y => ensureIr('my', y, (_, bits) => lessOf(call('self', 'bigint_order_any', [bits, a]), true))),
                misuse('not a bigint'))))))],
    // How the bigint of the IR's bits `b` orders against `v`, a number, a string or a bigint: -1, 0 or 1, and 2 where
    // that is undefined (a `NaN`, or a string that spells no bigint).
    ['bigint_order_any', fn([['b', u(64)], ['v', any]], int(-1n, 2n), (b, v) => let_('ok', call('self', 'kind', [v]), k =>
        if_(eq(k, n(3n)), call('self', 'bigint_order_number', [b, from_bits(unseal(v))]),
            if_(eq(k, n(4n)), cast(string, v, 'os', t => let_('osc', call('self', 'bigint_scan', [t]), sc =>
                if_(eq(and(sc, n(1n)), n(0n)), n(2n),
                    let_('osb', call('self', 'bigint_of_scan', [t, sc]), o => call('self', 'big_order', [b, unseal(o)]))))),
                if_(eq(k, n(5n)), cast(bigint, v, 'ob', y => ensureIr('oy', y, (_, bits) => call('self', 'big_order', [b, bits]))),
                    misuse('not a numeric'))))))],
    // How the bigint of the IR's bits `b` orders against the number `x`, exactly: -1, 0 or 1, and 2 of a `NaN`. Signs
    // first, a zero of either sign being positive; then magnitudes, `x`'s as `M * 2^E` from its bits.
    ['bigint_order_number', fn([['b', u(64)], ['x', f64]], int(-1n, 2n), (b, x) => let_('nxb', to_bits(canon(x)), xb =>
        let_('nxe', and(shr(xb, n(52n)), n(0x7FFn)), e => let_('nxm', and(xb, n(0xF_FFFF_FFFF_FFFFn)), mant =>
            if_(eq(e, n(0x7FFn)), if_(eq(mant, n(0n)), if_(eq(shr(xb, n(63n)), n(0n)), n(-1n), n(1n)), n(2n)),
                let_('nbp', call('self', 'big_at', [b]), p => let_('nbc', call('self', 'big_count', [b, p]), c =>
                    let_('nbs', call('self', 'big_sign', [b, p]), sb =>
                        let_('nxs', if_(eq(and(xb, n(0x7FFF_FFFF_FFFF_FFFFn)), n(0n)), n(0n), shr(xb, n(63n))), sx =>
                            if_(eq(c, n(0n)), if_(eq(and(xb, n(0x7FFF_FFFF_FFFF_FFFFn)), n(0n)), n(0n), if_(eq(sx, n(0n)), n(-1n), n(1n))),
                                if_(lt(sb, sx), n(1n), if_(lt(sx, sb), n(-1n),
                                    let_('nmo', call('self', 'big_magnitude_order', [b, p, c, if_(eq(e, n(0n)), mant, or(mant, n(0x10_0000_0000_0000n))), e]), m =>
                                        if_(eq(sb, n(0n)), m, sub(n(0n), m)))))))))))))))],
    // How the magnitude of `b`, of its bits, address and count, orders against `M * 2^(e - 1075)`, of the mantissa
    // `M` (with its leading bit where `e` is above 0) and the biased exponent `e` of a finite number (`e` of 0 is
    // that of 1): -1, 0 or 1. Below 2^0 a unit's part is the integer part and a fraction; above, limb by limb from
    // the top of the number's, which spans three limbs at most.
    ['big_magnitude_order', fn([['b', u(64)], ['p', u(32)], ['c', limbs], ['m', u(53)], ['e', u(11)]], int(-1n, 1n), (b, p, c, m, e) =>
        let_('mge', if_(eq(e, n(0n)), n(1n), e), be =>
            if_(lt(be, n(1075n)),
                let_('mgs', sub(n(1075n), be), r =>
                    let_('mgi', if_(lt(r, n(64n)), shr(m, r), n(0n)), whole =>
                        let_('mgf', if_(lt(r, n(64n)), ne(and(m, sub(shl(n(1n), r), n(1n))), n(0n)), ne(m, n(0n))), fraction =>
                            if_(lt(n(2n), c), n(1n),
                                let_('mgb', or(call('self', 'big_limb', [b, p, n(0n)]), shl(call('self', 'big_limb', [b, p, n(1n)]), n(32n))), bm =>
                                    if_(lt(bm, whole), n(-1n), if_(lt(whole, bm), n(1n), if_(fraction, n(-1n), n(0n))))))))),
                let_('mgx', sub(be, n(1075n)), x => let_('mgq', shr(x, n(5n)), q => let_('mgr', and(x, n(31n)), sh =>
                    if_(lt(add(q, n(3n)), c), n(1n),
                        let_('mglo', and(m, n(LIMB)), lo => let_('mghi', shr(m, n(32n)), hi =>
                            loop('mgdown', [['mj', u(32), add(q, n(3n))]], j => if_(le(j, n(0n)), n(0n),
                                let_('mgk', sub(j, n(1n)), k =>
                                    let_('mgl', call('self', 'big_limb', [b, p, k]), bl =>
                                        let_('mgn', if_(lt(k, q), n(0n),
                                            if_(eq(k, q), and(shl(lo, sh), n(LIMB)),
                                                if_(eq(k, add(q, n(1n))), and(or(shr(lo, sub(n(32n), sh)), shl(hi, sh)), n(LIMB)),
                                                    shr(hi, sub(n(32n), sh))))), xl =>
                                            if_(lt(bl, xl), n(-1n), if_(lt(xl, bl), n(1n), next('mgdown', [['mj', k]])))))))))))))))))],
    // `StringToBigInt`'s scan of `s`: 0 where it spells no bigint, and else 1, the radix at bit 1, the sign at bit 6
    // and the first digit's index at bit 8, past the ECMA-262 white space and line terminators at either end. Empty,
    // or all white space, is 0n; `0x`, `0o` and `0b`, in either case, take no sign; every digit must be the radix's.
    ['bigint_scan', fn([['s', string]], u(64), s => let_('scl', call('String', 'length', [s]), len =>
        let_('sclo', loop('sclow', [['li', u(31), n(0n)]], i => if_(lt(i, len),
            if_(isWhite(call('String', 'unit', [s, i])), next('sclow', [['li', add(i, n(1n))]]), i), i)), lo =>
            let_('schi', call('self', 'bigint_text_end', [s, lo]), hi =>
                if_(le(hi, lo), or(n(1n), or(shl(n(10n), n(1n)), shl(index(hi), n(8n)))),
                    let_('sc0', call('String', 'unit', [s, lo]), c0 =>
                        let_('sc1', let_('sclo1', add(lo, n(1n)), l1 => if_(lt(l1, hi), or(call('String', 'unit', [s, l1]), n(0x20n)), n(0n))), c1 =>
                            let_('scr', if_(eq(c0, n(0x30n)), if_(eq(c1, n(0x78n)), n(16n), if_(eq(c1, n(0x6Fn)), n(8n), if_(eq(c1, n(0x62n)), n(2n), n(10n)))), n(10n)), radix =>
                                let_('scn', if_(eq(radix, n(10n)), if_(eq(c0, n(0x2Dn)), n(1n), n(0n)), n(0n)), minus =>
                                    let_('scs', if_(eq(radix, n(10n)), if_(if_(eq(c0, n(0x2Dn)), true_, eq(c0, n(0x2Bn))), add(lo, n(1n)), lo), add(lo, n(2n))), st =>
                                        if_(lt(st, hi),
                                            loop('scdig', [['di', u(31), st]], i => if_(lt(i, hi),
                                                if_(lt(digitOf(call('String', 'unit', [s, i])), radix), next('scdig', [['di', add(i, n(1n))]]), n(0n)),
                                                or(n(1n), or(shl(radix, n(1n)), or(shl(minus, n(6n)), shl(index(st), n(8n))))))),
                                            n(0n))))))))))))],
    // The index past the last unit of `s` that is no white space, from `lo`.
    ['bigint_text_end', fn([['s', string], ['lo', u(31)]], u(31), (s, lo) =>
        loop('tehi', [['hk', u(31), call('String', 'length', [s])]], k => if_(lt(lo, k),
            let_('tek', sub(k, n(1n)), j => if_(isWhite(call('String', 'unit', [s, j])), next('tehi', [['hk', j]]), k)), k)))],
    // The bigint that `s` spells, of its scan `sc` by `bigint_scan`, which is not 0: past its leading zeros, chunks of
    // digits as many as fit below 2^28, each multiplied into the limbs; one past NaNVM's limit throws.
    ['bigint_of_scan', fn([['s', string], ['sc', u(64)]], bigint, (s, sc) =>
        let_('gr0', and(shr(sc, n(1n)), n(31n)), r0 => let_('gr', if_(le(r0, n(16n)), r0, misuse('not a value')), radix => let_('gn', and(shr(sc, n(6n)), n(1n)), minus =>
            let_('gh', call('self', 'bigint_text_end', [s, and(shr(sc, n(8n)), n(0x7FFF_FFFFn))]), hi =>
                let_('gs', loop('gzero', [['zi', u(31), and(shr(sc, n(8n)), n(0x7FFF_FFFFn))]], i => if_(lt(i, hi),
                    if_(eq(call('String', 'unit', [s, i]), n(0x30n)), next('gzero', [['zi', add(i, n(1n))]]), i), i)), st =>
                    if_(le(hi, st), shortOf('gz', n(0n), n(0n)),
                        // the limbs of a bound of the digits' bits: 1024 * log2(radix) / 32 per unit of the text, rounded up, and two
                        // more; only past NaNVM's limit and one limb does it stop at that, where a carry past it throws
                        let_('gk', if_(eq(radix, n(2n)), n(32n), if_(eq(radix, n(8n)), n(96n), if_(eq(radix, n(16n)), n(128n), n(107n)))), k =>
                            let_('gc', add(shr(mul(hi, k), n(10n)), n(2n)), bound =>
                                let_('gcap', if_(le(bound, n(LIMBS_MOST + 1n)), bound, n(LIMBS_MOST + 1n)), cap =>
                                    let_('gb', call('self', 'big_alloc', [cap]), r => let_('gp', addressOf(block)(r), p =>
                                        let_('gtop', loop('glong', [['gi', u(31), st], ['gv', int(0n, 0xFFF_FFFFn), n(0n)], ['gm', int(0n, 0xFFF_FFFFn), n(1n)], ['gt', limbs, n(0n)]], (i, v, m, t) =>
                                            if_(lt(i, hi),
                                                let_('gd', digitOf(call('String', 'unit', [s, i])), d =>
                                                    let_('gv2', add(mul(v, radix), d), v2 => let_('gm2', mul(m, radix), m2 =>
                                                        // a chunk is full below 2^28, and the last one at the text's end
                                                        if_(if_(lt(m2, n(0x1000_0000n)), lt(add(i, n(1n)), hi), false_),
                                                            if_(lt(v2, n(0x1000_0000n)), next('glong', [['gi', add(i, n(1n))], ['gv', v2], ['gm', and(m2, n(0xFFF_FFFFn))], ['gt', t]]), misuse('not a value')),
                                                            if_(lt(v2, n(0x1_0000_0000n)),
                                                                let_('gmul', loop('gma', [['gj', u(32), n(0n)], ['gcy', u(32), v2]], (j, carry) => if_(lt(j, t),
                                                                    let_('gmt', add(mul(limbOf(p, j), m2), carry), x =>
                                                                        let_('gms', setLimb(p, j, and(x, n(LIMB))), () => next('gma', [['gj', add(j, n(1n))], ['gcy', shr(x, n(32n))]]))),
                                                                    carry)), carry =>
                                                                    if_(eq(carry, n(0n)), next('glong', [['gi', add(i, n(1n))], ['gv', n(0n)], ['gm', n(1n)], ['gt', t]]),
                                                                        if_(lt(t, cap), let_('gmc', setLimb(p, t, carry), () =>
                                                                            next('glong', [['gi', add(i, n(1n))], ['gv', n(0n)], ['gm', n(1n)], ['gt', add(t, n(1n))]])),
                                                                            tooLarge()))),
                                                                misuse('not a value')))))),
                                                t)), t => within('gw', call('self', 'big_finish', [r, minus, t])))))))))))))))],
    ['bigintToNumber', fn([['b', bigint]], f64, b =>
        ensureIr('tn', b, (b1, bits) => if_(isShortBigintTerm(bits),
            let_('tm', float(magnitudeOf(bits)), m => if_(eq(signOf(bits), n(0n)), m, neg(m))),
            if_(isIrBigTerm(bits), call('self', 'big_number', [bits]),
                misuse('not a value')))))],
    // The nearest number to a long bigint of the IR, ties to even, as JavaScript's `Number(b)`: its top 64 bits, shifted
    // until the top one is set, rounded to 53 at the bit below them, with every lower bit as a sticky bit, and of
    // more than 1024 bits, or of 1024 that round up, an infinity.
    ['big_number', fn([['b', u(64)]], f64, b => let_('ep', call('self', 'big_at', [b]), p => let_('ec', call('self', 'big_count', [b, p]), c =>
        if_(lt(c, n(2n)), misuse('not a value'),
            let_('el2', call('self', 'big_limb', [b, p, sub(c, n(1n))]), l2 => let_('el1', call('self', 'big_limb', [b, p, sub(c, n(2n))]), l1 =>
                let_('el0', if_(lt(c, n(3n)), n(0n), call('self', 'big_limb', [b, p, sub(c, n(3n))])), l0 =>
                    let_('esh', loop('ez', [['ek', int(0n, 31n), n(0n)]], k => if_(lt(k, n(31n)),
                        if_(eq(and(shl(l2, k), n(0x8000_0000n)), n(0n)), next('ez', [['ek', add(k, n(1n))]]), k), k)), sh =>
                        let_('ers', sub(n(32n), sh), rs =>
                            let_('ehi', and(or(shl(l2, sh), shr(l1, rs)), n(LIMB)), h =>
                                let_('elo', and(or(shl(l1, sh), shr(l0, rs)), n(LIMB)), lo =>
                                    let_('em', or(shl(h, n(32n)), lo), m =>
                                        // the bits below the 64: those of `l0` that the shift leaves, and every lower limb
                                        let_('elost', if_(ne(and(shl(l0, sh), n(LIMB)), n(0n)), true_,
                                            if_(lt(c, n(4n)), false_, loop('esticky', [['ei', u(32), sub(c, n(3n))]], i => if_(lt(n(0n), i),
                                                let_('ej', sub(i, n(1n)), j => if_(eq(call('self', 'big_limb', [b, p, j]), n(0n)), next('esticky', [['ei', j]]), true_)),
                                                false_)))), lost =>
                                            let_('emant', shr(m, n(11n)), q =>
                                                let_('eup', if_(eq(and(shr(m, n(10n)), n(1n)), n(0n)), false_,
                                                    if_(ne(and(m, n(0x3FFn)), n(0n)), true_, if_(lost, true_, eq(and(q, n(1n)), n(1n))))), up =>
                                                    let_('eq2', add(q, if_(up, n(1n), n(0n))), q2 =>
                                                        // a carry past 53 bits is one more bit: the mantissa's bits are then 0
                                                        let_('ee', sub(sub(mul(c, n(32n)), sh), if_(eq(shr(q2, n(53n)), n(0n)), n(1n), n(0n))), e =>
                                                            let_('es', shl(call('self', 'big_sign', [b, p]), n(63n)), sg =>
                                                                if_(le(e, n(1023n)),
                                                                    from_bits(or(sg, or(shl(add(e, n(1023n)), n(52n)), and(q2, n(0xF_FFFF_FFFF_FFFFn))))),
                                                                    from_bits(or(sg, n(0x7FF0_0000_0000_0000n))))))))))))))))))))))],
    // The count of decimal digits of `x`, 1 of 0.
    ['dec_digits', fn([['x', u(32)]], int(1n, 10n), x => digitCount(n(10n), 10n, x))],
    // The `k` lowest decimal digits of `x` written as the units before the unit `i` of the long string's block at `q`,
    // the last digit last, padded with zeros: the index of the first unit written.
    ['dec_put', fn([['q', u(32)], ['i', u(32)], ['x', u(32)], ['k', int(0n, 10n)]], u(32), (q, i, x, k) =>
        digitsPut(rep, n(10n), 10n, digitUnit, q, i, x, k))],
    // A new long string's block of `len` units, of 3 or more, its length written: its value and its address.
    ['dec_string', fn([['len', int(3n, rep.most)]], string, len =>
        let_('ds', rep.fresh(len), r =>
            let_('dl', rep.setLength(rep.writable(r), len), () => r)))],
    // A decimal digit as a branded `CodeUnit` for String short-box packs (A2 digit helper before A3 extractors).
    ['digit_unit', extractsCodeUnits(fn([['d', int(0n, 9n)]], codeUnit, d => code_unit_of(add(n(0x30n), d))))],
    // `String(b)` of a short bigint of the IR's bits: its magnitude in two chunks of nine digits at most, a string of
    // 2 units at most a short box, as NaNVM makes one.
    ['short_string', fn([['b', u(64)]], string, b => let_('hs', signOf(b), s => let_('hm', magnitudeOf(b), m =>
        let_('hh', div(m, n(TEN9)), hi => let_('hl', rem(m, n(TEN9)), lo =>
            let_('hd', if_(eq(hi, n(0n)), call('self', 'dec_digits', [lo]), call('self', 'dec_digits', [hi])), d =>
                let_('hn', add(add(d, s), if_(eq(hi, n(0n)), n(0n), n(9n))), len =>
                    if_(lt(len, n(3n)),
                        // below 100: branded CodeUnit leaves for the String short-box pack
                        let_('hu1', digitCodeUnit(rem(lo, n(10n))), u1 => let_('hu0', if_(eq(s, n(1n)), code_unit_of(n(0x2Dn)), digitCodeUnit(rem(div(lo, n(10n)), n(10n)))), u0 =>
                            shortText(len, u0, u1))),
                        let_('hr', call('self', 'dec_string', [len]), r => let_('hq', rep.writable(r), q =>
                            let_('hi0', call('self', 'dec_put', [q, len, lo, if_(eq(hi, n(0n)), d, n(9n))]), i =>
                                let_('hi1', if_(eq(hi, n(0n)), i, call('self', 'dec_put', [q, i, hi, d])), () =>
                                    let_('hneg', if_(eq(s, n(1n)), rep.store(rep.unitAt(q, n(0n)), n(0x2Dn)), make([])), () => r)))))))))))))],
    // `String(b)` of a long bigint of the IR's bits.
    ['long_string', fn([['b', u(64)]], string, b => dividedText(rep, block, {
        chunk: n(TEN9),
        rest: int(0n, TEN9 - 1n),
        per: n(9n),
        count: x => call('self', 'dec_digits', [x]),
        put: (q, i, x, k) => call('self', 'dec_put', [q, i, x, k]),
    }, b))],
    // `dec_digits`, `dec_put` and `digit_unit` of any radix.
    ['radix_digits', fn([['x', u(32)], ['radix', radixType]], int(1n, LIMB_DIGITS), (x, radix) => digitCount(radix, LIMB_DIGITS, x))],
    ['radix_put', fn([['q', u(32)], ['i', u(32)], ['x', u(32)], ['k', int(0n, LIMB_DIGITS)], ['radix', radixType]], u(32), (q, i, x, k, radix) =>
        digitsPut(rep, radix, LIMB_DIGITS, radixUnit, q, i, x, k))],
    ['radix_unit', extractsCodeUnits(fn([['d', radixDigit]], codeUnit, d => code_unit_of(radixUnit(d))))],
    // The text of a bigint of the IR's bits in a radix: of 2 units at most a short box, as `short_string` makes one,
    // and of more by the bits of a digit where the radix is a power of two, and else by division.
    ['radix_string', fn([['b', u(64)], ['radix', radixType]], string, (b, radix) => let_('rp', call('self', 'big_at', [b]), p =>
        let_('rl', call('self', 'big_limb', [b, p, n(0n)]), low => let_('rn', call('self', 'big_sign', [b, p]), s =>
            let_('rlen', add(call('self', 'radix_digits', [low, radix]), s), len =>
                if_(if_(lt(call('self', 'big_count', [b, p]), n(2n)), lt(len, n(3n)), false_),
                    let_('ru1', call('self', 'radix_unit', [rem(low, radix)]), u1 =>
                        let_('ru0', if_(eq(s, n(1n)), code_unit_of(n(0x2Dn)), call('self', 'radix_unit', [rem(div(low, radix), radix)])), u0 =>
                            shortText(len, u0, u1))),
                    if_(eq(and(radix, sub(radix, n(1n))), n(0n)), call('self', 'bits_string', [b, radix]),
                        call('self', 'divided_string', [b, radix, loop('rpow', [['rc', int(2n, LIMB), radix]], x =>
                            let_('rx', mul(x, radix), y => if_(le(y, n(LIMB)), next('rpow', [['rc', y]]), x)))]))))))))],
    // The text by division, whose chunk is the largest power of the radix that a limb holds.
    ['divided_string', fn([['b', u(64)], ['radix', radixType], ['chunk', int(2n, LIMB)]], string, (b, radix, chunk) =>
        let_('gper', call('self', 'radix_digits', [sub(chunk, n(1n)), radix]), per => dividedText(rep, block, {
            chunk,
            rest: u(32),
            per,
            count: x => call('self', 'radix_digits', [x, radix]),
            put: (q, i, x, k) => call('self', 'radix_put', [q, i, x, k, radix]),
        }, b)))],
    // The text in a radix that is a power of two, of 3 units or more: a digit is as many bits, of one limb or of two.
    ['bits_string', fn([['b', u(64)], ['radix', radixType]], string, (b, radix) => let_('bp', call('self', 'big_at', [b]), p =>
        let_('bc', call('self', 'big_count', [b, p]), c => if_(lt(c, n(1n)), misuse('not a value'),
            let_('bw', sub(n(31n), zerosAbove(radix)), w => if_(lt(w, n(1n)), misuse('not a value'),
                let_('bz', zerosAbove(call('self', 'big_limb', [b, p, sub(c, n(1n))])), z =>
                    let_('bd', div(add(sub(shl(c, n(5n)), z), sub(w, n(1n))), w), d =>
                        let_('bs', call('self', 'big_sign', [b, p]), s => let_('blen', add(d, s), len => if_(lt(len, n(3n)), misuse('not a value'),
                            let_('br', call('self', 'dec_string', [len]), r => let_('bq', rep.writable(r), q =>
                                let_('ball', loop('bwrite', [['bat', u(32), n(0n)], ['bo', u(32), len]], (at, o) => if_(lt(s, o),
                                    let_('bj', shr(at, n(5n)), j => let_('bk', sub(o, n(1n)), k =>
                                        let_('bword', or(limbOrZero(b, p, c, j), shl(limbOrZero(b, p, c, add(j, n(1n))), n(32n))), x =>
                                            let_('bx', and(shr(x, and(at, n(31n))), sub(radix, n(1n))), v =>
                                                let_('bput', rep.store(rep.unitAt(q, k), radixUnit(v)), () =>
                                                    next('bwrite', [['bat', index(add(at, w))], ['bo', k]])))))),
                                    make([]))), () =>
                                    let_('bneg', if_(eq(s, n(1n)), rep.store(rep.unitAt(q, n(0n)), n(0x2Dn)), make([])), () => r)))))))))))))))],
    // L1's bigint of a decimal integer's text, an optional `-` and one digit or more, as NaNVM's row takes it: of 15
    // digits at most, short, read into one word, and of more, read nine digits at a time into limbs, each chunk a
    // multiply and add over the limbs so far; a value past NaNVM's limit throws its `RangeError`, and one that leading
    // zeros make fit is read. Other text is misuse: the lowering calls the row only on a bigint literal's digits.
    // The `BigInt` conversion of a number: a fraction, `NaN` or an infinity throws NaNVM's `RangeError`, past the
    // short range too; one of at most the short range is short, and a larger one, `M * 2^(e - 1075)` of its bits, is
    // its mantissa's two limbs, joined as a bigint and shifted by the exponent, which makes it exact.
    ['numberToBigInt', fn([['a', f64]], bigint, a =>
        let_('fba', abs(a), x =>
            if_(le(x, lit(f64, Number.MAX_VALUE)),
                if_(le(x, lit(f64, Number(SHORT_MOST))),
                    let_('fbt', trunc_sat(int(0n, SHORT_MOST), x), t =>
                        if_(eq(float(t), x), shortOf('fbs', if_(lt(a, lit(f64, 0)), n(1n), n(0n)), t), call('self', 'bigint_throw', [lit(string, error.numberToBigint)]))),
                    // past the short range, a float below 2^53 may still have a fraction, which throws too
                    if_(if_(lt(x, lit(f64, 2 ** 53)), ne(float(trunc_sat(int(0n, 1n << 53n), x)), x), false_),
                        call('self', 'bigint_throw', [lit(string, error.numberToBigint)]),
                    let_('fbb', to_bits(canon(x)), b =>
                        let_('fbm', or(and(b, n(0xF_FFFF_FFFF_FFFFn)), n(0x10_0000_0000_0000n)), m =>
                            let_('fbe', and(shr(b, n(52n)), n(0x7FFn)), e =>
                                let_('fbj', call('self', 'bigintAdd', [
                                    call('self', 'bigintShiftRight', [shortOf('fbh', n(0n), shr(m, n(32n))), shortOf('fbl', n(1n), n(32n))]),
                                    shortOf('fbo', n(0n), and(m, n(0xFFFF_FFFFn)))]), j =>
                                    let_('fbk', if_(lt(e, n(1075n)), shortOf('fbr', n(0n), sub(n(1075n), e)), shortOf('fbx', n(1n), sub(e, n(1075n)))), k =>
                                        let_('fbv', call('self', 'bigintShiftRight', [j, k]), v =>
                                            if_(lt(a, lit(f64, 0)), call('self', 'bigintNegate', [v]), v))))))))),
                call('self', 'bigint_throw', [lit(string, error.numberToBigint)]))))],
    // `StringToBigInt` of a string, as the `BigInt` conversion reads it: `bigint_scan`'s answer read by
    // `bigint_of_scan`, and text that spells no bigint NaNVM's `SyntaxError`.
    ['stringParseBigInt', fn([['s', string]], bigint, s =>
        let_('spc', call('self', 'bigint_scan', [s]), sc =>
            if_(eq(sc, n(0n)), call('self', 'bigint_throw', [lit(string, error.stringToBigint)]), call('self', 'bigint_of_scan', [s, sc]))))],
    ['stringToBigInt', fn([['s', string]], bigint, s => let_('pl', call('String', 'length', [s]), len =>
        let_('pneg', if_(lt(n(0n), len), eq(call('String', 'unit', [s, n(0n)]), n(0x2Dn)), false_), minus =>
            let_('pst', if_(minus, n(1n), n(0n)), st =>
                let_('pdig', loop('pchk', [['ci', u(32), st]], i => if_(lt(i, len),
                    let_('cu', call('String', 'unit', [s, i]), c => if_(if_(le(n(0x30n), c), le(c, n(0x39n)), false_), next('pchk', [['ci', add(i, n(1n))]]), false_)),
                    lt(st, len))), digits =>
                    if_(digits,
                        if_(le(len, add(st, n(15n))),
                            let_('pv', loop('pshort', [['si', u(32), st], ['sv', int(0n, 999_999_999_999_999n), n(0n)]], (i, v) => if_(lt(i, len),
                                if_(lt(v, n(100_000_000_000_000n)),
                                    let_('su', call('String', 'unit', [s, i]), c => if_(le(n(0x30n), c), if_(le(c, n(0x39n)),
                                        next('pshort', [['si', add(i, n(1n))], ['sv', add(mul(v, n(10n)), sub(c, n(0x30n)))]]),
                                        misuse('not a value')), misuse('not a value'))),
                                    misuse('not a value')),
                                v)), v => shortOf('ps', st, v)),
                            // 107 / 1024 bits more than log2(10) / 32 limbs to a digit, and two limbs more
                            // text whose bound passes NaNVM's limit is read into one limb more than the limit at
                            // most, and its value then checked, as NaNVM checks the result (Codex P2 on #4553)
                            let_('pb', add(shr(mul(len, n(107n)), n(10n)), n(2n)), bound =>
                            let_('pc', if_(le(bound, n(LIMBS_MOST + 1n)), bound, n(LIMBS_MOST + 1n)), c =>
                                let_('pr', call('self', 'big_alloc', [c]), r => let_('pp', addressOf(block)(r), p =>
                                    let_('ptop', loop('plong', [['li', u(32), st], ['lv', int(0n, TEN9 - 1n), n(0n)], ['lm', int(1n, TEN9), n(1n)], ['lt', limbs, n(0n)]], (i, v, m, t) =>
                                        if_(lt(i, len),
                                            let_('lu', call('String', 'unit', [s, i]), cu => if_(le(n(0x30n), cu), if_(le(cu, n(0x39n)), if_(le(m, n(100_000_000n)), if_(le(v, n(99_999_999n)),
                                                let_('lv2', add(mul(v, n(10n)), sub(cu, n(0x30n))), v2 => let_('lm2', mul(m, n(10n)), m2 =>
                                                    // a chunk is full at nine digits, and the last one at the text's end
                                                    if_(if_(lt(m2, n(TEN9)), lt(add(i, n(1n)), len), false_),
                                                        next('plong', [['li', add(i, n(1n))], ['lv', v2], ['lm', m2], ['lt', t]]),
                                                        let_('pmul', loop('pma', [['mi', u(32), n(0n)], ['mc', u(32), v2]], (j, carry) => if_(lt(j, t),
                                                            let_('pmt', add(mul(limbOf(p, j), m2), carry), x =>
                                                                let_('pms', setLimb(p, j, and(x, n(LIMB))), () => next('pma', [['mi', add(j, n(1n))], ['mc', shr(x, n(32n))]]))),
                                                            carry)), carry =>
                                                            if_(eq(carry, n(0n)), next('plong', [['li', add(i, n(1n))], ['lv', n(0n)], ['lm', n(1n)], ['lt', t]]),
                                                                if_(lt(t, c), let_('pmc', setLimb(p, t, carry), () =>
                                                                    next('plong', [['li', add(i, n(1n))], ['lv', n(0n)], ['lm', n(1n)], ['lt', add(t, n(1n))]])),
                                                                    if_(lt(c, bound), tooLarge(), misuse('not a value')))))))),
                                                misuse('not a value')), misuse('not a value')), misuse('not a value')), misuse('not a value'))),
                                            t)), t => if_(lt(c, bound), within('pw', call('self', 'big_finish', [r, st, t])),
                                                call('self', 'big_finish', [r, st, t])))))))),
                        misuse('not a value')))))))],
    // L1's `b.toString(r)` of a bigint and an integral radix from 2 to 36: a string of the IR.
    ['bigintToString', fn([['b', bigint], ['r', f64]], string, (b, r) =>
        ensureIr('st', b, (b1, bits) => if_(ne(r, lit(f64, 10)),
            let_('str', trunc_sat(radixType, r), radix => if_(eq(float(radix), r), call('self', 'radix_string', [bits, radix]), misuse('not a value'))),
            if_(isShortBigintTerm(bits), call('self', 'short_string', [bits]),
                if_(isIrBigintTerm(bits), call('self', 'long_string', [bits]), misuse('not a value'))))))],
    // L0's `length` of a bigint, in 64-bit words: a short one's is 0 or 1, a long one's its limb count halved and
    // rounded up; one that is not the IR's is a misuse (no-Rust 7e5).
    ['bigint_length', fn([['b', bigint]], u(31), b => let_('gb', unseal(b), bits => if_(isShortBigintTerm(bits),
        if_(eq(magnitudeOf(bits), n(0n)), n(0n), n(1n)),
        if_(isIrBigintTerm(bits),
            let_('gp', call('self', 'big_at', [bits]), p => shr(add(call('self', 'big_count', [bits, p]), n(1n)), n(1n))),
            misuse('not a value')))))],
    // The host's own reads and writes of a long bigint of the IR (no-Rust 7e5, D9): the limb count, the sign (1 where
    // it is negative) and the address of the first 32-bit limb of a finished one, which the host reads in place; and,
    // of a block that `big_alloc` made, the address that the host writes its limbs at before `big_finish`.
    ['host_big_count', fn([['b', bigint]], limbs, b => let_('hcb', unseal(b), bits =>
        call('self', 'big_count', [bits, call('self', 'big_at', [bits])])))],
    ['host_big_sign', fn([['b', bigint]], int(0n, 1n), b => let_('hsb', unseal(b), bits =>
        call('self', 'big_sign', [bits, call('self', 'big_at', [bits])])))],
    ['host_big_limbs', fn([['b', bigint]], u(32), b => let_('hlb', unseal(b), bits =>
        if_(isIrBigintTerm(bits), limbAt(call('self', 'big_at', [bits]), n(0n)), misuse('not a value'))))],
]
