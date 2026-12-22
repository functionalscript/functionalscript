/**
 * The conversions `Boolean(x)` and `+x` of a program: calls of L1's
 * `toBoolean` and `toNumber`, where the operand is not a boolean or a
 * float already. The [host proof](./proof.mjs) runs them as WASM against
 * the functions themselves on values of every kind. `+` of a bigint
 * throws, and JavaScript's throw carries other text than L1's, so the
 * L1 proofs check that one.
 *
 * @module
 */

/** `Boolean` of a value. @type {(v: unknown) => unknown} */
export const truthy = v => Boolean(v)

/** `Boolean` of a boolean and of a number, which the IR answers without L1. @type {(v: unknown) => unknown} */
export const known = v => [Boolean(v === 1), Boolean(v === 1 ? 0 : 2), !Boolean(v)]

/** `+` of a value that is not a bigint, else `null`. @type {(v: any) => unknown} */
export const plus = v => typeof v === 'bigint' ? null : +v

/** `+` of a number, which the IR answers without L1, and of strings. @type {(v: unknown) => unknown} */
export const numbers = v => [+(v === 1 ? 2 : 3), +' 12 ', +'0x1f', +'', +'a', +[], +[7]]
