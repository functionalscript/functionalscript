/**
 * Host adapter that brackets an IR Heap's `enter` / `leave` / `note_throw` /
 * `recover` beside a counting host's keep/recover (and, when wired into
 * NaNVM, beside its mark stack). Pure host effect boundary — no business
 * logic. Call `note_throw` before materializing a thrown value that may
 * root; `recover` revokes `mark+1..=at` from that snapshot.
 *
 * @import { Counting } from '../../l0/host/types.ts'
 */

/**
 * Heap exports the host calls for admit-birth marks and recount depth.
 *
 * @typedef {{
 *     readonly enter: () => unknown
 *     readonly leave: () => unknown
 *     readonly note_throw: () => unknown
 *     readonly recover: () => unknown
 * }} IrHeapBracket
 */

/**
 * A counting host whose `keep` / `recover` also drive `heap.enter` /
 * `heap.note_throw` / `heap.recover`. Success-path `leave` is for nested
 * NaNVM calls that use {@link bracketCall}; export-style `keep` without
 * `leave` matches today's testlib (fresh host per case).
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
        heap.note_throw()
        heap.recover()
        return h.recover()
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
        heap.note_throw()
        heap.recover()
        throw e
    }
}
