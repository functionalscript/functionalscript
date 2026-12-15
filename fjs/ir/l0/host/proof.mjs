/**
 * Host proof of the loader: a program is instantiated with the contract
 * imports, `fn_same` among them, and the debug check `kind_ref`, and a
 * module that imports `frame` or `fjs:l1-native` fails to instantiate.
 * Instantiation is the boundary: a FunctionalScript proof cannot make a
 * WebAssembly instance.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { assert } from '../../../asserts/module.f.js'
import { jsHost } from '../../host/js/module.mjs'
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
    jsHost(values, layout.data, layout.entries)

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
}
