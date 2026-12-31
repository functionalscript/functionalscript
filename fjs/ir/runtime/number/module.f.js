/**
 * Number rows of `fjs:l1-native` in the IR
 * ([number-rows-in-ir.md](../../todo/number-rows-in-ir.md)): `%`, `>>`, `<<`,
 * `>>>`, `&`, `|`, `^`, `Math.sqrt`,
 * `numberToString`, `stringToNumber`, `stringEqual` (`===` of two strings) and
 * `stringBefore` (`<` of two strings),
 * written over `f64` so `linkAny` redirects each `Native.*` call of the
 * same name. `%` is the musl / fdlibm bit-at-a-time remainder loop. The
 * bit operators go through ECMAScript `ToInt32` / `ToUint32`. Integer
 * `numberToString` writes decimal digits of a safe integer (`|n| ≤ 2^53`);
 * other finite values use Ryu interval reduction, of ends scaled by a power of
 * ten in 128 bits, or exactly where its known error hides an end.
 * `stringToNumber` trims ECMA whitespace and reads a safe decimal integer
 * or `Infinity` directly. Other decimal inputs multiply their first 19 digits
 * by a power of ten kept in 64 bits, whose known error leaves one or two
 * candidates; between two, one comparison with their exact binary midpoint
 * decides.
 *
 * @module
 *
 * @import { Fn, Term } from '../../types.ts'
 * @import { StringRep } from '../string/types.ts'
 */

import { assertOk } from '../../../asserts/module.f.js'
import { abs as magnitude, bitLength } from '../../../types/bigint/module.f.js'
import { string } from '../../l0/module.f.js'
import {
    abs, add, and, bool, call, canon, code_unit_of, div, eq, exact, f64, field, float, fn, from_bits, hint, if_, int, le, let_, lit, loop, lt, make, misuse, mul, n, ne, neg, next, not, or, rem, seal, shl, shr, sqrt, sub, to_bits, trunc_sat, u, xor,
    false_, true_,
} from '../../module.f.js'
import { pack } from '../string/short.f.js'

/** The rows this module answers in place of NaNVM's. @type {readonly string[]} */
export const rows = ['numberRemainder', 'numberShiftRight', 'numberShiftLeft', 'numberUnsignedShiftRight', 'numberAnd', 'numberOr', 'numberXor', 'numberSqrt', 'numberToString', 'stringToNumber', 'stringEqual', 'stringBefore']

/**
 * Rows that need no Heap / Memory / Native: typed and compiled alone.
 * @type {readonly string[]}
 */
export const aloneRows = ['numberRemainder', 'numberShiftRight', 'numberShiftLeft', 'numberUnsignedShiftRight', 'numberAnd', 'numberOr', 'numberXor', 'numberSqrt']

/**
 * Function names that need Heap / Memory / Native (or String), so the
 * alone proofs filter them out. Shared by `proof.f.js` and `proof.mjs`.
 * @type {readonly string[]}
 */
export const heapNames = [
    'numberToString', 'stringToNumber', 'stringEqual', 'stringBefore', 'num_int_string',
    'num_times', 'num_scale', 'num_prefix', 'num_tail', 'num_bound', 'num_reduce', 'num_interval', 'num_body', 'num_render', 'num_float',
    'num_fine', 'num_coarse', 'num_coarse_low', 'num_high', 'num_low', 'num_scaled', 'num_shortest', 'num_exact', 'num_round', 'num_nearest',
    'num_above', 'num_search', 'num_exponent', 'num_decimal_end', 'num_decimal', 'num_radix', 'num_general',
    'num_trim_lo', 'num_trim_hi', 'num_is_infinity', 'num_digits_f64',
]

/**
 * No extra imports of its own: remainder and bit rows need none, and
 * `numberToString` uses Heap / Memory / Native that Any's module already
 * holds when these functions are composed into `holdsOf`.
 *
 * @type {readonly (readonly [string, import('../../types.ts').Interface])[]}
 */
export const imports = []
/** Canonical NaN bits, as L0's one NaN. */
const NAN_BITS = /** @type {const} */ (0x7FF8_0000_0000_0000n)

/** ±Infinity's absolute bits. */
const INF_BITS = /** @type {const} */ (0x7FF0_0000_0000_0000n)

/** Sign bit of an `f64`. */
const SIGN = /** @type {const} */ (0x8000_0000_0000_0000n)

/** Trailing significand mask. */
const MANT = /** @type {const} */ (0x000F_FFFF_FFFF_FFFFn)

/** Implicit leading 1 of a normal significand. */
const IMPL = /** @type {const} */ (0x0010_0000_0000_0000n)

/**
 * 53-bit significand: implicit 1 plus 52 trailing bits. A divisor's
 * significand and a remainder after subtract stay in this width.
 */
const SIG = /** @type {const} */ (0x001F_FFFF_FFFF_FFFFn)

/**
 * 54-bit loop intermediate: after a left shift of a 53-bit significand,
 * bit 53 may be set until the next subtract. Masking with {@link SIG}
 * there drops it (for example `4 % 3` would answer 0).
 */
const SIG54 = /** @type {const} */ (0x003F_FFFF_FFFF_FFFFn)

/** `2^32` as a float: `ToUint32`'s modulus. */
const TWO32 = /** @type {const} */ (0x1_0000_0000)

/** High half of a 32-bit word: bit 31 set. */
const BIT31 = /** @type {const} */ (0x8000_0000n)

/** All 32 low bits. */
const U32 = /** @type {const} */ (0xFFFF_FFFFn)

/** Largest safe integer magnitude as a float: `2^53`. */
const SAFE = /** @type {const} */ (0x20_0000_0000_0000)

/** Same bound as an integer range for `num_int_string`'s magnitude. */
const SAFE_MAG = /** @type {const} */ (0x20_0000_0000_0000n)

/** Nine decimal digits, as bigint's chunk. */
const TEN9 = /** @type {const} */ (1_000_000_000n)

/** Short-string tags for one and two UTF-16 units. */
const ONE_UNIT = assertOk(pack([0]))
const TWO_UNITS = assertOk(pack([0, 0]))

/** A decimal digit branded as a `CodeUnit` for String short-box packs. @type {(d: Term) => Term} */
const digitCodeUnit = d => call('self', 'digit_unit', [d])

/**
 * Whether `c` is ECMA-262 WhiteSpace or LineTerminator (UTF-16 unit).
 * Not Unicode `White_Space`: NEL is out, BOM is in.
 * @type {(c: Term) => Term}
 */
const isWs = c => if_(if_(le(n(0x09n), c), le(c, n(0x0Dn)), false_), true_,
    if_(eq(c, n(0x20n)), true_,
        if_(eq(c, n(0xA0n)), true_,
            if_(eq(c, n(0x1680n)), true_,
                if_(if_(le(n(0x2000n), c), le(c, n(0x200An)), false_), true_,
                    if_(eq(c, n(0x2028n)), true_,
                        if_(eq(c, n(0x2029n)), true_,
                            if_(eq(c, n(0x202Fn)), true_,
                                if_(eq(c, n(0x205Fn)), true_,
                                    if_(eq(c, n(0x3000n)), true_, eq(c, n(0xFEFFn))))))))))))

/** A UTF-16 index after an add: keep it a `u(31)`. @type {(x: Term) => Term} */
const at = x => and(add(x, n(0x1_0000_0000n)), n(0x7FFF_FFFFn))

/**
 * Exponents through musl's normalize and mod loops: a stored bias 0…2046,
 * and temporary values down to about −100 while shifting subnormals.
 * Closed enough under `e - 1` that a `lt(LO, e)` guard before each
 * decrement keeps the next value inside the range.
 */
const LO = /** @type {const} */ (-300n)
const exp = int(LO, 2047n)

/** The float of these bits. @type {(b: bigint) => Term} */
const bits = b => from_bits(n(b))

/** Whether a float is an infinity. @type {(x: Term) => Term} */
const isInf = x => eq(abs(x), bits(INF_BITS))

