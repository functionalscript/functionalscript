/**
 * Loops of a program whose parameter no bound loosens, an integer or a
 * record of one: the parameter is a value of `any`, its first value and
 * each that a `continue` gives boxed, as a program boxes any other. The
 * [host proof](./proof.mjs) runs these as WASM against the functions
 * themselves.
 *
 * @module
 */

/** A bigint counter. @type {(n: any) => unknown} */
export const counted = n => {
    let i = 0n
    while (i < 3n) { i = i + 1n }
    return [n, i]
}

/** A record of an `any` and two bigints. @type {(n: any) => unknown} */
export const weighed = n => {
    let r = { rest: n, result: 0n, weight: 1n }
    while (r.weight < 8n) { r = { rest: r.rest, result: r.result + r.weight, weight: r.weight * 2n } }
    return [r.rest, r.result, r.weight]
}

/**
 * A float parameter that a `continue` gives a value of `any`, the sum of a
 * number and a value of unknown type: the parameter is a value of `any` too.
 *
 * @type {(a: any) => unknown}
 */
export const summed = a => {
    let s = 0
    let i = 0
    while (i < 3) {
        s = s + a
        i = i + 1
    }
    return [s, i]
}
