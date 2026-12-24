/**
 * The `**` operator of a program, always through L1: two bigints by square
 * and multiply, and two numbers by the host's `pow`, with no call of L1
 * where both are known to be numbers. The [host proof](./proof.mjs) runs these as WASM against L1's
 * own `exponentiate`, run as JavaScript, on every pair of its values.
 *
 * @module
 */

/** `**` of two values of `any`. @type {(a: any, b: any) => unknown} */
export const power = (a, b) => a ** b

/** Powers of a value by literals, and of `2` by it. @type {(a: any) => unknown} */
export const powers = a => [a ** 2, a ** -1, a ** 0.5, 2 ** a]

/** Powers of numbers that the lowering knows. @type {(a: any) => unknown} */
export const known = a => {
    const n = Number(a)
    return n ** 3 + (n + 1) ** 0.3
}
