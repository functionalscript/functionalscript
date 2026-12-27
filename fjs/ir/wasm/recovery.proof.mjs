/**
 * One external handle per active entry. The ledger belongs to the host,
 * outside the client instances. Its separate live bit lets the test observe
 * the outcome even when the caller of release cannot know it.
 *
 * @import { Module } from '../types.ts'
 */

import { assert, assertEq, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { write } from '../../media/wasm/binary/write/module.f.js'
import { emit } from './module.f.js'
import { call, f64, fn, let_, mayFail, misuse, own, sealed, signature, trap } from '../module.f.js'
import { readyOf, wasmChecked } from '../pipeline/module.f.js'

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

const resource = sealed('External', 'handle')
const open = call('External', 'open', [])

/** @type {Module} */
const client = {
    imports: [['External', {
        abi: 'test:external',
        types: [['handle', { variants: ['handle'], carrier: 'i64' }]],
        functions: [
            ['open', signature([], resource)],
            ['send', mayFail(signature([own('h', resource)], f64))],
            ['callback', mayFail(signature([['h', resource]], f64))],
        ],
    }]],
    functions: [
        ['transfer', fn([], f64, () => call('External', 'send', [open]))],
        ['parent', fn([], f64, () => let_('h', open, h =>
            let_('child', call('External', 'callback', [h]), () => call('External', 'send', [h]))))],
        ['trap', fn([], f64, () => let_('h', open, () => trap('after open')))],
        ['misuse', fn([], f64, () => let_('h', open, () => misuse('after open')))],
    ],
    exports: ['transfer', 'parent', 'trap', 'misuse'],
}

const compiled = () => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyWasm(client))))))

const failure = new Error('provider failure')
const busy = new Error('outstanding obligation')
const stopped = new Error('poisoned domain')
const stale = new Error('invalid capability')
const uncertain = new Error('release failed')

/** @param {() => unknown} f */
const caught = f => {
    try { f() } catch (e) { return e }
    throw new Error('expected failure')
}

// Two domains, each with an outer and a reentrant slot. Slot numbers
// occupy the low two bits of a capability. Generations never wrap here.
const caller = 1
const provider = 2
const attempted = 3
const released = 4

const external = () => {
    const memory = new DataView(new WebAssembly.Memory({ initial: 1 }).buffer)
    /** @param {number} index */
    const slot = index => {
        const at = index * 16
        const generation = () => memory.getUint32(at)
        const owner = () => memory.getUint8(at + 4)
        const live = () => memory.getUint8(at + 5)
        const attempts = () => memory.getUint8(at + 6)
        const capability = () => BigInt(generation() * 4 + index)
        /** @param {bigint} h */
        const borrow = h => {
            if (h !== capability() || owner() !== caller) { throw stale }
        }
        return {
            owner, borrow, capability,
            available: () => owner() === 0 || owner() === released,
            state: () => [owner(), live(), attempts()],
            open: () => {
                assert(owner() === 0 || owner() === released)
                memory.setUint32(at, generation() + 1)
                memory.setUint8(at + 4, caller)
                memory.setUint8(at + 5, 1)
                memory.setUint8(at + 6, 0)
                return capability()
            },
            /** @param {bigint} h */
            accept: h => {
                borrow(h)
                memory.setUint8(at + 4, provider)
            },
            /** @param {number} authority @param {'ok' | 'before' | 'after'} fault */
            cleanup: (authority, fault) => {
                if (owner() !== authority) { return }
                memory.setUint8(at + 4, attempted)
                memory.setUint8(at + 6, attempts() + 1)
                if (fault === 'before') { throw uncertain }
                memory.setUint8(at + 5, 0)
                if (fault === 'after') { throw uncertain }
                memory.setUint8(at + 4, released)
            },
        }
    }
    return slot
}

