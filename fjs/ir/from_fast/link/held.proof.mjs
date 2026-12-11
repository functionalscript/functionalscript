/**
 * Host proof of the host's hold on admitted IR objects
 * ([host-held-roots.md](../../../../doc/sasha-gil/ir/host-held-roots.md),
 * defect A, contract E1 to E5): a program lowered with the IR heap, on the
 * release and the debug paged heaps, and a host that admits plain objects
 * with [`admitHostObjects`](../../l0/host/count/module.mjs), which roots
 * each, and releases them with `dropAdmitted`. A call that throws and the
 * host's `recover` run the recount; what the host holds must read back
 * after it, release must free it for reuse, and what an abandoned call made
 * must not grow the memory. The host brackets each call itself, `enter`
 * before and `leave` after a success, until the brackets move into the
 * export entries (no-Rust step 7, L3). The effect is the run on the host's
 * WebAssembly engine, through its imports.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { readFileSync } from 'node:fs'
import { assert, assertEq, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { check } from '../../check/module.f.js'
import { admitHostObjects, counting, dropAdmitted } from '../../l0/host/count/module.mjs'
import { lifetime } from '../../lifetime/module.f.js'
import { host as nativeHost } from '../../native/host/module.mjs'
import { irHeapSlot, withIrHeap } from '../../runtime/heap/bracket.mjs'
import { emitB } from '../../runtime/string/short.f.js'
import { emit } from '../../wasm/module.f.js'
import { layoutOf } from '../../wasm/testlib.mjs'
import { lower } from '../module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../testlib.f.js'
import { errorTable } from './module.f.js'

const here = (/** @type {string} */ path) => new URL(path, import.meta.url)

/** Reads of a held object, a call that throws, one that builds and abandons, a constant, and a host callback. */
const text = [
    "const kept = { s: 'ab' + 'cdefgh', list: [1, 2] }",
    '/** @type {(o: any) => any} */',
    'export const getYZ = o => o.y.z',
    '/** @type {(o: any) => any} */',
    'export const getA = o => o.a',
    '/** @type {(x: any) => any} */',
    'export const fail = x => x.q.r',
    '/** @type {(x: any) => any} */',
    "export const abandon = x => { const o = [x, { k: x, j: [x, 'ab' + 'cdefgh'] }]; return o[1].q.r }",
    '/** @type {() => any} */',
    'export const readKept = () => kept.s.length + kept.list[1]',
    '/** @type {(f: any) => any} */',
    'export const callOne = f => f(1)',
].join('\n')

/** The program, lowered over L1 with its objects in the IR heap, on the release paged heap or the debug one. */
const compiled = (/** @type {boolean} */ debug) => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/module.f.js'), 'utf8')))
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, debug, containers: true })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(program))))))))
}

const modules = [compiled(false), compiled(true)]

/** Whether `f` traps, as a misuse reaches an `unreachable`. @type {(f: () => unknown) => boolean} */
const traps = f => {
    try {
        f()
        return false
    } catch (e) {
        return e instanceof WebAssembly.RuntimeError
    }
}

/**
 * An instance of `module` on a counting host with the Heap bracket bound,
 * and a host that brackets each call: `enter` before, `leave` after a
 * success, the thrown value read and `recover` after a throw.
 *
 * @param {WebAssembly.Module} module
 */
const load = module => {
    const { data, scratch, entries } = layoutOf(module)
    const irHeap = irHeapSlot()
    const h = withIrHeap(counting([], data, entries, emitB, scratch), irHeap.bracket)
    const { exports } = new WebAssembly.Instance(module, {
        'fjs:l0': h.imports,
        'fjs:l1-native': nativeHost(h.read, h.made ?? h.own, h.fail),
    })
    assert(irHeap.bind(exports, k => `heap.${k}`))
    assert(assertNotNullish(h.bind)(exports))
    const init = /** @type {() => void} */ (exports.init)
    init()
    const leave = /** @type {() => void} */ (exports['heap.leave'])
    const memory = /** @type {WebAssembly.Memory} */ (h.imports.memory)
    /** The export `name` called with `args`: `['ok', value]` or `['threw', value]`. @type {(name: string, ...args: readonly bigint[]) => readonly [string, unknown]} */
    const call = (name, ...args) => {
        h.keep()
        try {
            const r = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])(...args)
            leave()
            const v = h.read(r)
            h.imports.drop(r)
            return ['ok', v]
        } catch (e) {
            if (h.has_thrown() === 0) { throw e }
            const t = h.thrown()
            const v = h.read(t)
            h.imports.drop(t)
            h.recover()
            return ['threw', v]
        }
    }
    /** Admits one value, outside any call. @type {(v: unknown) => import('../../l0/host/types.ts').Admitted} */
    const admit = v => admitHostObjects(exports, h.own, [v])[0]
    /** Releases one admitted value. @type {(a: import('../../l0/host/types.ts').Admitted) => void} */
    const release = a => dropAdmitted(exports, h.imports.drop, a)
    /** A call that throws, abandoning what it made. */
    const fail = () => assertEq(call('fail', h.own(1))[0], 'threw')
    return { h, exports, memory, call, admit, release, fail }
}

