/**
 * The test host (S3, 2026-12-16): the [counting
 * host](../module.mjs) with the rows of the L0 view, which make and read
 * host cells of strings, bigints, arrays and objects (kinds 4-7). Only the
 * unit proofs of modules that are not programs, and the proofs that pass
 * `fjs:l1-native` themselves, load on it; a linked program runs on the
 * contract host, which has none of this code.
 *
 * @module
 *
 * @import { Counting, StringEmit } from '../../../l0/host/types.ts'
 * @import { HostInternals, ViewImports } from '../types.ts'
 */

import { FALSE, NULL, TRUE, UNDEFINED } from '../../../runtime/box/module.f.js'
import { emitA } from '../../../runtime/string/short.f.js'
import { answer, countingHost, entered, isIrValueBits, takeIrThrown } from '../module.mjs'
import { push, pushAll, pushProperty, seal } from '../state/module.f.js'
import { load } from '../../../l0/host/load.mjs'

/**
 * The rows of the L0 view over the counting host's `internals`.
 *
 * @type {(internals: HostInternals) => ViewImports}
 */
export const viewRows = ({ make, read, dup, drop, dropAny, ownAdmitted, readThrown, units, constant, v, memory, data, scratch, table, made, dataBase, beginBuilder, holdThrow, takeHeld, getState, setState, bracket, readers }) => ({
    make_string: (ptr, len) => make(units(ptr, len)),
    make_bigint: (sign, ptr, len) => {
        const bytes = new DataView(memory.buffer)
        if (ptr < 0 || len < 0 || ptr + 8 * len > bytes.byteLength) { throw 'fjs:l0 host: make_bigint past the memory' }
        const words = Array.from({ length: len }, (_, k) => bytes.getBigUint64(ptr + 8 * k, true))
        // NaNVM's canonical form: a sign of -1, 0 or 1, no word for 0 alone, and no top word of 0
        if (sign < -1 || sign > 1 || (sign === 0) !== (len === 0) || (len > 0 && words[len - 1] === 0n)) { throw 'fjs:l0 host: make_bigint of a form that is not canonical' }
        const m = words.reduceRight((a, w) => (a << 64n) + w, 0n)
        return make(sign < 0 ? -m : m)
    },
    // Words.sign / Words.read_words / Words.scratch: admit a host bigint into the IR (B2c).
    /** @type {(b: bigint) => number} */
    sign: b => {
        const x = read(b)
        if (typeof x !== 'bigint') { throw 'fjs:l0 host: sign of a value that is not a bigint' }
        return x === 0n ? 0 : x < 0n ? -1 : 1
    },
    // Past the data segment: admit's one-word `read_words` buffer (B2c).
    scratch: () => dataBase + data,
    /** @type {(b: bigint, start: number, len: number, ptr: number) => void} */
    read_words: (b, start, len, ptr) => {
        const x = read(b)
        if (typeof x !== 'bigint') { throw 'fjs:l0 host: read_words of a value that is not a bigint' }
        const m = x < 0n ? -x : x
        const bytes = new DataView(memory.buffer)
        if (start < 0 || len < 0 || ptr < 0 || ptr + 8 * len > bytes.byteLength) {
            throw 'fjs:l0 host: read_words past the memory'
        }
        // Loader-reserved region only, as NaNVM's `.wasm` `region("read_words", ...)`.
        if (ptr < dataBase || ptr + 8 * len > dataBase + data + scratch) {
            throw 'fjs:l0 host: read_words: out of bounds'
        }
        // Word count of the magnitude, as NaNVM's `range` on `b.length()`.
        let words = 0
        for (let t = m; t > 0n; t >>= 64n) { words += 1 }
        if (start > words || len > words - start) {
            throw 'fjs:l0 host: read_words: not a range'
        }
        let rest = m >> (64n * BigInt(start))
        for (let k = 0; k < len; k += 1) {
            bytes.setBigUint64(ptr + 8 * k, BigInt.asUintN(64, rest), true)
            rest >>= 64n
        }
    },
    undefined: constant(UNDEFINED),
    null: constant(NULL),
    true: constant(TRUE),
    false: constant(FALSE),
    kind: v.kind,
    to_f64: v.to_f64,
    from_f64: x => make(v.from_f64(x)),
    to_bool: v.to_bool,
    from_bool: b => make(v.from_bool(/** @type {0 | 1} */ (b))),
    same: v.same,
    unit: v.unit,
    dup,
    drop: dropAny,
    from_unit: c => make(v.from_unit(c)),
    concat: (a, b) => make(v.concat(a, b)),
    substring: (s, start, end) => make(v.substring(s, start, end)),
    item: (c, i) => ownAdmitted(v.item(c, i)),
    find: v.find,
    begin_array: n => beginBuilder('array', n),
    begin_object: n => beginBuilder('object', n),
    // each builder row asks the state whether the builder takes what comes before it reads it, so that a wrong
    // builder refuses first; the state is read again after the reads
    push: (b, h) => {
        answer(push(getState(), b))
        const value = read(h)
        drop(h)
        setState(answer(push(getState(), b))(value))
    },
    push_all: (b, a) => {
        answer(pushAll(getState(), b))
        const all = read(a)
        setState(answer(answer(pushAll(getState(), b))(all)))
    },
    push_property: (b, k, h) => {
        answer(pushProperty(getState(), b))
        const key = read(k)
        answer(answer(pushProperty(getState(), b))(key))
        const value = read(h)
        drop(k)
        drop(h)
        setState(answer(answer(pushProperty(getState(), b))(key))(value))
    },
    seal: b => {
        const [s, value] = answer(seal(getState(), b))
        setState(s)
        return make(value)
    },
    join: (parts, separator) => make(v.join(parts, separator)),
    key: (o, i) => ownAdmitted(v.key(o, i)),
    make_function: (code, frame, length, text) => {
        const items = read(frame)
        const t = read(text)
        if (!Array.isArray(items)) { throw 'fjs:l0 host: make_function of a frame that is not an array' }
        if (t !== undefined && typeof t !== 'string') { throw 'fjs:l0 host: make_function of a text that is not a string' }
        drop(frame)
        drop(text)
        /** @type {(...args: unknown[]) => unknown} */
        const fn = (...args) => {
            const c = code >= 0 && code < table.length ? table.get(code) : null
            if (typeof c !== 'function') { throw 'fjs:l0 host: make_function of no code' }
            const self = make(fn)
            const a = make(args)
            try {
                // the code's entry brackets itself (no-Rust L3); a trap that it abandons is recovered here
                return entered(bracket(), () => {
                    const r = c(self, a)
                    const value = read(r)
                    drop(r)
                    return value
                }, e => {
                    // a throw of the code traps, and the value that it keeps is the function's throw: the
                    // host's, or the one that waits in the program's Heap
                    const held = takeHeld()
                    if (held === null) {
                        const h = takeIrThrown(readers())
                        if (h === null) { return e }
                        return readThrown(h)
                    }
                    return held[0]
                })
            } finally {
                drop(self)
                drop(a)
            }
        }
        Object.defineProperty(fn, 'length', { value: length })
        made.set(fn, { items, text: t })
        return make(fn)
    },
    throw: h => {
        if (getState().held !== null) { throw 'fjs:l0 host: a throw after a throw' }
        // the thrown value may be the IR's, a bigint row's error text where Any holds no throws (S2); a
        // value of the host's is read and given back, whatever it holds
        if (isIrValueBits(h)) {
            holdThrow(readThrown(h))
        } else {
            const value = read(h)
            drop(h)
            holdThrow(value)
        }
    },
    frame: (self, i) => {
        const m = made.get(/** @type {object} */ (read(self)))
        if (m === undefined) { throw 'fjs:l0 host: frame of a function that make_function did not make' }
        if (i < 0 || i >= m.items.length) { throw 'fjs:l0 host: frame past its length' }
        return ownAdmitted(m.items[i])
    },
})

