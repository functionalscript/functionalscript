/**
 * D1's witnesses of identity (checkpoints 1-3): record literals that a
 * program makes, aliases, joins, nested fields, loops, closures, groups,
 * recursion, throws and unknown callees. The [host proof](./proof.mjs)
 * runs each as WASM against JavaScript, with D1 and without (where the
 * lowering's own rules refuse some, D1 takes them).
 *
 * @module
 */

/** @type {(k: any, c: any, p: any, m: any) => any} */
const task = (k, c, p, m) => ({ kind: k, context: c, property: p, member: m })

/** @type {(a: any, b: any) => any} */
const taskOf = (a, b) => task(a, b, a === b, false)

/** @type {(a: any, b: any) => any} */
const nested = (a, b) => ({ inner: taskOf(a, b), n: a === b })

/** @type {(o: any) => any} */
const sum = o => o.p + o.q

/** @type {(v: any) => any} */
const mk = v => ({ x: 1, y: v })

/** @type {(a: any) => any} */
const make = a => ({ v: a })

/** @type {(n: any, o: any) => any} */
const even = (n, o) => n <= 0 ? o.v : odd(n - 1, o)

/** @type {(n: any, o: any) => any} */
const odd = (n, o) => n <= 0 ? o.w : even(n - 1, o)

/** @type {(n: any, o: any) => any} */
const down = (n, o) => n <= 0 ? o.v : down(n - 1, o)

/**
 * an alias that a function captures, called twice.
 * @type {(a: any) => unknown}
 */
export const cap = a => {
    const o = /** @type {const} */ ({ v: a })
    const g = () => o
    return g() === g()
}

/**
 * an alias that a function value captures.
 * @type {(a: any) => unknown}
 */
export const capv = a => {
    const o = /** @type {const} */ ({ v: a })
    const g = () => o
    return [g, o.v]
}

/**
 * nested owned values in a literal, then a read that may throw.
 * @type {(a: any, b: any) => unknown}
 */
export const exc = (a, b) => {
    const o = /** @type {const} */ ({ s: [a], r: { e: a === b } })
    return o.r.e ? o.s : b.y
}

/**
 * a join of literals of different shapes.
 * @type {(a: any, b: any) => unknown}
 */
export const j1 = (a, b) => {
    /** @type {{ readonly x?: number, readonly y?: number }} */
    const o = a === b ? { x: 1 } : { y: 2 }
    return [o.x, o.y]
}

/**
 * a literal nested in another, through a join, read into an array.
 * @type {(a: any, b: any) => unknown}
 */
export const j2 = (a, b) => {
    const i = /** @type {const} */ ({ v: a })
    /** @type {{ readonly i: { readonly v: any } }} */
    const o = a === b ? { i } : { i: { v: 1 } }
    return [o.i]
}

/** M1a. @type {(a: any) => unknown} */
export const m1a = a => { const xs = /** @type {const} */ ([{ x: 1, y: a }, { x: 1, y: a }]); return [xs, xs[0] === xs[1]] }

/** M1b. @type {(a: any) => unknown} */
export const m1b = a => { const r = /** @type {const} */ ({ x: 1, y: a }); const s = /** @type {const} */ ({ x: 1, y: a }); return [r === s, [r, s]] }

/** M2. @type {(a: any) => unknown} */
export const m2 = a => { const r = /** @type {const} */ ({ x: 1, y: a }); const s = r; const t = s; const xs = /** @type {const} */ ([r, t]); return [xs, xs[0] === xs[1]] }

/** M3. @type {(a: any) => unknown} */
export const m3 = a => { const inner = /** @type {const} */ ({ x: 1, y: a }); const o = /** @type {const} */ ({ p: inner, q: inner, k: 1 }); const xs = /** @type {const} */ ([o]); return [xs, xs[0].p === xs[0].q] }

/** M3b. @type {(a: any) => unknown} */
export const m3b = a => { const inner = /** @type {const} */ ({ x: 1, y: a }); const xs = /** @type {const} */ ([{ p: inner, k: 1 }, { q: inner, k: 2 }]); return [xs, xs[0].p === xs[1].q] }

/** M4. @type {(a: any, b: any) => unknown} */
export const m4 = (a, b) => { const r = /** @type {const} */ ({ x: 1, y: a }); const s = /** @type {const} */ ({ x: 2, y: b }); const t = a === b ? r : s; const xs = /** @type {const} */ ([t, r, s]); return [xs, xs[0] === xs[1], xs[0] === xs[2]] }

/** M5a. @type {(a: any) => unknown} */
export const m5a = a => { const xs = /** @type {const} */ ([mk(a), mk(a)]); return [xs, xs[0] === xs[1]] }

/** M5b. @type {(a: any) => unknown} */
export const m5b = a => {
    /** @type {readonly unknown[]} */
    let xs = []
    let i = 0
    while (i < 3) {
        xs = [...xs, { i, y: a }]
        i = i + 1
    }
    return [xs, xs[0] === xs[1]]
}

/** M6. @type {(a: any) => unknown} */
export const m6 = a => { const r = /** @type {const} */ ({ x: 1, y: a }); const g = () => r; return [g() === g(), [g(), g()], g] }

