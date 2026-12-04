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
 * A bracket that a host makes before the program's instance: `bracket`
 * forwards to no-ops until `bind` points it at the instance's Heap exports,
 * each under the name that `name` gives. `bind` answers whether the instance
 * exports all four; where it does not, the bracket is left as it was.
 */
export type IrHeapSlot = {
    readonly bracket: IrHeapBracket
    readonly bind: (exports: WebAssembly.Exports, name: (k: string) => string) => boolean
}
