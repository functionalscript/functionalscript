/**
 * Functions of the module that call each other, a group: each is a
 * constant of the module that `init` makes, as any other function of the
 * module that it does not export, and each call of a peer is never
 * inlined, since its copies would never end: it calls the peer's code on
 * that constant, a missing argument `undefined`, or the constant itself
 * where the call gives more arguments than the code takes
 * ([callable-representation.md](../../../doc/sasha-gil/ir/callable-representation.md)).
 * The [host proof](./proof.mjs) runs these as WASM against the functions
 * themselves.
 *
 * @module
 */

/** @type {(n: number) => boolean} */
const even = n => n <= 0 ? n === 0 : odd(n - 1)

/** @type {(n: number) => boolean} */
const odd = n => n <= 0 ? false : even(n - 1)

/** Whether a small number is even, through the group. @type {(n: any) => unknown} */
export const parity = n => typeof n === 'number' && n < 100 ? [even(n), odd(n)] : false

/** @type {(f: (n: number) => boolean, n: number) => boolean} */
const apply = (f, n) => f(n)

/** Each member read as a value is one function, and two members two, which a call through the value calls. @type {() => unknown} */
export const same = () => [even === even, odd === odd, even !== odd, apply(even, 4), apply(odd, 4)]

/** @type {(n: number, m?: unknown) => unknown} */
const down = (n, m) => n <= 0 ? m : up(n - 1)

/** @type {(n: number) => unknown} */
const up = n => down(n, 'top')

/** A call of a member with an argument missing, which is `undefined`, and with one more than it takes. @type {(n: any) => unknown} */
export const missing = n => typeof n === 'number' && n < 100 ? [down(n), down(0), /** @type {(n: number, m: number) => unknown} */ (up)(n, 1)] : false

/** @type {(n: bigint, m: bigint) => bigint} */
const lower = (n, m) => n <= 0n ? m : higher(n - 1n, m)

/** @type {(n: bigint, m: bigint) => bigint} */
const higher = (n, m) => n <= 0n ? m + 1n : lower(n - 1n, m)

/** A member called on bigints that an operator of literals makes, each a value of an integer type of one value. @type {() => unknown} */
export const computed = () => [lower(3n, 65535n - 1n), higher(4n, 8192n + 1n), lower(8n / 2n, -(5n))]
