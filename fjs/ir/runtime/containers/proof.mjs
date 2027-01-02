/**
 * Host proof of arrays and objects in the IR heap ([module.f.js](./module.f.js)) on
 * the host's WebAssembly engine: Any's module that holds them, String's heap module and a
 * heap, each compiled from the IR, share the host's memory and meet
 * through the Heap's imports. The engine is the effect: the IR runs no
 * WebAssembly, and the modules meet only there. On the debug paged heap,
 * which counts its live blocks and traps on a freed one, and on the
 * release paged heap, as checked and after the
 * [assume pass](../../assume/module.f.js): an empty array, growth past the capacity by `push`
 * and by `array_append`, a long string of the IR heap held twice, an item
 * past the end, a string that outlives its array, an array in an array, a
 * builder dropped before its `array_seal`, a caught throw, and an array of
 * the host's, which is misuse (S2); an object's repeated key, a long key
 * found by its units, objects nested in arrays and past the host's stack,
 * a caught throw, and an object of the host's, which is misuse too, each
 * leave no block behind. String's `length` and `unit` of a long string of the IR
 * heap go to String's IR path, as `linkString` sends them.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 *
 * @import { Module } from '../../types.ts'
 * @import { Profile } from '../../pipeline/types.ts'
 */

import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { emit } from '../../wasm/module.f.js'
import { hostOf, layoutOf } from '../../wasm/testlib.mjs'
import { BLOCK, STATIC_STRING, isIrStringBits } from '../box/module.f.js'
import { irHeapSlot, withIrHeap } from '../heap/bracket.mjs'
import { checkedPaged, paged } from '../heap/module.f.js'
import { withHeap as strings } from '../string/heap.f.js'
import { pack } from '../string/short.f.js'
import { IR_ARRAY } from './module.f.js'
import { checkedWithArrays, withArrays } from './stock.f.js'
import { readyOf, wasmChecked, wasmRelease } from '../../pipeline/module.f.js'

/** A module's WebAssembly module, through the chain of a profile, compiled once. @type {(profile: Profile) => (m: Module) => WebAssembly.Module} */
const compile = profile => {
    const ready = readyOf(profile)
    return m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(ready(m))))))
}

const checked = compile(wasmChecked)
const release = compile(wasmRelease)

const debugHeap = checked(checkedPaged)
const releaseHeap = checked(paged)
const assumedHeap = release(paged)
const debugArrays = checked(checkedWithArrays)
const releaseArrays = checked(withArrays)
const assumedArrays = release(withArrays)
const stringModule = checked(strings)
const assumedStrings = release(strings)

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

/** Whether bits are a string whose units are in this memory: a long one of the IR heap, or a static literal. @type {(b: bigint) => boolean} */
const isOwnString = b => isIrStringBits(b) || (b & 0xFFFF_FFFF_0000_0007n) === STATIC_STRING

/** The short box of a text of a few units. @type {(text: string) => bigint} */
const short = text => BigInt.asIntN(64, assertOk(pack(Array.from({ length: text.length }, (_, k) => text.charCodeAt(k)))))

/**
 * The arrays, String's `concat` and `length`, and the heap's `live` where
 * it counts its blocks, on a new host's memory with the heap `heapModule`
 * and Any's module that holds arrays `arrayModule`, and String's `stringModule`.
 *
 * @param {WebAssembly.Module} heapModule
 * @param {WebAssembly.Module} arrayModule
 * @param {WebAssembly.Module} stringModule
 */
