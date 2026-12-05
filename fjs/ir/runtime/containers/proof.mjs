/**
 * Host proof of arrays in the IR heap ([module.f.js](./module.f.js)) on
 * the host's WebAssembly engine: Any's module that holds them, String's heap module and a
 * heap, each compiled from the IR, share the host's memory and meet
 * through the Heap's imports. The engine is the effect: the IR runs no
 * WebAssembly, and the modules meet only there. On the debug paged heap,
 * which counts its live blocks and traps on a freed one, and on the
 * release paged heap: an empty array, growth past the capacity by `push`
 * and by `array_append`, a long string of the IR heap held twice, an item
 * past the end, a string that outlives its array, an array in an array, a
 * builder dropped before its `array_seal`, a caught throw, and an array of
 * NaNVM's, read and appended, and the NaNVM copy that an array keeps, each
 * leave no block behind.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 *
 * @import { Module } from '../../types.ts'
 */

import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { check } from '../../check/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { emit } from '../../wasm/module.f.js'
import { hostOf } from '../../wasm/testlib.mjs'
import { BLOCK, isIrStringBits } from '../box/module.f.js'
import { irHeapSlot, withIrHeap } from '../heap/bracket.mjs'
import { checkedPaged, paged } from '../heap/module.f.js'
import { withHeap as strings } from '../string/heap.f.js'
import { pack } from '../string/short.f.js'
import { IR_ARRAY, checkedWithArrays, withArrays } from './module.f.js'

/** A module's WebAssembly module, after the lifetime pass, compiled once. @type {(m: Module) => WebAssembly.Module} */
const compile = m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(m))))))))

const debugHeap = compile(checkedPaged)
const releaseHeap = compile(paged)
const debugArrays = compile(checkedWithArrays)
const releaseArrays = compile(withArrays)
const stringModule = compile(strings)

/** Whether `f` throws: a trap, or a failure of the host's. @type {(f: () => unknown) => boolean} */
const fails = f => {
    try {
        f()
        return false
    } catch {
        return true
    }
}

/** The bits of a number's box: its float's. @type {(x: number) => bigint} */
const num = x => {
    const view = new DataView(new ArrayBuffer(8))
    view.setFloat64(0, x, true)
    return view.getBigInt64(0, true)
}

/** The short box of a text of a few units. @type {(text: string) => bigint} */
const short = text => BigInt.asIntN(64, assertOk(pack(Array.from({ length: text.length }, (_, k) => text.charCodeAt(k)))))

/**
 * The arrays, String's `concat` and `length`, and the heap's `live` where
 * it counts its blocks, on a new host's memory with the heap `heapModule`
 * and Any's module that holds arrays `arrayModule`.
 *
 * @param {WebAssembly.Module} heapModule
 * @param {WebAssembly.Module} arrayModule
 */
const load = (heapModule, arrayModule) => {
    const raw = hostOf([])
    const { memory } = raw.imports
    const heap = new WebAssembly.Instance(heapModule, { 'fjs:l0': { memory } }).exports
    const init = /** @type {() => void} */ (heap.init)
    init()
    const irHeap = irHeapSlot()
    irHeap.bind(heap, k => k)
    const h = withIrHeap(raw, irHeap.bracket)
    const imports = { 'fjs:l0': h.imports, 'fjs:ir/heap': heap }
    /**
     * The array functions, and the ones of Any's that the proof calls:
     * the kind, identity, a copy of a borrowed value and the drop of an
     * owned one.
     */
    const a = /** @type {{
        readonly kind: (v: bigint) => number
        readonly same: (a: bigint, b: bigint) => number
        readonly array_begin: (n: number) => bigint
        readonly array_push: (b: bigint, v: bigint) => bigint
        readonly array_append: (b: bigint, a: bigint) => bigint
        readonly array_seal: (b: bigint) => bigint
        readonly length: (a: bigint) => number
        readonly item: (a: bigint, i: number) => bigint
        readonly keep: (v: bigint) => bigint
        readonly forget: (v: bigint) => number
        readonly nanvm_copy: (b: bigint) => bigint
    }} */ (/** @type {unknown} */ (new WebAssembly.Instance(arrayModule, imports).exports))
    const s = new WebAssembly.Instance(stringModule, imports).exports
    const concat = /** @type {(x: bigint, y: bigint) => bigint} */ (s.concat)
    const length = /** @type {(x: bigint) => number} */ (s.length)
    const live = /** @type {(() => number) | undefined} */ (heap.live)
    h.keep()
    /** The root table's and the call brackets' functions of the heap. @type {(name: string) => (...args: readonly bigint[]) => bigint} */
    const of = name => /** @type {(...args: readonly bigint[]) => bigint} */ (heap[name])
    const brackets = { root: of('root'), unroot: of('unroot'), enter: of('enter'), leave: of('leave'), note_throw: of('note_throw'), recover: of('recover') }
    return { a, h, concat, length, live, brackets, memory: /** @type {WebAssembly.Memory} */ (memory) }
}

