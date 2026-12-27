/**
 * Host proof that what the host's `own` admits into the IR heap stays the
 * host's until its `drop` (S3, Sasha 2026-12-16): a long string and a long
 * bigint that `own` answered, held while calls throw, abandon what they
 * made, and the host recovers, read back the same after them, on the
 * release and the debug paged heaps, and on the contract host as the loader
 * loads a program as well as on the test host with the Heap bracket. Each
 * `own` holds its owner in a root entry that no call owns, and the host's
 * `drop` gives it back; the host's `recover` leaves no entry that a trap
 * abandoned open in the IR heap.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 *
 * @import { _Loaded } from './private.ts'
 */

import { readFileSync } from 'node:fs'

import { assert, assertEq, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { admitHostObjects, contractFactory, dropAdmitted, jsHost } from '../../host/js/module.mjs'
import { jsTestHost } from '../../host/js/test/module.mjs'
import { loadProgram } from '../../l0/host/load.mjs'
import { irHeapSlot, withIrHeap } from '../../runtime/heap/bracket.mjs'
import { emitB } from '../../runtime/string/short.f.js'
import { emit } from '../../wasm/module.f.js'
import { layoutOf } from '../../wasm/testlib.mjs'
import { lower } from '../module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../testlib.f.js'
import { readL1 } from '../bundle/module.mjs'
import { errorTable } from './module.f.js'
import { readyOf, wasmChecked } from '../../pipeline/module.f.js'

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

const here = (/** @type {string} */ path) => new URL(path, import.meta.url)

/** Reads of strings, bigints, arrays and objects, identity, calls of nested host functions, a call that throws and one that builds and abandons what it made. */
const text = [
    '/** @type {(x: any) => any} */',
    'export const len = x => x.length + x[3]',
    '/** @type {(x: any) => any} */',
    'export const next = x => x + 1n',
    '/** @type {(x: any) => any} */',
    'export const fail = x => x.q.r',
    '/** @type {(x: any) => any} */',
    "export const abandon = x => { const o = [x, { k: x, j: [x, 'ab' + 'cdefgh'] }]; return o[1].q.r }",
    '/** @type {(x: any) => any} */',
    'export const ident = x => x',
    '/** @type {(x: any, y: any) => any} */',
    'export const same = (x, y) => x === y',
    '/** @type {(x: any) => any} */',
    'export const sharedItems = x => x[0] === x[1]',
    '/** @type {(o: any) => any} */',
    'export const getA = o => o.a',
    '/** @type {(o: any) => any} */',
    'export const callF = o => o.f(21) + o.g[0](1)',
    '/** @type {(f: any) => any} */',
    'export const answer = f => f(0)',
    '/** @type {(x: any) => any} */',
    'export const adder = x => y => x + y',
].join('\n')

/** The program, lowered over L1 with its objects in the IR heap, on the release paged heap or the debug one. @type {(debug: boolean) => WebAssembly.Module} */
const compiled = debug => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(readL1())
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, debug })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyWasm(program))))))
}

/** The release program, then the debug one, each compiled once. */
const modules = /** @type {const} */ ([compiled(false), compiled(true)])

/**
 * The program on the contract host, loaded as the loader loads a program: the host's `recover` alone, which also
 * gives up what a trapped call abandoned in the IR heap, with no bracket of the caller's.
 *
 * @type {(module: WebAssembly.Module) => _Loaded}
 */
const onContract = module => loadProgram(contractFactory(emitB))(module)

/**
 * The program on the test host with the Heap bracket bound, as the host proofs of the IR heap load it.
 *
 * @type {(module: WebAssembly.Module) => _Loaded}
 */
const onTest = module => {
    const { data, scratch, entries } = layoutOf(module)
    const slot = irHeapSlot()
    const host = withIrHeap(jsTestHost([], data, entries, emitB, scratch), slot.bracket)
    const { exports } = new WebAssembly.Instance(module, { 'fjs:host': host.imports })
    assert(slot.bind(exports, k => `heap.${k}`))
    assert(assertNotNullish(host.bind)(exports))
    const init = /** @type {() => void} */ (exports.init)
    init()
    host.keep()
    return { exports, host }
}

