/**
 * The statics in a program, which the lowering binds to L1's bodies,
 * called or read as values. The [host proof](./proof.mjs) lowers this
 * text as [closures.f.js](./closures.f.js) is lowered, and runs it as WASM
 * against the functions themselves on values of every kind.
 *
 * @module
 */

/** The own enumerable properties of a value, three ways. @type {(o: any) => readonly unknown[]} */
export const properties = o => [Object.keys(o), Object.values(o), Object.entries(o)]

/** An object of entries. @type {(e: any) => unknown} */
export const fromEntries = e => Object.fromEntries(e)

/** `SameValue` and the number tests. @type {(a: any, b: any) => readonly unknown[]} */
export const tests = (a, b) => [Object.is(a, b), Number.isFinite(a), Number.isNaN(a), Number.isInteger(a), Number.isSafeInteger(a)]

/** The `Math` rows of a value and of two. @type {(a: any, b: any) => readonly unknown[]} */
export const maths = (a, b) => [Math.abs(a), Math.trunc(a), Math.floor(a), Math.ceil(a), Math.max(a, b), Math.min(a, b), Math.max(), Math.min(a), Math.sqrt(a), Math.clz32(a), Math.imul(a, b), Math.log2(a), Math.round(a), Math.fround(a)]

/** The URI component of a value. @type {(a: any) => string} */
export const uri = a => encodeURIComponent(a)

/** A string of units. @type {(a: any, b: any) => string} */
export const units = (a, b) => String.fromCharCode(a, b, 0x41)

/** Each static read as a value, with its length, and called through it. @type {(o: any) => readonly unknown[]} */
export const asValues = o => {
    const k = Object.keys
    const m = Math.max
    /** @type {(f: (...xs: readonly any[]) => unknown) => unknown} */
    const apply = f => f(o, 1)
    return [k === Object.keys, k.length, m.length, Object.is.length, String.fromCharCode.length, apply(Number.isInteger), apply(Math.min), k(o)]
}

const { abs, sqrt } = Math

/** The operators of the IR under another name, called and read as values. @type {(a: any) => readonly unknown[]} */
export const renamed = a => [abs(a), [a].map(abs), [a].map(sqrt), abs === Math.abs, { abs }.abs(a)]
