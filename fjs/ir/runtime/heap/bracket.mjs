/**
 * Host adapter that brackets an IR Heap's `enter` / `leave` / `note_throw` /
 * `recover` beside a counting host's keep/recover (and, when wired into
 * NaNVM, beside its mark stack). Pure host effect boundary — no business
 * logic. A linked program notes an IR throw itself, so the slot's
 * `note_throw` is a no-op; a standalone heap still exports it, and the host
 * calls it before `thrown()`. `recover` revokes roots born after the mark
 * and up to the admit count noted at the throw. A root the host takes after
 * the throw survives. A misuse trap uses the admit count at recovery.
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
 * instance's Heap exports. A program that links the Heap exports
 * `heap.depth` and `heap.recover_to` and none of the four brackets; those
 * brackets stay no-ops, and the program notes an IR throw itself. An arena
 * compiled alone exports `enter`, `leave`, `note_throw`, `recover`,
 * `depth` and `recover_to`, and `bind` takes all six. Any other set answers
 * false and leaves the bracket as it was. The bracket's members stay
 * readonly; only the slot's own cell changes, once the instance is made.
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
            const enter = exports[name('enter')]
            const leave = exports[name('leave')]
            const note_throw = exports[name('note_throw')]
            const recover = exports[name('recover')]
            const linked = enter === undefined && leave === undefined && note_throw === undefined && recover === undefined
            const standalone = typeof enter === 'function' && typeof leave === 'function' && typeof note_throw === 'function' && typeof recover === 'function'
            if (!linked && !standalone) { return false }
            to = {
                enter: standalone ? /** @type {() => unknown} */ (enter) : noop.enter,
                leave: standalone ? /** @type {() => unknown} */ (leave) : noop.leave,
                note_throw: standalone ? /** @type {() => unknown} */ (note_throw) : noop.note_throw,
                recover: standalone ? /** @type {() => unknown} */ (recover) : noop.recover,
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
