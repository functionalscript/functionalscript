/**
 * Host proof of the loader: a program is instantiated with the contract
 * imports, `fn_same` among them, and the debug check `kind_ref`, and a
 * module that imports `frame` or `fjs:l1-native` fails to instantiate.
 * The contract host answers only those rows, so a module that imports an
 * L0 view row fails to instantiate on it, which the test host loads.
 * Instantiation is the boundary: a FunctionalScript proof cannot make a
 * WebAssembly instance.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { assert } from '../../../asserts/module.f.js'
import { contractRows, jsHost } from '../../host/js/module.mjs'
import { jsTestHost } from '../../host/js/test/module.mjs'
import { load, loadProgram } from './load.mjs'

/**
 * A module whose only import is the function `module.name`.
 *
 * @type {(module: string, name: string) => WebAssembly.Module}
 */
const importing = (module, name) => {
    const text = new TextEncoder()
    /** @type {(s: string) => readonly number[]} */
    const enc = s => { const b = text.encode(s); return [b.length, ...b] }
    /** @type {readonly number[]} */
    const body = [1, ...enc(module), ...enc(name), 0, 0]
    const bytes = Uint8Array.from([
        0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
        0x01, 0x04, 0x01, 0x60, 0x00, 0x00,
        0x02, body.length, ...body,
    ])
    return new WebAssembly.Module(bytes)
}

/** Whether instantiation refuses `f`: a missing import is a `LinkError`, and a missing import module is a `TypeError`. @type {(f: () => void) => boolean} */
const refused = f => {
    try { f(); return false } catch (e) { return e instanceof WebAssembly.LinkError || e instanceof TypeError }
}

const host = (/** @type {readonly unknown[]} */ values, /** @type {import('../../wasm/layout/types.ts').Layout} */ layout) =>
    jsTestHost(values, layout.data, layout.entries)

const contract = (/** @type {readonly unknown[]} */ values, /** @type {import('../../wasm/layout/types.ts').Layout} */ layout) =>
    jsHost(values, layout.data, layout.entries)

/** Rows of the L0 view that only the test host answers, one of each group of its rows. */
const viewRows = /** @type {const} */ (['make_string', 'make_bigint', 'read_words', 'kind', 'same', 'begin_array', 'push', 'seal', 'throw', 'make_function', 'frame', 'dup', 'drop', 'dup_ref', 'drop_ref', 'same_ref', 'call', 'text', 'length'])

export const proof = {
    // A program loader offers no `frame`, and the loader offers no `fjs:l1-native`.
    refuses: () => {
        assert(refused(() => loadProgram(host)(importing('fjs:host', 'frame'))))
        assert(refused(() => load(host)(importing('fjs:l1-native', 'numberToString'))))
        assert(refused(() => loadProgram(host)(importing('fjs:l1-native', 'numberToString'))))
    },
    // `fn_same` is the contract's identity import, so a module that imports only it instantiates.
    same: () => {
        const { exports } = loadProgram(host)(importing('fjs:host', 'fn_same'))
        assert(exports !== undefined)
    },
    // The debug check is a row the program loader offers, so a module that imports only it instantiates.
    kind: () => {
        const { exports } = loadProgram(host)(importing('fjs:host', 'kind_ref'))
        assert(exports !== undefined)
    },
    // The contract host answers exactly the contract rows and `kind_ref`, under their `fjs:host` names.
    contractRows: () => {
        assert(Object.keys(jsHost([]).imports).join() === contractRows.join())
        for (const k of contractRows.filter(k => k.startsWith('fn_') || k === 'kind_ref')) {
            assert(loadProgram(contract)(importing('fjs:host', k)).exports !== undefined)
        }
    },
    // A module that imports an L0 view row fails to instantiate on the contract host, through either loader, and
    // loads on the test host: the line between the two hosts is at instantiation, not at a call.
    contractRefusesView: () => {
        for (const k of viewRows) {
            assert(refused(() => load(contract)(importing('fjs:l0', k))))
            assert(refused(() => loadProgram(contract)(importing('fjs:host', k))))
            assert(load(host)(importing('fjs:l0', k)).exports !== undefined)
        }
    },
}
