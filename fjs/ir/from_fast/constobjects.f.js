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

const digits = /** @type {const} */ ({ 0: '0', onenine: ['1', '9'] })

/** Objects whose keys are numbers: each names its property as JavaScript writes the number. @type {(x: any) => unknown} */
export const numberKeyed = x => [digits, { 1: x, 2.5: [x], n: 3 }]

/** Objects of computed keys, among names and a spread: each key is its value's string. @type {(k: any, v: any) => unknown} */
export const computedKeys = (k, v) => typeof k === 'function' ? 0 : [{ [k]: v, b: 2 }, { id: 1, ...v, [k]: [v] }, { ...{ a: 1 }, [k]: 2 }]

/** A computed key is read, and made a key, before its value. @type {(a: any, b: any) => unknown} */
export const keyBeforeValue = (a, b) => ({ [/** @type {any} */ (BigInt(a))]: b.y })

/** A computed key that is an array index comes first too, as JavaScript lists it. @type {(k: any, v: any) => unknown} */
export const indexComputed = (k, v) => typeof k === 'function' ? 0 : [Object.keys({ a: 1, [k]: 2 }), Object.keys({ b: v, [k]: 1, 5: 2 }), Object.keys({ z: v, [String(3)]: 1 })]

/** Array indexes among an object's keys come first, in their order, however the object is built. @type {(x: any) => unknown} */
export const indexKeysFirst = x => [
    Object.keys({ a: x, '0': 2, b: [x], 10: 1, 2: 3, '01': 4, 4294967295: 5, 4294967294: 6 }),
    Object.keys({ ...x, 1: 2, z: 3 }),
    Object.keys(Object.fromEntries([['b', 1], ['7', 2], ['a', 3], ['3', 4]])),
]

/** @type {(p: readonly unknown[]) => unknown} */
const secondY = p => /** @type {{ readonly y: unknown }} */ (p[1]).y

/** A module constant that reads an item of its argument and then a member of it: a parameter's slot, no import's. */
const picked = secondY([4, { y: 5 }])

/** That constant with the argument. @type {(x: any) => unknown} */
export const itemThenMember = x => [picked, x]

// TypeScript refuses a name given twice in an object literal (TS1117), and JavaScript gives it the last value: the
// literals below give one twice on purpose.
const repeated = /** @type {const} */ ({
    p: 1,
    q: 3,
    // @ts-expect-error TS1117
    p: 2,
})

/** Object literals that give a name twice: the last value is the property's, at the place of the first, and each value is made in its order. @type {(x: any) => unknown} */
export const repeatedKey = x => [repeated, repeated.p, {
    p: 1,
    q: x,
    // @ts-expect-error TS1117
    p: [x],
    1: 'a',
    // @ts-expect-error TS1117
    '1': 'b',
}, Object.keys({
    b: x,
    a: 1,
    // @ts-expect-error TS1117
    b: 2,
})]
