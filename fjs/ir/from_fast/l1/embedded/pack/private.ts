/**
 * Types private to the packing of data.
 *
 * @module
 */

/** What is left to write: a value, and whether its parts are written. */
export type _Items = { readonly first: readonly [value: unknown, ended: boolean], readonly tail: _Items } | null

/** The values read, the last one first. */
export type _Stack = { readonly first: unknown, readonly tail: _Stack } | null
