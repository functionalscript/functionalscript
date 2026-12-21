/**
 * `===` and `!==` of a value and a string literal, which the lowering
 * matches once by kind and compares by the native row `stringEqual`. The
 * [host proof](./proof.mjs) runs these as WASM against the functions
 * themselves.
 *
 * @module
 */

/** Strings that differ from `'frame'` in length, in one unit, in kind, or not at all. */
const near = /** @type {const} */ (['frame', 'fram', 'framf', 'frames', '', 'é€😀', 'Frame'])

/** Values of every kind beside the strings. */
const kinds = /** @type {const} */ ([undefined, null, true, 0, NaN, 5n, [], {}, ['frame']])

/** A literal on the right. @type {(x: unknown) => boolean} */
export const right = x => x === 'frame'

/** A literal on the left. @type {(x: unknown) => boolean} */
export const left = x => 'frame' === x

/** `!==` of a literal. @type {(x: unknown) => boolean} */
export const unlike = x => x !== 'frame'

/** The empty literal, and one beyond ASCII. @type {(x: unknown) => readonly boolean[]} */
export const edges = x => [x === '', x === 'é€😀', '' !== x]

/** Each of the strings and kinds against literals. @type {() => readonly (readonly boolean[])[]} */
export const each = () => [...near, ...kinds].map(x => [x === 'frame', x !== 'frame', 'é€😀' === x, x === ''])

/** A `switch` over a string tag. @type {(x: unknown) => number} */
const tagOf = x => {
    switch (x) {
        case 'frame': { return 1 }
        case 'fram': { return 2 }
        case '': { return 3 }
        case 'é€😀': { return 4 }
        default: { return 0 }
    }
}

/** The `switch` of each value. @type {() => readonly number[]} */
export const tags = () => [...near, ...kinds].map(tagOf)

/** A string known as a string where it is compared. @type {(x: unknown) => boolean | null} */
export const narrowed = x => typeof x === 'string' ? x === 'frame' : null

/** A number compared with a string literal: never equal. @type {() => readonly boolean[]} */
export const number = () => [/** @type {unknown} */ (1 + 2) === '3', /** @type {unknown} */ (1 + 2) !== '3']

/** Two literals. @type {() => readonly boolean[]} */
export const literals = () => [/** @type {string} */ ('a') === 'a', /** @type {string} */ ('a') === 'b']
