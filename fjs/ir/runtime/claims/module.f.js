/**
 * The claims of the runtime's components, gathered
 * ([declared-shapes.md](../../../../doc/sasha-gil/ir/declared-shapes.md), Claims):
 * whether two of them claim one thing, the shapes that a sealed type
 * declares for them, and the kind of each reference's nibble. A component
 * states its claim once, in a module of its own that imports no other
 * component, and what the others need of it is read from there.
 *
 * @module
 *
 * @import { SealedDef, Shapes } from '../../types.ts'
 * @import { Claim } from './types.ts'
 */

import { DYN_REF, KIND, REF_TAG } from '../box/module.f.js'

/** The bits of a reference whose kind nibble is `nibble`, with no address. @type {(nibble: bigint) => bigint} */
export const boxOf = nibble => DYN_REF | (nibble << 48n)

/**
 * Why the claims may not stand together, or `null` where they may: no two
 * claim one variant, one kind nibble, one kind or one type of block, and
 * none claims a nibble of `host`, the references that the host gives. That
 * their words without an address differ is the shapes' to say, by the
 * checker's rule of a well-formed declaration.
 *
 * @type {(claims: readonly Claim[], host?: readonly bigint[]) => string | null}
 */
export const clash = (claims, host = []) => {
    /** @type {(what: string, of: (c: Claim) => string | null) => string | null} */
    const twice = (what, of) => {
        const told = claims.flatMap(c => { const x = of(c); return x === null ? [] : [/** @type {const} */ ([x, c])] })
        const sorted = told.toSorted(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
        const k = sorted.findIndex(([x], k) => k > 0 && sorted[Number(k - 1)][0] === x)
        if (k < 0) { return null }
        const [x, second] = sorted[Number(k)]
        return `${sorted[Number(k - 1)][1].component} and ${second.component} both claim the ${what} ${x}`
    }
    const hosted = claims.find(({ block }) => block !== null && host.includes(block.nibble))
    if (hosted !== undefined) { return `${hosted.component} claims the nibble ${hosted.block?.nibble}, which is a reference of the host's` }
    return twice('variant', c => c.variant)
        ?? twice('nibble', c => c.block === null ? null : `${c.block.nibble}`)
        ?? twice('kind', c => c.block === null ? null : `${c.block.kind}`)
        ?? twice('block type', c => c.block === null ? null : `0x${c.block.type.toString(16)}`)
}

/**
 * The shapes that a type declares for the claims: an owner that a seal
 * may make for each variant that has blocks, a reference of its nibble,
 * and each claimed word without an address. The words that the type
 * counts are its own to declare, with its `dup` and its `drop`.
 *
 * @type {(claims: readonly Claim[]) => Required<Pick<Shapes, 'made' | 'free'>>}
 */
export const shapesOf = claims => ({
    made: claims.flatMap(({ block }) => block === null ? [] : [/** @type {const} */ ([REF_TAG | KIND, boxOf(block.nibble)])]),
    free: claims.flatMap(({ variant, free }) => free.map(([mask, value]) => /** @type {const} */ ([variant, mask, value]))),
})

/** The kind nibbles of the claims' references, each with the kind that the host reads, in the claims' order. @type {(claims: readonly Claim[]) => readonly (readonly [bigint, bigint])[]} */
export const pairsOf = claims => claims.flatMap(({ block }) => block === null ? [] : [/** @type {const} */ ([block.nibble, block.kind])])

/**
 * Why one claim is no claim of a type of `variants`, or `null`: its
 * variant is one of the type's, and where it has blocks, their nibble is
 * one of the sixteen, their kind is the place of the variant among the
 * type's, which is the kind that the host reads and is 15 at most where
 * a block has it, and their type is a byte with that kind in its high
 * nibble: the Heap takes a type of 8 bits, and a checked Any tests that
 * the high nibble of the type that the debug Heap answers is the kind of
 * the reference's nibble (`checkedBlockOf`). No host reads a block's
 * type. A claim with no word and no block is checked by its variant all
 * the same, since nothing of it reaches the type's shapes.
 *
 * @type {(variants: readonly string[]) => (claim: Claim) => string | null}
 */
export const invalid = variants => ({ component, variant, block }) => {
    const kind = BigInt(variants.indexOf(variant))
    if (kind < 0n) { return `${component} claims the variant ${variant}, which is no variant of the type` }
    if (block === null) { return null }
    return block.nibble < 0n || block.nibble > 15n ? `${component} claims the nibble ${block.nibble}, and a nibble is 0 to 15`
        : block.kind !== kind ? `${component} claims the kind ${block.kind} for ${variant}, whose kind is ${kind}`
        : kind > 15n ? `${component} claims blocks of ${variant}, whose kind ${kind} is past 15, the most that the type of a block holds`
        : block.type >> 4n !== kind ? `${component} claims the block type 0x${block.type.toString(16)}, and a block of the kind ${kind} has a type of 0x${kind.toString(16)}0 to 0x${kind.toString(16)}f`
        : null
}

/** Whether two lists of patterns are the same, pattern by pattern. @type {(a: readonly (readonly (string | bigint)[])[], b: readonly (readonly (string | bigint)[])[]) => boolean} */
const samePatterns = (a, b) => a.length === b.length && a.every((p, k) => { const q = b[Number(k)]; return p.length === q.length && p.every((x, j) => x === q[Number(j)]) })

/**
 * Why the claims are not those of the type whose variants and shapes are
 * given, or `null`: each is a claim of the type ({@link invalid}), they
 * stand together and claim nothing of the host's ({@link clash}), and
 * the owners that the type says a seal makes and its words with no
 * address are the very ones that the claims give ({@link shapesOf}). So
 * the claims that a composition is checked by are the ones that the type
 * declares, and there is no second list to disagree with them.
 *
 * @type {(claims: readonly Claim[], type: Pick<SealedDef, 'variants' | 'shapes'>, host?: readonly bigint[]) => string | null}
 */
export const unfit = (claims, { variants, shapes }, host = []) => {
    const given = shapesOf(claims)
    return claims.map(invalid(variants)).find(x => x !== null)
        ?? clash(claims, host)
        ?? (shapes !== undefined && shapes.made !== undefined && samePatterns(shapes.made, given.made) && samePatterns(shapes.free, given.free) ? null
            : 'the type declares other shapes than the claims give')
}
