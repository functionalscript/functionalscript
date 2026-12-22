/**
 * Function literals that are called where they are made: which ones the
 * lowering inlines at their one call, so that no closure is built for them.
 *
 * @module
 *
 * @import { BindingId, Function as FastFunction, Statement, Value } from '../../../js/ast/types.ts'
 */

import { unwrapped } from '../flow/module.f.js'

/**
 * How often a region reads a binding: as the callee of a call with no
 * spread, outside a loop, and in any other way.
 *
 * @type {(b: BindingId, x: unknown) => readonly [calls: number, others: number]}
 */
const reads = (b, x) => {
    if (typeof x !== 'object' || x === null) { return [0, 0] }
    if (x instanceof Array) {
        if (x[0] === 'ref') { return [0, x[1] === b ? 1 : 0] }
        const [calls, others] = readsAll(b, x)
        if (x[0] === 'loop') { return [0, calls + others] }
        if (x[0] !== '()' || !(x[1] instanceof Array) || x[1][0] !== 'ref' || x[1][1] !== b) { return [calls, others] }
        /** @type {readonly unknown[]} */
        const items = x[2]
        return items.some(i => i instanceof Array && i[0] === '...') ? [calls, others] : [calls + 1, others - 1]
    }
    return readsAll(b, Object.values(x))
}

/** {@link reads} of each of `xs`, added. @type {(b: BindingId, xs: readonly unknown[]) => readonly [calls: number, others: number]} */
const readsAll = (b, xs) => xs.reduce((/** @type {readonly [number, number]} */ [calls, others], x) => {
    const [c, o] = reads(b, x)
    return /** @type {const} */ ([calls + c, others + o])
}, /** @type {readonly [number, number]} */ ([0, 0]))

/** Whether a function neither calls itself nor belongs to a group, so that a copy of its body ends. @type {(f: FastFunction) => boolean} */
const alone = f => f.self === null && f.group === undefined

/**
 * The function literal that an argument is, where the function it is given
 * to, whose parameter is `b`, reads that parameter once, as the callee of a
 * call outside a loop; `null` for any other argument. A closure for it would
 * be built, called once and dropped.
 *
 * @type {(f: FastFunction, b: BindingId, v: Value | undefined) => FastFunction | null}
 */
export const calledOnce = (f, b, v) => {
    if (!(v instanceof Array) || v[0] !== 'function' || !alone(v[1])) { return null }
    const [calls, others] = reads(b, f.body)
    return calls === 1 && others === 0 ? v[1] : null
}

/**
 * The function literal that a function answers with, and the statements
 * before it, where they only define bindings, so that nothing leaves the
 * body before its end; `null` for any other, and for one that calls itself.
 *
 * @type {(f: FastFunction) => readonly [statements: readonly Statement[], answer: FastFunction] | null}
 */
export const answered = ({ self, body: { statements, exit } }) => {
    if (self !== null || exit[0] !== 'return') { return null }
    const [around, v] = unwrapped(exit[2])
    const all = [...statements, ...around]
    return v instanceof Array && v[0] === 'function' && alone(v[1]) && all.every(s => s[0] === 'define') ? [all, v[1]] : null
}
