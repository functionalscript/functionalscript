/**
 * The FunctionalScript original of the language's helper `structEq` in a
 * program: the compiler reads the body below, the text of
 * [`fjs/types/object/struct_eq`](../../types/object/struct_eq/module.f.js),
 * as the helper itself, which the lowering binds to L1's body of the same
 * name, called or read as a value. The [host proof](./proof.mjs) lowers
 * this text as [closures.f.js](./closures.f.js) is lowered, and runs it as
 * WASM against the functions themselves.
 *
 * @module
 *
 * @import { _StructEqStack } from '../../types/object/struct_eq/private.ts'
 * @import { Entry } from '../../types/object/types.ts'
 */

/** @type {(a: unknown, b: unknown) => boolean} */
const structEq = (a, b) => {
    /** @type {_StructEqStack<unknown, Entry<unknown>>} */
    let pending = { tag: 'value', a, b, n: undefined }
    while (pending !== undefined) {
        /** @type {NonNullable<_StructEqStack<unknown, Entry<unknown>>>} */
        const frame = pending
        pending = frame.n
        if (frame.tag !== 'value') {
            const i = frame.i
            if (i === frame.a.length) { continue }
            /** @type {_StructEqStack<unknown, Entry<unknown>>} */
            const next = i + 1 === frame.a.length ? pending : { ...frame, i: i + 1 }
            if (frame.tag === 'array') {
                pending = { tag: 'value', a: frame.a[Number(i)], b: frame.b[Number(i)], n: next }
            } else {
                const left = frame.a[Number(i)]
                const right = frame.b[Number(i)]
                if (left[0] !== right[0]) { return false }
                pending = { tag: 'value', a: left[1], b: right[1], n: next }
            }
            continue
        }
        const x = frame.a
        const y = frame.b
        if (Object.is(x, y)) { continue }
        if (x === null || typeof x !== 'object' || y === null || typeof y !== 'object') { return false }
        if (x instanceof Array) {
            if (!(y instanceof Array) || x.length !== y.length) { return false }
            pending = { tag: 'array', a: x, b: y, i: 0, n: pending }
        } else {
            if (y instanceof Array) { return false }
            const left = Object.entries(x)
            const right = Object.entries(y)
            if (left.length !== right.length) { return false }
            pending = { tag: 'object', a: left, b: right, i: 0, n: pending }
        }
    }
    return true
}

/** A call of `structEq`. @type {(a: any, b: any) => boolean} */
export const equal = (a, b) => structEq(a, b)

/** The helper read as a value is one function, of two parameters, that answers as its call does. @type {(a: any) => readonly unknown[]} */
export const asValue = a => {
    const f = /** @type {(a: unknown, b?: unknown) => boolean} */ (structEq)
    return [f === structEq, f.length, f(a, a), f([a], [a]), f({ a }, { b: a }), f(a)]
}

/** A value of `n` arrays, each the last item of the one around it. @type {(n: number) => unknown} */
const nested = n => {
    /** @type {unknown} */
    let r = []
    for (let i = 0; i < n; i = i + 1) { r = [i, r] }
    return r
}

/** Values nested deep and values that share what they hold. @type {() => readonly boolean[]} */
export const deep = () => [
    structEq(nested(1000), nested(1000)), structEq(nested(1000), nested(1001)),
    structEq([nested(3), nested(4), 1], [nested(3), nested(4), 1]), structEq([nested(3), nested(4), 1], [nested(3), nested(4), 2]),
]
