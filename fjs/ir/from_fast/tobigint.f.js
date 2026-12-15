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
export const wide = v => Number.isInteger(v) ? [BigInt(v * 1099511627776), BigInt(-v * 1152921504606846976) + 1n] : null

/** `BigInt` of a number past the short range that has a fraction: it throws. @type {() => unknown} */
export const fraction = () => BigInt(2251799813685248.5)
