/**
 * Proofs of the address-free packs, on typed terms written by hand. How the
 * checker's `seal` asks for them is in
 * [addressless.proof.f.js](../addressless.proof.f.js).
 *
 * @import { BrandName, OpName, Type, Typed } from '../../types.ts'
 */

import { assert } from '../../../asserts/module.f.js'
import { bool, f64, int, u } from '../../module.f.js'
import { SHORT_BIGINT, SHORT_MOST } from '../../runtime/box/module.f.js'
import { shortBigintPack, stringPack } from './module.f.js'

/** The literal `v`, whose type holds it alone. @type {(v: bigint) => Typed} */
const lit = v => [int(v, v), ['lit', int(v, v), v]]

/** The local `name` of a type. @type {(type: Type, name: string) => Typed} */
const local = (type, name) => [type, ['get', name]]

/** @type {(name: OpName, args: readonly Typed[], type?: Type) => Typed} */
const op = (name, args, type = u(64)) => [type, ['op', name, args]]

/** @type {(leaf: Typed, place: bigint) => Typed} */
const shl = (leaf, place) => op('shl', [leaf, lit(place)])

/** @type {(a: Typed, b: Typed) => Typed} */
const or = (a, b) => op('or', [a, b])

/** @type {(name: BrandName) => Typed} */
const branded = name => local(['brand', name], 'x')

/** `if_(a op b, t, e)`. @type {(name: OpName, a: Typed, b: Typed, t: Typed, e: Typed) => Typed} */
const choice = (name, a, b, t, e) => [int(0n, 1n), ['match', op(name, [a, b], bool), [
    [['false'], null, e, ['false']],
    [['true'], null, t, ['true']],
]]]

const zero = lit(0n)

const one = lit(1n)

/** No part of a pack: an operator that is neither `or` nor `shl`. */
const junk = op('add', [one, one])

const empty = lit(0x7FF0_0000_0000_0008n)

const s1 = lit(0x7FF0_0000_0000_0018n)

const s2 = lit(0x7FF0_0000_0000_0028n)

const unit = branded('CodeUnit')

const tag = lit(SHORT_BIGINT)

const m = local(int(0n, SHORT_MOST), 'm')

const s = local(int(0n, 1n), 's')

/** The sign of the magnitude `x`, 0 where it is 0. @type {(x: Typed) => Typed} */
const signOf = x => choice('eq', x, zero, zero, s)

/** `and(shr(x, from), mask)`. @type {(x: Typed, from: bigint, mask: bigint) => Typed} */
const chunk = (x, from, mask) => op('and', [op('shr', [x, lit(from)]), lit(mask)], int(0n, mask))

/** A short bigint of its lowest chunk, the other three, and its sign. @type {(low: Typed, rest: readonly [Typed, Typed, Typed], sign: Typed) => Typed} */
const pack = (low, [b, c, d], sign) =>
    or(or(or(or(or(tag, shl(low, 1n)), shl(b, 17n)), shl(c, 33n)), shl(d, 49n)), shl(sign, 63n))

/** The chunks of `m` past the lowest. */
const rest = /** @type {const} */ ([chunk(m, 16n, 0xFFFFn), chunk(m, 32n, 0xFFFFn), chunk(m, 48n, 7n)])

const low = chunk(m, 0n, 0xFFFFn)

const zeros = /** @type {const} */ ([zero, zero, zero])

/** A pack of the magnitude `m` whose lowest chunk is `x`. @type {(x: Typed) => Typed} */
const withLow = x => pack(x, rest, signOf(m))

/** Each of `xs` is refused. @type {(f: (x: Typed) => boolean, xs: readonly Typed[]) => void} */
const refuses = (f, xs) => {
    for (const x of xs) { assert(!f(x), x) }
}

