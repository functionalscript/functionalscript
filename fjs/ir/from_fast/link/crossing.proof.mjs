/**
 * Host proof of the crossing wrappers ([linkCrossing](./module.f.js),
 * [crossing.md](../../../../doc/sasha-gil/ir/crossing.md)): each wrap kind
 * copies a long IR string into NaNVM and leaves the IR reference for the
 * lifetime pass to drop, on the counting host with the debug arena so a
 * missed drop shows as a leak. Values of nibble 9 that are no IR string
 * pass through. [NaNVM's test](../../l0/host/nanvm/nanvm.test.mjs) runs
 * these again with NaNVM's `.wasm` as the host. Prefer the js-only entry /
 * `node --test` for this file.
 *
 * @import { Module } from '../../types.ts'
 */

import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { check } from '../../check/module.f.js'
import { any, builder, l0, object, string } from '../../l0/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import {
    call, call_ref, codeOf, fn, i, lit, own, u,
} from '../../module.f.js'
import { withHeap as anyWithHeap } from '../../runtime/any/module.f.js'
import { IR_STRING, STATIC_STRING, KIND, REF_TAG, isIrStringBits } from '../../runtime/box/module.f.js'
import { counted, iface as heapIface } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'
import { pack } from '../../runtime/string/short.f.js'
import { emit } from '../../wasm/module.f.js'
import { hostOf } from '../../wasm/testlib.mjs'
import { linkAny, linkCrossing } from './module.f.js'

/** @type {(m: Module) => WebAssembly.Module} */
const compile = m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(m))))))))

const debugArena = compile(counted)
const strings = compile(stringWithHeap)
const anyHeap = compile(anyWithHeap)

/** @type {(text: string) => readonly number[]} */
const unitsOf = text => Array.from({ length: text.length }, (_, k) => text.charCodeAt(k))

/**
 * Debug arena, String and Any on one counting host after init.
 * `entries` sizes the code table for programs that take a `code` value.
 *
 * @type {(entries?: number) => {
 *   readonly s: { readonly concat: (a: bigint, b: bigint) => bigint }
 *   readonly any: { readonly forget: (v: bigint) => number }
 *   readonly heap: { readonly live: () => number }
 *   readonly h: ReturnType<typeof hostOf>
 *   readonly imports: WebAssembly.Imports
 * }}
 */
const load = (entries = 0) => {
    const h = hostOf([], 0, entries)
    const { memory } = h.imports
    const heap = /** @type {{
        readonly init: () => void
        readonly live: () => number
    }} */ (new WebAssembly.Instance(debugArena, { 'fjs:l0': { memory } }).exports)
    heap.init()
    const imports = { 'fjs:l0': h.imports, 'fjs:ir/heap': heap }
    const s = /** @type {{
        readonly concat: (a: bigint, b: bigint) => bigint
    }} */ (new WebAssembly.Instance(strings, imports).exports)
    const anyExports = /** @type {{ readonly forget: (v: bigint) => number }} */ (
        new WebAssembly.Instance(anyHeap, imports).exports
    )
    h.keep()
    return { s, any: anyExports, heap, h, imports }
}

/** A short box of `text` (1–2 units). @type {(text: string) => bigint} */
const short = text => BigInt.asIntN(64, assertOk(pack(unitsOf(text))))

/** A long IR string of 3 units, via String.concat. @type {(loaded: ReturnType<typeof load>) => bigint} */
const longIr = ({ s }) => {
    const bits = s.concat(short('ab'), short('c'))
    assert(isIrStringBits(bits))
    return bits
}

/**
 * A program linked with Any's withHeap and the crossing wrappers.
 *
 * @type {(fns: Module['functions'], exports: readonly string[]) => Module}
 */
const linked = (fns, exports) => assertOk(linkCrossing(assertOk(linkAny(anyWithHeap)({
    imports: [['Heap', heapIface], ...l0],
    functions: fns,
    exports,
}))))

/** @type {(loaded: ReturnType<typeof load>, m: Module) => WebAssembly.Exports} */
const instanceOf = (loaded, m) => new WebAssembly.Instance(compile(m), loaded.imports).exports

