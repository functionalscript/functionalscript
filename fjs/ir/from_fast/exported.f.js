/**
 * Functions that a program exports and reads as values too: a function of
 * the module that captures itself, a table of functions, a callback, one
 * function under two names. The [host proof](./proof.mjs) runs these as
 * WASM against the functions themselves.
 *
 * @module
 */

/** A function that a function which it makes calls. @type {(count: any) => () => any} */
export const countdown = count => () => {
    if (!(count > 0 && count < 9)) { return null }
    const first = count - 1
    return { first, tail: countdown(first)() }
}

/** @type {(a: any) => unknown} */
export const inc = a => [a, 1]

/** The same function, exported once more. */
export const alias = inc

const table = /** @type {const} */ ({ inc, alias })

/** A function of the module has one value, however it is read. @type {(a: any) => unknown} */
export const values = a => [table.inc === inc, table.alias === inc, alias === inc, [a, 2].map(inc), table.alias(a)]

/** A function that calls itself as a callback. @type {(a: any) => any} */
export const nested = a => a instanceof Array ? a.map(x => nested(x)) : 1

/** Two functions that call each other, one of them read as a value. @type {(n: any) => any} */
export const even = n => n === 0 || (n > 0 && n < 9 && odd(n - 1))

/** @type {(n: any) => any} */
export const odd = n => n > 0 && n < 9 && [n - 1].map(even)[0]