/**
 * The fault is injected by the provider. Only the ledger transition
 * decides who now owes release. A normal error also consumes the owner.
 * @param {WebAssembly.Module} binary
 * @param {ReturnType<typeof external>} slot
 * @param {0 | 1} id
 * @param {'before' | 'after' | 'error' | 'success'} outcome
 * @param {'transfer' | 'trap' | 'misuse'} child
 */
const domain = (binary, slot, id, outcome, child) => {
    const control = new DataView(new ArrayBuffer(18))
    const poisoned = () => control.getUint8(0) !== 0
    const depth = () => control.getUint8(1)
    const current = () => slot(id * 2 + depth() - 1)
    /** @param {string} name @returns {number} */
    const enter = name => {
        if (poisoned()) { throw stopped }
        const f = instance.exports[name]
        assert(typeof f === 'function' && depth() < 2)
        if (!slot(id * 2 + depth()).available()) { throw busy }
        control.setUint8(1, depth() + 1)
        try {
            return f()
        } catch (e) {
            if (e === failure) { current().cleanup(caller, 'ok') }
            else { control.setUint8(0, 1) }
            throw e
        } finally {
            control.setUint8(1, depth() - 1)
        }
    }
    const imports = /** @type {const} */ ({
        open: () => {
            const h = current().open()
            control.setBigUint64(2 + (depth() - 1) * 8, h)
            return h
        },
        /** @param {bigint} h */
        send: h => {
            const local = current()
            local.borrow(h)
            if (outcome === 'before' || depth() === 2) { throw failure }
            local.accept(h)
            if (outcome === 'after') { throw failure }
            local.cleanup(provider, 'ok')
            return outcome === 'error' ? -1 : 42
        },
        /** @param {bigint} h */
        callback: h => {
            current().borrow(h)
            const e = caught(() => enter(child))
            // An inner trap must cross this callback even if the host caught it.
            if (poisoned()) {
                assert(e instanceof WebAssembly.RuntimeError)
                assertEq(slot(id * 2 + 1).owner(), caller)
                throw e
            }
            assert(e === failure)
            current().borrow(h)
            return 0
        },
    })
    const instance = new WebAssembly.Instance(binary, { 'test:external': imports })
    return {
        enter, poisoned,
        /** @param {'ok' | 'before' | 'after'} fault */
        dispose: fault => {
            assert(poisoned() && depth() === 0)
            // A failure in the child must not skip the parent's independent release.
            return [1, 0].flatMap(i => {
                try {
                    const local = slot(id * 2 + i)
                    const lease = control.getBigUint64(2 + i * 8)
                    if (lease !== 0n && lease === local.capability()) { local.cleanup(caller, fault) }
                    return []
                } catch (e) { return [e] }
            })
        },
    }
}