export const proof = {
    // Owned: push takes a long IR string; the sealed array holds NaNVM's copy; live() is back to 0.
    owned: () => {
        const loaded = load()
        const { any: anyExports, heap, h } = loaded
        const ir = longIr(loaded)
        const program = linked([
            ['run', fn([own('v', any)], builder, v =>
                call('Containers', 'push', [call('Containers', 'begin_array', [lit(u(31), 1n)]), v]))],
        ], ['run'])
        const run = /** @type {(v: bigint) => number} */ (instanceOf(loaded, program).run)
        const sealed = h.imports.seal(run(ir))
        assertEq(JSON.stringify(h.read(sealed)), '["abc"]')
        assertEq(anyExports.forget(sealed), 1)
        assertEq(heap.live(), 0)
        assertEq(h.live().length, 0)
    },
    // Borrowed: find's key is a long IR string; the object is untouched; live() is back to 0.
    borrowed: () => {
        const loaded = load()
        const { any: anyExports, heap, h } = loaded
        const ir = longIr(loaded)
        const key = h.own('abc')
        const val = h.own(1)
        const b = h.imports.begin_object(1)
        h.imports.push_property(b, key, val)
        const o = h.imports.seal(b)
        const program = linked([
            ['run', fn([['o', object], ['k', string]], i(32), (obj, k) =>
                call('Containers', 'find', [obj, k]))],
        ], ['run'])
        const run = /** @type {(o: bigint, k: bigint) => number} */ (instanceOf(loaded, program).run)
        assertEq(run(o, ir), 0)
        assertEq(anyExports.forget(o), 1)
        assertEq(anyExports.forget(ir), 1)
        assertEq(heap.live(), 0)
        assertEq(h.live().length, 0)
    },
    // Export result: a long IR string answered by an export is copied for the host.
    exportResult: () => {
        const loaded = load()
        const { any: anyExports, heap, h } = loaded
        const ir = longIr(loaded)
        const program = linked([
            ['run', fn([own('v', string)], string, v => v)],
        ], ['run'])
        const run = /** @type {(v: bigint) => bigint} */ (instanceOf(loaded, program).run)
        const out = run(ir)
        assert(!isIrStringBits(out))
        assertEq(h.read(out), 'abc')
        const address = h.imports.memory.grow(1) * 0x1_0000
        const view = new DataView(h.imports.memory.buffer)
        view.setUint32(address, 3, true)
        unitsOf('xyz').forEach((v, k) => view.setUint16(address + 4 + 2 * k, v, true))
        const copy = run(BigInt.asIntN(64, STATIC_STRING | BigInt(address)))
        assertEq(h.read(copy), 'xyz')
        anyExports.forget(copy)
        assertEq(anyExports.forget(out), 1)
        assertEq(heap.live(), 0)
        assertEq(h.live().length, 0)
    },
    // Code-index result: the redirected code answers a NaNVM string.
    codeResult: () => {
        const loaded = load(8)
        const { any: anyExports, heap, h } = loaded
        const ir = longIr(loaded)
        const program = linked([
            ['body', fn([own('v', string)], string, v => v)],
            ['run', fn([own('v', string)], string, v => call_ref(codeOf('body'), [v]))],
        ], ['run'])
        assert(program.functions.find(([k]) => k === 'cross.code.body') !== undefined)
        assertEq(program.functions.find(([k]) => k === 'cross.code.body')?.[1].inline, undefined)
        const run = /** @type {(v: bigint) => bigint} */ (instanceOf(loaded, program).run)
        const out = run(ir)
        assert(!isIrStringBits(out))
        assertEq(h.read(out), 'abc')
        assertEq(anyExports.forget(out), 1)
        assertEq(heap.live(), 0)
        assertEq(h.live().length, 0)
    },
    // Nibble 9 that is no IR string passes through: a finite number whose bits have nibble 9, a short string, a NaNVM string.
    nibble9: () => {
        const loaded = load()
        const { any: anyExports, heap, h } = loaded
        const program = linked([
            ['run', fn([own('v', any)], builder, v =>
                call('Containers', 'push', [call('Containers', 'begin_array', [lit(u(31), 1n)]), v]))],
        ], ['run'])
        const run = /** @type {(v: bigint) => number} */ (instanceOf(loaded, program).run)
        // 1.5625 is 0x3FF9_0000_0000_0000: bits 48–51 are 9, but it is no reference.
        const num = h.own(1.5625)
        assertEq((BigInt.asUintN(64, num) & KIND) >> 48n, 9n)
        assertEq(((BigInt.asUintN(64, num) & (REF_TAG | KIND)) === IR_STRING), false)
        const a0 = h.imports.seal(run(num))
        assertEq(JSON.stringify(h.read(a0)), '[1.5625]')
        assertEq(anyExports.forget(a0), 1)
        // Short string (no IR string; passes through even when its tag bits look like a nibble).
        const sh = short('a')
        const a1 = h.imports.seal(run(sh))
        assertEq(JSON.stringify(h.read(a1)), '["a"]')
        assertEq(anyExports.forget(a1), 1)
        // NaNVM's own long string (host reference, not an IR block).
        const host = h.own('host!')
        const a2 = h.imports.seal(run(host))
        assertEq(JSON.stringify(h.read(a2)), '["host!"]')
        assertEq(anyExports.forget(a2), 1)
        assertEq(heap.live(), 0)
        assertEq(h.live().length, 0)
    },
}
