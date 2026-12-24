/**
 * Programs that throw a value whose type the lowering knows: a number, a
 * boolean and a bigint literal, which it boxes as `any`. The
 * [host proof](./proof.mjs) runs them as WASM against the functions
 * themselves: each throws the value that its original throws.
 *
 * @module
 */

/** A throw of a number literal. @type {(v: unknown) => unknown} */
export const one = v => {
    if (v === 1) { throw 1 }
    return v
}

/** A throw of negative zero. @type {() => unknown} */
export const negativeZero = () => { throw -0 }

/** A throw of a boolean that the program computes. @type {(v: unknown) => unknown} */
export const compared = v => { throw v === 1 }

/** A throw of a number that the program computes. @type {(v: unknown) => unknown} */
export const computed = v => {
    const n = v === 1 ? 2 : 3
    throw n * 2
}

/** A throw of a bigint literal. @type {() => unknown} */
export const big = () => { throw 1n }

/** A throw of a number from a callback, past the array that `map` makes. @type {(v: unknown) => unknown} */
export const inCallback = v => [v, 1].map(x => {
    if (x === 1) { throw 7 }
    return x
})
