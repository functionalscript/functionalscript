/**
 * Host proof of the narrow and wide representation of a long string
 * ([module.f.js](./module.f.js)) on the host's WebAssembly engine: its
 * String module, Any's module that holds arrays, built from the same
 * record, and a heap, each compiled from the IR, share the host's memory.
 * The engine is the effect: the forms of a block are bytes of the memory,
 * and the modules meet only there. On each heap, the arenas and the paged
 * ones, those of the debug builds, which count their live blocks, among
 * them, and with the assume pass too: a string that the host admits is wide; a `concat` and a
 * `substring` whose units all fit a byte are narrow, whatever forms they
 * read, as is a `join`, and wide with one unit that does not; and the length, each unit,
 * `===`, `<` and an object's key are those of the units, across the forms,
 * as JavaScript's are of the same texts. A host reads the units of either
 * form where they lie.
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
import { BLOCK, STATIC_STRING, isIrStringBits } from '../../box/module.f.js'
import { hostUnitAt } from '../../any/module.f.js'
import { modulesOf } from '../../containers/module.f.js'
import { checkedPaged, copied, counted, module as arena, paged } from '../../heap/module.f.js'
import { irHeapSlot, withIrHeap } from '../../heap/bracket.mjs'
import { readyOf, wasmChecked, wasmRelease } from '../../../pipeline/module.f.js'
import { pack } from '../short.f.js'
import { withHeap as stockStrings } from '../heap.f.js'
import { rep as stockRep } from '../rep.f.js'
import { rep, withHeap as strings } from './module.f.js'

/** A module's WebAssembly module, through the chain of a profile. @type {(profile: Profile) => (m: Module) => WebAssembly.Module} */
const compile = profile => m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyOf(profile)(m))))))

const checked = compile(wasmChecked)
const release = compile(wasmRelease)
const arrays = modulesOf(rep)
const stockArrays = modulesOf(stockRep)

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
 * A heap, Any's module and String's on one memory: `below` is the size of
 * the memory before the heap grows it, `s` String's functions and `a` Any's.
 *
 * @param {WebAssembly.Module} heapModule
 * @param {WebAssembly.Module} arrayModule
 * @param {WebAssembly.Module} stringModule
 */
const instances = (heapModule, arrayModule, stringModule) => {
    const { data, scratch, entries } = layoutOf(arrayModule)
    const raw = hostOf([], data, entries, scratch)
    const memory = /** @type {WebAssembly.Memory} */ (raw.imports.memory)
    // the memory that the heap's is grown past: the module's data and the host's scratch, and what is left of the page
    const below = memory.buffer.byteLength
    assert(data + scratch + 64 <= below)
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
    return { memory, below, heap, h, s, a }
}

/**
 * The steps on a heap, Any's module and String's, which are `trusting`
 * where the assume pass took their assumed traps away, and where the heap
 * `reuses` the place of a dropped block.
 *
 * @type {(heapModule: WebAssembly.Module, arrayModule: WebAssembly.Module, stringModule: WebAssembly.Module, trusting: boolean, reuses: boolean) => void}
 */