/**
 * The test host: a counting host that answers the contract rows and every
 * row of the L0 view (`make_string`, Words, the Containers builders,
 * `kind`, `same`, `throw`, `make_function`, `frame` and the rest, and host
 * cells of kinds 4-7), for the unit proofs of modules that are not
 * programs and import `fjs:l0`. A linked program runs on [`jsHost`](../module.mjs),
 * which answers only the contract.
 *
 * Its first boxes are those of `values`, each a scalar
 * immediate or a counted cell, and whose memory holds `data` bytes of a
 * module's data segments at `data_base`, then `scratch` bytes for
 * `Words.read_words`, and whose table holds `entries` of its code at
 * `table_base`. `stringEmit` selects whether allocating string imports may
 * return a short box (B) or always a dyn-ref (A). Default stays
 * {@link emitA} (control / proof host); NaNVM defaults to {@link emitB}.
 * Pass {@link emitB} for short emit on this host too.
 *
 * @type {(values: readonly unknown[], data?: number, entries?: number, stringEmit?: StringEmit, scratch?: number) => Counting}
 */
export const jsTestHost = (values, data = 0, entries = 0, stringEmit = emitA, scratch = 0) => {
    const { internals, ...host } = countingHost(false, values, data, entries, stringEmit, scratch)
    return { ...host, imports: { ...host.imports, ...viewRows(internals) } }
}

/**
 * Loads a module on the test host of `values`, of string emission A, its
 * control: every L0 view row under `fjs:l0`.
 *
 * @type {(compiled: WebAssembly.Module, values?: readonly unknown[]) => { readonly exports: WebAssembly.Exports, readonly host: Counting, readonly trapped: (e: unknown) => unknown }}
 */
export const loadCounting = load((values, { data, scratch, entries }) => jsTestHost(values, data, entries, emitA, scratch))
