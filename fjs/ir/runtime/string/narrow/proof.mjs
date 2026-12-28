/**
 * Host proof of the narrow and wide representation of a long string
 * ([module.f.js](./module.f.js)) on the host's WebAssembly engine: its
 * String module, Any's module that holds arrays, built from the same
 * record, and a heap, each compiled from the IR, share the host's memory.
 * The engine is the effect: the forms of a block are bytes of the memory,
 * and the modules meet only there. On the debug paged heap, which counts
 * its live blocks, and on the release paged heap, as checked and after the
 * assume pass: a string that the host admits is wide; a `concat` and a
 * `substring` whose units all fit a byte are narrow, whatever forms they
 * read, and wide with one unit that does not; and the length, each unit,
 * `===`, `<` and an object's key are those of the units, across the forms,
 * as JavaScript's are of the same texts.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 *
 * @import { Cells } from '../../../../types/list/types.ts'
 * @import { RequiredMap } from '../../../../types/object/types.ts'
 * @import { Module } from '../../../types.ts'
 * @import { Profile } from '../../../pipeline/types.ts'
 */

import { assert, assertEq, assertOk } from '../../../../asserts/module.f.js'
import { write } from '../../../../media/wasm/binary/write/module.f.js'
import { toArray } from '../../../../types/list/alt/module.f.js'
import { emit } from '../../../wasm/module.f.js'
import { hostOf, layoutOf } from '../../../wasm/testlib.mjs'
import { BLOCK, isIrStringBits, STATIC_STRING } from '../../box/module.f.js'
import { modulesOf } from '../../containers/module.f.js'
import { irHeapSlot, withIrHeap } from '../../heap/bracket.mjs'
import { checkedPaged, paged } from '../../heap/module.f.js'
import { readyOf, wasmChecked, wasmRelease } from '../../../pipeline/module.f.js'
import { pack } from '../short.f.js'
import { rep, withHeap as strings } from './module.f.js'

/** A module's WebAssembly module, through the chain of a profile. @type {(profile: Profile) => (m: Module) => WebAssembly.Module} */
const compile = profile => m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyOf(profile)(m))))))

const checked = compile(wasmChecked)
const release = compile(wasmRelease)
const arrays = modulesOf(rep)

/** The units of a text. @type {(text: string) => readonly number[]} */
const unitsOf = text => Array.from({ length: text.length }, (_, k) => text.charCodeAt(k))

/** Whether every unit of a text fits a byte. @type {(text: string) => boolean} */
const fits = text => unitsOf(text).every(u => u <= 0xff)

/** The short box of a text of a few units. @type {(text: string) => bigint} */
const short = text => BigInt.asIntN(64, assertOk(pack(unitsOf(text))))

/** The bits of a number's box. @type {(x: number) => bigint} */
const num = x => {
    const view = new DataView(new ArrayBuffer(8))
    view.setFloat64(0, x, true)
    return view.getBigInt64(0, true)
}

/** Whether bits are a string whose units are in this memory: a long one of the IR heap, or a static literal. @type {(b: bigint) => boolean} */
const isOwnString = b => isIrStringBits(b) || (b & 0xFFFF_FFFF_0000_0007n) === STATIC_STRING

/** Whether `f` throws: a trap, or a failure of the host's. @type {(f: () => unknown) => boolean} */
const fails = f => {
    try {
        f()
        return false
    } catch {
        return true
    }
}

/**
 * The steps on a heap, Any's module and String's, which are `trusting`
 * where the assume pass took their assumed traps away.
 *
 * @type {(heapModule: WebAssembly.Module, arrayModule: WebAssembly.Module, stringModule: WebAssembly.Module, trusting: boolean) => void}
 */
