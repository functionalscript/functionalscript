/**
 * One loader for an emitted module
 * ([one-loader.md](./todo/one-loader.md) L1b): read its `fjs.layout`,
 * make a host for that layout, instantiate the module with the host's
 * imports, bind the host to the module's exports, run `init` where the
 * module has one, then `keep` what its constants hold. Each kind of host
 * keeps its own emit policy and argument order in the factory that it
 * passes. A proof that must see the phases apart (the instrumented
 * [benchmark proof](../../benchmark/proof.mjs)) does not come through
 * here.
 *
 * @module
 */

import { host as nativeHost } from '../../native/host/module.mjs'
import { emitA } from '../../runtime/string/short.f.js'
import { layoutOf } from '../../wasm/layout.mjs'
import { counting } from './count/module.mjs'

/**
 * Loads `compiled` on a host that `factory` makes of `values`, the host's
 * first boxes, and the module's layout: the module's exports and the host.
 *
 * @type {<H extends import('./types.ts').Counting>(factory: (values: readonly unknown[], layout: import('../../wasm/layout/types.ts').Layout) => H) => (compiled: WebAssembly.Module, values?: readonly unknown[]) => { readonly exports: WebAssembly.Exports, readonly host: H }}
 */
export const load = factory => (compiled, values = []) => {
    const host = factory(values, layoutOf(compiled))
    const { exports } = new WebAssembly.Instance(compiled, {
        'fjs:l0': host.imports,
        'fjs:l1-native': host.native ?? nativeHost(host.read, host.made ?? host.own, host.fail),
    })
    // a host callee reads the IR array of its arguments through the program's exports (no-Rust 7b1)
    host.bind?.(exports)
    const { init } = exports
    if (typeof init === 'function') { init() }
    host.keep()
    return { exports, host }
}

/**
 * Loads a module on a [counting host](./count/module.mjs) of `values`, of
 * string emission A, its control.
 *
 * @type {(compiled: WebAssembly.Module, values?: readonly unknown[]) => { readonly exports: WebAssembly.Exports, readonly host: import('./types.ts').Counting }}
 */
export const loadCounting = load((values, { data, scratch, entries }) => counting(values, data, entries, emitA, scratch))
