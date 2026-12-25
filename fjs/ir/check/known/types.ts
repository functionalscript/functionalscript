/**
 * The bits of a word that a term's value is known to hold, and the
 * patterns that a sealed type declares of its words
 * ([declared-shapes.md](../../../../doc/sasha-gil/ir/declared-shapes.md)).
 *
 * @module
 */

/**
 * What is known of a 64-bit word: the bits that are 0 and the bits that
 * are 1. A bit in neither is unknown, and no bit is in both.
 */
export type Known = readonly [zero: bigint, one: bigint]

/** The words `w` with `w & mask === value`. */
export type Pattern = readonly [mask: bigint, value: bigint]

/** A pattern of the words of one variant that hold no address. */
export type Free = readonly [variant: string, mask: bigint, value: bigint]

/**
 * The words of a sealed type: those that hold a count, and those of a
 * variant that hold no address.
 */
export type Shapes = {
    readonly owners: readonly Pattern[]
    readonly free: readonly Free[]
}

/** What a declaration of shapes is checked against: the type's variants, the bits of its carrier, and whether it counts. */
export type Of = {
    readonly variants: readonly string[]
    readonly bits: 32 | 64
    readonly counts: boolean
}
