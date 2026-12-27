/**
 * Types of the persistent map from small whole numbers.
 *
 * @module
 */

/** A branch's four children, or the four values of a last branch; `null` where nothing is set. */
export type IndexBranch<T> = readonly [IndexNode<T>, IndexNode<T>, IndexNode<T>, IndexNode<T>]

export type IndexNode<T> = null | T | IndexBranch<T>

/**
 * A map from whole numbers, `0 <= i < 2 ** 31`, to values that are not
 * `null`. `bits` is how many low bits of an index the levels below the root
 * read, two for each. Treat it as a handle and
 * use the module's operations.
 */
export type IndexMap<T> = {
    readonly bits: number
    readonly root: IndexNode<T>
}