const steps = (heapModule, arrayModule, stringModule, trusting) => {
    const { data, scratch, entries } = layoutOf(arrayModule)
    const raw = hostOf([], data, entries, scratch)
    const memory = /** @type {WebAssembly.Memory} */ (raw.imports.memory)
    const heap = new WebAssembly.Instance(heapModule, { 'fjs:l0': { memory } }).exports
    const init = /** @type {() => void} */ (heap.init)
    init()
    const irHeap = irHeapSlot()
    irHeap.bind(heap, k => k)
    const h = withIrHeap(raw, irHeap.bracket)
    const s = /** @type {{
        readonly concat: (x: bigint, y: bigint) => bigint
        readonly substring: (x: bigint, start: number, end: number) => bigint
        readonly length: (x: bigint) => number
        readonly unit: (x: bigint, i: number) => number
    }} */ (/** @type {unknown} */ (new WebAssembly.Instance(stringModule, { 'fjs:l0': h.imports, 'fjs:ir/heap': heap }).exports))
    const host = /** @type {RequiredMap<'length' | 'unit', (...args: readonly bigint[]) => unknown>} */ (/** @type {unknown} */ (h.imports))
    /** @type {(name: 'length' | 'unit') => (...args: readonly bigint[]) => unknown} */
    const viaStrings = name => (...args) => isOwnString(args[0]) ? /** @type {(...args: readonly bigint[]) => unknown} */ (/** @type {unknown} */ (s[name]))(...args) : host[name](...args)
    const imports = /** @type {const} */ ({ 'fjs:l0': { ...h.imports, length: viaStrings('length'), unit: viaStrings('unit'), concat: s.concat }, 'fjs:ir/heap': heap })
    const a = /** @type {{
        readonly forget: (v: bigint) => number
        readonly keep: (v: bigint) => bigint
        readonly object_begin: (n: number) => bigint
        readonly object_push: (b: bigint, k: bigint, v: bigint) => bigint
        readonly object_seal: (b: bigint) => bigint
        readonly array_begin: (n: number) => bigint
        readonly array_push: (b: bigint, v: bigint) => bigint
        readonly array_seal: (b: bigint) => bigint
        readonly join: (parts: bigint, sep: bigint) => bigint
        readonly find: (o: bigint, k: bigint) => number
        readonly host_string: (len: number) => bigint
        readonly host_units: (s: bigint) => number
        readonly host_units_length: (s: bigint) => number
        readonly stringEqual: (a: bigint, b: bigint) => number
        readonly stringBefore: (a: bigint, b: bigint) => number
    }} */ (/** @type {unknown} */ (new WebAssembly.Instance(arrayModule, imports).exports))
    const live = /** @type {(() => number) | undefined} */ (heap.live)
    h.keep()
    const open = /** @type {() => void} */ (heap.enter)
    open()
    const view = () => new DataView(memory.buffer)
    /** The word of the block of a long string, and where the block is. @type {(v: bigint) => readonly [number, number]} */
    const word = v => { const p = Number(v & BLOCK); return [view().getUint32(p, true), p] }
    /** A wide block of the units of `text`, as a host admits it, which the caller owns. @type {(text: string) => bigint} */
    const admitted = text => {
        const v = a.host_string(text.length)
        assertEq(a.host_units_length(v), text.length)
        const units = new Uint16Array(memory.buffer, a.host_units(v), text.length)
        for (let k = 0; k < text.length; k = k + 1) { units[k] = text.charCodeAt(k) }
        // the word says wide, and its other bits are the count
        const [w] = word(v)
        assertEq(w, (0x8000_0000 | text.length) >>> 0)
        return v
    }
    /** The text of a string of the IR, unit by unit through String. @type {(v: bigint) => string} */
    const textOf = v => String.fromCharCode(...Array.from({ length: s.length(v) }, (_, k) => s.unit(v, k)))
    /** The block of `v` is of the form that `text` asks of a string that the program made: narrow with its bytes, or wide. @type {(v: bigint, text: string) => void} */
    const formed = (v, text) => {
        assertEq(textOf(v), text)
        // two units at most are a short box, which is no block
        if (!isIrStringBits(v)) { assert(text.length <= 2); return }
        const [w, p] = word(v)
        if (fits(text)) {
            // the plain count, a slot of zero, and a byte for each unit
            assertEq(w, text.length)
            assertEq(view().getUint32(p + 4, true), 0)
            for (let k = 0; k < text.length; k = k + 1) { assertEq(view().getUint8(p + 8 + k), text.charCodeAt(k)) }
        } else {
            assertEq(w, (0x8000_0000 | text.length) >>> 0)
            for (let k = 0; k < text.length; k = k + 1) { assertEq(view().getUint16(p + 4 + 2 * k, true), text.charCodeAt(k)) }
        }
    }
    /** An operand of the units of `text`: a short box where one holds them and `boxed`, and else a wide block. @type {(text: string, boxed: boolean) => bigint} */
    const operand = (text, boxed) => {
        if (boxed && text.length <= 2) { return short(text) }
        return admitted(text)
    }
    const before = live?.()
    /** @type {readonly string[]} */
    const texts = [
        'abc', 'abd', 'ab', 'abcd', 'abcdefgh', 'abcdefghi', 'abcdefghj', 'xbcdefghi', 'caf\u00e9 au lait', 'caf\u00ea au lait',
        '\u00ff\u00ff\u00ff', '\u00ff\u0100\u00ff', '\u00fe\u00ff\u00ff', 'abc\u0100', 'abc\u00ff', 'a\ud800b', 'a\udc00b', 'a\ud83d\ude00b',
        '\u0434\u043b\u0438\u043d\u0430', 'abcdefghijklmnopqrst', 'abcdefghijklmnopqrsu', 'abcdefghijklmnopqrs\u0100',
    ]
    /** @type {Cells<bigint>} */
    let owned = null
    /** `v`, which the step drops at its end. @type {(v: bigint) => bigint} */
    const own = v => { if (isIrStringBits(v)) { owned = { first: v, tail: owned } } return v }
    // each text as the host admits it, wide, and as the program makes it, by `concat` at each cut, of wide blocks
    // and of short boxes, and by `substring` of a longer wide string with a unit that fits no byte around it
    const wide = texts.map(text => own(admitted(text)))
    const byConcat = texts.map(text => {
        const all = Array.from({ length: text.length + 1 }, (_, cut) => [false, true].map(boxed => {
            const [x, y] = [own(operand(text.slice(0, cut), boxed)), own(operand(text.slice(cut), boxed))]
            const made = own(s.concat(x, y))
            // an empty operand answers the other, which is the host's wide block, or a short box
            if (cut !== 0 && cut !== text.length) { formed(made, text) } else { assertEq(textOf(made), text) }
            return made
        }))
        return all[1][0]
    })
    const bySubstring = texts.map(text => {
        const around = own(admitted(`\u0100${text}\u0101`))
        const made = own(s.substring(around, 1, 1 + text.length))
        formed(made, text)
        // a part of a narrow block is narrow, and a part of a wide one that fits is too
        if (text.length > 3) {
            const part = own(s.substring(made, 1, text.length))
            formed(part, text.slice(1))
        }
        return made
    })
    // a narrow operand and a wide one that fits make a narrow block, and with one unit that does not, a wide one
    texts.forEach((text, i) => {
        formed(own(s.concat(byConcat[i], wide[i])), text + text)
        formed(own(s.concat(wide[i], bySubstring[i])), text + text)
        formed(own(s.concat(byConcat[i], wide[3])), text + texts[3])
        formed(own(s.concat(byConcat[11], bySubstring[i])), texts[11] + text)
    })
    // a block that lies where a longer one was, whose bytes past its units are so not its own: a wide one after a
    // wide one of the highest units, and a narrow one after a narrow one of the highest bytes
    const dirtyWide = texts.map(text => { a.forget(admitted('\uffff'.repeat(text.length + 4))); return own(admitted(text)) })
    const dirtyNarrow = texts.map(text => {
        const [x, y] = [own(admitted('\u00ff'.repeat(text.length + 2))), own(admitted('\u00ff\u00ff\u00ff'))]
        a.forget(s.concat(x, y))
        return own(s.concat(own(admitted(text.slice(0, 1))), own(admitted(text.slice(1)))))
    })
    // the length, `===` and `<` are of the units, across every pair of forms
    /** @type {readonly (readonly bigint[])[]} */
    const forms = [wide, byConcat, bySubstring, dirtyWide, dirtyNarrow]
    texts.forEach((x, i) => texts.forEach((y, j) => forms.forEach(fx => forms.forEach(fy => {
        assertEq(s.length(fx[i]), x.length)
        assertEq(a.stringEqual(fx[i], fy[j]), x === y ? 1 : 0)
        assertEq(a.stringBefore(fx[i], fy[j]), x < y ? 1 : 0)
    }))))
    // a key is found by a string of its units of any form, and by no other, a near miss of the same length too
    forms.forEach(keysOf => {
        const keys = /** @type {readonly number[]} */ ([0, 4, 5, 6, 8, 10, 11, 19])
        const o = a.object_seal(keys.reduce((b, k, n) => a.object_push(b, a.keep(keysOf[k]), num(n)), a.object_begin(keys.length)))
        texts.forEach((_, i) => forms.forEach(f => assertEq(a.find(o, f[i]), keys.indexOf(i))))
        a.forget(o)
    })
    // a static literal is narrow, with a byte for each unit, so `join` writes its units one by one into its wide block
    {
        const p = memory.grow(1) * 0x1_0000
        const text = /** @type {const} */ ('literal')
        view().setUint32(p, text.length, true)
        unitsOf(text).forEach((u, k) => view().setUint8(p + 8 + k, u))
        const literal = BigInt.asIntN(64, STATIC_STRING | BigInt(p))
        const parts = a.array_seal([literal, short('x'), literal].reduce((b, v) => a.array_push(b, v), a.array_begin(3)))
        assertEq(textOf(own(a.join(parts, literal))), [text, 'x', text].join(text))
        a.forget(parts)
    }
    // The word and the count are two things at the border too, with no block of that size: a forged word of the
    // most units, wide and narrow, reads as that count, and one unit more is no value, which a checked build
    // refuses; the mark is no part of a count, and a new string of more than the most units is out of memory
    {
        const [w, p] = word(wide[0])
        const most = /** @type {const} */ (0x1FFF_FFE8)
        view().setUint32(p, (0x8000_0000 | most) >>> 0, true)
        assertEq(a.host_units_length(wide[0]), most)
        assertEq(s.length(wide[0]), most)
        view().setUint32(p, most, true)
        assertEq(a.host_units_length(wide[0]), most)
        assertEq(s.length(wide[0]), most)
        for (const forged of [(0x8000_0000 | (most + 1)) >>> 0, most + 1, 0xFFFF_FFFF, 0x7FFF_FFFF]) {
            view().setUint32(p, forged, true)
            assert(fails(() => a.host_units_length(wide[0])))
            assert(trusting || fails(() => s.length(wide[0])))
        }
        view().setUint32(p, w, true)
        assertEq(textOf(wide[0]), texts[0])
        assert(fails(() => a.host_string(most + 1)))
        assert(fails(() => a.host_string(0x8000_0000)))
    }
    toArray(owned).forEach(v => a.forget(v))
    assertEq(live?.(), before)
}

export const proof = {
    debug: () => steps(checked(checkedPaged), checked(arrays.checked), checked(strings), false),
    release: () => steps(checked(paged), checked(arrays.plain), checked(strings), false),
    // the release build after the assume pass
    assumed: () => steps(release(paged), release(arrays.plain), release(strings), true),
}
