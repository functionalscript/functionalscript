/**
 * Host adapter that brackets an IR Heap's `enter` / `leave` / `note_throw` /
 * `recover` beside a counting host's keep/recover (and, when wired into
 * NaNVM, beside its mark stack). Pure host effect boundary — no business
 * logic. `note_throw` runs at throw recording / before `thrown()`; `recover`
 * revokes `mark+1..=at` from that snapshot (or admits-now on a misuse trap).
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
 * A mutable no-op bracket filled later by {@link bindIrHeap} after the
 * program instance exposes `heap.enter` / … (or bare `enter` on a heap-only
 * instance).
 *
 * @type {() => {
 *     enter: () => unknown
 *     leave: () => unknown
 *     note_throw: () => unknown
 *     recover: () => unknown
 * }}
 */
export const emptyIrHeap = () => ({
    enter: () => {},
    leave: () => {},
    note_throw: () => {},
    recover: () => {},
})

/**
 * Point `slot` at the instance's Heap bracket exports. Accepts linked
 * `heap.*` names or a bare arena instance's `enter` / `leave` / ….
 *
 * @type {(
 *     slot: {
 *         enter: () => unknown
 *         leave: () => unknown
 *         note_throw: () => unknown
 *         recover: () => unknown
 *     },
 *     exports: WebAssembly.Exports,
 * ) => boolean}
 */
export const bindIrHeap = (slot, exports) => {
    const enter = exports['heap.enter'] ?? exports.enter
    const leave = exports['heap.leave'] ?? exports.leave
    const noteThrow = exports['heap.note_throw'] ?? exports.note_throw
    const recover = exports['heap.recover'] ?? exports.recover
    if (typeof enter !== 'function' || typeof leave !== 'function'
        || typeof noteThrow !== 'function' || typeof recover !== 'function') {
        return false
    }
    slot.enter = /** @type {() => unknown} */ (enter)
    slot.leave = /** @type {() => unknown} */ (leave)
    slot.note_throw = /** @type {() => unknown} */ (noteThrow)
    slot.recover = /** @type {() => unknown} */ (recover)
    return true
}

/**
 * A counting host whose `keep` / `thrown` / `recover` also drive the Heap
 * bracket. `note_throw` runs when a throw is recorded (`fail` / `throw`) and
 * again-safe before `thrown()` materializes; `recover` does not re-snapshot
 * (misuse traps rely on recover's admits-now fallback). Success-path `leave`
 * is for nested NaNVM calls that use {@link bracketCall}; export-style
 * `keep` without `leave` matches today's testlib (fresh host per case).
 *
 * @type {(h: Counting, heap: IrHeapBracket) => Counting}
 */
export const withIrHeap = (h, heap) => {
    /** @type {() => void} */
    const note = () => { heap.note_throw() }
    return {
        ...h,
        imports: {
            ...h.imports,
            throw: box => {
                note()
                return h.imports.throw(box)
            },
        },
        keep: () => {
            h.keep()
            heap.enter()
        },
        fail: value => {
            note()
            h.fail(value)
        },
        thrown: () => {
            // Snapshot before materialization roots (testlib calls thrown then recover).
            note()
            return h.thrown()
        },
        recover: () => {
            // No note_throw: already noted on throw, or misuse uses admits-now.
            heap.recover()
            return h.recover()
        },
    }
}

/**
 * Run `body` under matching Heap enter/leave/recover.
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
        // Throw path should have noted at record time; misuse uses admits-now.
        heap.recover()
        throw e
    }
}
