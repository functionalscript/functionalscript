/**
 * Number rows of `fjs:l1-native` in the IR
 * ([number-rows-in-ir.md](../../todo/number-rows-in-ir.md)): `%`, `>>`, `&`,
 * integer `numberToString`, and later `stringToNumber` / float toString,
 * written over `f64` so `linkAny` redirects each `Native.*` call of the
 * same name. `%` is the musl / fdlibm bit-at-a-time remainder loop. `>>`
 * and `&` go through ECMAScript `ToInt32` / `ToUint32`. Integer
 * `numberToString` writes decimal digits of a safe integer (`|n| ≤ 2^53`);
 * other floats keep NaNVM's row until the float algorithm lands.
 * `stringToNumber` trims ECMA whitespace and reads a safe decimal integer
 * or `Infinity` in the IR; every other spelling crosses to Native.
 *
 * @module
 *
 * @import { Fn, Term } from '../../types.ts'
 */

import { assertOk } from '../../../asserts/module.f.js'
import { string } from '../../l0/module.f.js'
import {
    abs, add, and, bool, call, canon, div, eq, f64, field, float, fn, from_bits, if_, int, le, let_, lit, loop, lt, make, misuse, mul, n, ne, neg, next, or, rem, seal, shl, shr, sub, to_bits, trunc_sat, u, unseal, xor,
    false_, true_,
} from '../../module.f.js'
import { IR_STRING, blockTerm } from '../box/module.f.js'
import { pack } from '../string/short.f.js'

/** The rows this module answers in place of NaNVM's. @type {readonly string[]} */
export const rows = ['numberRemainder', 'numberShiftRight', 'numberAnd', 'numberToString', 'stringToNumber']

/**
 * Rows that need no Heap / Memory / Native: typed and compiled alone.
 * @type {readonly string[]}
 */
export const aloneRows = ['numberRemainder', 'numberShiftRight', 'numberAnd']

/**
 * Function names that need Heap / Memory / Native (or String), so the
 * alone proofs filter them out. Shared by `proof.f.js` and `proof.mjs`.
 * @type {readonly string[]}
 */
