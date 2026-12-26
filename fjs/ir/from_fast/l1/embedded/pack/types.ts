/**
 * The type of [packed data](./module.f.js).
 *
 * @module
 */

/** A value as one text, and the values that the text has no spelling for. */
export type Packed = {
    /** The tokens, one a line, each value after its parts. */
    readonly text: string
    /** Numbers that are not safe integers, and strings with a line break. */
    readonly literals: readonly unknown[]
}
