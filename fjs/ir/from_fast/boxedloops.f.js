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

/**
 * A stack of frames of three shapes that the loop's parameter of `any`
 * holds, as `structEq` keeps one (with `===` for `Object.is`, so that FAST
 * does not take it for that static): a frame that an `if` makes, or that a
 * choice makes beside the stack's rest, is the object that JavaScript makes
 * there, and each frame links the one below it.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const framesEqual = (a, b) => {
    /** @type {any} */
    let pending = { tag: 'value', a, b, n: undefined }
    while (pending !== undefined) {
        const frame = pending
        pending = frame.n
        if (frame.tag !== 'value') {
            const i = frame.i
            if (i === frame.a.length) { continue }
            const next = i + 1 === frame.a.length ? pending : { ...frame, i: i + 1 }
            if (frame.tag === 'array') {
                pending = { tag: 'value', a: frame.a[Number(i)], b: frame.b[Number(i)], n: next }
            } else {
                const left = frame.a[Number(i)]
                const right = frame.b[Number(i)]
                if (left[0] !== right[0]) { return false }
                pending = { tag: 'value', a: left[1], b: right[1], n: next }
            }
            continue
        }
        const x = frame.a
        const y = frame.b
        if (x === y) { continue }
        if (x === null || typeof x !== 'object' || y === null || typeof y !== 'object') { return false }
        if (x instanceof Array) {
            if (!(y instanceof Array) || x.length !== y.length) { return false }
            pending = { tag: 'array', a: x, b: y, i: 0, n: pending }
        } else {
            if (y instanceof Array) { return false }
            const left = Object.entries(x)
            const right = Object.entries(y)
            if (left.length !== right.length) { return false }
            pending = { tag: 'object', a: left, b: right, i: 0, n: pending }
        }
    }
    return true
}

/** Nested arrays and objects compared as frames, each frame given back once the loop leaves it. @type {() => boolean} */
export const framesNested = () => framesEqual([1, { a: [2, 'x'] }], [1, { a: [2, 'x'] }])

/** A boolean loop parameter that a round gives a value of `any`: boxed, as a float one is. @type {(a: any) => unknown} */
export const flagged = a => {
    let seen = false
    let anyOf = false
    for (let i = 0; i < 3; i += 1) {
        if (i === 1) { seen = a } else { seen = i > 1 }
        anyOf = anyOf || seen
    }
    return [seen, anyOf]
}

/**
 * Returns before the end of the body, of a boolean, a number, a bigint, a
 * constant and a value of unknown type, which no one type but `any` holds:
 * each is boxed as it leaves.
 *
 * @type {(o: any, k: any) => unknown}
 */
export const exits = (o, k) => {
    let p = o
    if (k !== undefined) {
        if (o === k) { return true }
        if (typeof o === 'number') { return 7 }
        if (typeof o === 'string') { return 5n }
        if (o === null) { return null }
        p = [typeof o]
    }
    return p
}

/** The same function inlined where its answer is not the function's own. @type {(o: any, k: any) => unknown} */
export const exitsInside = (o, k) => {
    const g = exits(o, k)
    return [g, exits(k, o)]
}
