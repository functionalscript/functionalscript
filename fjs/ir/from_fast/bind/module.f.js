/**
 * The statics and helpers that a program binds to L1's bodies, which
 * [the lowering](../module.f.js) reads by their ids: each static with the
 * body's name, the function's `length`, and whether the body takes the
 * arguments as an array; the helpers and those statics as one list; the
 * `length` of each; and the L1 bodies that each helper or static calls.
 *
 * @module
 */

import { helpers } from '../../../edag/module.f.js'

/**
 * The statics that a program binds to a body of L1, called or read as a
 * value: each with the body's name, the function's `length`, and whether
 * the body takes the arguments as an array, as L1's variadic operations
 * take them.
 *
 * @type {readonly (readonly [id: string, body: string, length: bigint, variadic: boolean])[]}
 */
export const boundStatics = [
    ['Object.keys', 'objectKeys', 1n, false], ['Object.values', 'objectValues', 1n, false],
    ['Object.entries', 'objectEntries', 1n, false], ['Object.fromEntries', 'objectFromEntries', 1n, false],
    ['Object.is', 'objectIs', 2n, false],
    ['Number.isFinite', 'numberIsFinite', 1n, false], ['Number.isNaN', 'numberIsNaN', 1n, false],
    ['Number.isInteger', 'numberIsInteger', 1n, false], ['Number.isSafeInteger', 'numberIsSafeInteger', 1n, false],
    ['Math.abs', 'mathAbs', 1n, false], ['Math.trunc', 'mathTrunc', 1n, false], ['Math.floor', 'mathFloor', 1n, false],
    ['Math.ceil', 'mathCeil', 1n, false], ['Math.sqrt', 'mathSqrt', 1n, false], ['Math.clz32', 'mathClz32', 1n, false], ['Math.imul', 'mathImul', 2n, false], ['Math.log2', 'mathLog2', 1n, false], ['Math.max', 'mathMax', 2n, true], ['Math.min', 'mathMin', 2n, true],
    ['Math.round', 'mathRound', 1n, false], ['Math.fround', 'mathFround', 1n, false],
    ['encodeURIComponent', 'encodeUriComponent', 1n, false],
    ['String.fromCharCode', 'fromCharCode', 1n, true],
]

/** The language's helpers and statics that a program binds to L1's bodies, called or read as a value. */
export const boundHelpers = /** @type {const} */ (['entry', 'hasEntry', 'structEq', 'refMap', 'slice', 'charCodeAt', ...boundStatics.map(([id]) => id)])

/**
 * The `length` of a bound helper or static: a static's from
 * {@link boundStatics}, a helper's from {@link helpers} of the EDAG, or
 * `2` where neither names it.
 *
 * @type {(id: string) => bigint}
 */
export const helperLength = id => boundStatics.find(([k]) => k === id)?.[2] ?? BigInt(helpers.find(([k]) => k === id)?.[1] ?? 2)

/**
 * The bodies of L1 that a bound helper or static calls: `entry`,
 * `hasEntry` and `structEq` their own, `refMap` those that read and set a map's trie,
 * `slice` L1's `sliceMethod`, `charCodeAt` its own, and a static the one
 * {@link boundStatics} names.
 *
 * @type {(id: string) => readonly string[]}
 */
export const helperBodies = id => id === 'refMap' ? ['refMapRead', 'refMapWrite']
    : id === 'slice' ? ['sliceMethod']
    : [boundStatics.find(([k]) => k === id)?.[1] ?? id]
