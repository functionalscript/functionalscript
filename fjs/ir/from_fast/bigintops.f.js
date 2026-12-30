/**
 * Arithmetic of bigint literals, which a program gives to L1 as it gives
 * any other bigint: a quotient, a negative and a value of more than 64 bits
 * too, and what one of two arms gives. The [host proof](./proof.mjs) runs
 * these as WASM against the functions themselves.
 *
 * @module
 */

/** @type {(a: bigint) => bigint} */
const abs = a => a >= 0n ? a : -a

/** Literals that an inlined function takes. @type {() => unknown} */
export const inlined = () => [abs(10n), abs(-10n), abs(-3n) === 3n, abs(0n)]

/** @type {() => unknown} */
export const computed = () => [5n / 2n, -5n / 2n, 1n - 2n, 1n + 2n, 3n * -4n, 0xffff_ffff_ffff_ffffn + 1n, 0xffff_ffff_ffff_ffffn * 0xffff_ffff_ffff_ffffn, -(1n - 2n)]

/** A division by zero throws only where it is reached. @type {(a: any) => unknown} */
export const divided = a => a === 1 ? 5n / 0n : [a, 7n / 2n]

/** @type {(a: any) => unknown} */
export const chosen = a => {
    let r = 1n
    if (typeof a === 'number') { r = 2n - 5n }
    const s = r * 2n
    return [r, s, s < 0n, s === -6n, typeof (r + 1n), { [`${1n + 2n}`]: r }]
}