/** ±0 with the sign of `x`. @type {(x: Term) => Term} */
const signedZero = x => from_bits(and(to_bits(canon(x)), n(SIGN)))

/** `{ e, m }` as a product. @type {(e: Term, m: Term) => Term} */
const pair = (e, m) => make([['e', e], ['m', m]])

/**
 * A `u(32)` bit pattern as the signed `ToInt32` float: values with bit 31
 * set are `u - 2^32`.
 *
 * @type {(w: Term) => Term}
 */
const i32Float = w => let_('word', w, x => if_(lt(x, n(BIT31)), float(x), sub(float(x), lit(f64, TWO32))))

/**
 * `e - 1` for a loop counter of {@link exp}: refuse the lower bound so the
 * result stays in range.
 *
 * @type {(e: Term) => Term}
 */
const dec = e => if_(lt(n(LO), e), sub(e, n(1n)), misuse('not a value'))

/**
 * Musl's subnormal scan: walk `e` down while the high bit of `i = bits<<12`
 * is clear, then answer the adjusted exponent.
 *
 * @type {(label: string, bits: Term) => Term}
 */
const scanExp = (label, bits_) => loop(label, [['e', exp, n(0n)], ['i', u(64), shl(and(bits_, n(MANT)), n(12n))]], (e, i) =>
    if_(eq(shr(i, n(63n)), n(0n)), next(label, [['e', dec(e)], ['i', shl(and(i, n(0x7FFF_FFFF_FFFF_FFFFn)), n(1n))]]), e))

/**
 * Musl's `uxi <<= -ex + 1` after {@link scanExp}: shift the subnormal
 * payload one bit at a time so each step stays in 53 bits.
 *
 * @type {(bits: Term, e: Term) => Term}
 */
const shiftIn = (bits_, e) => let_('sh', add(sub(n(0n), e), n(1n)), sh =>
    if_(lt(sh, n(0n)), misuse('not a value'),
        if_(lt(n(63n), sh), misuse('not a value'),
            loop('si', [['c', int(0n, 63n), sh], ['m', u(64), and(bits_, n(MANT))]], (c, m) =>
                if_(eq(c, n(0n)), m,
                    next('si', [['c', if_(lt(n(0n), c), sub(c, n(1n)), misuse('not a value'))], ['m', shl(and(m, n(MANT)), n(1n))]]))))))

/** @type {(name: string, ...args: readonly Term[]) => Term} */
const num = (name, ...args) => call('self', 'num_' + name, args)

/** @type {(x: Term) => Term} */
const inc = x => at(add(x, n(1n)))

/** @type {(x: Term) => Term} */
const prev = x => if_(lt(n(0n), x), at(sub(x, n(1n))), misuse('not a value'))

/** The unit `i` of the long string at `q`, in the representation `rep`. @type {(rep: StringRep, q: Term, i: Term) => Term} */
const read = (rep, q, i) => rep.load(rep.unitAt(q, i))

/** The store of the unit `d` at `i` of the long string at `q`, in the representation `rep`. @type {(rep: StringRep, q: Term, i: Term, d: Term) => Term} */
const put = (rep, q, i, d) => rep.store(rep.unitAt(q, i), d)

/** @type {(x: Term) => Term} */
const odd = x => eq(and(x, n(1n)), n(1n))

/** @type {(x: Term) => Term} */
const flag = x => if_(x, n(1n), n(0n))

/** @type {(rep: StringRep, s: readonly number[]) => Term} */
const special = (rep, s) => let_('text', call('self', 'dec_string', [n(BigInt(s.length))]), text =>
    let_('ptr', rep.writable(text), ptr =>
        s.reduceRight((body, c, i) => let_('unit' + i, put(rep, ptr, n(BigInt(i)), n(BigInt(c))), () => body), text)))

/** @type {(c: Term) => Term} */
const isDigit = c => if_(le(n(0x30n), c), le(c, n(0x39n)), false_)

const digits = u(62)
/** @type {(x: Term) => Term} */
const smallExp = x => let_('bounded', x, y =>
    if_(lt(y, n(-1200n)), misuse('not a value'), if_(lt(n(1200n), y), misuse('not a value'), y)))

const scaleType = int(-1200n, 1200n)

/** The high bit of a word, and the bits below it. */
const TOP = SIGN
const LOW63 = /** @type {const} */ (0x7FFF_FFFF_FFFF_FFFFn)

/** A word below {@link TOP}, doubled. @type {(x: Term) => Term} */
const doubled = x => shl(and(x, n(LOW63)), n(1n))

/** Whether a word is below {@link TOP}, as 0 or 1. @type {(x: Term) => Term} */
const under = x => flag(lt(x, n(TOP)))

/** A word of {@link TOP} / 2 or more, doubled where it is below {@link TOP}. @type {(x: Term) => Term} */
const topped = x => if_(lt(x, n(TOP)), doubled(x), x)

/** The 128 leading bits of `10^e`, rounded down. @type {(e: bigint) => bigint} */
const power = e => {
    const p = 10n ** magnitude(e)
    const len = bitLength(p)
    return e < 0n ? (1n << (len + 127n)) / p : (p << 128n) >> len
}

/** The binary exponent of `10^e`, `floor(e * log2(10))`, exact for `e` from -364 to 336. @type {(e: Term) => Term} */
const log2of10 = e => sub(div(add(mul(e, n(217_706n)), n(1300n << 16n)), n(0x1_0000n)), n(1300n))

/** How many powers from `10^0` on 64 bits hold exactly. */
const FINE = /** @type {const} */ (28)

/** The least power that the table of every {@link FINE}th power holds: `10^-364`. */
const COARSE = /** @type {const} */ (-364n)

/** How many powers that table holds: the last is `10^336`. */
const COARSE_COUNT = /** @type {const} */ (26)
const coarseIndex = int(0n, BigInt(COARSE_COUNT - 1))

/** The index of `10^0` in that table. */
const ONE = /** @type {const} */ (13n)

/** All 64 bits of a word. */
const U64 = /** @type {const} */ (0xFFFF_FFFF_FFFF_FFFFn)

/** The item `k` of that table, in 128 bits. @type {(k: number) => bigint} */
const coarse = k => power(COARSE + BigInt(k * FINE))

/** `item(i)` of an index `i` from `first` to below `end`, found by halves. @type {(item: (i: number) => Term) => (first: number, end: number, i: Term) => Term} */
const pick = item => (first, end, i) => {
    const middle = (first + end) >> 1
    return middle === first ? item(first)
        : if_(lt(i, n(BigInt(middle))), pick(item)(first, middle, i), pick(item)(middle, end, i))
}

/** @type {(x: Term) => Term} */
const low60 = x => and(x, n(0xfff_ffff_ffff_ffffn))

/** The low 62 bits of a word. */
const LOW62 = /** @type {const} */ (0x3FFF_FFFF_FFFF_FFFFn)

/** @type {(x: Term) => Term} */
const low62 = x => and(x, n(LOW62))

/** @type {(x: Term) => Term} */
const low55 = x => and(x, n(0x7F_FFFF_FFFF_FFFFn))

/** @type {(x: Term) => Term} */
const twice = x => low55(shl(x, n(1n)))

/** @type {(x: Term) => Term} */
const half = x => low62(shr(x, n(1n)))

/** `floor(log10(2^b))`, exact for `b` from -1074 to 1023. @type {(b: Term) => Term} */
const log10of2 = b => sub(div(add(mul(b, n(78_913n)), n(400n << 18n)), n(0x4_0000n)), n(400n))

/**
 * The least or the greatest integer of an interval, from the integer part `v` of its end
 * and whether a fraction follows it. An `open` interval does not hold its end.
 *
 * @type {(v: Term, tail: Term, open: Term) => { readonly lower: Term, readonly upper: Term }}
 */
const ends = (v, tail, open) => ({
    lower: low62(add(v, flag(if_(open, true_, tail)))),
    upper: if_(if_(tail, false_, open), if_(lt(n(0n), v), sub(v, n(1n)), misuse('not a value')), v),
})

