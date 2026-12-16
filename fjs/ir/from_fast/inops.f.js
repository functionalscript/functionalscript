/**
 * The `in` operator of a program, of keys the parser admits: a call of
 * L1's `inOperator`, the common runtime's `in` body. The
 * [host proof](./proof.mjs) runs these as WASM against the functions
 * themselves on every value. On a value that is not an object, JavaScript
 * throws its own `TypeError` and the common runtime, which L1 follows,
 * `in: not an object`, so these test the kind first; the L1 proof checks
 * the throw against the common runtime.
 *
 * @module
 */

/** Each kind of key: a name, an index and `length`. @type {(o: any) => unknown} */
export const has = o => typeof o === 'object' && o !== null || typeof o === 'function' ? ['a' in o, '0' in o, 'length' in o] : null

/** `in` as a condition. @type {(o: any) => unknown} */
export const guarded = o => typeof o === 'object' && o !== null && 'f' in o ? 1 : 0
