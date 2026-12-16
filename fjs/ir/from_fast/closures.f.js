/**
 * The FunctionalScript originals of slice 11b: untyped programs that make
 * functions as values, closures, which a program returns, calls through a
 * value, passes to a function that it is given, or keeps in an array or an
 * object. Each export takes and answers values of every kind, so its type
 * here is `any`, as the lowering types it. The [host proof](./proof.mjs)
 * lowers this text as [programs.f.js](./programs.f.js) is lowered, and
 * runs it as WASM against the functions themselves on values of every
 * kind, each function that a call answers on probes of its own.
 *
 * @module
 */

/** @type {(x: any) => any} */
const double = x => x * 2

const ten = 10

const items = [1, 2]

/** @type {(a: any) => (b: any) => any} */
export const adder = a => b => a + b

/** @type {(f: any) => any} */
export const callTwice = f => f(f(1))

/** @type {(a: any) => any} */
export const viaCallback = a => callTwice(/** @type {(x: any) => any} */ (x => x + a))

/** @type {(f: any) => any} */
export const given = f => f(/** @type {(x: any) => any} */ (x => [x, 3]), 1)

/** @type {() => () => any} */
export const constant = () => () => 42

/** @type {(a: any, b: any) => any} */
export const pair = (a, b) => [() => a, () => b]

/** @type {(a: any) => any} */
export const methods = a => ({ get: () => a, add: /** @type {(x: any) => any} */ (x => a + x) })

/** @type {(a: any) => (b: any) => (c: any) => any} */
export const nested = a => b => c => a + b + c

/** @type {(a: any) => (x: any) => any} */
export const usesModule = a => x => double(x) + a + ten

/** @type {(a: any) => (y: any) => any} */
export const local = a => {
    /** @type {(x: any) => any} */
    const inc = x => x + a
    return y => inc(inc(y))
}

/** @type {(a: any) => any} */
export const returned = a => {
    /** @type {(x: any) => any} */
    const inc = x => x + a
    return inc
}

/** @type {(f: any) => (x: any) => any} */
export const compose = f => x => f(f(x))

/** @type {() => any} */
export const doubler = () => double

/** @type {(a: any) => any} */
export const applied = a => adder(a)(1)

/** @type {() => any} */
export const sameModule = () => doubler() === doubler()

/** @type {(a: any) => any} */
export const sameLocal = a => {
    /** @type {(x: any) => any} */
    const inc = x => x + a
    return [inc === inc, inc(1)]
}

/** @type {() => () => any} */
export const listed = () => () => items

/** @type {(x: boolean) => any} */
const recursive = x => x ? recursive : false

const alias = recursive

/** The direct call and a call through a module alias see one function.
 * @type {() => boolean} */
export const sameRecursive = () => recursive(true) === alias && alias(true) === recursive && alias(false) === false

/** Recursion reads both the enclosing parameter and its own identity.
 * @type {(base: number) => (n: number) => number} */
const sumFrom = base => {
    /** @type {(n: number) => number} */
    const sum = n => n === 0 ? base : 1 + sum(n - 1)
    return sum
}

/** @type {() => readonly (number | boolean)[]} */
export const recursiveLocal = () => {
    const first = sumFrom(4)
    const second = sumFrom(10)
    /** @type {(n: number) => number} */
    const step = n => n === 0 ? first(3) : 1 + step(n - 1)
    const read = () => step
    return [step(0), second(3), read() === step, first === second]
}

/** @type {() => any} */
const selfOf = () => {
    /** @type {(x: boolean) => any} */
    const g = x => x ? g : 0
    return g(true)
}

/** @type {() => readonly unknown[]} */
export const escapedSelf = () => {
    const h = selfOf()
    return [h(false), h(true) === h, selfOf() === h]
}

/** @type {() => boolean} */
export const viaInner = () => {
    /** @type {(n: number) => any} */
    const g = n => n === 0 ? () => g : g(n - 1)
    const k = g(2)
    return k() === g
}

/** @type {(n: number) => number} */
const deep = n => {
    /** @type {(k: number) => number} */
    const loop = k => k === 0 ? n : loop(k - 1)
    return n === 0 ? loop(3) : deep(n - 1) + loop(1)
}

/** @type {() => number} */
export const nestedRec = () => deep(2)

/** @type {() => readonly boolean[]} */
export const perCall = () => {
    /** @type {() => readonly any[]} */
    const make = () => {
        /** @type {(x: boolean) => any} */
        const g = x => x ? g : 0
        return [g, g(true)]
    }
    const a = make()
    const b = make()
    return [a[0] === a[1], a[0] === b[0]]
}

/** @type {(n: number) => any} */
const hm = n => n === 0 ? () => hm : hm(n - 1)

/** @type {() => readonly boolean[]} */
export const viaInnerModule = () => {
    const f = hm
    return [hm(2)() === hm, f(1)() === f]
}

/**
 * A record with number fields that a function captures, which a function
 * that calls itself reads too: built as its object once, where it is
 * defined, so each read is the same object.
 *
 * @type {(a: unknown) => readonly unknown[]}
 */
export const framedRecord = a => {
    const o = { index: -1, list: [a], inner: { index: 0.5 } }
    const g = () => o
    /** @type {(d: number) => unknown} */
    const r = d => d === 0 ? o : r(d - 1)
    return [g(), g() === r(2), o.index + o.inner.index, g().inner === o.inner]
}
