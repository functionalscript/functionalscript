/**
 * Host proof of `make_function` in the IR heap ([module.f.js](./module.f.js))
 * on the host's WebAssembly engine: Any's module that holds function
 * values, String's heap module and a heap, each compiled from the IR,
 * share the host's memory and meet through the Heap's imports. On the
 * debug paged heap, which counts its live blocks and traps on a freed
 * one, and on the release paged heap: a frame of one owner, whose items
 * move into the function, and a frame that the caller holds too, whose
 * items the function copies, each leave every item where its owners can
 * read it, and no block behind.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 *
 * @import { Module } from '../../types.ts'
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { emit } from '../../wasm/module.f.js'
import { hostOf, layoutOf } from '../../wasm/testlib.mjs'
import { UNDEFINED, isIrStringBits } from '../box/module.f.js'
import { irHeapSlot, withIrHeap } from '../heap/bracket.mjs'
import { checkedPaged, paged } from '../heap/module.f.js'
import { withHeap as strings } from '../string/heap.f.js'
import { pack } from '../string/short.f.js'
import { checkedWithFunctions, withFunctions } from './module.f.js'
import { readyOf, wasmChecked } from '../../pipeline/module.f.js'

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

/** A module's WebAssembly module, after the lifetime pass, compiled once. @type {(m: Module) => WebAssembly.Module} */
const compile = m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyWasm(m))))))

const stringModule = compile(strings)

/** The short box of a text of a few units. @type {(text: string) => bigint} */
const short = text => BigInt.asIntN(64, assertOk(pack(Array.from({ length: text.length }, (_, k) => text.charCodeAt(k)))))

/**
 * Each step on the heap `heapModule` with Any's module `anyModule`: every
 * block that a step makes is dropped by its end, and on a heap that counts
 * its blocks the count is back where the step began.
 *
 * @type {(heapModule: WebAssembly.Module, anyModule: WebAssembly.Module) => void}
 */
const steps = (heapModule, anyModule) => {
    // The host reserves the module's data segment and scratch, as `fjs.layout` asks.
    const { data, scratch, entries } = layoutOf(anyModule)
    const raw = hostOf([], data, entries, scratch)
    const { memory } = raw.imports
    const heap = new WebAssembly.Instance(heapModule, { 'fjs:l0': { memory } }).exports
    const init = /** @type {() => void} */ (heap.init)
    init()
    const irHeap = irHeapSlot()
    irHeap.bind(heap, k => k)
    const h = withIrHeap(raw, irHeap.bracket)
    const s = new WebAssembly.Instance(stringModule, { 'fjs:l0': h.imports, 'fjs:ir/heap': heap }).exports
    const host = /** @type {Record<string, (...args: readonly bigint[]) => unknown>} */ (/** @type {unknown} */ (h.imports))
    /** The host's import `name`, or String's IR path's where its first argument is a long string of the IR heap. @type {(name: string) => (...args: readonly bigint[]) => unknown} */
    const viaStrings = name => (...args) => isIrStringBits(args[0]) ? /** @type {(...args: readonly bigint[]) => unknown} */ (s[name])(...args) : host[name](...args)
    const a = /** @type {{
        readonly array_begin: (n: number) => bigint
        readonly array_push: (b: bigint, v: bigint) => bigint
        readonly array_seal: (b: bigint) => bigint
        readonly item: (a: bigint, i: number) => bigint
        readonly keep: (v: bigint) => bigint
        readonly forget: (v: bigint) => number
        readonly make_function: (c: number, frame: bigint, length: number, text: bigint) => bigint
        readonly frame: (f: bigint, i: number) => bigint
    }} */ (/** @type {unknown} */ (new WebAssembly.Instance(anyModule, {
        'fjs:l0': { ...h.imports, length: viaStrings('length'), unit: viaStrings('unit'), concat: s.concat },
        'fjs:ir/heap': heap,
    }).exports))
    const concat = /** @type {(x: bigint, y: bigint) => bigint} */ (s.concat)
    const live = /** @type {(() => number) | undefined} */ (heap.live)
    h.keep()
    // the module's functions are the host's own calls, which no entry of a program brackets (L3)
    const open = /** @type {() => void} */ (heap.enter)
    open()
    /** `step`, and then as many blocks live as before it. @type {(step: () => void) => void} */
    const clean = step => {
        const before = live?.()
        step()
        assertEq(live?.(), before)
    }
    /** A long string of the IR heap, which the caller owns. @type {() => bigint} */
    const long = () => {
        const first = concat(short('ab'), short('cde'))
        const r = concat(first, short('fg'))
        a.forget(first)
        return r
    }
    /** A frame of a long string and a number, which the caller owns, and the string, which the frame holds. @type {() => readonly [bigint, bigint]} */
    const frameOf = () => {
        const x = long()
        return [a.array_seal(a.array_push(a.array_push(a.array_begin(2), x), 0x4000_0000_0000_0000n)), x]
    }
    // a frame of one owner: its items move into the function, which answers them, and its block is freed
    clean(() => {
        const [fr, x] = frameOf()
        const f = a.make_function(0, fr, 0, UNDEFINED)
        const y = a.frame(f, 0)
        assertEq(`${y === x} ${a.frame(f, 1)}`, `true ${0x4000_0000_0000_0000n}`)
        // `frame` lends its item (M3): the caller holds no owner of `y` to give back
        a.forget(f)
    })
    // a frame that the caller holds too: the function copies its items, and the frame keeps them
    clean(() => {
        const [fr, x] = frameOf()
        const f = a.make_function(0, a.keep(fr), 0, UNDEFINED)
        const z = a.item(fr, 0)
        a.forget(fr)
        const y = a.frame(f, 0)
        assertEq(`${y === x} ${z === x}`, 'true true')
        // `item` and `frame` lend (M3): `z` and `y` borrow `x`, which `f` still holds
        a.forget(f)
    })
}

export const proof = /** @type {const} */ ({
    debug: () => steps(compile(checkedPaged), compile(checkedWithFunctions)),
    release: () => steps(compile(paged), compile(withFunctions)),
})
