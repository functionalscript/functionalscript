/**
 * Module constants, and literals passed on as values, that are object
 * literals of numbers, booleans, `null`
 * and strings: a program builds each as an object of the heap, as
 * JavaScript holds it, since a record of the IR never leaves the term that
 * makes it. The [host proof](./proof.mjs) runs these as WASM against the
 * functions themselves.
 *
 * @module
 */

const none = /** @type {const} */ ({ checked: 0, refused: 0, linked: null })

const nested = /** @type {const} */ ({ inner: { a: 1, b: true }, name: 'n' })

/** The constant with the argument. @type {(x: any) => unknown} */
export const withNone = x => [none, x]

/** A field of a nested constant, read as a value. @type {(x: any) => unknown} */
export const innerSum = x => nested.inner.a + x

/** The nested constant itself, and one read twice is the same object. @type {() => unknown} */
export const nestedSame = () => [nested, nested === nested, none.linked]

/** An object literal of a boolean and a nested one, as an item of an array. @type {(x: any) => unknown} */
export const wrapped = x => [x, { recursive: true, at: { n: 2 } }]

/** @type {(a: any, b: any) => unknown} */
const pair = (a, b) => [a, b]

/** An object literal of a boolean as an argument of a module function. @type {(x: any) => unknown} */
export const viaHelper = x => pair(x, { flag: true })

/** @type {(a: any) => readonly unknown[]} */
const twice = a => [a, a]

/** An object literal that an inlined function uses twice: the same object each time. @type {() => unknown} */
export const sameTwice = () => {
    const xs = twice({ n: 1 })
    return [xs, xs[0] === xs[1]]
}

/** @type {(a: { readonly inner: unknown }) => readonly unknown[]} */
const inners = a => [a.inner, a.inner]

/** A nested object literal that an inlined function reads twice: the same object each time. @type {() => unknown} */
export const sameInner = () => {
    const xs = inners({ inner: { n: 1 } })
    return [xs, xs[0] === xs[1]]
}

/** An object literal holding `NaN` that an inlined function uses twice: the same object each time. @type {() => unknown} */
export const sameNaN = () => {
    const xs = twice({ n: NaN })
    return xs[0] === xs[1]
}

/** @type {(a: unknown) => readonly unknown[]} */
const repeat = a => {
    let xs = /** @type {readonly unknown[]} */ ([])
    let i = 0
    while (i < 2) {
        xs = [...xs, a]
        i = i + 1
    }
    return xs
}

/** An object literal that an inlined function boxes once, in a loop that runs twice: the same object each time. @type {() => unknown} */
export const sameInLoop = () => {
    const xs = repeat({ n: 1 })
    return xs[0] === xs[1]
}

/** @type {(a: unknown) => { readonly left: unknown, readonly right: unknown }} */
const wrap = a => ({ left: a, right: a })

/** An object literal that an inlined function returns twice in a record, which the caller then boxes: the same object at each field. @type {() => unknown} */
export const sameReturned = () => {
    const xs = [wrap({ n: 1 })]
    return xs[0].left === xs[0].right
}

/** A record literal whose field does something, as an item of an array: its object made there, once. @type {(a: any, b: any) => unknown} */
export const computedItem = (a, b) => [{ c: a, p: a === b }]

/** A record literal whose nested field does something, as an item of an array, before another item. @type {(a: any, b: any) => unknown} */
export const computedNested = (a, b) => [{ c: a, d: { e: a === b, f: b } }, a]

/** A record literal whose fields do something, as the argument of a call of a value. @type {(a: any, b: any) => unknown} */
export const computedArgument = (a, b) => typeof a === 'function' ? a({ p: a === b, q: [b] }) : null

/** A record literal whose field does something, after a spread, in a loop that runs twice: a new object each time. @type {(a: any, b: any) => unknown} */
export const computedInLoop = (a, b) => {
    let xs = /** @type {readonly unknown[]} */ ([])
    let i = 0
    while (i < 2) {
        xs = [...xs, { i, p: a === b }]
        i = i + 1
    }
    return [xs, xs[0] === xs[1]]
}