/** The address of a box's block. @type {(b: bigint) => bigint} */
const addressOf = b => BigInt.asUintN(64, b) & 0xFFFF_FFF8n

/** `f` on the release paged heap, then on the debug one. @type {(f: (l: ReturnType<typeof load>) => void) => () => void} */
const onBoth = f => () => { for (const m of modules) { f(load(m)) } }

export const proof = {
    // A nested object that the host holds reads back after repeated recovers, and its release frees it for reuse.
    held: onBoth(({ call, admit, release, fail }) => {
        const o = admit({ x: 1, y: { z: 3 } })
        assert(o.handle !== null)
        fail()
        fail()
        fail()
        assertEq(call('getYZ', o.box)[1], 3)
        release(o)
        // the last owner gone, the next admission of the same shape takes the same blocks
        const again = admit({ x: 1, y: { z: 3 } })
        assertEq(addressOf(again.box), addressOf(o.box))
        fail()
        assertEq(call('getYZ', again.box)[1], 3)
        release(again)
    }),
    // A held object thrown by a call stays held: the thrown value is the host's own copy, read before `recover`.
    thrownHeld: onBoth(({ call, admit, release }) => {
        const o = admit({ a: 1, y: { z: 3 } })
        assertEq(call('fail', o.box)[0], 'threw')
        assertEq(call('getA', o.box)[1], 1)
        release(o)
    }),
    // Two held objects: releasing one, then a recover, leaves the other.
    two: onBoth(({ call, admit, release, fail }) => {
        const a = admit({ a: 1, y: { z: 2 } })
        const b = admit({ a: 3, y: { z: 4 } })
        release(a)
        fail()
        assertEq(call('getYZ', b.box)[1], 4)
        release(b)
    }),
    // What an abandoned call made is reclaimed: many such calls do not grow the memory past the first, and a
    // constant, rooted at `init`, still reads back; a call after them succeeds.
    abandoned: onBoth(({ h, call, memory }) => {
        assertEq(call('abandon', h.own(1))[0], 'threw')
        const pages = memory.buffer.byteLength
        for (let i = 0; i < 50; i += 1) { assertEq(call('abandon', h.own(i))[0], 'threw') }
        assertEq(memory.buffer.byteLength, pages)
        assertEq(call('readKept')[1], 10)
    }),
    // A root taken while a call is open is that call's (E2): when the call is abandoned, `recover` revokes it, and
    // its release traps as stale; taken while the call returns, it holds.
    duringCall: onBoth(({ h, call, admit, release }) => {
        /** @type {import('../../l0/host/types.ts').Admitted | null} */
        let held = null
        /** @type {import('../../l0/host/types.ts').Admitted | null} */
        let revoked = null
        assertEq(call('callOne', h.own(() => { held = admit({ a: 5, y: { z: 6 } }); return 1 }))[1], 1)
        assertEq(call('callOne', h.own(() => { revoked = admit({ a: 7, y: { z: 8 } }); throw 'boom' }))[0], 'threw')
        // the callbacks set them, which the checker does not follow into the calls
        const kept = assertNotNullish(/** @type {import('../../l0/host/types.ts').Admitted | null} */ (held))
        const gone = assertNotNullish(/** @type {import('../../l0/host/types.ts').Admitted | null} */ (revoked))
        assertEq(call('getYZ', kept.box)[1], 6)
        release(kept)
        assert(traps(() => release(gone)))
    }),
}