/** A depth of nesting past what a call per level would take on the host's stack. */
const deep = 30_000

/**
 * Each step on the heap `heapModule` with Any's module `arrayModule`:
 * every array that a step makes is dropped by its end, and on a heap that
 * counts its blocks the count is back where the step began.
 *
 * @type {(heapModule: WebAssembly.Module, arrayModule: WebAssembly.Module) => void}
 */
const steps = (heapModule, arrayModule) => {
    const { a, h, concat, length, live, brackets, memory } = load(heapModule, arrayModule)
    /** `step`, and then as many blocks live as before it. @type {(step: () => void) => void} */
    const clean = step => {
        const before = live?.()
        step()
        assertEq(live?.(), before)
    }
    /** The array of `values`, which the caller owns, each pushed onto a builder of capacity `n`. @type {(n: number, values: readonly bigint[]) => bigint} */
    const arrayOf = (n, values) => a.array_seal(values.reduce((b, v) => a.array_push(b, v), a.array_begin(n)))
    /** A long string of the IR heap, of `abcdefg`, which the caller owns: `concat` borrows its operands, so the first is dropped. @type {() => bigint} */
    const long = () => {
        const first = concat(short('ab'), short('cde'))
        const s = concat(first, short('fg'))
        a.forget(first)
        return s
    }
    // an empty array, of kind 6, of an IR array's box
    clean(() => {
        const e = arrayOf(0, [])
        assertEq(e & ~BigInt(0xFFFF_FFFF), BigInt.asIntN(64, IR_ARRAY) & ~BigInt(0xFFFF_FFFF))
        assertEq(a.kind(e), 6)
        assertEq(a.length(e), 0)
        assert(fails(() => a.item(e, 0)))
        a.forget(e)
    })
    // growth by push, past a capacity of 1, keeps every item in its order
    clean(() => {
        const values = Array.from({ length: 10 }, (_, k) => num(k + 0.5))
        const g = arrayOf(1, values)
        assertEq(a.length(g), 10)
        values.forEach((v, k) => assertEq(a.item(g, k), v))
        assert(fails(() => a.item(g, 10)))
        a.forget(g)
    })
    // a number whose bits carry an array's nibble, 11, or an object's, 12, is no reference: its drop drops nothing
    clean(() => {
        assertEq(num(3.375) >> 48n & 0xFn, 11n)
        assertEq(num(3.5) >> 48n & 0xFn, 12n)
        const n = arrayOf(2, [num(3.375), num(3.5)])
        assertEq(a.item(n, 0), num(3.375))
        a.forget(n)
    })
    // a long string held twice, read back, and outliving its array
    clean(() => {
        const s = long()
        assert(isIrStringBits(s))
        const twice = arrayOf(2, [a.keep(s), a.keep(s)])
        const x = a.item(twice, 1)
        assertEq(x, s)
        a.forget(twice)
        assertEq(length(x), 7)
        a.forget(x)
        assertEq(length(s), 7)
        a.forget(s)
    })
    // an array in an array goes with it
    clean(() => {
        const inner = arrayOf(1, [long(), num(1)])
        const outer = arrayOf(2, [inner, short('x')])
        assertEq(a.kind(a.keep(outer)), 6)
        a.forget(outer)
        a.forget(outer)
    })
    // a builder dropped before its seal drops what it holds
    clean(() => {
        const s = long()
        const b = a.array_push(a.array_push(a.array_begin(1), a.keep(s)), num(2))
        a.forget(b)
        assertEq(length(s), 7)
        a.forget(s)
    })
    // growth by array_append, which copies each item once more
    clean(() => {
        const s = long()
        const src = arrayOf(2, [s, num(3)])
        const both = a.array_seal(a.array_append(a.array_append(a.array_begin(0), src), src))
        assertEq(a.length(both), 4)
        const [x, y] = [a.item(both, 2), a.item(src, 0)]
        assertEq(x, y)
        a.forget(x)
        a.forget(y)
        assertEq(a.item(both, 3), num(3))
        a.forget(src)
        const z = a.item(both, 0)
        assertEq(length(z), 7)
        a.forget(z)
        a.forget(both)
    })
    // a caught throw: the recount, which the outer `leave` runs after a nested `recover` (the host's own call is
    // the outer one), counts each item of the IR heap that an array holds, so it frees the arrays that the abandoned
    // call made and what only they held, and keeps a string that a rooted array holds
    clean(() => {
        const s = long()
        const kept = arrayOf(2, [s, num(1)])
        const handle = brackets.root(kept)
        brackets.enter()
        const t = long()
        const abandoned = arrayOf(1, [a.keep(s), t, arrayOf(1, [long(), a.keep(t)])])
        assertEq(a.length(abandoned), 3)
        brackets.note_throw()
        brackets.recover()
        brackets.leave()
        brackets.enter()
        const x = a.item(kept, 0)
        assertEq(length(x), 7)
        a.forget(x)
        a.forget(brackets.unroot(handle))
    })
    // an array of NaNVM's, which the host makes: its length, its items and an append of it go to NaNVM, and an IR
    // array is the same as itself and as no other array
    clean(() => {
        const host = h.own([1.5, 'ab'])
        assertEq(a.length(host), 2)
        assertEq(a.item(host, 0), num(1.5))
        assert(fails(() => a.item(host, 2)))
        const mixed = a.array_seal(a.array_append(a.array_append(a.array_begin(1), host), host))
        assertEq(a.length(mixed), 4)
        assertEq(a.item(mixed, 2), num(1.5))
        const t = a.item(mixed, 3)
        assertEq(h.read(t), 'ab')
        a.forget(t)
        const other = arrayOf(0, [])
        assertEq(a.same(mixed, mixed), 1)
        assertEq(a.same(mixed, other), 0)
        assertEq(a.same(host, mixed), 0)
        assertEq(a.same(host, host), 1)
        a.forget(other)
        a.forget(mixed)
        a.forget(host)
    })
    // the NaNVM copy of an array, each item crossed, which the array keeps: a second crossing answers the same copy,
    // the array is the same as its copy both ways, and the last drop of the array gives the copy up
    clean(() => {
        const inner = arrayOf(1, [long()])
        const outer = arrayOf(3, [num(2), a.keep(inner), long()])
        const copy = a.nanvm_copy(outer)
        assertEq(JSON.stringify(h.read(copy)), '[2,["abcdefg"],"abcdefg"]')
        const again = a.nanvm_copy(outer)
        assertEq(again, copy)
        assertEq(a.same(outer, copy), 1)
        assertEq(a.same(copy, outer), 1)
        assertEq(a.same(inner, copy), 0)
        assertEq(a.same(copy, inner), 0)
        // the inner array crossed once: its copy is the item of the outer copy
        const innerCopy = a.nanvm_copy(inner)
        const item = a.item(copy, 1)
        assertEq(a.same(item, innerCopy), 1)
        a.forget(item)
        a.forget(innerCopy)
        a.forget(again)
        a.forget(copy)
        a.forget(inner)
        a.forget(outer)
    })
    // on the debug heap, `same` of a dropped array traps, as `kind` of it does, whichever side it is on
    clean(() => {
        const d = arrayOf(0, [])
        const other = arrayOf(0, [])
        a.forget(d)
        if (live !== undefined) {
            assert(fails(() => a.same(d, other)))
            assert(fails(() => a.same(other, d)))
            const host = h.own([])
            assert(fails(() => a.same(host, d)))
            a.forget(host)
        }
        a.forget(other)
    })
    // an array nested deeper than the host's stack goes: its last drop, and the recount after a caught throw that
    // abandons it, each free every level through the worklist, with no call per level
    clean(() => {
        /** An array of arrays, `depth` deep, the innermost holding a long string. @type {(depth: number) => bigint} */
        const nested = depth => {
            let x = arrayOf(1, [long()])
            for (let k = 0; k < depth; k = k + 1) { x = arrayOf(1, [x]) }
            return x
        }
        a.forget(nested(deep))
        brackets.enter()
        nested(deep)
        brackets.note_throw()
        brackets.recover()
        brackets.leave()
        brackets.enter()
    })
    // a forged header is a misuse: a length past the capacity
    clean(() => {
        const f = arrayOf(1, [num(1)])
        const view = new DataView(memory.buffer)
        const p = Number(f & BLOCK)
        view.setUint32(p, 2, true)
        assert(fails(() => a.length(f)))
        view.setUint32(p, 1, true)
        a.forget(f)
    })
}

export const proof = {
    debug: () => steps(debugHeap, debugArrays),
    release: () => steps(releaseHeap, releaseArrays),
}
