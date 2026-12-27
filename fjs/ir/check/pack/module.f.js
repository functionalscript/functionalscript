/**
 * The address-free packs that the checker takes in a `seal` of a counted
 * type: a String short box of branded leaves and a short BigInt with a
 * normalized sign ([addressless.md](../../../../doc/sasha-gil/ir/addressless.md)).
 * This is the rule that knows the runtime's layouts by name, which
 * [declared shapes](../../../../doc/sasha-gil/ir/declared-shapes.md)
 * replaces: it stands apart from the checker so that the checker's own
 * file names no runtime, and so that step 3 takes one module away.
 *
 * @module
 *
 * @import { BrandName, Typed } from '../../types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { asInt, equal } from '../../module.f.js'
import { SHORT_BIGINT, SHORT_MOST } from '../../runtime/box/module.f.js'
import { fields as stringFields } from '../../runtime/string/ir.f.js'
import { patterns as stringPatterns } from '../../runtime/string/short.f.js'

/**
 * Closed brand each short-string tag's field leaves must carry
 * ([addressless.md](../../../../doc/sasha-gil/ir/addressless.md) A2).
 * Tags and shifts come from the runtime (`stringPatterns` / `stringFields`).
 *
 * @type {(tag: string) => BrandName | null}
 */
const stringLeafBrand = tag => tag === 'empty' ? null
    : tag === 's8x6' ? 'Id6'
    : tag === 's1x16' || tag === 's2x16' || tag === 's3x16' ? 'CodeUnit'
    : 'Unit7'

/**
 * Short-string pack layouts: runtime tag value, field shifts, and leaf brand.
 *
 * @type {readonly (readonly [tag: bigint, shifts: readonly bigint[], leaf: BrandName | null])[]}
 */
const stringPacks = stringFields.map(([tag, shifts]) => {
    const pattern = assertNotNullish(stringPatterns.find(([name]) => name === tag))
    return /** @type {const} */ ([pattern[2], shifts, stringLeafBrand(tag)])
})

/**
 * Short-bigint magnitude fields: bit shift in the box, chunk start in the
 * magnitude, and width. Sign is a separate leaf at shift 63.
 *
 * @type {readonly (readonly [shift: bigint, from: bigint, width: bigint])[]}
 */
const shortBigintMagnitude = /** @type {const} */ ([
    [1n, 0n, 16n],
    [17n, 16n, 16n],
    [33n, 32n, 16n],
    [49n, 48n, 3n],
])

/** Short-bigint sign field shift. */
const shortBigintSignShift = /** @type {const} */ (63n)

/** A bigint literal in a typed term, or `null`. @type {(x: Typed) => bigint | null} */
const litBits = ([, t]) => t[0] === 'lit' && typeof t[2] === 'bigint' ? t[2] : null

/** Nested `or` operands flattened left-to-right. @type {(x: Typed) => readonly Typed[]} */
const orParts = x => {
    const [, t] = x
    return t[0] === 'op' && t[1] === 'or' && t[2].length === 2
        ? [...orParts(t[2][0]), ...orParts(t[2][1])]
        : [x]
}

/**
 * `shl(leaf, lit(place))` parts, or `null` where the term is not that shape.
 * The bit place is named `place` (not `shift`) so the property is not a
 * prototype name the compiler refuses.
 *
 * @type {(x: Typed) => { readonly leaf: Typed, readonly place: bigint } | null}
 */
const shlField = x => {
    const [, t] = x
    if (t[0] !== 'op' || t[1] !== 'shl' || t[2].length !== 2) { return null }
    const place = litBits(t[2][1])
    return place === null ? null : { leaf: t[2][0], place }
}

/** Whether a typed leaf is the closed brand `name`. @type {(x: Typed, name: BrandName) => boolean} */
const isBrand = ([type], name) => type[0] === 'brand' && type[1] === name

/**
 * Whether a typed leaf fits an unsigned field of `width` bits (used with
 * `magnitudeChunk` for short-BigInt pack leaves).
 *
 * @type {(x: Typed, width: bigint) => boolean}
 */
const fitsWidth = (x, width) => {
    const i = asInt(x[0])
    return i !== null && 0n <= i[1] && i[2] <= (1n << width) - 1n
}

/**
 * The magnitude operand of a zero-normalizing sign leaf
 * `if_(eq(m, 0), 0, s)` as a bool `match`, or `null` where the shape
 * does not match. One side of `eq` must be the literal 0; the other is
 * `m` (when both are 0, either side is fine).
 *
 * @type {(x: Typed) => Typed | null}
 */
