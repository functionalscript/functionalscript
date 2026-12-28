/**
 * The known bits of a typed term's value, and the patterns of a sealed
 * type's words that they prove
 * ([declared-shapes.md](../../../../doc/sasha-gil/ir/declared-shapes.md#known-bits)).
 *
 * The IR's integers are exact and its operators do not wrap: a bit
 * operator takes unsigned integers, a shift's count is below 64, and a
 * `shl` whose result needs more than one word is refused
 * ([operators](../operators/module.f.js)). So what is known here is known
 * of the value, whatever word a target keeps it in. A term that this
 * module does not read is known by its type's range alone, and by nothing
 * where that range may be negative.
 *
 * Nothing here names a runtime, a variant or a layout.
 *
 * @module
 *
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 * @import { SealedDef, Type, Typed } from '../../types.ts'
 * @import { Free, Known, Of, Pattern, Shapes } from './types.ts'
 */

import { at, empty, setReplace } from '../../../types/ordered_map/module.f.js'
import { asInt, equal, never } from '../../module.f.js'
import { ones } from '../operators/module.f.js'
import { contains, fromValues } from '../../../types/string_set/module.f.js'

/** All 64 bits. @type {bigint} */
const all = 0xFFFF_FFFF_FFFF_FFFFn

/** Nothing known. @type {Known} */
export const unknown = [0n, 0n]

/**
 * What is known of an integer from `lo` to `hi`: the bits above the highest
 * in which the two ends differ, which every value between them shares. An
 * integer that may be negative, or that needs more than 64 bits, is not
 * known at all.
 *
 * @type {(lo: bigint, hi: bigint) => Known}
 */
export const ofRange = (lo, hi) => {
    if (lo < 0n || hi > all) { return unknown }
    const shared = all ^ ones(lo ^ hi)
    return [shared & (all ^ lo), shared & lo]
}

/** What a type tells of its values: an integer's range, a brand's width, and nothing of any other type. @type {(t: Type) => Known} */
const ofType = t => {
    const i = asInt(t)
    return i === null ? unknown : ofRange(i[1], i[2])
}

/** Two facts of one value: what either knows. @type {(a: Known, b: Known) => Known} */
const both = ([az, ao], [bz, bo]) => [az | bz, ao | bo]

/** One fact of either of two values: what both know alike. @type {(a: Known, b: Known) => Known} */
const either = ([az, ao], [bz, bo]) => [az & bz, ao & bo]

/**
 * The locals that a `let` or an arm binds, by name. The map is persistent:
 * a binding replaces an outer one of its name only for the term it is
 * bound around, and a read costs the logarithm of the names in scope.
 *
 * @typedef {OrderedMap<Known>} Locals
 */

/** What is known of a local: of the nearest of its name, and nothing of one bound outside the term. @type {(locals: Locals, name: string) => Known} */
const local = (locals, name) => at(name)(locals) ?? unknown

/** The locals with `name` bound to what `k` knows. @type {(locals: Locals, name: string, k: Known) => Locals} */
const bind = (locals, name, k) => setReplace(name)(k)(locals)

/** A shift's count where it is a literal below 64, or `null`. @type {(x: Typed) => bigint | null} */
const countOf = ([, t]) => t[0] === 'lit' && typeof t[2] === 'bigint' && 0n <= t[2] && t[2] < 64n ? t[2] : null

/**
 * What is known of a typed term's value, with `locals` bound around it.
 * A literal is known whole, `or` and `and` bit by bit, a shift by a
 * literal count by its places, a `let` and a local by the bound term, and
 * a `match` by what every arm that gives a value knows alike. Each is
 * joined with what the term's type tells. A `block` or a `loop` is known
 * by its type alone, since a `br` may give its value.
 *
 * @type {(locals: Locals, x: Typed) => Known}
 */
const ofTerm = (locals, [type, t]) => {
    /** @type {(k: Known) => Known} */
    const typed = k => both(k, ofType(type))
    switch (t[0]) {
        case 'lit': { return typeof t[2] === 'bigint' && 0n <= t[2] && t[2] <= all ? [all ^ t[2], t[2]] : unknown }
        case 'get': { return typed(local(locals, t[1])) }
        case 'let': { return typed(ofTerm(bind(locals, t[1], ofTerm(locals, t[2])), t[3])) }
        case 'match': {
            /** @type {readonly Known[]} */
            const arms = t[2].flatMap(([, binder, body]) => equal(body[0], never) ? []
                : [ofTerm(binder === null ? locals : bind(locals, binder, unknown), body)])
            const [first, ...rest] = arms
            return typed(first === undefined ? unknown : rest.reduce(either, first))
        }
        case 'op': {
            const [, name, xs] = t
            const [x, y] = xs
            if (x === undefined || y === undefined || xs.length !== 2) { return typed(unknown) }
            // An operand is read only under an operator that this module knows, and a shift's only with a literal count.
            switch (name) {
                case 'or': {
                    const [az, ao] = ofTerm(locals, x)
                    const [bz, bo] = ofTerm(locals, y)
                    return typed([az & bz, ao | bo])
                }
                case 'and': {
                    const [az, ao] = ofTerm(locals, x)
                    const [bz, bo] = ofTerm(locals, y)
                    return typed([az | bz, ao & bo])
                }
                case 'shl': {
                    const k = countOf(y)
                    if (k === null) { return typed(unknown) }
                    const [az, ao] = ofTerm(locals, x)
                    return typed([((az << k) | ((1n << k) - 1n)) & all, (ao << k) & all])
                }
                case 'shr': {
                    const k = countOf(y)
                    if (k === null) { return typed(unknown) }
                    const [az, ao] = ofTerm(locals, x)
                    return typed([(az >> k) | (all ^ (all >> k)), ao >> k])
                }
                default: { return typed(unknown) }
            }
        }
        default: { return typed(unknown) }
    }
}

