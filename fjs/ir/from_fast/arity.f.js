/**
 * Missing, exact and extra arguments of L1's built-in methods. A missing
 * argument is `undefined`; extra arguments are evaluated left to right
 * and then dropped. JavaScript's answer follows from the method body:
 * `[1, 2].at()` is `1` because `undefined` is index `0`, and `filter()`
 * throws because the callback is `undefined`. `'abcd'.slice(1)` omits
 * the end. The [host proof](./proof.mjs) runs these as WASM against the
 * functions themselves, on release and debug heaps.
 *
 * @module
 */

/** The array `[1, 2]`, of `any` so a call may omit or add an argument. */
const pair = /** @type {any} */ ([1, 2])

/** The string `'ab'`, of `any`. */
const ab = /** @type {any} */ ('ab')

/** The string `'abcd'`, of `any`. */
const abcd = /** @type {any} */ ('abcd')

/** `[1, 2].at()`: a missing index is `undefined`, which is index `0`. @type {() => unknown} */
export const atMissing = () => pair.at()

/** `[1, 2].at(0)`. @type {() => unknown} */
export const atExact = () => pair.at(0)

/** `[1, 2].at(0, 9)`: the extra argument is dropped. @type {() => unknown} */
export const atExtra = () => pair.at(0, 9)

/** `'ab'.charCodeAt()`: a missing position is `undefined`, which is index `0`. @type {() => unknown} */
export const charMissing = () => ab.charCodeAt()

/** `'ab'.charCodeAt(0)`. @type {() => unknown} */
export const charExact = () => ab.charCodeAt(0)

/** `'ab'.charCodeAt(0, 9)`. @type {() => unknown} */
export const charExtra = () => ab.charCodeAt(0, 9)

/** `[1, 2].filter(x => x === 1)`. @type {() => unknown} */
export const filterExact = () => pair.filter(/** @type {(x: unknown) => boolean} */ (x => x === 1))

/** `[1, 2].filter(x => true, 9)`. @type {() => unknown} */
export const filterExtra = () => pair.filter(/** @type {(x: unknown) => boolean} */ (x => true), 9)

/** `[1, 2].every(x => true)`. @type {() => unknown} */
export const everyExact = () => pair.every(/** @type {(x: unknown) => boolean} */ (x => true))

/** `[1, 2].every(x => true, 9)`. @type {() => unknown} */
export const everyExtra = () => pair.every(/** @type {(x: unknown) => boolean} */ (x => true), 9)

/** `'abcd'.slice(1)`: a missing end. @type {() => unknown} */
export const sliceMissingEnd = () => abcd.slice(1)

/** `'abcd'.slice()`: a missing start and a missing end. @type {() => unknown} */
export const sliceMissing = () => abcd.slice()

/** `'abcd'.slice(1, 3)`. @type {() => unknown} */
export const sliceExact = () => abcd.slice(1, 3)

/** `'abcd'.slice(1, 3, 9)`. @type {() => unknown} */
export const sliceExtra = () => abcd.slice(1, 3, 9)

/** `[1, 2, 3].slice(1)`: a missing end on an array. @type {() => unknown} */
export const sliceArrayMissingEnd = () => /** @type {any} */ ([1, 2, 3]).slice(1)

/** `[1, 2].map(x => x)`. @type {() => unknown} */
export const mapExact = () => pair.map(/** @type {(x: unknown) => unknown} */ (x => x))

/** `[1, 2].map(x => x, 9)`. @type {() => unknown} */
export const mapExtra = () => pair.map(/** @type {(x: unknown) => unknown} */ (x => x), 9)

/** `[1, 2].concat()`. @type {() => unknown} */
export const concatMissing = () => pair.concat()

/** `[1, 2].concat([3])`. @type {() => unknown} */
export const concatExact = () => pair.concat([3])

/** `null`, of `any`, so a read of a member throws as JavaScript's does. */
const none = /** @type {any} */ (null)

/** A throw in an extra argument of `at`, evaluated and not dropped before it throws. @type {() => unknown} */
export const atExtraThrow = () => pair.at(0, none.x)

/** A throw in an extra argument of `slice`. @type {() => unknown} */
export const sliceExtraThrow = () => abcd.slice(1, 3, none.x)

/** `[1, 2].filter()`: the missing callback is `undefined`. @type {() => unknown} */
export const filterMissing = () => pair.filter()

/** `[1, 2].every()`: the missing callback is `undefined`. @type {() => unknown} */
export const everyMissing = () => pair.every()

/** `[1, 2].map()`: the missing callback is `undefined`. @type {() => unknown} */
export const mapMissing = () => pair.map()

/** `[1, 2].at(...[])`: a spread of no item is a missing index. @type {() => unknown} */
export const atSpreadMissing = () => pair.at(...[])

/** `[1, 2].at(...[0])`. @type {() => unknown} */
export const atSpreadExact = () => pair.at(...[0])

/** `[1, 2].at(...[0, 9])`: the extra spread item is evaluated and dropped. @type {() => unknown} */
export const atSpreadExtra = () => pair.at(...[0, 9])

/** `'abcd'.slice(...[1])`: a spread start and a missing end. @type {() => unknown} */
export const sliceSpreadMissingEnd = () => abcd.slice(...[1])

/** A throw in a spread extra of `at`. @type {() => unknown} */
export const atSpreadExtraThrow = () => pair.at(...[0, none.x])

/** `[1, 2].filter(...[])`: the missing callback is `undefined`. @type {() => unknown} */
export const filterSpreadMissing = () => pair.filter(...[])

/** The second of two arguments. @type {(a: unknown, b: unknown) => unknown} */
const second = (a, b) => b

/** How many arguments a call passed. @type {(...xs: readonly unknown[]) => number} */
const count = (...xs) => xs.length

/** `{ at: (a, b) => b }.at(1, 2)`: the own method sees both arguments. @type {() => unknown} */
export const ownAtExtra = () => /** @type {any} */ ({ at: second }).at(1, 2)

/** `{ at: (...xs) => xs.length }.at()`: the own method sees no argument, not one `undefined`. @type {() => unknown} */
export const ownAtMissing = () => /** @type {any} */ ({ at: count }).at()

/** `{ at: (...xs) => xs.length }.at(1)`: the own method sees the one argument. @type {() => unknown} */
export const ownAtExact = () => /** @type {any} */ ({ at: count }).at(1)

/** `{ at: (a, b) => b }.at(...[1, 2])`: a spread keeps both arguments for the own method. @type {() => unknown} */
export const ownAtSpreadExtra = () => /** @type {any} */ ({ at: second }).at(...[1, 2])

/** `{ filter: (...xs) => xs.length }.filter()`: the own method sees no argument. @type {() => unknown} */
export const ownFilterMissing = () => /** @type {any} */ ({ filter: count }).filter()

/** `{ map: (a, b) => b }.map(1, 2)`: a Method-path own member already sees both arguments. @type {() => unknown} */
export const ownMapExtra = () => /** @type {any} */ ({ map: second }).map(1, 2)

/** `{ map: (...xs) => xs.length }.map()`: a Method-path own member sees no argument. @type {() => unknown} */
export const ownMapMissing = () => /** @type {any} */ ({ map: count }).map()
