/**
 * What the host proofs of the IR heap share: a heap's exports seen by
 * address, as the proofs that predate H4d's boxes call them. `alloc`
 * answers a token, an `i64` that the JavaScript API gives as a `bigint`,
 * whose address is its low 32 bits, and `dup`, `drop`, `free`, `check` and
 * `type_of` take a box, so this view turns an address into a box of no tag
 * and no kind, and a token into its address; every other export is the
 * heap's own.
 */

/**
 * The view by address of the heap exports `exports`.
 *
 * @param {WebAssembly.Exports} exports
 */
export const byAddress = exports => {
    /** @typedef {(b: bigint) => unknown} OfBox */
    const e = /** @type {{ readonly [k: string]: OfBox } & { readonly alloc: (t: number, n: number) => bigint }} */ (/** @type {unknown} */ (exports))
    /** @type {(name: string) => (p: number) => unknown} */
    const of = name => p => e[name](BigInt(p))
    return {
        ...exports,
        alloc: /** @type {(t: number, n: number) => number} */ ((t, n) => Number(e.alloc(t, n) & 0xFFFF_FFFFn)),
        dup: of('dup'),
        drop: of('drop'),
        free: of('free'),
        check: of('check'),
        type_of: of('type_of'),
    }
}
