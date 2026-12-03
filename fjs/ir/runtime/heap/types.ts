/**
 * Host-facing Heap bracket exports for admit-birth marks and recount depth
 * (`enter` / `leave` / `note_throw` / `recover`). Named here — not as a
 * file-scope `@typedef` in an authored `.mjs`.
 *
 * @module
 */

/**
 * Heap exports the host calls for admit-birth marks and recount depth.
 */
export type IrHeapBracket = {
    readonly enter: () => unknown
    readonly leave: () => unknown
    readonly note_throw: () => unknown
    readonly recover: () => unknown
}

/**
 * A bracket that a host makes before the program's instance and fills from
 * its exports once the instance is made.
 */
export type IrHeapSlot = { -readonly [K in keyof IrHeapBracket]: IrHeapBracket[K] }