/** What is known of a typed term's value. @type {(x: Typed) => Known} */
export const known = x => ofTerm(empty, x)

/** Whether every word that `k` allows is in the pattern: each bit of its mask is known, and as its value has it. @type {(k: Known, p: Pattern) => boolean} */
export const matches = ([zero, one], [mask, value]) => ((zero | one) & mask) === mask && (one & mask) === value

/** Whether no word is in both patterns: a bit that both masks read, which their values have differently. @type {(a: Pattern, b: Pattern) => boolean} */
export const excludes = ([am, av], [bm, bv]) => (am & bm & (av ^ bv)) !== 0n

/** Whether every word of the pattern `a` is in `b`: `a` reads each bit that `b` reads, and has it as `b` does. @type {(a: Pattern, b: Pattern) => boolean} */
export const inside = ([am, av], [bm, bv]) => (bm & ~am) === 0n && (av & bm) === bv

/** A pattern as a message shows it. @type {(p: Pattern) => string} */
const shown = ([mask, value]) => `0x${mask.toString(16)}/0x${value.toString(16)}`

/** Whether each of the names is one of the others, and each of the others one of the names. @type {(a: readonly string[], b: readonly string[]) => boolean} */
const sameNames = (a, b) => {
    const [inA, inB] = [fromValues(a), fromValues(b)]
    return a.every(x => contains(x)(inB)) && b.every(x => contains(x)(inA))
}

/**
 * Whether two declarations of shapes say one thing: the same owners, the
 * same owners that a seal may make, where a declaration that names none
 * says every owner, and the same words with no address of the same
 * variants. The order of the patterns says nothing, and neither does a
 * pattern that is written twice.
 *
 * @type {(a: Shapes, b: Shapes) => boolean}
 */
export const sameShapes = (a, b) => sameNames(a.owners.map(shown), b.owners.map(shown))
    && sameNames((a.made ?? a.owners).map(shown), (b.made ?? b.owners).map(shown))
    && sameNames(a.free.map(([variant, mask, value]) => `${variant} ${shown([mask, value])}`), b.free.map(([variant, mask, value]) => `${variant} ${shown([mask, value])}`))

/** Why a pattern is none of the words of `bits`, or `null`: its mask fits them, and its value sets no bit outside its mask. @type {(bits: number) => (p: Pattern) => string | null} */
const unfitting = bits => {
    const end = 1n << BigInt(bits)
    return p => {
        const [mask, value] = p
        return mask < 0n || mask >= end ? `the mask of ${shown(p)} does not fit ${bits} bits`
            : (value & mask) !== value ? `the value of ${shown(p)} sets a bit outside its mask`
            : null
    }
}

/** Why a pattern is none of the words of 64 bits, or `null`. */
const unfitting64 = unfitting(64)

/**
 * Why a declaration of shapes is not well formed, or `null`: each mask and
 * value fits the carrier, a value sets no bit outside its mask, each
 * variant is one of the type's, a type that `owns` declares an owner,
 * each pattern of `made` is inside one of `owners`, so that a seal makes
 * no owner that the type does not count,
 * each pattern of `free` excludes each of `owners`, so that a word of
 * `free` is never an owner, and each pattern of `free` excludes each of
 * another variant, so that a word of `free` is of one variant. Two
 * patterns of one variant may share words. The patterns are compared in
 * pairs, which a declaration's few patterns allow: a declaration is of a
 * type, and no program makes it longer.
 *
 * @type {(shapes: Shapes, of: Of) => string | null}
 */
