/**
 * Host adapter that brackets an IR Heap's `enter` / `leave` / `note_throw` /
 * `recover` beside a counting host's keep/recover (and, when wired into
 * NaNVM, beside its mark stack). Pure host effect boundary — no business
 * logic. `note_throw` runs at throw recording / before `thrown()`; `recover`
 * revokes `mark+1..=at` from that snapshot (or admits-now on a misuse trap).
 *
 * @import { Counting } from '../../l0/host/types.ts'
 * @import { IrHeapBracket, IrHeapSlot } from './types.ts'
 */

/** A bracket of no-ops. @type {IrHeapBracket} */
const noop = {
    enter: () => {},
    leave: () => {},
    note_throw: () => {},
    recover: () => {},
    depth: () => 0,
    recover_to: () => {},
}

/**
 * A slot whose bracket forwards to no-ops until `bind` points it at the
 * instance's Heap exports: a program that links the Heap exports
 * `heap.depth` and `heap.recover_to`, and an arena compiled alone exports
 * `enter`, `leave`, `note_throw`, `recover`, `depth` and `recover_to`.
 * A missing bracket stays a no-op. The bracket's members stay readonly;
 * only the slot's own cell changes, once the instance is made.
 *
 * @type {() => IrHeapSlot}
 */
export const irHeapSlot = () => {
    let to = noop
    return {
        bracket: {
            enter: () => to.enter(),
            leave: () => to.leave(),
            note_throw: () => to.note_throw(),
            recover: () => to.recover(),
            depth: () => to.depth(),
            recover_to: d => to.recover_to(d),
        },
        bind: (exports, name) => {
            const depth = exports[name('depth')]
            const recover_to = exports[name('recover_to')]
            if (typeof depth !== 'function' || typeof recover_to !== 'function') { return false }
            /** @type {(k: 'enter' | 'leave' | 'note_throw' | 'recover') => () => unknown} */
            const pick = k => typeof exports[name(k)] === 'function'
                ? /** @type {() => unknown} */ (exports[name(k)])
                : noop[k]
            to = {
                enter: pick('enter'),
                leave: pick('leave'),
                note_throw: pick('note_throw'),
                recover: pick('recover'),
                depth: () => /** @type {number} */ (depth()),
                recover_to: d => recover_to(d),
            }
            return true
        },
    }
}

/**
 * A counting host whose `keep` / `thrown` / `recover` also drive the Heap
 * bracket. A linked program notes an IR throw itself; `note_throw` runs
 * here only where the instance still exports it, for a host throw and for
 * a standalone heap. `recover` does not re-snapshot (a misuse trap uses
 * recover's admits-now fallback). The program's entries enter and leave
 * the Heap themselves (L3), so `keep` enters nothing and `recover`, which
 * the host calls only at its top, gives up every mark that the trap
 * abandoned (`recover_to(0)`).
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
            heap.recover_to(0)
            return h.recover()
        },
    }
}