/**
 * The export `name` called with `args`: `['ok', value]`, or `['threw', value]`
 * once the host read the thrown value and recovered.
 *
 * @type {(l: _Loaded, name: string, ...args: readonly bigint[]) => readonly [string, unknown]}
 */
const call = ({ exports, host }, name, ...args) => {
    try {
        const r = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])(...args)
        const v = host.take(r)
        host.drop(r)
        return ['ok', v]
    } catch (e) {
        if (host.has_thrown?.() !== 1) { throw e }
        const t = assertNotNullish(host.thrown)()
        const v = host.take(t)
        host.drop(t)
        host.recover()
        // nothing that the trapped call opened is left open in the IR heap
        assertEq(/** @type {() => number} */ (exports['heap.depth'])(), 0)
        return ['threw', v]
    }
}

/** Throws and abandoning calls, each with recovery after it, on new owners of the host's that the calls borrow. @type {(l: _Loaded) => void} */
const churn = l => {
    for (let i = 0; i < 20; i += 1) {
        assertEq(call(l, 'fail', l.host.own(i))[0], 'threw')
        // the call borrows its argument: the host still owns it after the throw, and drops it
        const x = l.host.own(`zyxwvutsrqponmlkjihgfedcba${i}`.repeat(3))
        assertEq(call(l, 'abandon', x)[0], 'threw')
        l.host.drop(x)
    }
}

/** `f` on each heap and each host. @type {(f: (l: _Loaded) => void) => () => void} */
const onAll = f => () => {
    for (const m of modules) {
        f(onContract(m))
        f(onTest(m))
    }
}

const long = 'abcdefghijklmnopqrstuvwxyz'.repeat(3)

/** How many owners of a long string the host can hold at once: each takes a root entry until the table is full. @type {(l: _Loaded) => number} */
const capacity = l => {
    /** @type {bigint[]} */
    const owners = []
    try {
        for (;;) { owners.push(l.host.own(long)) }
    } catch {
        for (const o of owners) { l.host.drop(o) }
    }
    return owners.length
}

/** The handle of a cell of the host's, which the host counts up as it makes cells. @type {(b: bigint) => bigint} */
const handleOf = b => (BigInt.asUintN(64, b) >> 2n) & 0x3fff_ffff_ffffn

/** A value as text, bigints too, to compare what reads back. @type {(v: unknown) => string} */
const shown = v => JSON.stringify(v, (_, x) => typeof x === 'bigint' ? `${x}n` : x)

/** `f` on each heap, on the contract host alone: the test host keeps its cells of the host's values. @type {(f: (l: _Loaded) => void) => () => void} */
const onContractOnly = f => () => {
    for (const m of modules) { f(onContract(m)) }
}

/** A value of each kind that the contract host admits, nested. */
const nested = () => ({ s: long, b: -(2n ** 200n), list: [1, 'ab', [2n, { deep: long }]], o: { x: null, y: true } })