export const proof = {
    stringPack: {
        tagAlone: () => {
            assert(stringPack(empty))
            assert(stringPack(s1))
            refuses(stringPack, [lit(0x1234n), tag])
        },
        fields: () => {
            assert(stringPack(or(s1, shl(unit, 8n))))
            // the parts in any order
            assert(stringPack(or(shl(unit, 8n), s1)))
            assert(stringPack(or(or(s2, shl(unit, 8n)), shl(unit, 24n))))
            assert(stringPack(or(shl(unit, 24n), or(shl(unit, 8n), s2))))
        },
        refused: () => refuses(stringPack, [
            // a leaf of no brand, and of another one
            or(s1, shl(local(u(16), 'c'), 8n)),
            or(s1, shl(branded('Unit7'), 8n)),
            // no tag, two tags, a tag of no string, and the empty string's tag, which takes no field
            shl(unit, 8n),
            or(s1, s2),
            or(lit(0x1234n), shl(unit, 8n)),
            or(empty, shl(unit, 8n)),
            // a part that is no field, a shift that is no literal, and an operand too many or too few
            or(s1, junk),
            or(s1, op('shl', [unit, local(int(8n, 8n), 'k')])),
            or(s1, op('shl', [unit])),
            op('or', [s1]),
            // a field missing, at another place, and twice at one place
            or(s2, shl(unit, 8n)),
            or(s1, shl(unit, 24n)),
            or(or(s2, shl(unit, 8n)), shl(unit, 8n)),
        ]),
    },
    shortBigintPack: {
        tagAlone: () => {
            assert(shortBigintPack(tag))
            refuses(shortBigintPack, [empty, junk])
        },
        literals: () => {
            assert(shortBigintPack(pack(one, zeros, signOf(one))))
            assert(shortBigintPack(pack(zero, zeros, signOf(zero))))
            // the zero on the left of `eq`
            assert(shortBigintPack(pack(one, zeros, choice('eq', zero, one, zero, s))))
        },
        chunks: () => assert(shortBigintPack(withLow(low))),
        // a sign that may be 1 where the magnitude is 0
        sign: () => refuses(shortBigintPack, [
            pack(zero, zeros, one),
            pack(low, rest, s),
            pack(low, rest, signOf(local(int(0n, SHORT_MOST), 'other'))),
            pack(zero, zeros, signOf(one)),
            pack(low, rest, choice('eq', m, one, zero, s)),
            pack(low, rest, choice('lt', m, zero, zero, s)),
            pack(low, rest, choice('eq', m, zero, one, s)),
            // a condition that is no operator, an arm of both variants, and one arm more
            pack(low, rest, [int(0n, 1n), ['match', local(bool, 'c'), [[['true'], null, zero, ['true']], [['false'], null, s, ['false']]]]]),
            pack(low, rest, [int(0n, 1n), ['match', op('eq', [m, zero], bool), [[['true', 'false'], null, zero, null], [['false'], null, s, ['false']]]]]),
            pack(low, rest, [int(0n, 1n), ['match', op('eq', [m, zero], bool), [[['true'], null, zero, null]]]]),
        ]),
        // a magnitude whose bits past the chunks are lost, that may be negative, or that is no integer
        magnitude: () => refuses(shortBigintPack, [
            pack(zero, zeros, signOf(lit(1n << 51n))),
            ...[int(0n, SHORT_MOST + 1n), int(-1n, 1n), f64].map(type => {
                const x = local(type, 'm')
                return pack(chunk(x, 0n, 0xFFFFn), [chunk(x, 16n, 0xFFFFn), chunk(x, 32n, 0xFFFFn), chunk(x, 48n, 7n)], signOf(x))
            }),
        ]),
        lowest: () => refuses(shortBigintPack, [
            // no chunk of `m`: a local, a literal of another value or type, and a chunk of another place or mask
            withLow(local(u(16), 'c')),
            withLow(one),
            withLow(lit(-1n)),
            withLow(lit(1n << 16n)),
            withLow(local(f64, 'c')),
            withLow(op('and', [m, lit(0xFFFFn)], u(16))),
            withLow(op('and', [m], u(16))),
            withLow(op('and', [op('shr', [m]), lit(0xFFFFn)], u(16))),
            withLow(chunk(m, 1n, 0xFFFFn)),
            withLow(chunk(m, 0n, 0xFFn)),
        ]),
        parts: () => {
            const [b, c, d] = rest
            const sign = shl(signOf(m), 63n)
            const three = or(or(or(tag, shl(low, 1n)), shl(b, 17n)), shl(c, 33n))
            refuses(shortBigintPack, [
                // a field missing, one more part, another tag, and no tag
                or(three, sign),
                or(pack(low, rest, signOf(m)), junk),
                or(or(or(or(or(empty, shl(low, 1n)), shl(b, 17n)), shl(c, 33n)), shl(d, 49n)), sign),
                or(or(or(or(shl(low, 1n), shl(b, 17n)), shl(c, 33n)), shl(d, 49n)), sign),
                // a field at a place of no chunk, and no sign
                or(or(three, shl(d, 50n)), sign),
                or(or(three, shl(d, 49n)), shl(zero, 50n)),
            ])
        },
    },
}