export const malformed = ({ owners, made = [], free }, { variants, bits, owns }) => {
    const bad = unfitting(bits)
    /** @type {(f: Free) => string | null} */
    const badFree = ([variant, mask, value]) => {
        /** @type {Pattern} */
        const p = [mask, value]
        const o = owners.find(owner => !excludes(p, owner))
        const other = free.find(([v, m, x]) => v !== variant && !excludes(p, [m, x]))
        return !variants.includes(variant) ? `${variant} is no variant of the type`
            : o !== undefined ? `${variant}'s ${shown(p)} does not exclude the owner ${shown(o)}`
            : other !== undefined ? `${variant}'s ${shown(p)} does not exclude ${other[0]}'s ${shown([other[1], other[2]])}`
            : bad(p)
    }
    /** @type {readonly (string | null)[]} */
    const found = [
        owns && owners.length === 0 ? 'a counted type with a variant that is not copy declares an owner' : null,
        ...owners.map(bad),
        ...made.map(p => bad(p) ?? (owners.some(o => inside(p, o)) ? null : `the made owner ${shown(p)} is inside no owner's pattern`)),
        ...free.map(badFree),
    ]
    const first = found.find(x => x !== null)
    return first === undefined ? null : first
}

/**
 * Whether a typed term's value is provably a word of `free` of one of the
 * variants `held`, and so no owner under a well-formed declaration.
 *
 * @type {(shapes: Shapes, held: readonly string[], x: Typed) => boolean}
 */
export const isFree = ({ free }, held, x) => {
    const k = known(x)
    return free.some(([variant, mask, value]) => held.includes(variant) && matches(k, [mask, value]))
}

/**
 * Whether the word of a new owner is provably one of `made`, or of
 * `owners` where the type names no `made`: the
 * literal `tag` ORed with an 8-aligned address of `width` bits, whose
 * bits from 3 to `width - 1` the call gives and nothing here knows. A
 * width that is no 4 to 64, and a tag with a bit in the address's place,
 * are no owner's word here. This is one more condition of a new-owner
 * seal and stands for none of the checker's own: that the address comes
 * straight from a call that counts `new`, at its width, and that the
 * tag leaves it whole, the checker still proves before it asks.
 *
 * @type {(shapes: Shapes, tag: bigint, width: bigint) => boolean}
 */
export const isOwner = ({ owners, made = owners }, tag, width) => {
    if (width < 4n || width > 64n) { return false }
    const address = (1n << width) - 8n
    if ((tag & address) !== 0n) { return false }
    /** @type {Known} */
    const k = [all ^ (tag | address), tag & (all ^ address)]
    return made.some(p => matches(k, p))
}

/**
 * Why the shapes that a sealed type declares are not well formed for it,
 * or `null`, also for a type that declares none: {@link malformed} against
 * the type's own variants, the bits of its carrier, and whether a value of
 * it may be an owner that is counted. That is the checker's own notion of
 * a resource, and no other: a counted type names a `dup` and a `drop`, both
 * (the checker refuses one without the other), and its values own but
 * those of its `copy` variants, so the type owes an owner's pattern where
 * some variant is not `copy`. A type that names neither is linear: its
 * values are owners too, which its module ends with `release`, but no
 * rule of a seal reads its shapes, so a declaration on it is refused
 * rather than left unread.
 *
 * @type {(def: SealedDef) => string | null}
 */
export const undeclared = ({ shapes, variants, carrier, dup, drop, copy = [] }) => shapes === undefined ? null
    : dup === undefined && drop === undefined ? 'the type is linear, and only the seal of a counted type reads shapes'
    : malformed(shapes, { variants, bits: carrier === 'i64' ? 64 : 32, owns: dup !== undefined && drop !== undefined && variants.some(v => !copy.includes(v)) })

/**
 * Why the tests that a sealed type declares are not well formed for it, or
 * `null`, also for a type that declares none: its carrier is an `i64`, each
 * test is of one of its variants, its mask fits the carrier, and its value
 * sets no bit outside its mask, which no word would match.
 *
 * @type {(def: SealedDef) => string | null}
 */
export const untestable = ({ tests = [], variants, carrier }) => tests.length > 0 && carrier !== 'i64' ? 'a test reads a word of 64 bits'
    : tests.map(([variant, mask, value]) => variants.includes(variant) ? unfitting64([mask, value]) : `${variant} is no variant of the type`)
        .find(x => x !== null) ?? null

/**
 * Why a type's shapes do not take the bits of an address-free seal that
 * holds the variants `held`, or `null` where they do or the type declares
 * none ({@link isFree}).
 *
 * @type {(def: SealedDef, held: readonly string[], x: Typed) => string | null}
 */
export const unfree = ({ shapes }, held, x) => shapes === undefined || isFree(shapes, held, x) ? null
    : `its shapes hold no such word of ${held.join(' or ')} without an address`

/**
 * Why a type's shapes do not take a new owner's word, of the literal
 * `tag`, 0 for none, and an address of `width` bits, or `null` where they
 * do or the type declares none ({@link isOwner}). A tag is a literal's
 * value as a term holds it, and one that is no integer tags no owner.
 *
 * @type {(def: SealedDef, tag: unknown, width: bigint) => string | null}
 */
export const unowned = ({ shapes }, tag, width) => shapes === undefined || (typeof tag === 'bigint' && isOwner(shapes, tag, width)) ? null
    : `its shapes hold no owner of the tag ${typeof tag === 'bigint' ? `0x${tag.toString(16)}` : `${tag}`} over ${width} bits of address`
