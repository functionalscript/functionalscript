/**
 * Host adapter that brackets an IR Heap's `enter` / `leave` / `recover`
 * beside a counting host's keep/recover (and, when wired into NaNVM, beside
 * its mark stack). Pure host effect boundary — no business logic.
 *
 * @import { Counting } from '../../l0/host/types.ts'
 */

/**
 * Heap exports the host calls for admit-birth marks and recount depth.
 *
 * @typedef {{
 *     readonly enter: () => unknown
 *     readonly leave: () => unknown
 *     readonly recover: () => unknown
 * }} IrHeapBracket
 */

/**
 * A counting host whose `keep` / `recover` also drive `heap.enter` /
 * `heap.recover`. Success-path `leave` is for nested NaNVM calls that use
 * {@link bracketCall}; export-style `keep` without `leave` matches today's
 * testlib (fresh host per case).
 *
 * @type {(h: Counting, heap: IrHeapBracket) => Counting}
 */
export const withIrHeap = (h, heap) => ({
    ...h,
    keep: () => {
        h.keep()
        heap.enter()
    },
    recover: () => {
        const freed = h.recover()
        heap.recover()
        return freed
    },
})

/**
 * Run `body` under matching Heap + optional NaNVM enter/leave/recover.
 * Used when a nested host call needs a successful `leave`.
 *
 * @type {(heap: IrHeapBracket, body: () => unknown) => unknown}
 */
export const bracketCall = (heap, body) => {
    heap.enter()
    try {
        const v = body()
        heap.leave()
        return v
    } catch (e) {
        heap.recover()
        throw e
    }
}
