/**
 * The bit operators `|`, `^`, `<<`, `>>>` and `~` of a program: on values
 * of `any`, through L1, and on numbers known to be numbers, through the
 * IR's own `or` and `xor` of two words or L1's native rows. The
 * [host proof](./proof.mjs) runs these as WASM against the functions
 * themselves, on every pair of its values, bigints and mixed operands too.
 *
 * @module
 */

/** Each operator of two values of `any`. @type {(a: any, b: any) => unknown} */
export const anyBits = (a, b) => [a | b, a ^ b, a << b, a >>> b, ~a]

/** Each operator of a number and literals. @type {(a: any) => unknown} */
export const numberBits = a => typeof a === 'number' ? [a | 0, a ^ 5, a << 3, a >>> 1, ~a, (a | 1) ^ (a & 6)] : 0
