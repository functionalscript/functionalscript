/**
 * Calls of functions of the module that it does not export, which a
 * program with a bound on inlining (`inlineLimit` of
 * [`lower`](./module.f.js)) calls as functions of the IR, of `any` alone,
 * where their bodies inlined pass the bound: arguments of each kind,
 * floats and booleans that the call boxes, a missing argument, one past
 * the parameters, a record, a throw, a capture of a constant of the
 * module, and a helper that calls others. The
 * [host proof](./proof.mjs) runs them as WASM, with no bound and with a
 * bound of 0, against the functions themselves.
 *
 * @module
 */

/** @type {(x: unknown, y?: unknown) => unknown} */
const twice = x => typeof x === 'number' ? x + x : [x, x]

/** @type {(a: unknown, b: unknown, c?: unknown) => readonly unknown[]} */
const listed = (a, b, c) => c === undefined ? [a, b] : [a, b, c]

const prefix = /** @type {const} */ ({ text: 'p:' })

/** @type {(s: unknown) => unknown} */
const named = s => typeof s === 'string' ? prefix.text + s : prefix

/** @type {(x: unknown) => unknown} */
const checked = x => {
    if (typeof x !== 'number') { throw 'not a number' }
    return x * 2
}

/** @type {(b: boolean) => boolean} */
const flipped = b => !b

/** @type {(r: { readonly x: unknown, readonly y: number }) => unknown} */
const field = r => [r.x, r.y]

/** @type {(x: unknown) => unknown} */
const inner = x => [twice(x), named(x)]

/** @type {(x: unknown, y: unknown) => unknown} */
const outer = (x, y) => [inner(x), inner(y), listed(x, y)]

/** Floats that the calls box. @type {(a: unknown) => unknown} */
export const floats = a => [twice(1.5), twice(a)]

/** A missing argument, `undefined`, and all three given. @type {(a: unknown, b: unknown) => unknown} */
export const missing = (a, b) => [listed(a, b), listed(a, b, a)]

/** An argument past the parameters, evaluated, and given to none. @type {(a: unknown) => unknown} */
export const extra = a => twice(a, named(a))

/** A string, and a constant of the module that the helper reads. @type {(a: unknown) => unknown} */
export const strings = a => [named('x'), named(a)]

/** A boolean that the call boxes. @type {(a: unknown) => unknown} */
export const bools = a => flipped(a === 1)

/** A throw inside the helper. @type {(a: unknown) => unknown} */
export const throwing = a => checked(a)

/** A record literal as the argument. @type {(a: unknown) => unknown} */
export const records = a => field({ x: a, y: 2 })

/** Helpers that call others. @type {(a: unknown, b: unknown) => unknown} */
export const nested = (a, b) => outer(a, b)

/** @type {(x: unknown) => unknown} */
const first = x => {
    if (x === 1) { throw 'first' }
    return x
}

/** @type {(x: unknown) => unknown} */
const second = x => {
    if (x === 1 || x === 2) { throw 'second' }
    return x
}

/** Arguments with effects, evaluated in their order: `first` throws before `second` runs. @type {(a: unknown) => unknown} */
export const order = a => listed(first(a), second(a))

/** @type {(x: unknown) => { readonly x: unknown, readonly list: readonly unknown[] }} */
const made = x => ({ x, list: [x] })

/** An object that the helper makes and the caller reads, and keeps. @type {(a: unknown) => unknown} */
export const owned = a => {
    const r = made(a)
    return [r, r.list]
}

/** @type {(r: { readonly x: unknown, readonly list: readonly unknown[] }) => unknown} */
const strict = r => {
    if (typeof r.x !== 'number') { throw 'not a number' }
    return r.list
}

/** A throw past an object that the call owns. @type {(a: unknown) => unknown} */
export const throwOwned = a => strict({ x: a, list: [a, a] })

/** @type {(x: unknown) => boolean} */
const isNumber = x => typeof x === 'number'

/** A helper called from a callback, and the same helper as a value next to a call of it. @type {(a: unknown) => unknown} */
export const callbacks = a => [[a, 1].every(x => isNumber(twice(x))), [a, 'b'].filter(isNumber), isNumber(a)]