const normalizedSignMagnitude = ([, t]) => {
    if (t[0] !== 'match' || t[2].length !== 2) { return null }
    const [, cond, arms] = t
    const [, ct] = cond
    if (ct[0] !== 'op' || ct[1] !== 'eq' || ct[2].length !== 2) { return null }
    const [a, b] = ct[2]
    const a0 = litBits(a) === 0n
    const b0 = litBits(b) === 0n
    if (!a0 && !b0) { return null }
    const zeroArm = arms.find(([vs]) => vs.length === 1 && vs[0] === 'true')
    return zeroArm !== undefined && litBits(zeroArm[2]) === 0n ? (a0 ? b : a) : null
}

/**
 * Whether a magnitude leaf is `chunk(m, from, width)` —
 * `and(shr(m, from), (1<<width)-1)` — or the literal value of that chunk
 * when `m` is a literal. Ties the sign's `eq(m, 0)` to the packed chunks
 * so a forged condition cannot emit negative zero.
 *
 * @type {(leaf: Typed, m: Typed, from: bigint, width: bigint) => boolean}
 */
const magnitudeChunk = (leaf, m, from, width) => {
    const mask = (1n << width) - 1n
    const mv = litBits(m)
    const lv = litBits(leaf)
    if (mv !== null && lv !== null) { return lv === ((mv >> from) & mask) }
    const [, t] = leaf
    if (t[0] !== 'op' || t[1] !== 'and' || t[2].length !== 2) { return false }
    const [shr, maskLeaf] = t[2]
    const [, st] = shr
    if (st[0] !== 'op' || st[1] !== 'shr' || st[2].length !== 2) { return false }
    return equal(st[2][0][1], m[1]) && litBits(st[2][1]) === from && litBits(maskLeaf) === mask
}

/**
 * Whether typed bits are an address-free String short-box pack (or a
 * Sergey tag/empty literal alone) for sealing a counted string.
 *
 * @type {(x: Typed) => boolean}
 */
export const stringPack = x => {
    const alone = litBits(x)
    if (alone !== null) { return stringPacks.some(([tag]) => tag === alone) }
    const parts = orParts(x)
    const tags = parts.flatMap(p => {
        const v = litBits(p)
        return v === null ? [] : [v]
    })
    const fields = parts.flatMap(p => {
        const f = shlField(p)
        return f === null ? [] : [f]
    })
    if (tags.length !== 1 || tags.length + fields.length !== parts.length) { return false }
    const pack = stringPacks.find(([tag]) => tag === tags[0])
    if (pack === undefined) { return false }
    const [, shifts, leaf] = pack
    if (leaf === null || fields.length !== shifts.length) { return false }
    // Match each field to a distinct place index (bitmask; no `new`/`Set`).
    /** @type {(i: number, used: number) => boolean} */
    const matchAt = (i, used) => {
        if (i >= fields.length) { return true }
        const field = fields[Number(i)]
        const k = shifts.findIndex((s, j) => s === field.place && (used & (1 << j)) === 0)
        return k >= 0 && isBrand(field.leaf, leaf) && matchAt(i + 1, used | (1 << k))
    }
    return matchAt(0, 0)
}

/**
 * Whether typed bits are an address-free short-BigInt pack for sealing a
 * counted bigint: the tag alone, or the tag with four magnitude chunks and
 * a zero-normalized sign leaf.
 *
 * @type {(x: Typed) => boolean}
 */
export const shortBigintPack = x => {
    const alone = litBits(x)
    if (alone === SHORT_BIGINT) { return true }
    const parts = orParts(x)
    const tags = parts.flatMap(p => {
        const v = litBits(p)
        return v === null ? [] : [v]
    })
    const fields = parts.flatMap(p => {
        const f = shlField(p)
        return f === null ? [] : [f]
    })
    const fieldCount = shortBigintMagnitude.length + 1
    if (tags.length !== 1 || tags[0] !== SHORT_BIGINT || fields.length !== fieldCount) {
        return false
    }
    if (tags.length + fields.length !== parts.length) { return false }
    const sign = fields.find(f => f.place === shortBigintSignShift)
    if (sign === undefined) { return false }
    const m = normalizedSignMagnitude(sign.leaf)
    // `m` itself must fit `SHORT_MOST`: a wider value can make every
    // 51-bit chunk zero while `eq(m, 0)` is false, sealing negative zero.
    if (m === null) { return false }
    const range = asInt(m[0])
    if (range === null || range[1] < 0n || range[2] > SHORT_MOST) { return false }
    return shortBigintMagnitude.every(([place, from, width]) => {
        const field = fields.find(f => f.place === place)
        return field !== undefined
            && fitsWidth(field.leaf, width)
            && magnitudeChunk(field.leaf, m, from, width)
    })
}