export const heapNames = [
    'numberToString', 'stringToNumber',
    'num_dec_digits', 'num_dec_put', 'num_dec_string', 'num_int_string',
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

/** Long-string block type in the IR heap. */
const stringType = /** @type {const} */ (0x40n)

/** Short-string tags for one and two UTF-16 units. */
const ONE_UNIT = assertOk(pack([0]))
const TWO_UNITS = assertOk(pack([0, 0]))

/** The unit of a decimal digit `d`. @type {(d: Term) => Term} */
const digitUnit = d => add(n(0x30n), d)

/** Address of unit `i` of the long string at `q`. @type {(q: Term, i: Term) => Term} */
const unitAt = (q, i) => and(add(q, add(n(4n), shl(i, n(1n)))), n(0xFFFF_FFFFn))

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
const at = x => and(x, n(0x7FFF_FFFFn))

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
const i32Float = w => if_(lt(w, n(BIT31)), float(w), sub(float(w), lit(f64, TWO32)))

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

/**
 * The functions: remainder helpers, then `ToInt32` / bit rows.
 *
 * @type {(block?: (b: Term) => Term) => readonly (readonly [string, Fn])[]}
 */
export const functions = (_block) => [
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

    // `%` of two floats: JavaScript specials, then rem_finite.
    ['numberRemainder', fn([['a', f64], ['b', f64]], f64, (a, b) =>
        if_(ne(a, a), bits(NAN_BITS),
            if_(ne(b, b), bits(NAN_BITS),
                if_(isInf(a), bits(NAN_BITS),
                    if_(eq(b, lit(f64, 0)), bits(NAN_BITS),
                        if_(isInf(b), a,
                            if_(eq(a, lit(f64, 0)), a,
                                call('self', 'rem_finite', [a, b]))))))))],

    // Truncate a finite float toward zero by clearing fractional mantissa bits.
    ['truncFinite', fn([['x', f64]], f64, x =>
        let_('b', to_bits(canon(x)), b => let_('e', and(shr(b, n(52n)), n(0x7FFn)), e =>
            if_(lt(e, n(1023n)), from_bits(and(b, n(SIGN))),
                if_(le(n(1075n), e), x,
                    let_('f', sub(n(1075n), e), f =>
                        let_('fb', if_(lt(f, n(1n)), misuse('not a value'), if_(lt(n(52n), f), misuse('not a value'), f)), fb =>
                            from_bits(and(b, xor(sub(shl(n(1n), fb), n(1n)), n(0xFFFF_FFFF_FFFF_FFFFn)))))))))))],

    // ECMAScript ToUint32: non-finite → 0; else trunc toward zero, rem 2^32, lift negatives.
    ['toUint32', fn([['x', f64]], u(32), x =>
        if_(ne(x, x), n(0n),
            if_(isInf(x), n(0n),
                let_('t', call('self', 'truncFinite', [x]), t =>
                    let_('r', call('self', 'numberRemainder', [t, lit(f64, TWO32)]), r =>
                        trunc_sat(u(32), if_(lt(r, lit(f64, 0)), add(r, lit(f64, TWO32)), r)))))))],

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
    ['numberAnd', fn([['a', f64], ['b', f64]], f64, (a, b) =>
        i32Float(and(call('self', 'toUint32', [a]), call('self', 'toUint32', [b]))))],

    // Prefixed `num_*` so these do not collide with bigint's `dec_*` helpers
    // when both lists land in the same `holdsOf` module.
    // Decimal digit count of a u(32), 1 of 0.
    ['num_dec_digits', fn([['x', u(32)]], int(1n, 10n), x => loop('dd', [['dv', u(32), x], ['dn', int(1n, 10n), n(1n)]], (v, k) =>
        if_(lt(v, n(10n)), k, if_(lt(k, n(10n)), next('dd', [['dv', div(v, n(10n))], ['dn', add(k, n(1n))]]), misuse('not a value')))))],

    // Write `k` lowest decimal digits of `x` before unit `i` of the string at `q`.
    ['num_dec_put', fn([['q', u(32)], ['i', u(32)], ['x', u(32)], ['k', int(0n, 10n)]], u(32), (q, i, x, k) =>
        loop('dp', [['pi', u(32), i], ['px', u(32), x], ['pk', int(0n, 10n), k]], (pi, px, pk) => if_(lt(n(0n), pk),
            if_(lt(n(0n), pi), let_('pj', sub(pi, n(1n)), j =>
                let_('pw', call('Memory', 'store16', [unitAt(q, j), digitUnit(rem(px, n(10n)))]), () =>
                    next('dp', [['pi', j], ['px', div(px, n(10n))], ['pk', sub(pk, n(1n))]]))),
                misuse('not a value')),
            pi)))],

    // A new long string of `len` units (3…17 for a signed safe integer).
    ['num_dec_string', fn([['len', int(3n, 17n)]], string, len =>
        let_('ds', seal(string, or(n(IR_STRING), call('Heap', 'alloc', [n(stringType), add(shl(len, n(1n)), n(4n))]))), r =>
            let_('dl', call('Memory', 'store32', [blockTerm(unseal(r)), len]), () => r)))],

    // Decimal spelling of a safe-integer magnitude and sign bit (0/1).
    ['num_int_string', fn([['s', u(32)], ['m', int(0n, SAFE_MAG)]], string, (s, m) =>
        let_('hh', div(m, n(TEN9)), hi => let_('hl', rem(m, n(TEN9)), lo =>
            let_('hd', if_(eq(hi, n(0n)), call('self', 'num_dec_digits', [lo]), call('self', 'num_dec_digits', [hi])), d =>
                let_('hn', add(add(d, s), if_(eq(hi, n(0n)), n(0n), n(9n))), len =>
                    if_(lt(len, n(3n)),
                        let_('hu1', digitUnit(rem(lo, n(10n))), u1 =>
                            let_('hu0', if_(eq(s, n(1n)), n(0x2Dn), digitUnit(rem(div(lo, n(10n)), n(10n)))), u0 =>
                                if_(eq(len, n(1n)), seal(string, or(n(ONE_UNIT), shl(u1, n(8n)))),
                                    seal(string, or(or(n(TWO_UNITS), shl(u0, n(8n))), shl(u1, n(24n))))))),
                        if_(lt(n(17n), len), misuse('not a value'),
                            let_('hr', call('self', 'num_dec_string', [len]), r => let_('hq', blockTerm(unseal(r)), q =>
                                let_('hi0', call('self', 'num_dec_put', [q, len, lo, if_(eq(hi, n(0n)), d, n(9n))]), i =>
                                    let_('hi1', if_(eq(hi, n(0n)), i, call('self', 'num_dec_put', [q, i, hi, d])), () =>
                                        let_('hneg', if_(eq(s, n(1n)), call('Memory', 'store16', [unitAt(q, n(0n)), n(0x2Dn)]), make([])), () => r))))))))))))],

    // `String(n)` for a safe integer in the IR; other floats keep Native.
    ['numberToString', fn([['n', f64]], string, n_ =>
        if_(ne(n_, n_), call('Native', 'numberToString', [n_]),
            if_(isInf(n_), call('Native', 'numberToString', [n_]),
                if_(ne(n_, call('self', 'truncFinite', [n_])), call('Native', 'numberToString', [n_]),
                    if_(lt(lit(f64, SAFE), abs(n_)), call('Native', 'numberToString', [n_]),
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

    // Decimal digits of `[lo, hi)` into a safe-integer magnitude, or Native's path.
    ['num_digits_f64', fn([['s', string], ['lo', u(31)], ['hi', u(31)], ['neg_', int(0n, 1n)]], f64, (s, lo, hi, neg_) =>
        if_(lt(at(add(lo, n(15n))), hi), let_('nx', call('self', 'nanvm_key', [s]), x => call('Native', 'stringToNumber', [x])),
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
                    let_('nx', call('self', 'nanvm_key', [s]), x => call('Native', 'stringToNumber', [x]))))))],

    // `Number(s)`: trim, empty → 0, `Infinity`, or a ≤15-digit decimal integer in
    // the IR; every other spelling crosses to Native (fractions, hex, …).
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
                                                call('self', 'num_digits_f64', [s, st, hi, if_(minus, n(1n), n(0n))]))))))))))))],
]
