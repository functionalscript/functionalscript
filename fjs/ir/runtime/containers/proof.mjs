/**
 * Host proof of arrays and objects in the IR heap ([module.f.js](./module.f.js)) on
 * the host's WebAssembly engine: Any's module that holds them, String's heap module and a
 * heap, each compiled from the IR, share the host's memory and meet
 * through the Heap's imports. The engine is the effect: the IR runs no
 * WebAssembly, and the modules meet only there. On the debug paged heap,
 * which counts its live blocks and traps on a freed one, and on the
 * release paged heap: an empty array, growth past the capacity by `push`
 * and by `array_append`, a long string of the IR heap held twice, an item
 * past the end, a string that outlives its array, an array in an array, a
 * builder dropped before its `array_seal`, a caught throw, and an array of
 * NaNVM's, read and appended, and the NaNVM copy that an array keeps; an
 * object's repeated key, a long key found by its units, objects nested in
 * arrays and past the host's stack, a caught throw, the NaNVM copy that an
 * object keeps, and an object of NaNVM's found by a long key, each leave
 * no block behind. String's `length` and `unit` of a long string of the IR
 * heap go to String's IR path, as `linkString` sends them.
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
import { host as nativeHost } from '../../native/host/module.mjs'
import { hostOf, layoutOf } from '../../wasm/testlib.mjs'
import { BLOCK, KIND, STATIC_STRING, isIrStringBits } from '../box/module.f.js'
import { irHeapSlot, withIrHeap } from '../heap/bracket.mjs'
import { checkedPaged, paged } from '../heap/module.f.js'
import { withHeap as strings } from '../string/heap.f.js'
import { pack } from '../string/short.f.js'
import { IR_ARRAY, IR_OBJECT, checkedWithArrays, withArrays } from './module.f.js'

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
    // The host reserves the module's data segment and scratch, as `fjs.layout` asks.
    const { data, scratch, entries } = layoutOf(arrayModule)
    const raw = hostOf([], data, entries, scratch)
    const { memory } = raw.imports
    const heap = new WebAssembly.Instance(heapModule, { 'fjs:l0': { memory } }).exports
    const init = /** @type {() => void} */ (heap.init)
    init()
    const irHeap = irHeapSlot()
    irHeap.bind(heap, k => k)
    const h = withIrHeap(raw, irHeap.bracket)
    const strings = new WebAssembly.Instance(stringModule, { 'fjs:l0': h.imports, 'fjs:ir/heap': heap }).exports
    // String's `length` and `unit` of a string of the IR heap, and every `concat`, go to String's IR path, as
    // `linkString` sends them once a program links Any's module; every other value goes to the host
    const host = /** @type {Record<string, (...args: readonly bigint[]) => unknown>} */ (/** @type {unknown} */ (h.imports))
    /** The host's import `name`, or String's IR path's where its first argument is a long string of the IR heap. @type {(name: string) => (...args: readonly bigint[]) => unknown} */
    const viaStrings = name => (...args) => isIrStringBits(args[0]) ? /** @type {(...args: readonly bigint[]) => unknown} */ (strings[name])(...args) : host[name](...args)
    const imports = /** @type {const} */ ({
        'fjs:l0': { ...h.imports, length: viaStrings('length'), unit: viaStrings('unit'), concat: strings.concat },
        'fjs:ir/heap': heap,
        // the bigint rows fall back to L1's native rows
        'fjs:l1-native': nativeHost(h.read, h.made ?? h.own, h.fail),
    })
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
        readonly object_begin: (n: number) => bigint
        readonly object_push: (b: bigint, k: bigint, v: bigint) => bigint
        readonly object_seal: (b: bigint) => bigint
        readonly find: (o: bigint, k: bigint) => number
        readonly key: (o: bigint, i: number) => bigint
        readonly nanvm_object: (b: bigint) => bigint
        readonly ir_object: (b: bigint) => bigint
        readonly join: (parts: bigint, separator: bigint) => bigint
    }} */ (/** @type {unknown} */ (new WebAssembly.Instance(arrayModule, imports).exports))
    const concat = /** @type {(x: bigint, y: bigint) => bigint} */ (strings.concat)
    const length = /** @type {(x: bigint) => number} */ (strings.length)
    const unit = /** @type {(x: bigint, i: number) => number} */ (strings.unit)
    const live = /** @type {(() => number) | undefined} */ (heap.live)
    h.keep()
    // the module's functions are the host's own calls, which no entry of a program brackets (L3): the proof opens
    // one call of its own around them, as the host's outer one
    const open = /** @type {() => void} */ (heap.enter)
    open()
    /** The root table's and the call brackets' functions of the heap. @type {(name: string) => (...args: readonly bigint[]) => bigint} */
    const of = name => /** @type {(...args: readonly bigint[]) => bigint} */ (heap[name])
    const brackets = { root: of('root'), unroot: of('unroot'), enter: of('enter'), leave: of('leave'), note_throw: of('note_throw'), recover: of('recover') }
    return { a, h, concat, length, unit, live, brackets, memory: /** @type {WebAssembly.Memory} */ (memory) }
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
    const { a, h, concat, length, unit, live, brackets, memory } = load(heapModule, arrayModule)
    /** `step`, and then as many blocks live as before it. @type {(step: () => void) => void} */
    const clean = step => {
        const before = live?.()
        step()
        assertEq(live?.(), before)
    }
    /** The array of `values`, which the caller owns, each pushed onto a builder of capacity `n`. @type {(n: number, values: readonly bigint[]) => bigint} */
    const arrayOf = (n, values) => a.array_seal(values.reduce((b, v) => a.array_push(b, v), a.array_begin(n)))
    /**
     * The object of `entries`, which the caller owns, each key a short box of its text, or a value as it is, pushed
     * onto a builder of `n` properties.
     *
     * @type {(n: number, entries: readonly (readonly [string | bigint, bigint])[]) => bigint}
     */
    const objectOf = (n, entries) => a.object_seal(entries.reduce((b, [k, v]) => a.object_push(b, typeof k === 'string' ? short(k) : k, v), a.object_begin(n)))
    /** The text of a string of the IR heap or a short box, by its units. @type {(x: bigint) => string} */
    const textOf = x => String.fromCharCode(...Array.from({ length: length(x) }, (_, k) => unit(x, k)))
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
    // A static literal inside an array crosses by its UTF-16 units, without a heap header.
    clean(() => {
        const p = memory.grow(1) * 0x1_0000
        const view = new DataView(memory.buffer)
        view.setUint32(p, 3, true)
        for (const [i, u] of [0x61, 0xd83d, 0xde00].entries()) { view.setUint16(p + 4 + 2 * i, u, true) }
        const array = arrayOf(1, [BigInt.asIntN(64, STATIC_STRING | BigInt(p))])
        const copy = a.nanvm_copy(array)
        assertEq(JSON.stringify(h.read(copy)), '["a😀"]')
        a.forget(copy)
        a.forget(array)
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
        // the same object, under a reference of its own on a host whose duplicate is a new handle, as NaNVM's is
        assertEq(a.same(again, copy), 1)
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
    // objects: a key list in insertion order, a repeated key keeping its first place and taking its last value, and
    // `find`, `key`, `length` and `item` over it; a key past the end fails, as L0's does
    clean(() => {
        const o = objectOf(1, [['a', num(1)], ['b', num(2)], ['a', num(3)]])
        assertEq(a.kind(o), 7)
        assertEq(a.length(o), 2)
        assertEq(a.find(o, short('a')), 0)
        assertEq(a.find(o, short('b')), 1)
        assertEq(a.find(o, short('c')), -1)
        assertEq(a.item(o, 0), num(3))
        assertEq(a.key(o, 1), short('b'))
        assert(fails(() => a.key(o, 2)))
        assert(fails(() => a.item(o, 2)))
        a.forget(o)
    })
    // a long key is found by its units: another block of the same units names the same property, and replaces its
    // value; a short key is never the same as a long one of other units
    clean(() => {
        const o = a.object_seal(a.object_push(a.object_push(a.object_begin(2), long(), num(1)), short('ab'), num(5)))
        const k = long()
        assertEq(a.find(o, k), 0)
        const o2 = a.object_push(o, k, num(2))
        assertEq(a.length(o2), 2)
        assertEq(a.item(o2, 0), num(2))
        const named = a.key(o2, 0)
        assertEq(length(named), 7)
        a.forget(named)
        a.forget(o2)
    })
    // an object holds arrays and objects, and an array holds an object: every block goes with the last drop, and
    // nesting deeper than the host's stack goes through the worklist
    clean(() => {
        const inner = objectOf(0, [['s', long()]])
        const list = arrayOf(1, [inner])
        const outer = objectOf(1, [['list', list], ['again', a.keep(inner)], [long(), num(1)]])
        a.forget(outer)
        let x = objectOf(1, [['s', long()]])
        for (let k = 0; k < deep; k = k + 1) { x = objectOf(1, [['o', x]]) }
        a.forget(x)
    })
    // the recount after a caught throw frees an abandoned object and what it holds, and keeps a rooted object's
    clean(() => {
        const kept = objectOf(1, [['s', long()]])
        const handle = brackets.root(kept)
        brackets.enter()
        objectOf(1, [['s', long()], ['list', arrayOf(1, [long()])]])
        brackets.note_throw()
        brackets.recover()
        brackets.leave()
        brackets.enter()
        const s = a.item(kept, 0)
        assertEq(length(s), 7)
        a.forget(s)
        a.forget(brackets.unroot(handle))
    })
    // the NaNVM copy of an object, each key and value crossed, which the object keeps: a second crossing answers the
    // same copy, and the object is the same as its copy
    clean(() => {
        const o = objectOf(1, [['n', num(2)], [long(), arrayOf(1, [long()])]])
        const copy = a.nanvm_object(o)
        assertEq(JSON.stringify(h.read(copy)), '{"n":2,"abcdefg":["abcdefg"]}')
        const again = a.nanvm_object(o)
        // the same object, under a reference of its own on a host whose duplicate is a new handle, as NaNVM's is
        assertEq(a.same(again, copy), 1)
        assertEq(a.same(o, copy), 1)
        assertEq(a.same(copy, o), 1)
        a.forget(again)
        a.forget(copy)
        a.forget(o)
    })
    // an object of NaNVM's, which the host makes: `find`, `key`, `length` and `item` go to NaNVM, and a long key of
    // the IR heap crosses to be found there
    clean(() => {
        const host = h.own({ x: 1.5, abcdefg: 'y' })
        assertEq(a.length(host), 2)
        assertEq(a.find(host, short('x')), 0)
        const k = long()
        assertEq(a.find(host, k), 1)
        a.forget(k)
        assertEq(a.item(host, 0), num(1.5))
        const named = a.key(host, 1)
        assertEq(h.read(named), 'abcdefg')
        a.forget(named)
        a.forget(host)
    })
    // a host object at entry: `ir_object` copies it into the IR heap, so `find` / `item` stay there; a nested host
    // object is copied too; the IR object crosses back to NaNVM as the copy it keeps
    clean(() => {
        const host = h.own({ x: 1.5, nested: { y: 2 }, abcdefg: 'z' })
        const o = a.ir_object(host)
        // Debug heaps put a tag in bits 32–47; compare the kind nibble alone.
        assertEq(BigInt.asUintN(64, o) & KIND, IR_OBJECT & KIND)
        assertEq(a.kind(o), 7)
        assertEq(a.length(o), 3)
        assertEq(a.find(o, short('x')), 0)
        assertEq(a.item(o, 0), num(1.5))
        const inner = a.item(o, 1)
        assertEq(BigInt.asUintN(64, inner) & KIND, IR_OBJECT & KIND)
        assertEq(a.find(inner, short('y')), 0)
        assertEq(a.item(inner, 0), num(2))
        a.forget(inner)
        const k = long()
        assertEq(a.find(o, k), 2)
        a.forget(k)
        const copy = a.nanvm_object(o)
        assertEq(JSON.stringify(h.read(copy)), '{"x":1.5,"nested":{"y":2},"abcdefg":"z"}')
        assertEq(a.same(o, copy), 1)
        a.forget(copy)
        a.forget(o)
        // already of the IR heap: `ir_object` answers the same owner
        const again = objectOf(1, [['a', num(1)]])
        const same = a.ir_object(again)
        assertEq(same, again)
        a.forget(same)
    })
    // `join` of an array of the IR heap: a long result is one new block of the IR heap, of the units of each part and
    // separator, short boxes, long strings of the IR heap and NaNVM's strings alike
    clean(() => {
        const parts = arrayOf(1, [long(), short('x'), h.own('hello'), short('')])
        const joined = a.join(parts, short(', '))
        assert(isIrStringBits(joined))
        assertEq(textOf(joined), 'abcdefg, x, hello, ')
        a.forget(joined)
        const sep = long()
        const ab = arrayOf(1, [short('a'), short('b')])
        const two = a.join(ab, sep)
        assertEq(textOf(two), 'aabcdefgb')
        a.forget(two)
        // a short box whose units put 9 in the bits of a reference's kind nibble is still a short box, copied unit by unit
        const nine = short('ab\u9000')
        const tricky = arrayOf(1, [long(), nine])
        const joined9 = a.join(tricky, nine)
        assertEq(textOf(joined9), 'abcdefgab\u9000ab\u9000')
        a.forget(joined9)
        a.forget(tricky)
        a.forget(ab)
        a.forget(sep)
        a.forget(parts)
    })
    // a result of 2 units at most is a short box, as `concat` makes one, and no parts, or only empty ones, the empty
    // string; an item that is no string fails, as L0's does
    clean(() => {
        /** The `join` of the short boxes of `texts` with `separator`. @type {(texts: readonly string[], separator: string) => bigint} */
        const joinOf = (texts, separator) => {
            const parts = arrayOf(1, texts.map(short))
            const j = a.join(parts, short(separator))
            a.forget(parts)
            return j
        }
        assertEq(joinOf([], ','), short(''))
        assertEq(joinOf(['', ''], ''), short(''))
        assertEq(joinOf(['a'], ','), short('a'))
        assertEq(joinOf(['a', ''], ','), short('a,'))
        assertEq(joinOf(['ab'], '--'), short('ab'))
        const bad = arrayOf(1, [short('a'), num(1)])
        assert(fails(() => a.join(bad, short(','))))
        a.forget(bad)
        const badLong = arrayOf(1, [short('abc'), num(1)])
        assert(fails(() => a.join(badLong, short(','))))
        a.forget(badLong)
    })
    // a sum of lengths past what a block holds is out of memory before anything is written, even where two
    // lengths of 32 bits would wrap: a long string whose header claims the most units, twice, with a separator
    clean(() => {
        const s = long()
        const view = new DataView(memory.buffer)
        const p = Number(s & BLOCK)
        view.setUint32(p, 0x1FFF_FFE8, true)
        // the trap leaves the count of the item that it read raised, which the recount after a caught throw
        // settles, so the array is rooted and the joins fail inside a call
        const parts = arrayOf(1, [a.keep(s), s])
        const handle = brackets.root(parts)
        brackets.enter()
        assert(fails(() => a.join(parts, short(','))))
        assert(fails(() => a.join(parts, short(''))))
        brackets.note_throw()
        brackets.recover()
        brackets.leave()
        brackets.enter()
        view.setUint32(p, 7, true)
        a.forget(brackets.unroot(handle))
    })
    // an array of NaNVM's goes to NaNVM's `join`, and a long separator of the IR heap crosses into NaNVM
    clean(() => {
        const host = h.own(['a', 'b'])
        const sep = long()
        const joined = a.join(host, sep)
        assertEq(h.read(joined), 'aabcdefgb')
        a.forget(joined)
        a.forget(sep)
        a.forget(host)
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
