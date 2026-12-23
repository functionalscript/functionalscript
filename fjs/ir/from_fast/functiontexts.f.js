/**
 * Programs that read the text of a function: one of the module, one with a
 * capture, a member of a group and a static of the language, through
 * `String`, a template literal, `+`, `join` and `toString`. Every function
 * of a program has one text, not JavaScript's, so the
 * [host proof](./proof.mjs) holds what each answers.
 *
 * @module
 */

/** @type {(x: number) => number} */
const double = x => x * 2

/** @type {(k: number) => boolean} */
const isEven = k => k === 0 ? true : isOdd(k - 1)

/** @type {(k: number) => boolean} */
const isOdd = k => k === 0 ? false : isEven(k - 1)

/** One text through each conversion that reads it. @type {() => readonly unknown[]} */
export const conversions = () => [String(double), `<${double}>`, '' + double, double.toString(), [double, [double]].join('|')]

/** A closure, two members of a group and a static. @type {() => readonly unknown[]} */
export const kinds = () => {
    /** @type {(a: unknown) => (x: unknown) => readonly unknown[]} */
    const pair = a => x => [a, x]
    return [String(pair(1)), String(isEven), String(isOdd), String(Object.keys)]
}

/** A function whose text is read and which is called. @type {() => readonly unknown[]} */
export const called = () => {
    const big = /** @type {const} */ ('a string that is too long to be a short one')
    /** @type {(x: string) => string} */
    const f = x => x + big
    return [String(f).length, f('y')]
}