const steps = (heapModule, arrayModule, stringModule, trusting, reuses) => {
    const { memory, below, heap, h, s, a } = instances(heapModule, arrayModule, stringModule)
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
            // the plain count, and a byte for each unit after 8 bytes
            assertEq(w, text.length)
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
    // `join` is narrow where every unit of the items and of the separator fits a byte, whatever forms they are of,
    // and wide with one unit that does not, in an item, first or last, or in the separator
    {
        const [nine, tenth] = [own(admitted('separator')), own(admitted('separato\u0100'))]
        /** @type {readonly (readonly [string, bigint])[]} */
        const separators = [['', short('')], [', ', short(', ')], ['\u0100', short('\u0100')], ['separator', nine], ['separator', own(s.concat(nine, short('')))], ['separato\u0100', tenth]]
        const boxes = ['', 'a', '\u0100', 'ab'].map(t => /** @type {const} */ ([t, short(t)]))
        texts.forEach((text, i) => {
            const j = (i + 1) % texts.length
            /** @type {readonly (readonly (readonly [string, bigint])[])[]} */
            const lists = [
                [[text, wide[i]], [text, byConcat[i]], [text, bySubstring[i]]],
                [[text, byConcat[i]], boxes[1], [texts[j], bySubstring[j]], boxes[0]],
                [boxes[3], [text, wide[i]], boxes[2]],
                [[text, bySubstring[i]]],
            ]
            for (const list of lists) {
                const parts = a.array_seal(list.reduce((b, [, v]) => a.array_push(b, isIrStringBits(v) ? a.keep(v) : v), a.array_begin(list.length)))
                for (const [text_, separator] of separators) { formed(own(a.join(parts, separator)), list.map(([t]) => t).join(text_)) }
                a.forget(parts)
            }
        })
    }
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
    // `join` copies a static literal, which is narrow here, whole into its own narrow block
    {
        const p = memory.grow(1) * 0x1_0000
        const text = /** @type {const} */ ('literal')
        view().setUint32(p, text.length, true)
        unitsOf(text).forEach((u, k) => view().setUint8(p + 8 + k, u))
        const literal = BigInt.asIntN(64, STATIC_STRING | BigInt(p))
        const parts = a.array_seal([literal, short('x'), literal].reduce((b, v) => a.array_push(b, v), a.array_begin(3)))
        formed(own(a.join(parts, literal)), [text, 'x', text].join(text))
        a.forget(parts)
    }
    // Every block of these has bytes of its own past its units, up to the next multiple of 8.
    {
        /** `v`, with `byte` in each byte of its block past its units. @type {(v: bigint, byte: number) => bigint} */
        const dirtied = (v, byte) => {
            if (!isIrStringBits(v)) { return v }
            const [w, p] = word(v)
            const end = w >= 0x8000_0000 ? p + 4 + 2 * (w - 0x8000_0000) : p + 8 + w
            for (let k = end; k % 8 !== 0; k = k + 1) { view().setUint8(k, byte) }
            return v
        }
        // A literal whose units end where the memory does, 20 bytes of them: no comparison loads past them.
        {
            const text = /** @type {const} */ ('abcdefghi\u0100')
            const others = [text, 'abcdefghi\u0101', `${text}j`, 'abcdefghi'].map(t => /** @type {const} */ ([t, own(admitted(t))]))
            memory.grow(1)
            const p = memory.buffer.byteLength - 24
            view().setUint32(p, (0x8000_0000 | text.length) >>> 0, true)
            unitsOf(text).forEach((u, k) => view().setUint16(p + 4 + 2 * k, u, true))
            const last = BigInt.asIntN(64, STATIC_STRING | BigInt(p))
            for (const [t, v] of others) {
                assertEq(a.stringEqual(last, v), text === t ? 1 : 0)
                assertEq(a.stringBefore(last, v), text < t ? 1 : 0)
                assertEq(a.stringBefore(v, last), t < text ? 1 : 0)
            }
        }
        let free = memory.grow(1) * 0x1_0000
        /** A static literal of `text`, narrow where every unit fits a byte. @type {(text: string) => bigint} */
        const literal = text => {
            const p = free
            const units = unitsOf(text)
            free = free + 8 * Math.ceil((8 + 2 * text.length) / 8)
            for (let k = p; k < free; k = k + 1) { view().setUint8(k, 0x33) }
            view().setUint32(p, fits(text) ? text.length : (0x8000_0000 | text.length) >>> 0, true)
            units.forEach((u, k) => fits(text) ? view().setUint8(p + 8 + k, u) : view().setUint16(p + 4 + 2 * k, u, true))
            return BigInt.asIntN(64, STATIC_STRING | BigInt(p))
        }
        /** The block, narrow where every unit fits a byte, that `substring` makes of `text`, or a short box. @type {(text: string) => bigint} */
        const made = text => own(s.substring(own(admitted(`<${text}>`)), 1, 1 + text.length))
        /** `text` in each way that a string of its units may lie. @type {(text: string) => readonly bigint[]} */
        const waysOf = text => {
            const box = pack(unitsOf(text))
            return [
                dirtied(made(text), 0x55), dirtied(made(text), 0xaa), dirtied(own(admitted(text)), 0x55), dirtied(own(admitted(text)), 0xaa),
                literal(text), ...(box[0] === 'ok' ? [short(text)] : []),
            ]
        }
        const alphabet = /** @type {const} */ ('abcdefghijklmnopqrstuvwxy')
        /** @type {(x: string, xs: readonly bigint[], y: string, ys: readonly bigint[]) => void} */
        const compared = (x, xs, y, ys) => xs.forEach(vx => ys.forEach(vy => {
            assertEq(a.stringEqual(vx, vy), x === y ? 1 : 0)
            assertEq(a.stringBefore(vx, vy), x < y ? 1 : 0)
            assertEq(a.stringBefore(vy, vx), y < x ? 1 : 0)
        }))
        // Texts of less than eight bytes of units, of as many, of a few more and of a multiple, in both forms: each
        // against itself, against a text that differs from it at one place, whichever, and against each prefix. After
        // the unit that is greater come lower ones, and a unit past a byte has a low byte of 0, so the order of the
        // bytes read as one number would be another.
        const whole = [1, 2, 3, 4, 5, 7, 8, 9, 12, 15, 16, 17, 24, 25].map(length => {
            const text = alphabet.slice(0, length)
            return /** @type {const} */ ([text, waysOf(text)])
        })
        for (const [x, xs] of whole) {
            for (const [y, ys] of whole) { compared(x, xs, y, ys) }
            for (let k = 0; k < x.length; k = k + 1) {
                for (const greater of ['z', '\u0100']) {
                    const y = `${x.slice(0, k)}${greater}${'A'.repeat(x.length - k - 1)}`
                    compared(x, xs, y, waysOf(y))
                }
            }
        }
        // two wide blocks that hold a unit past a byte, and so are both wide when the program makes them
        for (const length of [3, 4, 5, 8, 9]) {
            const x = `\u0100${alphabet.slice(1, length)}`
            const xs = waysOf(x)
            compared(x, xs, x, waysOf(x))
            for (let k = 1; k < length; k = k + 1) {
                const y = `${x.slice(0, k)}\u0200${'A'.repeat(length - k - 1)}`
                compared(x, xs, y, waysOf(y))
            }
            compared(x, xs, `${x}a`, waysOf(`${x}a`))
        }
        // `substring` from every place to every place, of a block of each form and of a literal of each
        for (const text of [alphabet, `${alphabet.slice(0, 12)}\u0100${alphabet.slice(13)}`]) {
            for (const v of waysOf(text)) {
                for (let from = 0; from <= text.length; from = from + 1) {
                    for (let to = from; to <= text.length; to = to + 1) {
                        const part = own(s.substring(v, from, to))
                        // the whole of a string is the string itself
                        if (to - from < text.length) { formed(part, text.slice(from, to)) } else { assertEq(textOf(part), text) }
                    }
                }
            }
        }
        // `concat` and `join` of a short box of each kind and of literals of both forms
        const pieces = ['', 'a', '\u0100', 'ab', 'a\u0100', 'abc', '\u00ff\u00fe\u00fd', 'a\u0100c', 'abcd', 'abcde', 'abcdef', 'abcdefg', 'abcdefgh']
            .map(text => /** @type {const} */ ([text, short(text)]))
            .concat(['a literal', 'a literal \u0100'].map(text => /** @type {const} */ ([text, literal(text)])))
        for (const [x, vx] of pieces) {
            for (const [y, vy] of pieces) {
                const both = own(s.concat(vx, vy))
                if (x !== '' && y !== '') { formed(both, x + y) } else { assertEq(textOf(both), x + y) }
                const parts = a.array_seal([vx, vy, vx].reduce((b, v) => a.array_push(b, v), a.array_begin(3)))
                for (const [z, vz] of pieces) { formed(own(a.join(parts, vz)), [x, y, x].join(z)) }
                a.forget(parts)
            }
        }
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
    // The hosts read the units where they lie, two bytes each of a wide block and one byte each of a narrow one, and
    // tell the width by the address: a read makes no block and writes nothing.
    {
        /** The text of a string as a host reads it. @type {(v: bigint) => string} */
        const read = v => {
            const at = a.host_units(v)
            const units = hostUnitAt(at) === 1 ? Uint8Array : Uint16Array
            return Array.from(new units(memory.buffer, at, a.host_units_length(v)), u => String.fromCharCode(u)).join('')
        }
        const now = live?.()
        texts.forEach((text, i) => {
            const [, wp] = word(wide[i])
            assertEq(`${a.host_units(wide[i])} ${hostUnitAt(wp + 4)}`, `${wp + 4} 2`)
            assertEq(read(wide[i]), text)
            for (const made of [byConcat[i], bySubstring[i], dirtyNarrow[i]].filter(isIrStringBits)) {
                const [, p] = word(made)
                assertEq(a.host_units(made), p + (fits(text) ? 8 : 4))
                assertEq(read(made), text)
                formed(made, text)
            }
        })
        // A place that a narrow block and a wide one have in turn is read as the one that lies there, and every
        // block is at a multiple of 8, a large one of each form too, whose units pass a page.
        /** The place of a string that `text` makes, narrow or as a host admits it, which is then dropped. @type {(text: string, thin: boolean) => number} */
        const placed = (text, thin) => {
            const [x, y] = thin ? [admitted(text.slice(0, 3)), admitted(text.slice(3))] : [0n, 0n]
            const v = thin ? s.concat(x, y) : admitted(text)
            if (thin) { a.forget(x); a.forget(y) }
            const [, p] = word(v)
            assertEq(`${p % 8} ${a.host_units(v) - p} ${read(v) === text}`, `0 ${thin ? 8 : 4} true`)
            a.forget(v)
            return p
        }
        // 8 + 40 bytes and 4 + 2 * 22 are blocks of one size
        const turns = Array.from({ length: 8 }, (_, k) => placed((k % 2 === 0 ? 'n' : '\u0101').repeat(k % 2 === 0 ? 40 : 22), k % 2 === 0))
        const narrowPlaces = turns.filter((_, k) => k % 2 === 0)
        assertEq(turns.some((p, k) => k % 2 === 1 && narrowPlaces.includes(p)), reuses)
        for (const length of [0x7FF8, 0x8000, 0x1_0001, 0x2_0003]) {
            placed('\u00ff'.repeat(length), true)
            placed('\u0100\u00ff'.repeat(length / 2), false)
        }
        // A static block of either form is read as one of the heap is. The blocks here are laid by hand below the
        // heap's memory, where a module's data lies.
        const sb = below - 64
        const literal = /** @type {const} */ ('static text')
        view().setUint32(sb, literal.length, true)
        for (let k = 0; k < literal.length; k = k + 1) { view().setUint8(sb + 8 + k, literal.charCodeAt(k)) }
        const wideLiteral = /** @type {const} */ ('static \u0100')
        view().setUint32(sb + 24, (0x8000_0000 | wideLiteral.length) >>> 0, true)
        for (let k = 0; k < wideLiteral.length; k = k + 1) { view().setUint16(sb + 28 + 2 * k, wideLiteral.charCodeAt(k), true) }
        for (const [at, text] of /** @type {const} */ ([[sb, literal], [sb + 24, wideLiteral]])) {
            const fixed = BigInt.asIntN(64, STATIC_STRING | BigInt(at))
            assertEq(textOf(fixed), text)
            assertEq(read(fixed), text)
        }
        assertEq(live?.(), now)
        toArray(owned).forEach(v => a.forget(v))
    }
    assertEq(live?.(), before)
}

/**
 * A string that the host admits has units of two bytes, whatever its count
 * and whichever strings the modules are of, as its address says before the
 * host writes one: of no units too, at a place that a string before it left,
 * and past a page.
 *
 * @type {(heapModule: WebAssembly.Module, arrayModule: WebAssembly.Module, stringModule: WebAssembly.Module) => void}
 */
const admission = (heapModule, arrayModule, stringModule) => {
    const { memory, heap, h, a } = instances(heapModule, arrayModule, stringModule)
    h.keep()
    const open = /** @type {() => void} */ (heap.enter)
    open()
    for (const length of [0, 1, 2, 3, 4, 7, 8, 9, 0, 40, 22, 0x7FFE, 0x7FFF, 0x8001, 0, 3]) {
        // two alive, and one that takes the place of the first where the heap reuses it
        const pair = [a.host_string(length), a.host_string(length)]
        a.forget(pair[0])
        for (const v of [pair[1], a.host_string(length)]) {
            const at = a.host_units(v)
            assertEq(`${at % 8} ${hostUnitAt(at)} ${a.host_units_length(v)}`, `4 2 ${length}`)
            const units = Array.from({ length }, (_, k) => k % 3 === 0 ? 0xFFFF : k & 0xFF)
            new Uint16Array(memory.buffer, at, length).set(units)
            assertEq(new Uint16Array(memory.buffer, a.host_units(v), a.host_units_length(v)).join(), units.join())
            a.forget(v)
        }
    }
}

export const proof = {
    // each heap, with the stock strings and with the narrow ones, as checked and after the assume pass
    admission: () => {
        for (const [any, string] of /** @type {const} */ ([[stockArrays, stockStrings], [arrays, strings]])) {
            for (const compiled of [checked, release]) {
                for (const heap of [checkedPaged, counted]) { admission(compiled(heap), compiled(any.checked), compiled(string)) }
                for (const heap of [paged, copied, arena]) { admission(compiled(heap), compiled(any.plain), compiled(string)) }
            }
        }
    },
    debug: () => steps(checked(checkedPaged), checked(arrays.checked), checked(strings), false, true),
    debugArena: () => steps(checked(counted), checked(arrays.checked), checked(strings), false, false),
    release: () => steps(checked(paged), checked(arrays.plain), checked(strings), false, true),
    copied: () => steps(checked(copied), checked(arrays.plain), checked(strings), false, true),
    arena: () => steps(checked(arena), checked(arrays.plain), checked(strings), false, false),
    // the release build after the assume pass
    assumed: () => steps(release(paged), release(arrays.plain), release(strings), true, true),
}