/**
 * The functions, of the representation `rep` of a long string, which the
 * text of a number is written in and read from: remainder helpers, then
 * `ToInt32` / bit rows.
 *
 * @type {(rep: StringRep) => (block?: (b: Term) => Term) => readonly (readonly [string, Fn])[]}
 */
export const functionsOf = rep => (_block) => [
    // Scale a normalized significand back to a float of sign `sx`.
    ['rem_scale', fn([['sx', u(64)], ['e', exp], ['m', u(64)]], f64, (sx, e, m) =>
        if_(lt(n(0n), e),
            from_bits(or(sx, or(and(m, n(MANT)), shl(and(e, n(0x7FFn)), n(52n))))),
            if_(lt(e, n(-62n)), from_bits(sx),
                from_bits(or(sx, shr(m, and(add(sub(n(0n), e), n(1n)), n(0x3Fn))))))))],

    // Normalize `m` until bit 52 is set, decrementing `e`, then scale.
    ['rem_norm', fn([['sx', u(64)], ['e', exp], ['m', u(64)]], f64, (sx, e, m) =>
        if_(eq(m, n(0n)), from_bits(sx),
            let_('st', loop('norm', [['en', exp, e], ['mn', u(64), m]], (en, mn) =>
                if_(eq(shr(mn, n(52n)), n(0n)),
                    next('norm', [['en', dec(en)], ['mn', shl(and(mn, n(MANT)), n(1n))]]),
                    pair(en, mn))), st =>
                call('self', 'rem_scale', [sx, field(st, 'e'), field(st, 'm')]))))],

    // One musl subtract: keep bit 53 of `m` (the post-shift intermediate);
    // `uy` and the difference stay in 53 bits.
    ['rem_sub', fn([['m', u(64)], ['uy', u(64)]], u(64), (m, uy) =>
        let_('mm', and(m, n(SIG54)), mm => let_('yy', and(uy, n(SIG)), yy =>
            if_(lt(mm, yy), mm,
                let_('d', sub(mm, yy), d => if_(lt(d, n(0n)), misuse('not a value'), and(d, n(SIG))))))))],

    // musl fmod over two finite nonzero floats.
    ['rem_finite', fn([['a', f64], ['b', f64]], f64, (a, b) =>
        let_('ua', to_bits(canon(abs(a))), ua => let_('ub', to_bits(canon(abs(b))), ub =>
            if_(lt(abs(a), abs(b)), a,
                if_(eq(abs(a), abs(b)), signedZero(a),
                    let_('sx', and(to_bits(canon(a)), n(SIGN)), sx =>
                        let_('ex0', and(shr(ua, n(52n)), n(0x7FFn)), ex0 =>
                            let_('ey0', and(shr(ub, n(52n)), n(0x7FFn)), ey0 =>
                                let_('ex', if_(eq(ex0, n(0n)), scanExp('ex', ua), ex0), ex =>
                                    let_('ey', if_(eq(ey0, n(0n)), scanExp('ey', ub), ey0), ey =>
                                        let_('uxi', if_(eq(ex0, n(0n)), shiftIn(ua, ex), or(and(ua, n(MANT)), n(IMPL))), uxi =>
                                            let_('uy', if_(eq(ey0, n(0n)), shiftIn(ub, ey), or(and(ub, n(MANT)), n(IMPL))), uy =>
                                                let_('mod', loop('mod', [['e', exp, ex], ['m', u(64), uxi]], (e, m) =>
                                                    if_(le(e, ey), pair(e, m),
                                                        let_('ms', call('self', 'rem_sub', [m, uy]), ms =>
                                                            if_(eq(ms, n(0n)), pair(e, n(0n)),
                                                                // rem_sub answers < uy ≤ 2^53; the shift may set bit 53.
                                                                next('mod', [['e', dec(e)], ['m', shl(and(ms, n(SIG)), n(1n))]]))))),
                                                    st =>
                                                        let_('e2', field(st, 'e'), e2 => let_('m2', field(st, 'm'), m2 =>
                                                            let_('m3', if_(eq(m2, n(0n)), n(0n), call('self', 'rem_sub', [m2, uy])), m3 =>
                                                                call('self', 'rem_norm', [sx, e2, m3])))))))))))))))))],

    // `%` of two finite nonzero floats that are not both integers of 32 bits.
    // By 1, which is how a floor asks for the fraction, it is what the
    // truncation leaves, exact since both have the same exponent or a smaller
    // one; of two integers of 53 bits it is one division; the rest is rem_finite,
    // a loop over the exponents between them. A zero has the sign of `a`.
    ['rem_wide', fn([['a', f64], ['b', f64]], f64, (a, b) =>
        if_(eq(b, lit(f64, 1)),
            let_('r', sub(a, call('self', 'truncFinite', [a])), r => if_(eq(r, lit(f64, 0)), signedZero(a), r)),
            exact(int(0n, SAFE_MAG), abs(a), 'ia', ia =>
                exact(int(1n, SAFE_MAG), abs(b), 'ib', ib =>
                    let_('r', float(rem(ia, ib)), r => if_(lt(a, lit(f64, 0)), neg(r), r)),
                    call('self', 'rem_finite', [a, b])),
                call('self', 'rem_finite', [a, b]))))],

    // `%` of two floats: JavaScript specials, then one division where both
    // are positive integers of 32 bits, as most are, and else rem_wide.
    ['numberRemainder', fn([['a', f64], ['b', f64]], f64, (a, b) =>
        if_(ne(a, a), bits(NAN_BITS),
            if_(ne(b, b), bits(NAN_BITS),
                if_(isInf(a), bits(NAN_BITS),
                    if_(eq(b, lit(f64, 0)), bits(NAN_BITS),
                        if_(isInf(b), a,
                            if_(eq(a, lit(f64, 0)), a,
                                exact(u(32), a, 'ia', ia =>
                                    exact(int(1n, U32), b, 'ib', ib => float(rem(ia, ib)),
                                        call('self', 'rem_wide', [a, b])),
                                    call('self', 'rem_wide', [a, b])))))))))],

    // Truncate a finite float toward zero by clearing fractional mantissa bits.
    ['truncFinite', fn([['x', f64]], f64, x =>
        let_('b', to_bits(canon(x)), b => let_('e', and(shr(b, n(52n)), n(0x7FFn)), e =>
            if_(lt(e, n(1023n)), from_bits(and(b, n(SIGN))),
                if_(le(n(1075n), e), x,
                    let_('f', sub(n(1075n), e), f =>
                        let_('fb', if_(lt(f, n(1n)), misuse('not a value'), if_(lt(n(52n), f), misuse('not a value'), f)), fb =>
                            from_bits(and(b, xor(sub(shl(n(1n), fb), n(1n)), n(0xFFFF_FFFF_FFFF_FFFFn)))))))))))],

    // ToUint32 of NaN, an infinity, or a float past 2^53, which is an integer already.
    ['wide_uint32', fn([['x', f64]], u(32), x =>
        if_(ne(x, x), n(0n),
            if_(isInf(x), n(0n),
                let_('r', call('self', 'numberRemainder', [x, lit(f64, TWO32)]), r =>
                    trunc_sat(u(32), if_(lt(r, lit(f64, 0)), add(r, lit(f64, TWO32)), r))))))],

    // ECMAScript ToUint32: up to 2^53 the low word of the truncated magnitude, negated for a
    // negative float, else wide_uint32.
    ['toUint32', hint({ inline: 'units' }, fn([['x', f64]], u(32), x =>
        if_(le(abs(x), lit(f64, 0x20_0000_0000_0000)),
            let_('m', and(trunc_sat(int(0n, SAFE_MAG), abs(x)), n(U32)), m =>
                if_(lt(x, lit(f64, 0)), and(sub(n(0x1_0000_0000n), m), n(U32)), m)),
            call('self', 'wide_uint32', [x]))))],

    // `>>`: ToInt32(a) arithmetic-shifted by ToUint32(b) & 31.
    ['numberShiftRight', fn([['a', f64], ['b', f64]], f64, (a, b) =>
        let_('x', call('self', 'toUint32', [a]), x =>
            let_('s0', and(call('self', 'toUint32', [b]), n(31n)), s0 =>
                let_('s', if_(lt(s0, n(0n)), misuse('not a value'), if_(lt(n(31n), s0), misuse('not a value'), s0)), s =>
                    if_(eq(s, n(0n)), i32Float(x),
                        let_('logic', shr(x, s), logic =>
                            if_(lt(x, n(BIT31)), i32Float(logic),
                                let_('fill', xor(sub(shl(n(1n), sub(n(32n), s)), n(1n)), n(U32)), fill =>
                                    i32Float(or(logic, fill))))))))))],

    // `&`: ToInt32(a) & ToInt32(b), as a float.
    ['numberAnd', hint({ inline: 'units' }, fn([['a', f64], ['b', f64]], f64, (a, b) =>
        i32Float(and(call('self', 'toUint32', [a]), call('self', 'toUint32', [b])))))],

    // `|`: ToInt32(a) | ToInt32(b), as a float.
    ['numberOr', hint({ inline: 'units' }, fn([['a', f64], ['b', f64]], f64, (a, b) =>
        i32Float(or(call('self', 'toUint32', [a]), call('self', 'toUint32', [b])))))],

    // `^`: ToInt32(a) ^ ToInt32(b), as a float; `~a` is `a ^ -1`.
    ['numberXor', hint({ inline: 'units' }, fn([['a', f64], ['b', f64]], f64, (a, b) =>
        i32Float(xor(call('self', 'toUint32', [a]), call('self', 'toUint32', [b])))))],

    // `<<`: ToInt32(a) shifted left by ToUint32(b) & 31, wrapped to 32 bits.
    ['numberShiftLeft', hint({ inline: 'units' }, fn([['a', f64], ['b', f64]], f64, (a, b) =>
        let_('lx', call('self', 'toUint32', [a]), x =>
            let_('ls', and(call('self', 'toUint32', [b]), n(31n)), s =>
                i32Float(and(shl(x, s), n(U32)))))))],

    // `Math.sqrt`: WASM's `f64.sqrt`, correctly rounded as ECMAScript's is.
    ['numberSqrt', fn([['a', f64]], f64, a => sqrt(a))],

    // `>>>`: ToUint32(a) shifted right by ToUint32(b) & 31, with zeros, a float of 32 unsigned bits.
    ['numberUnsignedShiftRight', hint({ inline: 'units' }, fn([['a', f64], ['b', f64]], f64, (a, b) =>
        float(shr(call('self', 'toUint32', [a]), and(call('self', 'toUint32', [b]), n(31n))))))],

    // `dec_digits`, `dec_put`, `dec_string` and `digit_unit` are bigint's
    // (`../bigint/module.f.js`): Any's module composes both lists into one.
    // Decimal spelling of a safe-integer magnitude and sign bit (0/1).
    ['num_int_string', fn([['s', u(32)], ['m', int(0n, SAFE_MAG)]], string, (s, m) =>
        let_('hh', div(m, n(TEN9)), hi => let_('hl', rem(m, n(TEN9)), lo =>
            let_('hd', if_(eq(hi, n(0n)), call('self', 'dec_digits', [lo]), call('self', 'dec_digits', [hi])), d =>
                let_('hn', add(add(d, s), if_(eq(hi, n(0n)), n(0n), n(9n))), len =>
                    if_(lt(len, n(3n)),
                        let_('hu1', digitCodeUnit(rem(lo, n(10n))), u1 =>
                            let_('hu0', if_(eq(s, n(1n)), code_unit_of(n(0x2Dn)), digitCodeUnit(rem(div(lo, n(10n)), n(10n)))), u0 =>
                                if_(eq(len, n(1n)), seal(string, or(n(ONE_UNIT), shl(u1, n(8n)))),
                                    seal(string, or(or(n(TWO_UNITS), shl(u0, n(8n))), shl(u1, n(24n))))))),
                        if_(lt(n(17n), len), misuse('not a value'),
                            let_('hr', call('self', 'dec_string', [len]), r => let_('hq', rep.writable(r), q =>
                                let_('hi0', call('self', 'dec_put', [q, len, lo, if_(eq(hi, n(0n)), d, n(9n))]), i =>
                                    let_('hi1', if_(eq(hi, n(0n)), i, call('self', 'dec_put', [q, i, hi, d])), () =>
                                        let_('hneg', if_(eq(s, n(1n)), rep.store(rep.unitAt(q, n(0n)), n(0x2Dn)), make([])), () => r))))))))))))],

    // Exact decimal scaling for the three Ryu boundaries. The scratch digits
    // are least significant first. m < 2^56 and at most 1076 factors of 5
    // require fewer than 800 digits. Multiply in chunks of twelve powers.
    ['num_times', fn([['q', u(32)], ['len', u(31)], ['factor', u(28)], ['seed', digits]], u(31), (q, len, factor, seed) =>
        loop('times', [['i', u(31), n(0n)], ['carry', digits, seed]], (i, carry) =>
            if_(if_(lt(i, len), true_, ne(carry, n(0n))),
                let_('v', add(carry, mul(factor, if_(lt(i, len), read(rep, q, i), n(0n)))), v =>
                    let_('write', put(rep, q, i, rem(v, n(10n))), () =>
                        next('times', [['i', inc(i)], ['carry', div(v, n(10n))]]))),
                i)))],

    // Answer the length of m * 2^e for e >= 0, or m * 5^(-e) otherwise.
    ['num_scale', fn([['q', u(32)], ['m', u(56)], ['e', scaleType]], u(31), (q, m, e) =>
        loop('scale', [['len', u(31), num('times', q, n(0n), n(0n), m)], ['k', scaleType, e]], (len, k) =>
            if_(eq(k, n(0n)), len,
                let_('by', if_(le(n(12n), k), n(4096n), if_(lt(n(0n), k), n(2n),
                    if_(le(k, n(-12n)), n(244_140_625n), n(5n)))), by =>
                    next('scale', [['len', num('times', q, len, by, n(0n))],
                        ['k', smallExp(if_(le(n(12n), k), sub(k, n(12n)), if_(lt(n(0n), k), sub(k, n(1n)),
                            if_(le(k, n(-12n)), add(k, n(12n)), add(k, n(1n))))))]])))))],

    // Read the prefix above cut, and remember whether any lower digit is set.
    ['num_prefix', fn([['q', u(32)], ['len', u(31)], ['cut', u(31)]], digits, (q, len, cut) =>
        loop('prefix', [['i', u(31), len], ['v', digits, n(0n)]], (i, v) =>
            if_(le(i, cut), v, let_('j', prev(i), j =>
                next('prefix', [['i', j], ['v', low62(add(mul(low60(v), n(10n)), read(rep, q, j)))]])))))],
    ['num_tail', fn([['q', u(32)], ['cut', u(31)]], bool, (q, cut) =>
        loop('tail', [['i', u(31), n(0n)]], i =>
            if_(eq(i, cut), false_, if_(ne(read(rep, q, i), n(0n)), true_, next('tail', [['i', inc(i)]])))))],

    // Convert an endpoint to an inclusive integer bound. An odd binary
    // significand excludes both midpoints (round to nearest, ties to even).
    ['num_bound', fn([['q', u(32)], ['m', u(56)], ['e', scaleType], ['cut', u(31)], ['open', bool], ['lower', bool]], digits,
        (q, m, e, cut, open, lower) =>
            let_('len', num('scale', q, m, e), len =>
                let_('v', num('prefix', q, len, cut), v =>
                    let_('tail', num('tail', q, cut), tail =>
                        if_(lower, ends(v, tail, open).lower, ends(v, tail, open).upper)))))],

    // Remove a decimal place while the interval still contains an integer.
    // Keep the last removed digit and a sticky bit for halfway cases.
    ['num_reduce', fn([['lo', digits], ['mid', digits], ['hi', digits], ['power', scaleType], ['tail', bool], ['q', u(32)], ['sign', u(1)]], string,
        (lo, mid, hi, power, tail, q, sign) =>
            loop('reduce', [['a', digits, lo], ['b', digits, mid], ['c', digits, hi], ['k', scaleType, power],
                ['last', u(4), n(0n)], ['sticky', bool, tail]], (a, b, c, k, last, sticky) =>
                let_('left', div(add(a, n(9n)), n(10n)), left =>
                    let_('right', div(c, n(10n)), right =>
                        if_(le(left, right),
                            next('reduce', [['a', left], ['b', div(b, n(10n))], ['c', right], ['k', smallExp(add(k, n(1n)))],
                                ['last', rem(b, n(10n))], ['sticky', if_(ne(last, n(0n)), true_, sticky)]]),
                            let_('up', if_(eq(last, n(5n)), if_(sticky, true_, odd(b)), lt(n(5n), last)), up =>
                                let_('near', low62(add(b, flag(up))), near =>
                                    num('render', q, if_(lt(near, a), a, if_(lt(c, near), c, near)), k, sign))))))))],

    // In quarter ulps, a normal power of two above the smallest normal
    // has its lower midpoint one step away. All other gaps are two.
    ['num_interval', fn([['q', u(32)], ['raw', u(64)], ['sign', u(1)]], string, (q, raw, sign) =>
        let_('be', and(shr(raw, n(52n)), n(0x7ffn)), be =>
            let_('frac', and(raw, n(MANT)), frac =>
                let_('m', if_(eq(be, n(0n)), frac, or(frac, n(IMPL))), m =>
                    let_('e', smallExp(sub(if_(eq(be, n(0n)), n(1n), be), n(1077n))), e =>
                        let_('mid', shl(m, n(2n)), mid =>
                            let_('hi', add(mid, n(2n)), hi =>
                                let_('lo', if_(lt(mid, n(2n)), misuse('not a value'),
                                    sub(mid, if_(if_(eq(frac, n(0n)), lt(n(1n), be), false_), n(1n), n(2n)))), lo =>
                                    num('shortest', q, lo, mid, hi, e, odd(m), sign)))))))))],

    // The interval's ends by exact decimal scaling, 18 digits of the upper one.
    ['num_exact', fn([['q', u(32)], ['lo', u(56)], ['mid', u(56)], ['hi', u(56)], ['e', scaleType], ['open', bool], ['sign', u(1)]], string, (q, lo, mid, hi, e, open, sign) =>
        let_('len', num('scale', q, hi, e), len =>
            let_('cut', if_(lt(n(18n), len), sub(len, n(18n)), n(0n)), cut =>
                let_('upper', num('bound', q, hi, e, cut, open, false_), upper =>
                    let_('lower', num('bound', q, lo, e, cut, open, true_), lower =>
                        let_('size', num('scale', q, mid, e), size =>
                            num('reduce', lower, num('prefix', q, size, cut), upper,
                                smallExp(add(cut, if_(lt(e, n(0n)), e, n(0n)))), num('tail', q, cut), q, sign)))))))],

    // m * 2^8 * f * c / 2^128 / 2^r, for a fine power f and a coarse one of the words c1
    // and c0: twice the integer part, and 1 where a fraction follows, or TOP where the
    // error hides which. h and l are the first product, exact. Of the second, the 62 bits
    // after the word `top` sum three words without their 2 low bits, and all that is left
    // out is below 4 units of them. Where c is 1, nothing is left out: the 8 low bits of l are 0.
    ['num_scaled', fn([['m', u(55)], ['f', u(64)], ['c1', u(64)], ['c0', u(64)], ['r', int(0n, 6n)], ['one', bool]], u(64), (m, f, c1, c0, r, one) =>
        let_('x', shl(m, n(8n)), x =>
            let_('h', num('high', x, f), h => let_('l', num('low', x, f), l =>
                let_('sum', add(add(shr(num('low', h, c1), n(2n)), shr(num('high', h, c0), n(2n))), shr(num('high', l, c1), n(2n))), sum =>
                    let_('top', and(add(and(num('high', h, c1), n(LOW63)), shr(sum, n(62n))), n(LOW63)), top =>
                        let_('rest', low62(sum), rest =>
                            let_('ones', sub(shl(n(1n), r), n(1n)), ones =>
                                let_('part', and(top, ones), part =>
                                    let_('zero', if_(eq(part, n(0n)), eq(rest, n(0n)), false_), zero =>
                                        if_(if_(one, false_, if_(zero, true_, if_(eq(part, ones), lt(n(LOW62 - 4n), rest), false_))), n(TOP),
                                            add(shl(low62(shr(top, r)), n(1n)), flag(not(zero))))))))))))))],

    // The interval's ends scaled by a power of ten in 128 bits, so that they have 18 digits
    // or 19, below 2 * 10^18, or by exact scaling where the error hides one of them.
    ['num_shortest', fn([['q', u(32)], ['lo', u(56)], ['mid', u(56)], ['hi', u(56)], ['e', scaleType], ['open', bool], ['sign', u(1)]], string, (q, lo, mid, hi, e, open, sign) =>
        // The ends with the bit 54 of the middle set, which a subnormal number's is not.
        let_('w', loop('normal', [['a', u(55), low55(lo)], ['b', u(55), low55(mid)], ['c', u(55), low55(hi)], ['s', int(0n, 52n), n(0n)]], (a, b, c, s) =>
            if_(le(n(1n << 54n), b), make([['a', a], ['b', b], ['c', c], ['s', s]]),
                if_(lt(s, n(52n)), next('normal', [['a', twice(a)], ['b', twice(b)], ['c', twice(c)], ['s', add(s, n(1n))]]), misuse('not a value')))), w =>
            let_('e2', sub(e, field(w, 's')), e2 =>
                let_('p', sub(log10of2(add(e2, n(54n))), n(17n)), p =>
                    let_('i', sub(n(-COARSE), p), i =>
                        if_(lt(i, n(0n)), misuse('not a value'), if_(lt(n(BigInt(COARSE_COUNT * FINE - 1)), i), misuse('not a value'),
                            let_('fi', rem(i, n(BigInt(FINE))), fi => let_('ci', div(i, n(BigInt(FINE))), ci =>
                                // The integer part is above `r` bits of the product: 6 are 128 and 8 less 63 for each power, negated.
                                let_('r', sub(sub(sub(n(6n), e2), log2of10(fi)), log2of10(add(mul(ci, n(BigInt(FINE))), n(COARSE)))), r0 =>
                                    if_(lt(r0, n(0n)), misuse('not a value'), if_(lt(n(6n), r0), misuse('not a value'),
                                        let_('f', num('fine', fi), f => let_('c1', num('coarse', ci), c1 => let_('c0', num('coarse_low', ci), c0 =>
                                            let_('one', eq(ci, n(ONE)), one =>
                                                let_('va', num('scaled', field(w, 'a'), f, c1, c0, r0, one), va =>
                                                    let_('vb', num('scaled', field(w, 'b'), f, c1, c0, r0, one), vb =>
                                                        let_('vc', num('scaled', field(w, 'c'), f, c1, c0, r0, one), vc =>
                                                            if_(if_(eq(va, n(TOP)), true_, if_(eq(vb, n(TOP)), true_, eq(vc, n(TOP)))), num('exact', q, lo, mid, hi, e, open, sign),
                                                                let_('top', half(vc), top =>
                                                                    num('reduce', ends(half(va), odd(va), open).lower, half(vb), ends(top, odd(vc), open).upper,
                                                                        smallExp(p), odd(vb), q, sign))))))))))))))))))))))],

    // Write the significand left to right, padding either side of the point.
    ['num_body', fn([['q', u(32)], ['out', u(32)], ['start', u(31)], ['count', u(31)], ['point', scaleType], ['size', u(31)]], u(31),
        (q, out, start, count, point, size) =>
            loop('write', [['i', u(31), n(0n)]], i =>
                if_(eq(i, size), at(add(start, i)),
                    let_('dot', if_(lt(n(0n), point), point, n(1n)), dot =>
                        let_('index', sub(add(i, sub(point, dot)), flag(lt(dot, i))), index =>
                            let_('ch', if_(eq(i, dot), n(0x2en),
                                if_(lt(index, n(0n)), n(0x30n), if_(lt(index, count),
                                    add(n(0x30n), and(read(rep, q, prev(at(sub(count, index)))), n(0xfn))), n(0x30n)))), ch =>
                                let_('w', put(rep, out, at(add(start, i)), ch), () => next('write', [['i', inc(i)]]))))))))],

    ['num_render', fn([['q', u(32)], ['v', digits], ['power', scaleType], ['sign', u(1)]], string, (q, v, power, sign) =>
        let_('count', num('times', q, n(0n), n(0n), v), count =>
            let_('point', smallExp(add(count, power)), point =>
                let_('sci', if_(lt(point, n(-5n)), true_, lt(n(21n), point)), sci =>
                    let_('pos', if_(sci, n(1n), point), pos =>
                        let_('size', at(if_(le(pos, n(0n)), sub(add(count, n(2n)), pos),
                            if_(lt(pos, count), add(count, n(1n)), pos))), size =>
                            let_('mag', at(if_(lt(point, n(1n)), sub(n(1n), point), sub(point, n(1n)))), mag =>
                                let_('ed', call('self', 'dec_digits', [mag]), ed =>
                                    let_('len', add(add(sign, size), if_(sci, add(n(2n), ed), n(0n))), len =>
                                        if_(lt(len, n(3n)), misuse('not a value'), if_(lt(n(25n), len), misuse('not a value'),
                                            let_('out', call('self', 'dec_string', [len]), out =>
                                                let_('p', rep.writable(out), p =>
                                                    let_('minus', if_(odd(sign), put(rep, p, n(0n), n(0x2dn)), make([])), () =>
                                                        let_('end', num('body', q, p, sign, count, pos, size), end =>
                                                            let_('suffix', if_(sci,
                                                                let_('mark', put(rep, p, end, n(0x65n)), () =>
                                                                    let_('dir', put(rep, p, inc(end), if_(lt(point, n(1n)), n(0x2dn), n(0x2bn))), () =>
                                                                        call('self', 'dec_put', [p, len, mag, ed]))), n(0n)), () => out))))))))))))))))],

    ['num_float', fn([['x', f64]], string, x =>
        let_('scratch', call('self', 'dec_string', [n(800n)]), scratch =>
            let_('q', rep.writable(scratch), q =>
                num('interval', q, to_bits(canon(abs(x))), flag(lt(x, lit(f64, 0)))))))],

    // `String(n)` keeps the integer fast path, including both signs of zero.
    ['numberToString', fn([['n', f64]], string, n_ =>
        if_(ne(n_, n_), special(rep, [0x4e, 0x61, 0x4e]),
            if_(isInf(n_), if_(lt(n_, lit(f64, 0)), special(rep, [0x2d, 0x49, 0x6e, 0x66, 0x69, 0x6e, 0x69, 0x74, 0x79]), special(rep, [0x49, 0x6e, 0x66, 0x69, 0x6e, 0x69, 0x74, 0x79])),
                if_(ne(n_, call('self', 'truncFinite', [n_])), num('float', n_),
                    if_(lt(lit(f64, SAFE), abs(n_)), num('float', n_),
                        let_('sg', if_(lt(n_, lit(f64, 0)), n(1n), n(0n)), s =>
                            call('self', 'num_int_string', [s, trunc_sat(int(0n, SAFE_MAG), abs(n_))])))))))],

    // Skip leading ECMA whitespace; answer the first non-ws index, or `len`.
    ['num_trim_lo', fn([['s', string], ['len', u(31)]], u(31), (s, len) =>
        loop('tlo', [['ti', u(31), n(0n)]], i => if_(lt(i, len),
            if_(isWs(call('String', 'unit', [s, i])), next('tlo', [['ti', at(add(i, n(1n)))]]), i),
            i)))],

    // Skip trailing ECMA whitespace from `len` down to `lo`; answer the end index.
    ['num_trim_hi', fn([['s', string], ['lo', u(31)], ['len', u(31)]], u(31), (s, lo, len) =>
        loop('thi', [['tj', u(31), len]], j => if_(lt(lo, j),
            let_('tp', at(sub(j, n(1n))), p => if_(isWs(call('String', 'unit', [s, p])), next('thi', [['tj', p]]), j)),
            j)))],

    // Whether `[lo, hi)` is the eight units of `Infinity`.
    ['num_is_infinity', fn([['s', string], ['lo', u(31)], ['hi', u(31)]], bool, (s, lo, hi) =>
        if_(eq(hi, at(add(lo, n(8n)))),
            if_(eq(call('String', 'unit', [s, lo]), n(0x49n)),
                if_(eq(call('String', 'unit', [s, at(add(lo, n(1n)))]), n(0x6En)),
                    if_(eq(call('String', 'unit', [s, at(add(lo, n(2n)))]), n(0x66n)),
                        if_(eq(call('String', 'unit', [s, at(add(lo, n(3n)))]), n(0x69n)),
                            if_(eq(call('String', 'unit', [s, at(add(lo, n(4n)))]), n(0x6En)),
                                if_(eq(call('String', 'unit', [s, at(add(lo, n(5n)))]), n(0x69n)),
                                    if_(eq(call('String', 'unit', [s, at(add(lo, n(6n)))]), n(0x74n)),
                                        eq(call('String', 'unit', [s, at(add(lo, n(7n)))]), n(0x79n)),
                                        false_),
                                    false_),
                                false_),
                            false_),
                        false_),
                    false_),
                false_),
            false_))],

    // Compare the significant input digits with the exact decimal midpoint
    // between raw and raw + 1. The midpoint above zero is 2^-1075.
    ['num_above', fn([['q', u(32)], ['buf', u(32)], ['point', scaleType], ['raw', u(63)]], bool, (q, buf, point, raw) =>
        let_('be', shr(raw, n(52n)), be =>
            let_('m', or(and(raw, n(MANT)), if_(eq(be, n(0n)), n(0n), n(IMPL))), m =>
                let_('e', smallExp(sub(if_(eq(be, n(0n)), n(1n), be), n(1076n))), e =>
                    let_('len', num('scale', q, add(shl(m, n(1n)), n(1n)), e), len =>
                        let_('p', add(len, if_(lt(e, n(0n)), e, n(0n))), p =>
                            if_(ne(point, p), lt(p, point),
                                loop('compare', [['i', u(31), n(0n)]], i =>
                                    if_(eq(i, n(801n)), odd(raw),
                                        let_('a', read(rep, buf, i), a =>
                                            let_('b', if_(lt(i, len), read(rep, q, prev(at(sub(len, i)))), n(0n)), b =>
                                                if_(eq(a, b), next('compare', [['i', inc(i)]]), lt(b, a)))))))))))))],

    // The powers of ten: `10^i`, exact, and `10^(28 i - 364)`, rounded down.
    ['num_fine', fn([['i', int(0n, BigInt(FINE - 1))]], u(64), i => pick(k => n(power(BigInt(k)) >> 64n))(0, FINE, i))],
    ['num_coarse', fn([['i', coarseIndex]], u(64), i => pick(k => n(coarse(k) >> 64n))(0, COARSE_COUNT, i))],
    // The 64 bits of a coarse power after those.
    ['num_coarse_low', fn([['i', coarseIndex]], u(64), i => pick(k => n(coarse(k) & U64))(0, COARSE_COUNT, i))],

    // The high 64 bits of the product of two words.
    ['num_high', fn([['a', u(64)], ['b', u(64)]], u(64), (a, b) =>
        let_('a0', and(a, n(U32)), a0 => let_('a1', shr(a, n(32n)), a1 =>
            let_('b0', and(b, n(U32)), b0 => let_('b1', shr(b, n(32n)), b1 =>
                let_('s', add(mul(a1, b0), shr(mul(a0, b0), n(32n))), s =>
                    let_('t', add(mul(a0, b1), and(s, n(U32))), t =>
                        add(add(mul(a1, b1), shr(s, n(32n))), shr(t, n(32n))))))))))],

    // The low 64 bits of that product.
    ['num_low', fn([['a', u(64)], ['b', u(64)]], u(64), (a, b) =>
        let_('a0', and(a, n(U32)), a0 => let_('b0', and(b, n(U32)), b0 =>
            let_('z', mul(a0, b0), z =>
                let_('y', add(add(and(mul(shr(a, n(32n)), b0), n(U32)), and(mul(a0, shr(b, n(32n))), n(U32))), shr(z, n(32n))), y =>
                    or(shl(and(y, n(U32)), n(32n)), and(z, n(U32))))))))],

    // The bits of the binary64 nearest to x * 2^(be - 1085), ties to even. x is 2^62 or
    // more, so be is the biased exponent of a normal answer, and one below 1 drops more
    // bits. A carry out of the significand goes into the exponent by itself.
    ['num_round', fn([['x', int(0n, TOP + 38n)], ['be', int(-52n, 2046n)]], u(63), (x, be) =>
        let_('d', if_(lt(be, n(1n)), sub(n(11n), be), n(10n)), d =>
            let_('top', shr(x, d), top =>
                let_('rest', and(x, sub(shl(n(1n), d), n(1n))), rest =>
                    let_('half', shl(n(1n), sub(d, n(1n))), half =>
                        add(add(shl(if_(lt(be, n(1n)), n(0n), sub(be, n(1n))), n(52n)), top),
                            flag(if_(eq(rest, half), odd(top), lt(half, rest)))))))))],

    // Positive binary64 bit patterns are ordered. Find, from `lo` to `hi`, the first bin
    // whose upper boundary admits this input. Infinity is the final sentinel.
    ['num_search', fn([['buf', u(32)], ['count', u(31)], ['point', scaleType], ['first', u(63)], ['last', u(63)]], f64, (buf, count, point, first, last) =>
        if_(eq(first, last), from_bits(first),
            let_('pad', loop('pad', [['j', u(31), count]], j =>
                if_(lt(j, n(801n)), let_('w', put(rep, buf, j, n(0n)), () => next('pad', [['j', inc(j)]])), j)), () =>
                let_('scratch', call('self', 'dec_string', [n(800n)]), scratch =>
                    let_('q', rep.writable(scratch), q =>
                        loop('search', [['lo', u(63), first], ['hi', u(63), last]], (lo, hi) =>
                            if_(eq(lo, hi), from_bits(lo),
                                let_('mid', shr(add(lo, hi), n(1n)), mid =>
                                    if_(num('above', q, buf, point, mid),
                                        next('search', [['lo', and(add(mid, n(1n)), n(LOW63))], ['hi', hi]]),
                                        next('search', [['lo', lo], ['hi', mid]]))))))))))],

    // The binary64 of the `count` digits of buf, a point before 10^`point`. Take the first
    // 19 digits as an integer: the value is m * 10^q, or between it and (m + 1) * 10^q
    // where more digits follow. Of w = m * 2^s, what follows m adds less than 2^s, 16 at
    // most, or nothing. Each product rounds down by less than 1, the rounded power of the
    // second adds less than 1, and a shift doubles the error so far: ((e + 1) * 2 + 2) * 2
    // at most in all, of e that follows m. x is half of the last product, so the value is
    // below x + 6, or below x + 38 where digits follow, and the search is between the two.
    ['num_nearest', fn([['buf', u(32)], ['count', u(31)], ['point', int(-323n, 309n)]], f64, (buf, count, point) =>
        let_('m', loop('first', [['j', u(5), n(0n)], ['fm', u(64), n(0n)]], (j, fm) =>
            if_(lt(j, n(19n)), next('first', [['j', add(j, n(1n))],
                ['fm', add(mul(low60(fm), n(10n)), if_(lt(j, count), and(read(rep, buf, j), n(0xfn)), n(0n)))]]), fm)), m =>
            let_('w', loop('norm', [['wm', u(64), m], ['ws', int(0n, 4n), n(0n)]], (wm, ws) =>
                if_(le(n(TOP), wm), make([['wm', wm], ['ws', ws]]),
                    if_(lt(ws, n(4n)), next('norm', [['wm', doubled(wm)], ['ws', add(ws, n(1n))]]), misuse('not a value')))), w =>
                let_('i', sub(sub(point, n(19n)), n(COARSE)), i =>
                    let_('f', rem(i, n(BigInt(FINE))), f => let_('c', div(i, n(BigInt(FINE))), c =>
                        let_('a', num('high', field(w, 'wm'), num('fine', f)), a =>
                            let_('b', num('high', topped(a), num('coarse', c)), b =>
                                let_('x', shr(topped(b), n(1n)), x =>
                                    // The value is x * 2^(be - 1085): 1085, 1 for the half and 128 for the products, less 63 for each power.
                                    let_('be', sub(sub(sub(add(add(log2of10(f), log2of10(add(mul(c, n(BigInt(FINE))), n(COARSE)))), n(1088n)), field(w, 'ws')), under(a)), under(b)), be =>
                                        // About half of the least subnormal or below, the exact comparison answers.
                                        if_(lt(be, n(-52n)), num('search', buf, count, point, n(0n), n(1n)),
                                            if_(lt(n(2046n), be), bits(INF_BITS),
                                                num('search', buf, count, point, num('round', x, be),
                                                    num('round', add(x, if_(lt(n(19n), count), n(38n), n(6n))), be))))))))))))))],

    // Saturation past the longest possible input prevents an exponent
    // overflow while still checking every trailing character.
    ['num_exponent', fn([['s', string], ['i', u(31)], ['hi', u(31)]], u(32), (s, i, hi) =>
        if_(eq(i, hi), n(U32),
            loop('exponent', [['j', u(31), i], ['v', u(32), n(0n)]], (j, v) =>
                if_(eq(j, hi), v,
                    let_('c', call('String', 'unit', [s, j]), c =>
                        if_(isDigit(c), next('exponent', [['j', inc(j)],
                            ['v', if_(lt(v, n(300_000_000n)), and(add(mul(v, n(10n)), and(c, n(0xfn))), n(U32)), n(3_000_000_000n))]]), n(U32)))))))],

    ['num_decimal_end', fn([['buf', u(32)], ['count', u(31)], ['point', int(-0x8000_0000n, 0x7fff_ffffn)], ['power', u(32)], ['minus', bool]], f64,
        (buf, count, point, power, minus) =>
            if_(eq(power, n(U32)), bits(NAN_BITS),
                if_(eq(count, n(0n)), lit(f64, 0),
                    let_('k', if_(minus, sub(point, power), add(point, power)), k =>
                        if_(lt(k, n(-323n)), lit(f64, 0), if_(lt(n(309n), k), bits(INF_BITS),
                            num('nearest', buf, count, k)))))))],

    // Retain 800 significant decimal places and one sticky digit. Every
    // binary64 midpoint terminates before that digit, including 2^-1075.
    ['num_decimal', fn([['s', string], ['lo', u(31)], ['hi', u(31)]], f64, (s, lo, hi) =>
        let_('scratch', call('self', 'dec_string', [n(801n)]), scratch =>
            let_('buf', rep.writable(scratch), buf =>
                loop('scan', [['i', u(31), lo], ['count', u(31), n(0n)], ['seen', bool, false_], ['dot', bool, false_],
                    ['before', u(31), n(0n)], ['zeros', u(31), n(0n)]], (i, count, seen, dot, before, zeros) =>
                    let_('c', if_(lt(i, hi), call('String', 'unit', [s, i]), n(0n)), c =>
                        if_(isDigit(c),
                            let_('d', and(c, n(0xfn)), d =>
                                let_('leading', if_(eq(count, n(0n)), eq(d, n(0n)), false_), leading =>
                                    let_('size', if_(leading, count, if_(lt(count, n(800n)),
                                        let_('store', put(rep, buf, count, d), () => inc(count)),
                                        if_(eq(d, n(0n)), count, let_('sticky', put(rep, buf, n(800n), n(1n)), () => n(801n))))), size =>
                                        next('scan', [['i', inc(i)], ['count', size], ['seen', true_], ['dot', dot],
                                            ['before', if_(dot, before, inc(before))], ['zeros', if_(leading, inc(zeros), zeros)]])))),
                            if_(if_(dot, false_, eq(c, n(0x2en))),
                                next('scan', [['i', inc(i)], ['count', count], ['seen', seen], ['dot', true_], ['before', before], ['zeros', zeros]]),
                                if_(seen,
                                    if_(eq(i, hi), num('decimal_end', buf, count, sub(before, zeros), n(0n), false_),
                                        if_(eq(or(c, n(0x20n)), n(0x65n)),
                                            let_('j', inc(i), j =>
                                                let_('ch', if_(lt(j, hi), call('String', 'unit', [s, j]), n(0n)), ch =>
                                                    let_('minus', eq(ch, n(0x2dn)), minus =>
                                                        num('decimal_end', buf, count, sub(before, zeros),
                                                            num('exponent', s, if_(if_(minus, true_, eq(ch, n(0x2bn))), inc(j), j), hi), minus)))),
                                            bits(NAN_BITS))), bits(NAN_BITS)))))))))],

    // For radix 2, 8 and 16, collect the leading 53 bits, a guard bit
    // and whether any later bit is set. The guard resolves ties to even.
    ['num_radix', fn([['s', string], ['lo', u(31)], ['hi', u(31)], ['base', int(2n, 16n)]], f64, (s, lo, hi, base) =>
        if_(eq(lo, hi), bits(NAN_BITS),
            loop('radix', [['i', u(31), lo], ['m', u(54), n(0n)], ['extra', u(31), n(0n)], ['tail', bool, false_],
                ['digit', u(4), n(0n)], ['mask', u(4), n(0n)]], (i, m, extra, tail, digit, mask) =>
                if_(ne(mask, n(0n)),
                    let_('bit', ne(and(digit, mask), n(0n)), bit =>
                        if_(lt(m, n(0x20_0000_0000_0000n)),
                            next('radix', [['i', i], ['m', add(shl(m, n(1n)), flag(bit))], ['extra', extra], ['tail', tail],
                                ['digit', digit], ['mask', shr(mask, n(1n))]]),
                            next('radix', [['i', i], ['m', m], ['extra', if_(lt(extra, n(1024n)), inc(extra), extra)],
                                ['tail', if_(bit, true_, tail)], ['digit', digit], ['mask', shr(mask, n(1n))]]))),
                    if_(lt(i, hi),
                        let_('c', call('String', 'unit', [s, i]), c =>
                            let_('lower', or(c, n(0x20n)), lower =>
                                let_('d', if_(isDigit(c), and(c, n(0xfn)), if_(if_(le(n(0x61n), lower), le(lower, n(0x66n)), false_),
                                    add(and(lower, n(0xfn)), n(9n)), n(16n))), d =>
                                    if_(lt(d, base), next('radix', [['i', inc(i)], ['m', m], ['extra', extra], ['tail', tail],
                                        ['digit', and(d, n(0xfn))], ['mask', shr(base, n(1n))]]), bits(NAN_BITS))))),
                        if_(lt(m, n(0x20_0000_0000_0000n)), float(m),
                            if_(lt(n(970n), extra), bits(INF_BITS),
                                let_('top', shr(m, n(1n)), top =>
                                    let_('up', if_(odd(m), if_(tail, true_, odd(top)), false_), up =>
                                        from_bits(add(shl(add(extra, n(1075n)), n(52n)), add(top, flag(up)))))))))))))],

    // A sign is legal only on decimal input. Prefixes must start at lo.
    ['num_general', fn([['s', string], ['lo', u(31)], ['hi', u(31)], ['signed', bool], ['minus', bool]], f64, (s, lo, hi, signed, minus) =>
        let_('prefix', if_(signed, n(0n), if_(lt(inc(lo), hi),
            if_(eq(call('String', 'unit', [s, lo]), n(0x30n)), or(call('String', 'unit', [s, inc(lo)]), n(0x20n)), n(0n)), n(0n))), prefix =>
            let_('base', if_(eq(prefix, n(0x78n)), n(16n), if_(eq(prefix, n(0x62n)), n(2n), if_(eq(prefix, n(0x6fn)), n(8n), n(0n)))), base =>
                if_(lt(n(1n), base), num('radix', s, inc(inc(lo)), hi, base),
                    let_('v', num('decimal', s, lo, hi), v => if_(minus, neg(v), v))))))],

    // Decimal digits of `[lo, hi)` into a safe-integer magnitude, or the general parser.
    ['num_digits_f64', fn([['s', string], ['lo', u(31)], ['hi', u(31)], ['neg_', int(0n, 1n)], ['signed', bool]], f64, (s, lo, hi, neg_, signed) =>
        if_(lt(add(lo, n(15n)), hi), num('general', s, lo, hi, signed, odd(neg_)),
            let_('ok', loop('nd', [['di', u(31), lo]], i => if_(lt(i, hi),
                let_('dc', call('String', 'unit', [s, i]), c => if_(if_(le(n(0x30n), c), le(c, n(0x39n)), false_),
                    next('nd', [['di', at(add(i, n(1n)))]]), false_)),
                true_)), digits =>
                if_(digits,
                    let_('pv', loop('np', [['pi', u(31), lo], ['pv', int(0n, 999_999_999_999_999n), n(0n)]], (i, v) => if_(lt(i, hi),
                        if_(lt(v, n(100_000_000_000_000n)),
                            let_('pc', call('String', 'unit', [s, i]), c => if_(le(n(0x30n), c), if_(le(c, n(0x39n)),
                                next('np', [['pi', at(add(i, n(1n)))], ['pv', add(mul(v, n(10n)), sub(c, n(0x30n)))]]),
                                misuse('not a value')), misuse('not a value'))),
                            misuse('not a value')),
                        v)), v => let_('pf', float(v), m => if_(eq(neg_, n(1n)),
                            if_(eq(v, n(0n)), neg(lit(f64, 0)), neg(m)),
                            m))),
                    num('general', s, lo, hi, signed, odd(neg_))))))],

    // Trim once and retain the integer fast path.
    ['stringToNumber', fn([['s', string]], f64, s =>
        let_('sl', call('String', 'length', [s]), len =>
            let_('s0', call('self', 'num_trim_lo', [s, len]), lo =>
                let_('s1', call('self', 'num_trim_hi', [s, lo, len]), hi =>
                    if_(eq(lo, hi), lit(f64, 0),
                        let_('sc0', call('String', 'unit', [s, lo]), c0 =>
                            let_('sneg', eq(c0, n(0x2Dn)), minus =>
                                let_('spos', eq(c0, n(0x2Bn)), plus =>
                                    let_('sst', if_(if_(minus, true_, plus), at(add(lo, n(1n))), lo), st =>
                                        if_(eq(st, hi), bits(NAN_BITS),
                                            if_(call('self', 'num_is_infinity', [s, st, hi]),
                                                if_(minus, neg(bits(INF_BITS)), bits(INF_BITS)),
                                                call('self', 'num_digits_f64', [s, st, hi, if_(minus, n(1n), n(0n)), ne(st, lo)]))))))))))))],
    // `===` of two strings: the same units, as Any's `same_units` says.
    ['stringEqual', fn([['a', string], ['b', string]], bool, (a, b) => call('self', 'same_units', [a, b]))],
    // `<` of two strings: the first unit that differs decides; with none, the shorter string is first. Any's `units_before`.
    ['stringBefore', fn([['a', string], ['b', string]], bool, (a, b) => call('self', 'units_before', [a, b]))],
]