/** M6b. @type {(a: any) => unknown} */
export const m6b = a => { const g = () => ({ x: 1, y: a }); return [g() === g(), [g(), g()]] }

/** M8a. @type {(a: any, b: any) => unknown} */
export const m8a = (a, b) => { const r = /** @type {const} */ ({ x: 1, y: [a] }); const xs = /** @type {const} */ ([r, r]); return [xs, xs[0] === xs[1], b.z] }

/** M8b. @type {(a: any, b: any) => unknown} */
export const m8b = (a, b) => { const r = /** @type {const} */ ({ x: a === b, y: [a] }); const g = () => r; return [g(), b.z, g()] }

/**
 * one literal evaluated twice, each a distinct object.
 * @type {(a: any) => unknown}
 */
export const mev = a => make(a) === make(a)

/**
 * a literal given round a group of functions that call each other.
 * @type {(a: any) => unknown}
 */
export const mrec = a => even(3, { v: a, w: 1 })

/**
 * literals that stay products: read field by field, never stored or compared.
 * @type {(a: any) => unknown}
 */
export const prod = a => sum({ p: 1, q: 2 }) + (a === 0 ? 1 : 0)

/**
 * a nested literal read through two fields.
 * @type {(a: any) => unknown}
 */
export const prodn = a => {
    const o = /** @type {const} */ ({ i: { v: 3 }, w: 4 })
    return a === 1 ? o.i.v : o.w
}

/** R1. @type {(a: any) => unknown} */
export const r1 = a => { const r = /** @type {const} */ ({ x: 1, y: a }); const xs = /** @type {const} */ ([r, r]); return [xs, xs[0] === xs[1]] }

/** R2. @type {(a: any) => unknown} */
export const r2 = a => { const r = /** @type {const} */ ({ x: 1, y: a }); return r === r }

/** R3. @type {(a: any) => unknown} */
export const r3 = a => { const r = /** @type {const} */ ({ x: 1, y: a }); const o = /** @type {const} */ ({ p: r, q: r }); return [o, o.p === o.q] }

/** R4. @type {(a: any) => unknown} */
export const r4 = a => { const r = /** @type {const} */ ({ x: 1, y: a }); return [r.x, r] }

/** R5. @type {(a: any) => unknown} */
export const r5 = a => { const r = /** @type {const} */ ({ x: 1 }); const s = /** @type {const} */ ({ x: 2 }); const t = a ? r : s; const xs = /** @type {const} */ ([t, t, r]); return [xs, xs[0] === xs[1], xs[0] === xs[2]] }

/** R6. @type {(a: any) => unknown} */
export const r6 = a => { const r = /** @type {const} */ ({ x: 1, y: a }); return a ? r : 0 }

/** R7. @type {(a: any) => unknown} */
export const r7 = a => ({ x: 1, y: a })

/** R8. @type {(a: any, b: any) => unknown} */
export const r8 = (a, b) => [{ c: a, p: a === b }]

/**
 * a literal given to a function that calls itself.
 * @type {(a: any) => unknown}
 */
export const rec = a => down(3, { v: a })

/** T0. @type {(a: any, b: any) => unknown} */
export const t0 = (a, b) => [task(a, b, a === b, true)]

/**
 * a literal given to a callee that is not known.
 * @type {(g: any, a: any) => unknown}
 */
export const uc = (g, a) => typeof g === 'function' ? g({ v: a }) : a

/**
 * a field that a computed key selects.
 * @type {(a: any, b: any) => unknown}
 */
export const uf = (a, b) => {
    /** @type {any} */
    const o = { x: { y: a }, z: 1 }
    const p = o[Number(b)]
    return p === a
}

/** W1. @type {(a: any, b: any) => unknown} */
export const w1 = (a, b) => [task(a, b, true, false), task(a, b, a === b, false)]

/** W2. @type {(a: any, b: any) => unknown} */
export const w2 = (a, b) => [task(BigInt(a), b.x, a === b, a.y)]

/** W3. @type {(a: any, b: any) => unknown} */
export const w3 = (a, b) => [taskOf(a, b), nested(b, a)]

/** W4. @type {(a: any, b: any) => unknown} */
export const w4 = (a, b) => [task(a, b, b.x === a, false)]

/** W5. @type {(a: any, b: any) => unknown} */
export const w5 = (a, b) => [task([a], `${typeof a}!`, b.x === a, false)]

/** W6. @type {(a: any, b: any) => unknown} */
export const w6 = (a, b) => {
    let i = 0
    let o = task(a, b, a === b, false)
    while (i < 3) {
        o = task(o.kind, i, o.context === b, true)
        i = i + 1
    }
    return [o, task(b, a, a === b, true)]
}

/** W7. @type {(a: any, b: any) => unknown} */
export const w7 = (a, b) => {
    const o = task(a, b, a === b, false)
    return [o, o]
}

/** W7b. @type {(a: any, b: any) => unknown} */
export const w7b = (a, b) => {
    const o = task(a, b, a === b, false)
    const p = task(a, b, a === b, false)
    return [o === o, o === p, [o][0] === o]
}

/** W8. @type {(a: any, b: any) => unknown} */
export const w8 = (a, b) => {
    const o = task(a, b, a === b, false)
    return [o]
}
