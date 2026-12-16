/**
 * Host proof of the host's recovery after a call of the program that
 * traps (S3, Sasha 2026-12-16): on the release and the debug paged heaps,
 * on the contract host as the loader loads a program as well as on the test
 * host with the Heap bracket, the host's `recover` leaves no entry that
 * the trap abandoned open in the IR heap.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { readFileSync } from 'node:fs'
import { assert, assertEq, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { check } from '../../check/module.f.js'
import { jsHost, jsTestHost } from '../../host/js/module.mjs'
import { loadProgram } from '../../l0/host/load.mjs'
import { lifetime } from '../../lifetime/module.f.js'
import { irHeapSlot, withIrHeap } from '../../runtime/heap/bracket.mjs'
import { emitB } from '../../runtime/string/short.f.js'
import { emit } from '../../wasm/module.f.js'
import { layoutOf } from '../../wasm/testlib.mjs'
import { lower } from '../module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../testlib.f.js'
import { errorTable } from './module.f.js'

const here = (/** @type {string} */ path) => new URL(path, import.meta.url)

/** A read of a string, a bigint step, a call that throws and one that builds and abandons what it made. */
const text = [
    '/** @type {(x: any) => any} */',
    'export const len = x => x.length + x[3]',
    '/** @type {(x: any) => any} */',
    'export const next = x => x + 1n',
    '/** @type {(x: any) => any} */',
    'export const fail = x => x.q.r',
    '/** @type {(x: any) => any} */',
    "export const abandon = x => { const o = [x, { k: x, j: [x, 'ab' + 'cdefgh'] }]; return o[1].q.r }",
].join('\n')

/** The program, lowered over L1 with its objects in the IR heap, on the release paged heap or the debug one. @type {(debug: boolean) => WebAssembly.Module} */
const compiled = debug => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/module.f.js'), 'utf8')))
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, debug })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(program))))))))
}

/** The release program, then the debug one, each compiled once. */
const modules = [compiled(false), compiled(true)]

/**
 * What a proof needs of a loaded program: its exports, its host, and a
 * `recover` after a throw that the host read.
 *
 * @typedef {{ readonly exports: WebAssembly.Exports, readonly host: import('../../l0/host/types.ts').ContractHost }} Loaded
 */

/**
 * The program on the contract host, loaded as the loader loads a program: the host's `recover` alone, which also
 * gives up what a trapped call abandoned in the IR heap, with no bracket of the caller's.
 *
 * @type {(module: WebAssembly.Module) => Loaded}
 */
const onContract = module => loadProgram((values, { data, scratch, entries }) => jsHost(values, data, entries, emitB, scratch))(module)

/**
 * The program on the test host with the Heap bracket bound, as the host proofs of the IR heap load it.
 *
 * @type {(module: WebAssembly.Module) => Loaded}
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
 * @type {(l: Loaded, name: string, ...args: readonly bigint[]) => readonly [string, unknown]}
 */
const call = ({ exports, host }, name, ...args) => {
    try {
        const r = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])(...args)
        const v = host.read(r)
        host.drop(r)
        return ['ok', v]
    } catch (e) {
        if (host.has_thrown?.() !== 1) { throw e }
        const t = assertNotNullish(host.thrown)()
        const v = host.read(t)
        host.drop(t)
        host.recover()
        // nothing that the trapped call opened is left open in the IR heap
        assertEq(/** @type {() => number} */ (exports['heap.depth'])(), 0)
        return ['threw', v]
    }
}

/** Throws and abandoning calls, each with recovery after it. @type {(l: Loaded) => void} */
const churn = l => {
    for (let i = 0; i < 20; i += 1) {
        assertEq(call(l, 'fail', l.host.own(i))[0], 'threw')
        assertEq(call(l, 'abandon', l.host.own(i))[0], 'threw')
    }
}

/** `f` on each heap and each host. @type {(f: (l: Loaded) => void) => () => void} */
const onAll = f => () => {
    for (const m of modules) {
        f(onContract(m))
        f(onTest(m))
    }
}

export const proof = {
    // each `recover` gives up the entries that its trap left open (`call` checks the Heap's depth after it), so a
    // call after many throws runs at depth 0 as the first did
    recovers: onAll(l => {
        churn(l)
        churn(l)
    }),
}
