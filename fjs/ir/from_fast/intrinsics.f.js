/**
 * The FunctionalScript originals of the language's helpers `charCodeAt`
 * and `slice` in a program: the compiler reads each canonical body below
 * as the helper itself, which the lowering binds to L1's `charCodeAt` and
 * `sliceMethod`, called or read as a value. The [host proof](./proof.mjs)
 * lowers this text as [entries.f.js](./entries.f.js) is lowered, and runs
 * it as WASM against the functions themselves on values of every kind.
 *
 * @module
 */

/** The `charCodeAt` helper, spelled as the compiler recognizes it. @type {(s: any, at: any) => unknown} */
const charCodeAt = (s, at) => s.charCodeAt(at)

/** The `slice` helper, spelled as the compiler recognizes it. @type {(s: any, start: any, end?: any) => unknown} */
const slice = (s, start, end) => s.slice(start, end)

/** The own `charCodeAt` of a receiver that shadows the native. @type {() => unknown} */
const ownCode = () => 7

/** The own `slice` of a receiver that shadows the native. @type {() => unknown} */
const ownSlice = () => 'own'

/** A call of `charCodeAt`. @type {(s: any, i: any) => unknown} */
export const code = (s, i) => charCodeAt(s, i)

/** A call of `slice` of three arguments. @type {(s: any, a: any, b: any) => unknown} */
export const cut = (s, a, b) => slice(s, a, b)

/** A call of `slice` of two arguments: the end is missing, not `undefined`. @type {(s: any, a: any) => unknown} */
export const cutFrom = (s, a) => slice(s, a)

/** Positions of `charCodeAt` on a string, in range, out of range, negative and fractional. @type {() => readonly unknown[]} */
export const codes = () => [
    charCodeAt('ab', 0), charCodeAt('ab', 1), charCodeAt('ab', 2), charCodeAt('ab', -1),
    charCodeAt('ab', 0.5), charCodeAt('ab', NaN), charCodeAt('', 0),
]

/** `slice` of a string and of an array, with one missing end and with negative positions. @type {() => readonly unknown[]} */
export const slices = () => [
    slice('abcd', 1, 3), slice('abcd', 1), slice('abcd', -2), slice('ab', undefined, 1),
    slice([1, 2, 3, 4], 1, 3), slice([1, 2, 3, 4], 1), slice([1, 2, 3], -2), slice([1, 2, 3], 1, undefined),
]

/** A receiver that owns `charCodeAt` or `slice`: the own property shadows the native. @type {() => readonly unknown[]} */
export const own = () => [
    charCodeAt({ charCodeAt: ownCode }, 0),
    slice({ slice: ownSlice }, 0, 1),
    slice({ slice: ownSlice }, 1),
]

/** Each helper read as a value is one function, of its `length`, that answers as its call does. @type {(s: any) => readonly unknown[]} */
export const asValue = s => {
    const c = charCodeAt
    const sl = slice
    return [c === charCodeAt, sl === slice, c.length, sl.length, c(s, 0), sl(s, 1), sl(s, 1, 2)]
}

/** A helper passed to a function that calls it. @type {(f: (a: any, b: any) => unknown, s: any) => unknown} */
const applyCode = (f, s) => f(s, 0)

/** A helper passed to a function that calls it with a missing end. @type {(f: (a: any, b: any, c?: any) => unknown, s: any) => unknown} */
const applySlice = (f, s) => f(s, 1)

/** Each helper passed to a function and called there. @type {(s: any) => readonly unknown[]} */
export const passed = s => [applyCode(charCodeAt, s), applySlice(slice, s)]

/** An own member that answers how many arguments it received. @type {(...xs: readonly unknown[]) => number} */
const countArgs = (...xs) => xs.length

/** The `slice` helper on a call that may pass a surplus argument. @type {(...xs: readonly unknown[]) => unknown} */
const sliceAny = /** @type {(...xs: readonly unknown[]) => unknown} */ (/** @type {unknown} */ (slice))

/** The `charCodeAt` helper on a call that may pass a surplus argument. @type {(...xs: readonly unknown[]) => unknown} */
const codeAny = /** @type {(...xs: readonly unknown[]) => unknown} */ (/** @type {unknown} */ (charCodeAt))

/**
 * An own `slice` receives exactly `start` and `end`, a missing end
 * `undefined`, and a surplus caller argument is dropped; the same holds
 * when the helper is read as a value. An own `charCodeAt` receives exactly
 * `at`.
 *
 * @type {() => readonly unknown[]}
 */
export const arity = () => {
    const sliced = { slice: countArgs }
    const coded = { charCodeAt: countArgs }
    const sl = sliceAny
    return [
        slice(sliced, 1),
        sliceAny(sliced, 1, 2, 3),
        sl(sliced, 1),
        sl(sliced, 1, 2, 3),
        codeAny(coded, 0, 9),
    ]
}