/** Record literals whose fields do something in the arms of a condition: only the arm that runs makes its object. @type {(a: any, b: any) => unknown} */
export const computedChoice = (a, b) => a === b ? [{ p: a === b, c: a }] : [{ q: b === a }]

/** A record literal whose field does something, in nested loops: a new object at each of four runs. @type {(a: any, b: any) => unknown} */
export const computedNestedLoops = (a, b) => {
    let out = /** @type {readonly unknown[]} */ ([])
    let i = 0
    while (i < 2) {
        let j = 0
        while (j < 2) {
            out = [...out, { i, j, p: a === b }]
            j = j + 1
        }
        i = i + 1
    }
    return [out, out[0] === out[1], out[1] === out[2]]
}

/** @type {(n: number, a: unknown) => readonly unknown[]} */
const down = (n, a) => n === 0 ? [] : [{ n, p: a === n }, ...down(n - 1, a)]

/** A record literal whose field does something, in a function that calls itself: a new object at each call. @type {(a: any, b: any) => unknown} */
export const computedRecursive = (a, b) => {
    const xs = down(3, a)
    return [xs, xs[0] === xs[1], b]
}

/** An array of a record literal whose field does something, read through two names: one object. @type {(a: any, b: any) => unknown} */
export const computedAliased = (a, b) => {
    const xs = [{ p: a === b }]
    const ys = xs
    return [xs[0] === ys[0], xs, ys]
}

/** A closure that makes a record literal whose field does something, called twice and given as a value: a new object at each call. @type {(a: any, b: any) => unknown} */
export const computedClosure = (a, b) => {
    /** @type {(x: unknown) => readonly unknown[]} */
    const g = x => [{ x, p: a === x }]
    const u = g(b)
    const v = g(b)
    return [u, v, u[0] === v[0], g]
}

/** Fields that throw different errors, in their order: `a.x` (a TypeError) is read before `BigInt(b)` (a RangeError or SyntaxError). @type {(a: any, b: any) => unknown} */
export const fieldOrder = (a, b) => [{ p: a.x, r: { e: a === b }, q: BigInt(b) }]

/** A nested record literal's field that throws is read before a later field of the outer one. @type {(a: any, b: any) => unknown} */
export const nestedFieldOrder = (a, b) => [{ r: { q: BigInt(b), e: a === b }, p: a.x }]

/** A record literal whose field throws, before a sibling item that throws another error, and after one. @type {(a: any, b: any) => unknown} */
export const siblingOrder = (a, b) => [{ p: a.x, r: { e: a === b } }, BigInt(b), { q: a.x, r: { e: a !== b } }]

/** A record literal as an argument of a call of a value: its field `BigInt(b)` throws before the next argument `b.x.y`. @type {(a: any, b: any) => unknown} */
export const argumentOrder = (a, b) => typeof a === 'function' ? a({ p: BigInt(b), r: { e: a === b } }, b.x.y) : null

/** A record literal (its field `r` is a record) whose field owns an array, then a field that throws: what the host recovers is as for `arrayThenThrow`. @type {(a: any, b: any) => unknown} */
export const ownedThenThrow = (a, b) => [{ s: [a], r: { e: a === b }, p: b.y }]

/** A nested record literal whose fields own an array and a string, then a sibling item that throws. @type {(a: any, b: any) => unknown} */
export const nestedOwnedThenThrow = (a, b) => [{ o: { s: [a], t: `${typeof a}!`, r: { e: a === b } }, u: [b], q: { f: a === a } }, b.y]


/** The same throw after an array literal that holds an argument, with no record literal: what the host recovers is the same. @type {(a: any, b: any) => unknown} */
export const arrayThenThrow = (a, b) => [[a], b.y]
