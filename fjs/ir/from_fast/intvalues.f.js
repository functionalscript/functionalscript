/**
 * An integer that the lowering knows, `1n + 2n` say, passed on where a
 * program takes a value of `any`: boxed as the bigint it is, so that each
 * use does what JavaScript does with `3n`. The [host proof](./proof.mjs)
 * runs these as WASM against the functions themselves.
 *
 * @module
 */

/** @type {(...r: readonly unknown[]) => unknown} */
const g = (...r) => r

/** A call of the integer: JavaScript throws, since it is no function. @type {(a: any) => unknown} */
export const called = a => /** @type {any} */ (1n + 2n)(a)

/** Guarded reads and a guarded call of it. @type {(a: any) => unknown} */
export const guarded = a => [/** @type {any} */ (1n + 2n)?.length, /** @type {any} */ (1n + 2n)[0], a?.f?.(1n + 2n), /** @type {any} */ (1n + 2n)?.(a)]

/** The integer as an argument of a member call. @type {(o: any) => unknown} */
export const argument = o => o.f?.(1n + 2n)

/** The integer as an item before a spread, a field after one, and a rest argument. @type {(a: any) => unknown} */
export const parts = a => [[(1n + 2n), ...a], { ...a, b: (1n + 2n) }, g(1n + 2n)]

/** A method of the integer: JavaScript throws, since a bigint has no `at`. @type {() => unknown} */
export const method = () => /** @type {any} */ (1n + 2n).at(0)

/** The integer as the argument of `at`: JavaScript throws, since a bigint is no number. @type {(s: any) => unknown} */
export const index = s => s.at(1n + 2n)

/** A constant that `init` computes, of one value, as an item of an array: its read stays, boxed. */
const million = 1048575n + 1n

/** @type {() => readonly unknown[]} */
export const constantItem = () => [0, million]
