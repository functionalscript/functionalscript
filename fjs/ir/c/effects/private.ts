/**
 * Private types for [the marks of the functions of a module](./module.f.js).
 *
 * @module
 */

/** What a term may do: `0`, compute, `1`, read the state too, `2`, more. */
export type _Level = 0 | 1 | 2

/** What a term does itself, and the functions of the module that it calls. */
export type _Own = {
    readonly level: _Level
    readonly calls: readonly string[]
}
