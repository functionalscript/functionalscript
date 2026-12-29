/**
 * Functions that a constant of the module makes, a table of methods or a
 * list of them, which read the module's own functions and constants: one
 * called twice with a record, one under another name, one that calls itself,
 * and a constant. The [host proof](./proof.mjs) runs these as WASM against
 * the functions themselves.
 *
 * @module
 */

/** @type {(env: any, x: { readonly r: number, readonly p: any }) => unknown} */
const picked = (env, { r, p }) => env === 1 ? r : [p].map(k => [k, env])

/** @type {(a: any) => unknown} */
const after = a => [a, a]

const named = /** @type {const} */ ({ k: 'k' })

/** @type {(n: number) => number} */
const down = n => n === 0 ? 0 : 1 + down(n - 1)

const renamed = after

const table = /** @type {const} */ ({
    /** @type {(a: any) => unknown} */
    twice: a => {
        const x = /** @type {const} */ ({ r: 1, p: a })
        return [picked(a, x), picked(1, x)]
    },
    /** @type {(a: any) => unknown} */
    later: a => [after(a), renamed(a), named.k, named === named],
    /** @type {(a: any) => unknown} */
    counted: a => down(a === 1 ? 3 : 5),
    /** @type {(a: any) => unknown} */
    held: a => [after, renamed].map((f, i) => [f === after, f(a), i]),
})

const list = /** @type {const} */ ([table.twice, /** @type {(a: any) => unknown} */ (a => () => [after(a), down(2)])])

/** @type {(a: any) => unknown} */
export const methods = a => [table.twice(a), table.later(a), table.counted(a), table.held(a)]

/** @type {(a: any) => unknown} */
export const listed = a => list.map((f, i) => i === 0 ? f(a) : /** @type {any} */ (f(a))())

/** The functions of the table are the same at each read. @type {() => unknown} */
export const same = () => [table.twice === list[0], named === named]
