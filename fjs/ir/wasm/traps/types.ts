/**
 * The type of a module's `fjs.traps` section, as
 * [the codec](./module.f.js) writes and reads it.
 *
 * @module
 */

/**
 * A trap site of a module: the function that holds it and its reason,
 * such as `['String.unit_at', 'not a value']`.
 */
export type Site = readonly [where: string, reason: string]
