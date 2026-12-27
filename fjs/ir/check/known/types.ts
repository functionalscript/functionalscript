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

export type { Free, Pattern, Shapes } from '../../types.ts'

/** What a declaration of shapes is checked against: the type's variants, the bits of its carrier, and whether a value of it may be a counted owner. */
export type Of = {
    readonly variants: readonly string[]
    readonly bits: 32 | 64
    readonly owns: boolean
}