const load = (heapModule, arrayModule, stringModule) => {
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
    /** The host's import `name`, or String's IR path's where its first argument is a long string of the IR heap or a static literal. @type {(name: string) => (...args: readonly bigint[]) => unknown} */
    const viaStrings = name => (...args) => isOwnString(args[0]) ? /** @type {(...args: readonly bigint[]) => unknown} */ (strings[name])(...args) : host[name](...args)
    const imports = /** @type {const} */ ({
        'fjs:l0': { ...h.imports, length: viaStrings('length'), unit: viaStrings('unit'), concat: strings.concat },
        'fjs:ir/heap': heap,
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
        readonly object_begin: (n: number) => bigint
        readonly object_push: (b: bigint, k: bigint, v: bigint) => bigint
        readonly object_append: (b: bigint, o: bigint) => bigint
        readonly object_seal: (b: bigint) => bigint
        readonly find: (o: bigint, k: bigint) => number
        readonly key: (o: bigint, i: number) => bigint
        readonly arrayIndexOf: (a: bigint, x: bigint, from: number) => number
        readonly ir_object: (b: bigint) => bigint
        readonly join: (parts: bigint, separator: bigint) => bigint
        readonly big_alloc: (n: number) => bigint
        readonly big_finish: (b: bigint, sign: number, n: number) => bigint
        readonly host_big_limbs: (b: bigint) => number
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
 * Each step on the heap `heapModule` with Any's module `arrayModule` and
 * String's `stringModule`, which are `trusting` where the assume pass took
 * their assumed traps away: there no step hands in what only such a trap
 * refuses, since a release build answers nothing defined for it. Every
 * array that a step makes is dropped by its end, and on a heap that counts
 * its blocks the count is back where the step began.
 *
 * @type {(heapModule: WebAssembly.Module, arrayModule: WebAssembly.Module, stringModule: WebAssembly.Module, trusting: boolean) => void}
 */
const steps = (heapModule, arrayModule, stringModule, trusting) => {
    const { a, h, concat, length, unit, live, brackets, memory } = load(heapModule, arrayModule, stringModule)
    /** `f` fails at an assumed trap, which a trusting build does not have. @type {(f: () => unknown) => void} */
    const refused = f => assert(trusting || fails(f))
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
    // Finishing an allocated limb buffer consumes its owner even when it becomes an immediate.
    clean(() => {
        const before = live?.()
        for (const sign of [0, 1]) {
            for (const [limbs, result] of /** @type {const} */ ([
                [[0], 0x7FF0_0000_0000_0001n],
                [[0, 0, 0], 0x7FF0_0000_0000_0001n],
                [[1, 0, 0], sign === 0 ? 0x7FF0_0000_0000_0003n : 0xFFF0_0000_0000_0003n],
                [[0xFFFF_FFFF, 0x7_FFFF, 0], sign === 0 ? 0x7FFF_FFFF_FFFF_FFFFn : 0xFFFF_FFFF_FFFF_FFFFn],
            ])) {
                const b = a.big_alloc(limbs.length)
                assertEq(live?.(), before === undefined ? undefined : before + 1)
                const at = a.host_big_limbs(b)
                const view = new DataView(memory.buffer)
                limbs.forEach((v, k) => view.setUint32(at + 4 * k, v, true))
                assertEq(BigInt.asUintN(64, a.big_finish(b, sign, limbs.length)), result)
                assertEq(live?.(), before)
            }
        }
    })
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
    // a long string held twice, read back, which `item` lends, and kept to outlive its array
    clean(() => {
        const s = long()
        assert(isIrStringBits(s))
        const twice = arrayOf(2, [a.keep(s), a.keep(s)])
        const x = a.keep(a.item(twice, 1))
        assertEq(x, s)
        a.forget(twice)
        assertEq(length(x), 7)
        a.forget(x)
        assertEq(length(s), 7)
        a.forget(s)
    })
    // A static literal inside an array is held as it is, with no heap header and no count.
    clean(() => {
        const p = memory.grow(1) * 0x1_0000
        const view = new DataView(memory.buffer)
        view.setUint32(p, 3, true)
        for (const [i, u] of [0x61, 0xd83d, 0xde00].entries()) { view.setUint16(p + 4 + 2 * i, u, true) }
        const literal = BigInt.asIntN(64, STATIC_STRING | BigInt(p))
        const array = arrayOf(1, [literal])
        assertEq(a.item(array, 0), literal)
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
        // `item` lends: nothing drops what it answers
        assertEq(a.item(both, 2), a.item(src, 0))
        assertEq(a.item(both, 3), num(3))
        a.forget(src)
        assertEq(length(a.item(both, 0)), 7)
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
        assertEq(length(a.item(kept, 0)), 7)
        a.forget(brackets.unroot(handle))
    })
    // an array of the host's is misuse (S2: every value that a host hands in is copied into the IR), and an IR array
    // is the same as itself and as no other array, the host's neither
    clean(() => {
        const host = h.own([1.5, 'ab'])
        refused(() => a.length(host))
        refused(() => a.item(host, 0))
        const mixed = arrayOf(1, [num(1.5)])
        const other = arrayOf(0, [])
        assertEq(a.same(mixed, mixed), 1)
        assertEq(a.same(mixed, other), 0)
        assertEq(a.same(host, mixed), 0)
        assertEq(a.same(host, host), 1)
        a.forget(other)
        a.forget(mixed)
        a.forget(host)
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
    // `object_append`: an empty builder with room takes the properties as they are, each key and value held once more,
    // and grows by a push after them; one too small, or with a property already, takes them one by one, so a repeated
    // key keeps its first place and takes the last value, and an array index goes before the other keys
    clean(() => {
        /** Each key and value of an object, a short key by its text. @type {(o: bigint) => string} */
        const shown = o => Array.from({ length: a.length(o) }, (_, k) => {
            const key = a.key(o, k)
            const text = `${textOf(key)}:${a.item(o, k) === num(k) ? 'own' : a.kind(a.item(o, k))}`
            a.forget(key)
            return text
        }).join()
        const src = objectOf(3, [['7', num(0)], ['a', num(1)], [long(), long()]])
        const want = '7:own,a:own,abcdefg:4'
        for (const n of [3, 4, 0, 1]) {
            const copy = a.object_seal(a.object_append(a.object_begin(n), src))
            assertEq(shown(copy), want)
            assertEq(a.item(copy, 2), a.item(src, 2))
            a.forget(copy)
        }
        const more = a.object_push(a.object_push(a.object_append(a.object_begin(3), src), short('a'), short('x')), short('2'), num(0))
        assertEq(shown(more), '2:own,7:3,a:4,abcdefg:4')
        a.forget(more)
        const after = a.object_append(a.object_push(a.object_push(a.object_begin(5), short('b'), num(9)), short('a'), short('x')), src)
        assertEq(shown(after), '7:own,b:3,a:3,abcdefg:4')
        a.forget(after)
        const none = objectOf(0, [])
        const empty = a.object_append(a.object_begin(0), none)
        assertEq(a.length(empty), 0)
        a.forget(empty)
        a.forget(none)
        a.forget(src)
        const array = arrayOf(0, [])
        const b = a.object_begin(0)
        refused(() => a.object_append(b, array))
        a.forget(b)
        a.forget(array)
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
    // `arrayIndexOf` finds a value by its bits, a zero of either sign, and a string of another block by its units, from
    // an index on; it finds no `NaN`, and no array of the same items
    clean(() => {
        const s = long()
        const inner = arrayOf(1, [num(1)])
        const same = arrayOf(1, [num(1)])
        const o = arrayOf(8, [num(-0), num(NaN), short('ab'), long(), num(2.5), short('ab'), a.keep(inner), num(0)])
        assertEq(a.arrayIndexOf(o, num(0), 0), 0)
        assertEq(a.arrayIndexOf(o, num(-0), 1), 7)
        assertEq(a.arrayIndexOf(o, num(NaN), 0), -1)
        assertEq(a.arrayIndexOf(o, num(2.5), 0), 4)
        assertEq(a.arrayIndexOf(o, short('ab'), 0), 2)
        assertEq(a.arrayIndexOf(o, short('ab'), 3), 5)
        assertEq(a.arrayIndexOf(o, short('ac'), 0), -1)
        assertEq(a.arrayIndexOf(o, s, 0), 3)
        assertEq(a.arrayIndexOf(o, s, 4), -1)
        assertEq(a.arrayIndexOf(o, inner, 0), 6)
        assertEq(a.arrayIndexOf(o, same, 0), -1)
        assertEq(a.arrayIndexOf(o, num(2.5), 8), -1)
        a.forget(s)
        a.forget(inner)
        a.forget(same)
        a.forget(o)
    })
    // a long key is found by its units: another block of the same units names the same property, and replaces its
    // value; the key's own box is found with no units read; a short key is never the same as a long one of other units
    clean(() => {
        const o = a.object_seal(a.object_push(a.object_push(a.object_begin(2), long(), num(1)), short('ab'), num(5)))
        const k = long()
        assertEq(a.find(o, k), 0)
        const o2 = a.object_push(o, k, num(2))
        assertEq(a.length(o2), 2)
        assertEq(a.item(o2, 0), num(2))
        const named = a.key(o2, 0)
        assertEq(length(named), 7)
        assertEq(a.find(o2, named), 0)
        assertEq(a.find(o2, short('ab')), 1)
        a.forget(named)
        a.forget(o2)
    })
    // the representation's own comparisons of two blocks, on blocks that the host makes of every short length too,
    // which only it makes: `===` is the same units and `<` is the order of the units, as JavaScript's are of the
    // same texts, where the texts differ in the length alone, in the first eight bytes, at a border of eight, in the
    // last units, and by a unit whose bytes order otherwise than it does; and a block that was a longer string's
    // before, whose bytes past its units are not its own, is the same as a new one of its units
    clean(() => {
        const rows = /** @type {{
            readonly host_string: (len: number) => bigint
            readonly host_units: (s: bigint) => number
            readonly stringEqual: (a: bigint, b: bigint) => number
            readonly stringBefore: (a: bigint, b: bigint) => number
        }} */ (/** @type {unknown} */ (a))
        /** A block of the IR heap of the units of `text`, of any length, which the caller owns. @type {(text: string) => bigint} */
        const made = text => {
            const s = rows.host_string(text.length)
            const units = new Uint16Array(memory.buffer, rows.host_units(s), text.length)
            for (let k = 0; k < text.length; k = k + 1) { units[k] = text.charCodeAt(k) }
            return s
        }
        /** @type {readonly string[]} */
        const texts = [
            '', 'a', 'b', '\u0100', '\u00ff', '\uffff', 'ab', 'ac', 'bb', 'abc', 'abd', 'abcd', 'abcde', 'abcdef', 'abcdeg', 'abcdefg',
            'abcdefghi', 'abcdefghj', 'xbcdefghi', 'abxdefghi', 'abcdefxhi', 'abcdefghij', 'abcdefghijk', 'abcdefghijl', 'abcdefghijkl',
            'abcdefghijklm', 'abcdefghijkl\u0100', 'abcdefghijkl\u00ff', 'abcdefghijklmnopqrst', 'abcdefghijklmnopqrsu', 'abcdefghijklmnopqrstu',
        ]
        // each block of a short text lies where a longer one was, so what is past its units is not zero
        const dirty = texts.map(text => { a.forget(made('\uffff'.repeat(text.length + 4))); return made(text) })
        const fresh = texts.map(made)
        texts.forEach((x, i) => texts.forEach((y, j) => {
            assertEq(rows.stringEqual(dirty[i], fresh[j]), x === y ? 1 : 0)
            assertEq(rows.stringEqual(fresh[j], dirty[i]), x === y ? 1 : 0)
            assertEq(rows.stringBefore(dirty[i], fresh[j]), x < y ? 1 : 0)
            assertEq(rows.stringBefore(fresh[j], dirty[i]), y < x ? 1 : 0)
        }))
        // a long key is found by another block of its units and by no other: one of another length, one of the same
        // head and other units after it, and one that differs under the head; the keys are blocks of every short
        // length too, and a short box of the same units finds the block's property
        /** @type {readonly string[]} */
        const keys = ['', 'a', 'ab', 'abc', 'abcdefghi', 'abcdefghj', 'abxdefghi', 'abcdefghij']
        const o = a.object_seal(keys.reduce((b, text, k) => a.object_push(b, made(text), num(k)), a.object_begin(keys.length)))
        assertEq(a.length(o), keys.length)
        texts.forEach((text, i) => {
            const want = keys.indexOf(text)
            assertEq(a.find(o, dirty[i]), want)
            assertEq(a.find(o, fresh[i]), want)
        })
        assertEq(a.find(o, short('ab')), 2)
        assertEq(a.find(o, short('ac')), -1)
        dirty.forEach(a.forget)
        fresh.forEach(a.forget)
        a.forget(o)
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
        assertEq(length(a.item(kept, 0)), 7)
        a.forget(brackets.unroot(handle))
    })
    // an object of the host's is misuse for `find`, `key`, `length` and `item` (S2)
    clean(() => {
        const host = h.own({ x: 1.5, abcdefg: 'y' })
        refused(() => a.length(host))
        refused(() => a.find(host, short('x')))
        refused(() => a.item(host, 0))
        refused(() => a.key(host, 1))
        a.forget(host)
    })
    // `ir_object` of an object of the IR heap answers the same owner, and of one of the host's is misuse (S2: the host
    // copies its objects into the IR itself)
    clean(() => {
        const host = h.own({ x: 1.5 })
        assert(fails(() => a.ir_object(host)))
        const again = objectOf(1, [['a', num(1)]])
        const same = a.ir_object(again)
        assertEq(same, again)
        a.forget(same)
    })
    // `join` of an array of the IR heap: a long result is one new block of the IR heap, of the units of each part and
    // separator, short boxes and long strings of the IR heap alike; a string of the host's in it is misuse (S2 step 4)
    clean(() => {
        const parts = arrayOf(1, [long(), short('x'), short('')])
        const joined = a.join(parts, short(', '))
        assert(isIrStringBits(joined))
        assertEq(textOf(joined), 'abcdefg, x, ')
        a.forget(joined)
        // the host's string comes first, so the misuse traps before a block's count is raised
        const hosts = arrayOf(1, [h.own('hello'), long()])
        assert(fails(() => a.join(hosts, short(', '))))
        a.forget(hosts)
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
    // a static literal, whose block has no heap header, is copied whole too, as a part and as the separator
    clean(() => {
        const p = memory.grow(1) * 0x1_0000
        const view = new DataView(memory.buffer)
        view.setUint32(p, 3, true)
        for (const [i, u] of [0x61, 0xd83d, 0xde00].entries()) { view.setUint16(p + 4 + 2 * i, u, true) }
        const literal = BigInt.asIntN(64, STATIC_STRING | BigInt(p))
        const parts = arrayOf(1, [literal, short('x'), literal])
        const joined = a.join(parts, literal)
        assertEq(textOf(joined), 'a\u{1f600}'.repeat(2) + 'x' + 'a\u{1f600}'.repeat(2))
        a.forget(joined)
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
    // `join` of an array of the host's is misuse (S2)
    clean(() => {
        const host = h.own(['a', 'b'])
        refused(() => a.join(host, short(',')))
        a.forget(host)
    })
    // a forged header is a misuse: a length past the capacity
    clean(() => {
        const f = arrayOf(1, [num(1)])
        const view = new DataView(memory.buffer)
        const p = Number(f & BLOCK)
        view.setUint32(p, 2, true)
        refused(() => a.length(f))
        view.setUint32(p, 1, true)
        a.forget(f)
    })
}

export const proof = {
    debug: () => steps(debugHeap, debugArrays, stringModule, false),
    release: () => steps(releaseHeap, releaseArrays, stringModule, false),
    // the release build after the assume pass: it emits, and every answer but an assumed trap is the same
    assumed: () => steps(assumedHeap, assumedArrays, assumedStrings, true),
}
