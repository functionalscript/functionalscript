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

/** The bracket's exports, as the arena names them. */
const names = /** @type {const} */ (['enter', 'leave', 'note_throw', 'recover'])

/** A bracket of no-ops. @type {IrHeapBracket} */
const noop = {
    enter: () => {},
    leave: () => {},
    note_throw: () => {},
    recover: () => {},
}

/**
 * A slot whose bracket forwards to no-ops until `bind` points it at the
 * instance's Heap exports: a program that links the Heap exports them as
 * `linkedHeapName` names them, `heap.enter`, and an arena compiled alone
 * under its own names, `enter`. The bracket's members stay readonly; only
 * the slot's own cell changes, once the instance is made.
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
        },
        bind: (exports, name) => {
            const found = names.map(k => exports[name(k)])
            if (!found.every(f => typeof f === 'function')) { return false }
            const [enter, leave, note_throw, recover] = /** @type {readonly (() => unknown)[]} */ (/** @type {unknown} */ (found))
            to = { enter, leave, note_throw, recover }
            return true
        },
    }
}

/**
 * A counting host whose `keep` / `thrown` / `recover` also drive the Heap
 * bracket. `note_throw` runs when a throw is recorded (`fail` / `throw`) and
 * again-safe before `thrown()` materializes; `recover` does not re-snapshot
 * (misuse traps rely on recover's admits-now fallback). Testlib uses a fresh
 * host per case, so successful export calls need no `leave` here.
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
