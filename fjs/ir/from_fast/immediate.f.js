/**
 * Function literals that are called where they are made, in a program: a
 * callback that an inlined function calls once, and the answer of an inlined
 * function called at once. The lowering inlines both and builds no closure
 * ([fresh](./fresh/module.f.js)); a literal that is read in any other way is
 * a closure as before. The [host proof](./proof.mjs) runs these as WASM
 * against the functions themselves.
 *
 * @module
 */

/** @type {(r: any, k: (x: any) => unknown) => unknown} */
const then = (r, k) => r === null ? 'none' : k(r)

/** The callback of a call inside the callback of a call of the same function. @type {(a: any, b: any) => unknown} */
export const nested = (a, b) => then(a, x => then(b, y => then(x, z => [x, y, z])))

/** A callback that names its parameters as the function around it does, and leaves before its end. @type {(a: any, b: any) => unknown} */
export const early = (a, b) => then(a, r => {
    if (r === b) { return 'same' }
    const k = [r, b]
    return then(b, x => [k, x])
})

/** @type {(k: (...xs: any) => unknown, x: any) => unknown} */
const pass = (k, x) => k(x, x)

/** A callback of fewer parameters than arguments, of more, and of the rest of them. @type {(a: any) => unknown} */
export const counts = a => [pass(() => 1, a), pass(x => [x], a), pass((x, y, z) => [x, y, z], a), pass((x, ...r) => [x, r], a)]

/** @type {(k: (x: any) => unknown) => unknown} */
const twice = k => [k(1), k(2)]

/** @type {(k: (x: any) => unknown) => unknown} */
const kept = k => [k === k, k(3)]

/** A callback called twice, or read as a value too, stays a closure. @type {(a: any) => unknown} */
export const closures = a => [twice(x => [x, a]), kept(x => [a, x])]

/** @type {(n: number, k: (x: number) => unknown) => unknown} */
const last = (n, k) => {
    let r = /** @type {unknown} */ (undefined)
    for (let i = 0; i < n; i += 1) { r = k(i) }
    return r
}

/** A callback that a loop calls stays a closure. @type {(a: any) => unknown} */
export const looped = a => last(3, x => [x, a])

/** @type {(a: any) => (b: any) => unknown} */
const pair = a => {
    const [x, y] = [a, [a]]
    return b => [x, b, y]
}

/** The answer of a function called at once, itself an argument of such a call. @type {(a: any, b: any) => unknown} */
export const curried = (a, b) => pair(a)(pair(b)(pair(1)(2)))

/** @type {(a: any) => (b: any) => unknown} */
const field = a => {
    const x = a.length
    return b => [x, b]
}

/** What the first call throws comes before what the second one's arguments throw. @type {(a: any, b: any) => unknown} */
export const order = (a, b) => field(a)(b.length)

/** @type {(a: any) => (b: any) => unknown} */
const either = a => {
    if (a === null) { return b => [b] }
    return b => [a, b]
}

/** A function that answers one of two literals is called as a value. @type {(a: any, b: any) => unknown} */
export const answers = (a, b) => either(a)(b)

/** An object that a callback captures and reads twice is one object. @type {(a: any) => unknown} */
export const identity = a => {
    const o = { a: a }
    return then(o, x => [x === o, then(o, y => y === x), x])
}

/** @type {(k: (x: any) => unknown) => unknown} */
const listed = k => ['()', k, 1]

/** @type {(k: (x: any) => unknown) => unknown} */
const listedArray = k => ['()', k, []]

/** An array that looks like a call holds the callback as a value. @type {(a: any) => unknown} */
export const lists = a => [typeof listed(x => [a, x]), typeof listedArray(x => [x, a])]

/** @type {(k: (x: any) => unknown) => unknown} */
const named = k => ['loop', k(1), 'ref']

/** A text before a call is no loop around it. @type {(a: any) => unknown} */
export const texts = a => named(x => [a, x])