/** Proofs of the contract host's `own`, which admits strings, bigints, arrays and objects into the IR heap. */
const admission = /** @type {const} */ ({
    // what `own` admits reads back the same through the program, and the heap is back to its baseline after `drop`
    roundTrip: onContractOnly(l => {
        const room = capacity(l)
        for (const v of [long, 2n ** 300n, -(3n ** 90n), [1, long, [2n ** 100n]], nested()]) {
            const o = l.host.own(v)
            churn(l)
            assertEq(shown(call(l, 'ident', o)[1]), shown(v))
            l.host.drop(o)
        }
        assertEq(capacity(l), room)
    }),
    // a value that one admission meets twice is one value of the IR's
    sharedItems: onContractOnly(l => {
        const inner = /** @type {const} */ ({ k: long })
        const o = l.host.own([inner, inner])
        assertEq(call(l, 'sharedItems', o)[1], true)
        l.host.drop(o)
    }),
    // two admissions of one host value are two snapshots, and a later change of the host's value reaches neither
    snapshots: onContractOnly(l => {
        /** @type {{ a: number, list: string[] }} */
        const v = { a: 1, list: [long] }
        const x = l.host.own(v)
        const y = l.host.own(v)
        v.a = 2
        v.list.push('more')
        assertEq(call(l, 'same', x, y)[1], false)
        assertEq(call(l, 'same', x, x)[1], true)
        assertEq(call(l, 'getA', x)[1], 1)
        assertEq(shown(call(l, 'ident', y)[1]), shown({ a: 1, list: [long] }))
        l.host.drop(x)
        churn(l)
        assertEq(call(l, 'getA', y)[1], 1)
        l.host.drop(y)
    }),
    // a value that holds itself is refused, and the admission gives back all that it made
    cycle: onContractOnly(l => {
        const room = capacity(l)
        /** @type {unknown[]} */
        const a = [long, { s: long }]
        a.push(a)
        /** @type {unknown} */
        let refused = null
        try { l.host.own(a) } catch (e) { refused = e }
        assertEq(refused, 'fjs:l0 host: admission of a value that holds itself')
        assertEq(capacity(l), room)
    }),
    // an item that is refused part way, a bigint past the IR's limit of `2^15` limbs, rolls back what the pass made, again and again
    partial: onContractOnly(l => {
        const memory = /** @type {WebAssembly.Memory} */ (l.host.imports.memory)
        const room = capacity(l)
        const refuse = () => {
            /** @type {unknown} */
            let refused = null
            try { l.host.own([long, { s: long, n: [long] }, 2n ** (32n * 0x8001n)]) } catch (e) { refused = e }
            assert(refused !== null)
        }
        refuse()
        const size = memory.buffer.byteLength
        for (let i = 0; i < 20; i += 1) { refuse() }
        assertEq(memory.buffer.byteLength, size)
        assertEq(capacity(l), room)
    }),
    // a host function that an admission puts into a value of the IR's is the IR's from then on: the IR giving the
    // value back, after the call or when a later value is refused, leaves no owner of the host's behind (Codex P2 on
    // #4689)
    functionsGiven: onContractOnly(l => {
        const host = /** @type {const} */ ({ drop: l.host.drop, memory: l.host.imports.memory })
        const base = shown(l.host.live())
        const f = () => 1
        for (let i = 0; i < 3; i += 1) {
            /** @type {unknown} */
            let refused = null
            try { admitHostObjects(l.exports, l.host.own, [{ f }, [f], 2n ** (32n * 0x8001n)], host) } catch (e) { refused = e }
            assert(refused !== null)
            l.host.recover()
            assertEq(shown(l.host.live()), base)
            for (const a of admitHostObjects(l.exports, l.host.own, [{ f }, [f, f]], host)) { dropAdmitted(l.exports, l.host.drop, a) }
            assertEq(shown(l.host.live()), base)
        }
    }),
    // where the root table is full, an admitted container is given back whole before the refusal
    rootRefused: onContractOnly(l => {
        const room = capacity(l)
        /** @type {bigint[]} */
        const owners = []
        for (let i = 1; i < room; i += 1) { owners.push(l.host.own(long)) }
        const last = l.host.own(nested())
        /** @type {unknown} */
        let refused = null
        try { l.host.own(nested()) } catch (e) { refused = e }
        assert(refused instanceof WebAssembly.RuntimeError)
        // a read takes a root entry too: one owner is given back first
        for (const o of owners) { l.host.drop(o) }
        assertEq(shown(call(l, 'ident', last)[1]), shown(nested()))
        l.host.drop(last)
        assertEq(capacity(l), room)
    }),
    // a function of the host's that `own` answered stays the host's across throws and recovery, until its `drop`
    functionOwner: onContractOnly(l => {
        const before = l.host.live().length
        const f = l.host.own((/** @type {number} */ x) => [x, long])
        churn(l)
        assertEq(shown(call(l, 'answer', f)[1]), shown([0, long]))
        churn(l)
        l.host.drop(f)
        churn(l)
        assertEq(l.host.live().length, before)
    }),
    // an entry that answers a function the host owns answers one more owner of its cell: the host takes it, and
    // dropping it leaves the owner that `own` answered kept through recovery (Codex P1 on #4689)
    functionIdentity: onContractOnly(l => {
        const before = l.host.live().length
        const f = l.host.own((/** @type {number} */ x) => [x, long])
        const r = /** @type {(x: bigint) => bigint} */ (l.exports['ident'])(f)
        assertEq(r, f)
        const g = /** @type {(x: number) => unknown} */ (l.host.take(r))
        assertEq(shown(g(1)), shown([1, long]))
        l.host.drop(r)
        churn(l)
        assertEq(shown(call(l, 'answer', f)[1]), shown([0, long]))
        l.host.drop(f)
        churn(l)
        assertEq(l.host.live().length, before)
    }),
    // a function of the host's is the same JavaScript function wherever it comes back: `read` of its owner, `take`
    // of an entry's result that answers it alone or from an admitted container, and `read` of that container; and
    // `read` takes no owner, so the host's cells are back at their baseline once each owner is dropped once
    functionSameness: onContractOnly(l => {
        const before = l.host.live().length
        const f = (/** @type {number} */ x) => [x, long]
        const of = l.host.own(f)
        assert(l.host.read(of) === f)
        assert(l.host.read(of) === f)
        const r = /** @type {(x: bigint) => bigint} */ (l.exports['ident'])(of)
        assert(l.host.take(r) === f)
        l.host.drop(r)
        const o = l.host.own({ a: f, list: [f] })
        const a = /** @type {(x: bigint) => bigint} */ (l.exports['getA'])(o)
        assert(l.host.take(a) === f)
        l.host.drop(a)
        const read = /** @type {{ readonly a: unknown, readonly list: readonly unknown[] }} */ (l.host.read(o))
        assert(read.a === f && read.list[0] === f)
        churn(l)
        assert(l.host.read(of) === f)
        assertEq(shown(call(l, 'answer', of)[1]), shown([0, long]))
        l.host.drop(o)
        l.host.drop(of)
        churn(l)
        assertEq(l.host.live().length, before)
    }),
    // functions of the host's in an admitted container stay the host's, called through it, and are given back with it
    functions: onContractOnly(l => {
        const before = l.host.live().length
        const o = l.host.own({ f: (/** @type {number} */ x) => x * 2, g: [(/** @type {number} */ x) => x + 1] })
        churn(l)
        assertEq(call(l, 'callF', o)[1], 44)
        l.host.drop(o)
        l.host.keep()
        assertEq(l.host.live().length, before)
    }),
    // no cell of the host's holds a string, a bigint, an array or an object, not even for a moment: a cell's handle
    // is the next one the host makes, so a function owned after admissions, reads and a host function's answers
    // gets the handle after the one owned before them
    noCells: onContractOnly(l => {
        const g = l.host.own(() => [long, { s: long, b: 2n ** 300n }])
        const before = l.host.own(() => 0)
        /** @type {bigint[]} */
        const owners = [long, 2n ** 300n, -(2n ** 90n), nested(), [long, { a: long }]].map(v => l.host.own(v))
        for (const o of owners) { call(l, 'ident', o) }
        assertEq(shown(call(l, 'answer', g)[1]), shown([long, { s: long, b: 2n ** 300n }]))
        churn(l)
        const after = l.host.own(() => 1)
        assertEq(handleOf(after), handleOf(before) + 1n)
        for (const o of [...owners, g, before, after]) { l.host.drop(o) }
    }),
    // the contract host takes no first values: its loader factory refuses some rather than lose them
    noFirstValues: () => {
        assertEq(jsHost().first.length, 0)
        /** @type {unknown} */
        let refused = null
        try { loadProgram(contractFactory(emitB))(assertNotNullish(modules[0]), [long]) } catch (e) { refused = e }
        assertEq(refused, 'fjs:l0 host: the contract host takes no first values')
    },
    // before the program is bound there is no IR heap: the contract host refuses a value that only it holds
    beforeBind: () => {
        const h = jsHost()
        for (const v of [long, 2n ** 300n, [1], { a: 1 }]) {
            /** @type {unknown} */
            let refused = null
            try { h.own(v) } catch (e) { refused = e }
            assertEq(refused, 'fjs:l0 host: own of a value that only the IR heap holds, before the program is bound')
        }
        assertEq(h.own(1), h.own(1))
    },
})

