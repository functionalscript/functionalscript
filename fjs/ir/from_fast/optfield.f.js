/**
 * A guarded call of an own record field: the call runs where the record
 * holds the field, and is skipped where it does not. The
 * [host proof](./proof.mjs) runs these as WASM against the functions
 * themselves.
 *
 * @module
 */

/** The field is present, so the guarded call answers `2`. @type {() => unknown} */
export const own = () => ({ f: /** @type {(x: any) => any} */ (x => x + 1) }).f?.(1)

/** The field is absent, so the guarded call is skipped. @type {() => unknown} */
export const missing = () => /** @type {any} */ ({ g: /** @type {(x: any) => any} */ (x => x) }).f?.(1)
