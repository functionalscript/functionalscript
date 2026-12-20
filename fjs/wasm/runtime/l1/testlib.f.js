/**
 * Fixtures that the proofs of more than one of L1's submodules share.
 *
 * @module
 */

/** A function value. @type {(a: unknown) => unknown} */
export const f = a => a

/** Each argument as passed: the own member a method's call of an object reaches. @type {(...xs: readonly unknown[]) => unknown} */
export const all = (...xs) => xs

/** Strings that the read members run over. @type {readonly unknown[]} */
export const readStrings = ['', 'abcab', 'a\u{1F600}b\uD800', '\uDC00\uD83D', '\uD800y', 'undefined1null']

/** Argument lists: none, an explicit `undefined`, every kind of position, and searches. @type {readonly (readonly unknown[])[]} */
export const readArgLists = [
    [], [undefined], [undefined, undefined], ['a'], ['b', 1], ['ab', -2], [NaN], [NaN, NaN], [1], [-1], [-2], [0, 2], [1, -1], [-Infinity], [Infinity],
    [2, undefined], [undefined, 1], ['1', '3'], [1.5, 0], [-0], [0, -0], [1, 1, 'x', 'y'], [0, 0, 'z'], [-1, 9, 'w'], [3, Infinity], [9, -9],
    [[1], [2, [3]]], [[3, [4]], 'x', null], [null], [null, 2], ['', 5], ['', -1], ['\uD800'], ['ab', 3], ['\u{1F600}', 1], [true], [{ toString: () => 'b' }, { valueOf: () => 1 }],
]

/** An object whose own members of L1's method names each answer the arguments as passed. */
export const ownReads = /** @type {const} */ ({
    includes: all, indexOf: all, lastIndexOf: all, slice: all, concat: all, join: all, flat: all, with: all, toReversed: all, toSpliced: all,
    charAt: all, codePointAt: all, substring: all, startsWith: all, endsWith: all, toSorted: all,
    replace: all, replaceAll: all, split: all, repeat: all, padStart: all, padEnd: all, trim: all, trimStart: all, trimEnd: all,
    isWellFormed: all, toWellFormed: all, toUpperCase: all, toLowerCase: all,
    toFixed: all, toExponential: all, toPrecision: all,
})

/** An item whose string throws. */
export const throwingString = /** @type {const} */ ({ toString: () => { throw 'boom' } })
