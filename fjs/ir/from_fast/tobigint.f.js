/**
 * The `BigInt` conversion of a program: a call of L1's `bigInt`. The
 * [host proof](./proof.mjs) runs it as WASM against the function itself
 * on every value it converts: a bigint, a boolean, an integral number.
 * JavaScript's own throws carry other text than NaNVM's, which L1 throws,
 * so the L1 proofs check those.
 *
 * @module
 */

/** `BigInt` of a value JavaScript converts, else `null`. @type {(v: any) => unknown} */
export const big = v => typeof v === 'boolean' || typeof v === 'bigint' || Number.isInteger(v) ? BigInt(v) : null

/** `BigInt` of an integral number past the short range, and arithmetic on it. @type {(v: any) => unknown} */
export const wide = v => Number.isInteger(v) ? [BigInt(v * 1_099_511_627_776), BigInt(-v * 1_152_921_504_606_846_976) + 1n] : null

/** `BigInt` of a number past the short range that has a fraction: it throws. @type {() => unknown} */
export const fraction = () => BigInt(2_251_799_813_685_248.5)

/**
 * `BigInt` of the numbers at the edges of the IR body's branches: around
 * 2^51, 2^52 and 2^53, 2^64, -2^1023 and the largest number.
 *
 * @type {() => readonly bigint[]}
 */
export const edges = () => [
    BigInt(2_251_799_813_685_247), BigInt(2_251_799_813_685_248), BigInt(-2_251_799_813_685_248), BigInt(2_251_799_813_685_249),
    BigInt(4_503_599_627_370_495), BigInt(-4_503_599_627_370_497), BigInt(9_007_199_254_740_991), BigInt(9_007_199_254_740_992),
    BigInt(9_007_199_254_740_994), BigInt(18_446_744_073_709_551_616), BigInt(-8.98846567431158e307), BigInt(1.7976931348623157e308),
]
