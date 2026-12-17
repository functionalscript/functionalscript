/**
 * Programs of object literals that hold a value of `any` that they make,
 * such as an array, next to a record literal, a field of no value of `any`:
 * the lowering builds each as its object, the record among its fields an
 * object too, and binds what a field does, at any depth, in its order. A
 * record that held the array would own it, which the IR does not admit
 * (a product borrows).
 *
 * @module
 */

/** An array next to a record of a comparison, then a read that may throw. @type {(a: unknown, b: any) => unknown} */
export const thenThrow = (a, b) => {
    const o = /** @type {const} */ ({ s: [a], r: { e: a === b } })
    return o.r.e ? o.s : b.y
}

/** The same, read without a throw. @type {(a: unknown, b: unknown) => unknown} */
export const nested = (a, b) => {
    const o = /** @type {const} */ ({ s: [a], r: { e: a === b } })
    return o.r.e ? o.s : 0
}

/** Only the array read back. @type {(a: unknown, b: unknown) => unknown} */
export const arrayOnly = (a, b) => {
    const o = /** @type {const} */ ({ s: [a], r: { e: a === b } })
    return o.s
}

/** Only the record's field read back. @type {(a: unknown, b: unknown) => unknown} */
export const recordOnly = (a, b) => {
    const o = /** @type {const} */ ({ s: [a], r: { e: a === b } })
    return o.r.e
}

/** Records two deep, and the inner record returned as its object. @type {(a: unknown, b: unknown) => unknown} */
export const deeper = (a, b) => {
    const o = /** @type {const} */ ({ s: [a], r: { e: a === b, q: { n: 1 } } })
    return o.r.q.n === 1 ? o.r : o.s
}

/** A string that a template makes, next to such a record. @type {(a: unknown, b: unknown) => unknown} */
export const madeString = (a, b) => {
    const o = /** @type {const} */ ({ s: `${a}`, r: { e: a === b } })
    return o.r.e ? o.s : 0
}

/** A field that may throw after the record: each field in its order. @type {(a: unknown, b: any) => unknown} */
export const throwsAfter = (a, b) => {
    const o = /** @type {const} */ ({ s: [a], r: { e: a === b }, y: b.y })
    return o.r.e ? o.s : o.y
}

/** The object that a closure returns: the same one at each call. @type {(a: unknown, b: unknown) => unknown} */
export const captured = (a, b) => {
    const o = /** @type {const} */ ({ s: [a], r: { e: a === b } })
    const g = () => o
    return g() === g()
}
