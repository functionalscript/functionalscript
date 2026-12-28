/**
 * [L1](../../../../wasm/runtime/l1/module.f.js)'s bodies of member functions
 * that take the arguments one by one, so that a call makes no array of
 * them. L1's other body of a member function, `<name>Method`, takes the
 * array.
 *
 * @module
 *
 * @import { StringMap } from '../../../../types/object/types.ts'
 */

import { entry } from '../../../../types/object/entry/module.f.js'

/**
 * Each body: the member function, the number of its arguments, and the
 * body's name in L1. A call of the body passes exactly as many, since a
 * receiver of another kind gives its own member the arguments as the call
 * passed them.
 */
export const directBodies = /** @type {const} */ ([
    ['find', 1, 'find'],
    ['findIndex', 1, 'findIndex'],
    ['flatMap', 1, 'flatMap'],
    ['includes', 1, 'includes'],
    ['indexOf', 1, 'indexOf'],
    ['map', 1, 'map'],
    ['reduce', 2, 'reduceFrom'],
    ['reduceRight', 2, 'reduceRightFrom'],
    ['slice', 1, 'sliceFrom'],
    ['slice', 2, 'slice'],
    ['some', 1, 'some'],
    ['startsWith', 1, 'startsWith'],
])

/** @type {(name: string, count: number) => string} */
const keyOf = (name, count) => `${name}/${count}`

/** @type {StringMap<string>} */
const byCall = Object.fromEntries(directBodies.map(([name, count, body]) => [keyOf(name, count), body]))

/**
 * The name of L1's body of the member function `name` that takes `count`
 * arguments one by one, or `null` where it has none.
 *
 * @type {(name: string, count: number) => string | null}
 */
export const directOf = (name, count) => entry(byCall, keyOf(name, count)) ?? null