export const proof = /** @type {const} */ ({
    transfer: () => {
        const binary = compiled()
        for (const outcome of /** @type {const} */ (['before', 'after', 'error', 'success'])) {
            const slot = external()
            const d = domain(binary, slot, 0, outcome, 'transfer')
            const run = () => d.enter('transfer')
            if (outcome === 'before' || outcome === 'after') { assert(caught(run) === failure) }
            else { assertEq(run(), outcome === 'error' ? -1 : 42) }
            assert(!d.poisoned())
            if (outcome === 'after') {
                assertStructurallySame(slot(0).state(), [provider, 1, 0])
                assert(caught(run) === busy && !d.poisoned())
                assertStructurallySame(slot(0).state(), [provider, 1, 0])
                slot(0).cleanup(provider, 'ok')
                assert(caught(run) === failure && !d.poisoned())
                slot(0).cleanup(provider, 'ok')
            }
            assertStructurallySame(slot(0).state(), [released, 0, 1])
        }
    },
    replacement: () => {
        const binary = compiled()
        const slot = external()
        // Drop the only entry wrapper. No guarantee about GC timing is needed.
        assert(caught(() => domain(binary, slot, 0, 'success', 'trap').enter('trap')) instanceof WebAssembly.RuntimeError)
        const replacement = domain(binary, slot, 1, 'success', 'transfer')
        assertEq(replacement.enter('transfer'), 42)
        assertStructurallySame(slot(0).state(), [caller, 1, 0])
        slot(0).cleanup(caller, 'ok')
        assertStructurallySame(slot(0).state(), [released, 0, 1])
    },
    reentry: () => {
        const binary = compiled()
        const slot = external()
        const d = domain(binary, slot, 0, 'success', 'transfer')
        assertEq(d.enter('parent'), 42)
        assert(!d.poisoned())
        for (const i of [0, 1]) { assertStructurallySame(slot(i).state(), [released, 0, 1]) }
        for (const child of /** @type {const} */ (['trap', 'misuse'])) {
            const a = domain(binary, slot, 0, 'success', child)
            const b = domain(binary, slot, 1, 'after', 'transfer')
            assert(caught(() => b.enter('transfer')) === failure)
            assert(caught(() => a.enter('parent')) instanceof WebAssembly.RuntimeError)
            assert(caught(() => a.enter('transfer')) === stopped)
            for (const i of [0, 1]) { assertStructurallySame(slot(i).state(), [caller, 1, 0]) }
            assertStructurallySame(a.dispose('ok'), [])
            assertStructurallySame(a.dispose('ok'), [])
            for (const i of [0, 1]) { assertStructurallySame(slot(i).state(), [released, 0, 1]) }
            assert(!b.poisoned())
            assertStructurallySame(slot(2).state(), [provider, 1, 0])
            slot(2).cleanup(provider, 'ok')
        }
    },
    cleanup: () => {
        const binary = compiled()
        for (const fault of /** @type {const} */ (['before', 'after'])) {
            const slot = external()
            const d = domain(binary, slot, 0, 'success', 'misuse')
            const original = caught(() => d.enter('parent'))
            assert(original instanceof WebAssembly.RuntimeError)
            const errors = d.dispose(fault)
            assert(errors.length === 2 && errors.every(e => e === uncertain))
            assertStructurallySame(d.dispose('ok'), [])
            for (const i of [0, 1]) {
                assertStructurallySame(slot(i).state(), [attempted, fault === 'before' ? 1 : 0, 1])
            }
        }
    },
    staleDisposal: () => {
        const binary = compiled()
        const slot = external()
        const old = domain(binary, slot, 0, 'success', 'trap')
        assert(caught(() => old.enter('parent')) instanceof WebAssembly.RuntimeError)
        assertStructurallySame(old.dispose('ok'), [])
        const next = domain(binary, slot, 0, 'success', 'trap')
        assert(caught(() => next.enter('parent')) instanceof WebAssembly.RuntimeError)
        assertStructurallySame(old.dispose('ok'), [])
        for (const i of [0, 1]) { assertStructurallySame(slot(i).state(), [caller, 1, 0]) }
        assertEq(next.dispose('before').length, 2)
        assertStructurallySame(old.dispose('ok'), [])
        const replacement = domain(binary, slot, 0, 'success', 'trap')
        assert(caught(() => replacement.enter('transfer')) === busy && !replacement.poisoned())
        for (const i of [0, 1]) { assertStructurallySame(slot(i).state(), [attempted, 1, 1]) }
    },
    stale: () => {
        const slot = external()
        const old = slot(0).open()
        slot(0).cleanup(caller, 'ok')
        const next = slot(0).open()
        assert(caught(() => slot(0).accept(old)) === stale)
        assert(caught(() => slot(1).borrow(next)) === stale)
        const foreign = slot(2).open()
        assert(caught(() => slot(2).borrow(next)) === stale)
        slot(2).borrow(foreign)
        slot(0).borrow(next)
        for (const i of [0, 2]) { slot(i).cleanup(caller, 'ok') }
    },
})
