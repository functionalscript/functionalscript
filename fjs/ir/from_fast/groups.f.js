/**
 * Functions of the module that call each other, a group: each is a
 * constant of the module that `init` makes, as any other function of the
 * module that it does not export, and each call of a peer calls that
 * constant, never inlined, since its copies would never end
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
