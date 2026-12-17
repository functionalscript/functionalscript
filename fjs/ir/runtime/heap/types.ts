/**
 * Host-facing Heap bracket exports for admit-birth marks and recount depth
 * (`enter` / `leave` / `note_throw` / `recover`). Named here — not as a
 * file-scope `@typedef` in an authored `.mjs`.
 *
 * @module
 */

/**
 * Heap calls the host makes for admit-birth marks and recount depth.
 * A linked program exports `depth` and `recover_to`. A standalone heap
 * also exports the brackets.
 */
export type IrHeapBracket = {
    readonly enter: () => unknown
    readonly leave: () => unknown
    readonly note_throw: () => unknown
    readonly recover: () => unknown
    /** How many entries are open (L3): a host reads it before it calls one. */
    readonly depth: () => number
    /** `recover` of the call that the host made at depth `d`, after its trap (L3). */
    readonly recover_to: (d: number) => unknown
}

/**
 * A bracket that a host makes before the program's instance: `bracket`
 * forwards to no-ops until `bind` points it at the instance's Heap exports,
 * each under the name that `name` gives. `bind` answers true for a linked
 * program, which exports `depth` and `recover_to` and none of `enter`,
 * `leave`, `note_throw` and `recover`, and for a standalone heap, which
 * exports all six. Any other set answers false and leaves the bracket as
 * it was.
 */
export type IrHeapSlot = {
    readonly bracket: IrHeapBracket
    readonly bind: (exports: WebAssembly.Exports, name: (k: string) => string) => boolean
}