export const proof = /** @type {const} */ ({
    admission,
    // each `recover` gives up the entries that its trap left open (`call` checks the Heap's depth after it), so a
    // call after many throws runs at depth 0 as the first did
    recovers: onAll(l => {
        churn(l)
        churn(l)
    }),
    // an owner that `own` answered outlives throws, abandoned calls and the recovery after them, until its `drop`
    ownedOutlivesThrows: onAll(l => {
        const s = l.host.own(long)
        const b = l.host.own(2n ** 200n)
        assertEq(call(l, 'len', s)[1], '78d')
        churn(l)
        assertEq(call(l, 'len', s)[1], '78d')
        assertEq(call(l, 'next', b)[1], 2n ** 200n + 1n)
        l.host.drop(s)
        l.host.drop(b)
        churn(l)
    }),
    // two owners of the same value, each its own: dropping one leaves the other
    twoOwners: onAll(l => {
        const s = l.host.own(long)
        const t = l.host.own(long)
        churn(l)
        l.host.drop(s)
        churn(l)
        assertEq(call(l, 'len', t)[1], '78d')
        l.host.drop(t)
    }),
    // after every owner is dropped, the IR heap holds what it held before: as many owners as before fit in the
    // root table, and a round of owning, throwing and dropping grows no memory once the heap has warmed up
    balanced: onAll(l => {
        const memory = /** @type {WebAssembly.Memory} */ (l.host.imports.memory)
        const room = capacity(l)
        const round = () => {
            const owners = /** @type {const} */ ([l.host.own(long), l.host.own(long), l.host.own(2n ** 200n), l.host.own(-(3n ** 100n))])
            churn(l)
            for (const o of owners) { l.host.drop(o) }
            churn(l)
        }
        round()
        const size = memory.buffer.byteLength
        for (let i = 0; i < 3; i += 1) { round() }
        assertEq(memory.buffer.byteLength, size)
        assertEq(capacity(l), room)
    }),
    // where the root table is full, `own` is refused and gives back what it admitted; the owners it answered
    // before stay the host's and read back
    rootRefused: onAll(l => {
        const room = capacity(l)
        /** @type {bigint[]} */
        const owners = []
        /** @type {unknown} */
        let refused = null
        while (refused === null) {
            try { owners.push(l.host.own(long)) } catch (e) { refused = e }
        }
        assert(refused instanceof WebAssembly.RuntimeError)
        assertEq(owners.length, room)
        const last = assertNotNullish(owners.pop())
        l.host.drop(last)
        assertEq(call(l, 'len', assertNotNullish(owners[0]))[1], '78d')
        for (const o of owners) { l.host.drop(o) }
        assertEq(capacity(l), room)
    }),
    // `read` changes no owner: an owner that `own` answered reads back as often as the host likes, and its one
    // `drop` gives its root entry back (Codex P2 on #4688); an entry's result that is not taken is refused
    readOwned: onAll(l => {
        const room = capacity(l)
        const s = l.host.own(long)
        assertEq(l.host.read(s), long)
        assertEq(l.host.read(s), long)
        churn(l)
        assertEq(l.host.read(s), long)
        l.host.drop(s)
        assertEq(capacity(l), room)
        const b = l.host.own(2n ** 200n)
        const r = /** @type {(x: bigint) => bigint} */ (l.exports['next'])(b)
        /** @type {unknown} */
        let refused = null
        try { l.host.read(r) } catch (e) { refused = e }
        assertEq(refused, 'fjs:l0 host: read of a value of the IR that the host does not hold: take a result first')
        assertEq(l.host.take(r), 2n ** 200n + 1n)
        assertEq(l.host.read(r), 2n ** 200n + 1n)
        l.host.drop(r)
        l.host.drop(b)
        assertEq(capacity(l), room)
    }),
    // an entry that answers its argument answers one more owner of it, with the same bits: the host takes it, and
    // dropping it leaves the owner that `own` answered, through throws and recovery, until its own `drop`
    takeIdentity: onAll(l => {
        const room = capacity(l)
        const s = l.host.own(long)
        const r = /** @type {(x: bigint) => bigint} */ (l.exports['ident'])(s)
        assertEq(r, s)
        assertEq(l.host.take(r), long)
        l.host.drop(r)
        churn(l)
        assertEq(call(l, 'len', s)[1], '78d')
        assertEq(l.host.read(s), long)
        l.host.drop(s)
        assertEq(capacity(l), room)
    }),
    // a thrown value that the host takes is the host's as a result is: it outlives the recovery after the throw
    // and further throws, reads back the same, and its one `drop` gives its root entry back
    thrownTaken: onAll(l => {
        const room = capacity(l)
        const x = l.host.own(long)
        /** @type {bigint | null} */
        let t = null
        try {
            /** @type {(x: bigint) => bigint} */ (l.exports['fail'])(x)
        } catch (e) {
            if (l.host.has_thrown?.() !== 1) { throw e }
            t = assertNotNullish(l.host.thrown)()
        }
        const thrown = assertNotNullish(t)
        const v = l.host.take(thrown)
        l.host.recover()
        churn(l)
        assertEq(l.host.read(thrown), v)
        l.host.drop(thrown)
        l.host.drop(x)
        assertEq(capacity(l), room)
    }),
    // where the root table is full, `take` is refused and gives back the owner it was given, as a refused `own`
    // does: no root entry and no count is left half taken (a round of refusals grows no memory, with no recount
    // between them to repair a count left behind), and the owners held before stay the host's
    takeRefused: onAll(l => {
        const memory = /** @type {WebAssembly.Memory} */ (l.host.imports.memory)
        const room = capacity(l)
        const big = long.repeat(10000)
        const round = () => {
            const s = l.host.own(big)
            /** @type {bigint[]} */
            const owners = []
            try {
                for (;;) { owners.push(l.host.own(long)) }
            } catch { /* the root table is full */ }
            const r = /** @type {(x: bigint) => bigint} */ (l.exports['ident'])(s)
            /** @type {unknown} */
            let refused = null
            try { l.host.take(r) } catch (e) { refused = e }
            assert(refused instanceof WebAssembly.RuntimeError)
            for (const o of owners) { l.host.drop(o) }
            assertEq(l.host.read(s), big)
            l.host.drop(s)
        }
        round()
        const size = memory.buffer.byteLength
        for (let i = 0; i < 4; i += 1) { round() }
        assertEq(memory.buffer.byteLength, size)
        assertEq(capacity(l), room)
    }),
    // a function of the IR's that an entry answers is one JavaScript function for as long as the host holds it:
    // `take`, every later `read`, and the `take` of one more owner of it with the same bits answer the same one,
    // through throws and recovery, and it works until the last `drop`
    irFunctionSameness: onAll(l => {
        const room = capacity(l)
        const x = l.host.own(2n ** 100n)
        const r = /** @type {(x: bigint) => bigint} */ (l.exports['adder'])(x)
        l.host.drop(x)
        const g = /** @type {(y: bigint) => unknown} */ (l.host.take(r))
        assert(l.host.read(r) === g)
        const s = /** @type {(x: bigint) => bigint} */ (l.exports['ident'])(r)
        assert(l.host.take(s) === g)
        churn(l)
        assert(l.host.read(r) === g)
        l.host.drop(s)
        assertEq(g(1n), 2n ** 100n + 1n)
        assert(l.host.read(r) === g)
        l.host.drop(r)
        assertEq(capacity(l), room)
    }),
})
