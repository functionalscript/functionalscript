/**
 * The untyped programs of the IR's benchmark
 * ([benchmark.md](../../../doc/sasha-gil/ir/benchmark.md)): FunctionalScript
 * text, which the lowering reads with no signature table, so every value is
 * of `any`. The benchmark's runner times them, and the
 * [import budget](./proof.mjs) records which functions of NaNVM each one
 * still calls. A loop whose state mixes `f64` and `any` is refused today, so
 * each loop that holds a value of `any` starts its whole state from one
 * (`n - n`).
 *
 * @module
 */

/** @type {(n: any) => any} */
export const sumTo = n => {
    let s = { i: 0, acc: 0 }
    while (s.i < n) {
        s = { i: s.i + 1, acc: s.acc + s.i }
    }
    return s.acc
}

/** `sumTo` with its whole state of `any`. @type {(n: any) => any} */
export const sumToAny = n => {
    const zero = n - n
    let s = { i: zero, acc: zero }
    while (s.i < n) {
        s = { i: s.i + 1, acc: s.acc + s.i }
    }
    return s.acc
}

/** @type {(n: any) => any} */
export const fib = n => {
    let s = { i: 0, a: 0, b: 1 }
    while (s.i < n) {
        s = { i: s.i + 1, a: s.b, b: s.a + s.b }
    }
    return s.a
}

/** @type {(o: any, n: any) => any} */
export const readFields = (o, n) => {
    const zero = n - n
    let s = { i: zero, acc: zero }
    while (s.i < n) {
        s = { i: s.i + 1, acc: s.acc + o.x * o.y }
    }
    return s.acc
}

/** @type {(f: any, n: any) => any} */
export const callMany = (f, n) => {
    const zero = n - n
    let s = { i: zero, acc: zero }
    while (s.i < n) {
        s = { i: s.i + 1, acc: f(s.acc, s.i) }
    }
    return s.acc
}

/**
 * `callMany`'s loop over a function that the program makes, rather than
 * one the host passes: the function is read back from an array, so the
 * lowering calls it as a value rather than as a known function.
 *
 * @type {(n: any) => any}
 */
export const callLocal = n => {
    const zero = n - n
    /** @type {readonly ((a: any, b: any) => any)[]} */
    const fs = [(/** @type {any} */ a, /** @type {any} */ b) => a + b]
    const f = fs[0]
    let s = { i: zero, acc: zero }
    while (s.i < n) {
        s = { i: s.i + 1, acc: f(s.acc, s.i) }
    }
    return s.acc
}

/**
 * Short-string microbench (S4): `s` stays within v1 enabled tags
 * (`empty` / `s1x16` / `s2x16`, max length 2). Each step concats `s + s`
 * (still short when `s` is one unit) and adds both lengths. Primary wall
 * clock for short emit + linked `length`; `repeat` stays the long-path check.
 *
 * @type {(s: any, n: any) => any}
 */
export const shortOps = (s, n) => {
    const zero = n - n
    let state = { i: zero, acc: zero }
    while (state.i < n) {
        const t = s + s
        state = { i: state.i + 1, acc: state.acc + s.length + t.length }
    }
    return state.acc
}

/** @type {(n: any, e: any) => any} */
export const repeat = (n, e) => {
    const zero = n - n
    let s = { i: zero, t: e + e }
    while (s.i < n) {
        s = { i: s.i + 1, t: s.t + 'ab' }
    }
    return s.t.length
}

/**
 * Arrays of long strings (H3d): each step `concat`s a long seed into the
 * array, then the loop `join`s by `concat`. Prices the copies when a long
 * IR string crosses into a container (long-strings.md, choice 1).
 *
 * @type {(n: any, e: any) => any}
 */
export const longArray = (n, e) => {
    const zero = n - n
    // three units or more: no short box holds it
    const long = e + e + e
    /** @type {{ readonly i: any, readonly a: readonly any[] }} */
    let s = { i: zero, a: [] }
    while (s.i < n) {
        s = { i: s.i + 1, a: [...s.a, long + long] }
    }
    let j = { k: zero, t: '' }
    while (j.k < s.a.length) {
        j = { k: j.k + 1, t: j.t + s.a[Number(j.k)] }
    }
    return j.t.length
}

/** @type {(n: any, one: any) => any} */
export const bigSum = (n, one) => {
    // `n - n` is a bigint of `any`: a literal would type the loop's state as a range
    const zero = n - n
    let s = { i: zero, acc: zero }
    while (s.i < n) {
        s = { i: s.i + one, acc: s.acc + s.i * s.i }
    }
    return s.acc
}
