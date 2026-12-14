/**
 * One loader for an emitted module
 * ([one-loader.md](./todo/one-loader.md) L1b): read its `fjs.layout`,
 * make a host for that layout, instantiate the module with the host's
 * imports, bind the host to the module's exports, run `init` where the
 * module has one, then `keep` what its constants hold. Each kind of host
 * keeps its own emit policy and argument order in the factory that it
 * passes. A proof that must see the phases apart (the instrumented
 * [benchmark proof](../../benchmark/proof.mjs)) does not come through
 * here. A linked program goes through {@link loadProgram}, which offers
 * the contract imports, `fn_same` among them, and the debug check
 * `kind_ref`. No loader offers `fjs:l1-native`.
 *
 * @module
 */

import { emitA } from '../../runtime/string/short.f.js'
import { layoutOf } from '../../wasm/layout.mjs'
import { admitHostObjects, jsHost, dropAdmitted } from '../../host/js/module.mjs'

/**
 * Instantiates `compiled` with the imports `importsOf` takes from the host,
 * then binds, runs `init` where the module has one, and keeps what the
 * constants hold.
 *
 * @type {<H extends import('./types.ts').Counting>(factory: (values: readonly unknown[], layout: import('../../wasm/layout/types.ts').Layout) => H, compiled: WebAssembly.Module, values: readonly unknown[], module: string, importsOf: (host: H) => WebAssembly.ModuleImports) => { readonly exports: WebAssembly.Exports, readonly host: H }}
 */
const open = (factory, compiled, values, module, importsOf) => {
    const host = factory(values, layoutOf(compiled))
    const { exports } = new WebAssembly.Instance(compiled, { [module]: importsOf(host) })
    // a host callee reads the IR array of its arguments through the program's exports (no-Rust 7b1)
    host.bind?.(exports)
    const { init } = exports
    if (typeof init === 'function') { init() }
    // a long string of the first values becomes the IR's, now that its heap is set up (Codex P2 on #4554)
    host.admitFirst?.()
    host.keep()
    return { exports, host }
}

/**
 * Loads `compiled` on a host that `factory` makes of `values`, the host's
 * first boxes, and the module's layout: the module's exports and the host.
 *
 * @type {<H extends import('./types.ts').Counting>(factory: (values: readonly unknown[], layout: import('../../wasm/layout/types.ts').Layout) => H) => (compiled: WebAssembly.Module, values?: readonly unknown[]) => { readonly exports: WebAssembly.Exports, readonly host: H }}
 */
export const load = factory => (compiled, values = []) =>
    // A module that imports `fjs:l1-native` fails here. A proof that still needs those rows instantiates with them itself.
    open(factory, compiled, values, 'fjs:l0', host => host.imports)

/**
 * Loads a module on a [JavaScript host](../../host/js/module.mjs) of `values`, of
 * string emission A, its control.
 *
 * @type {(compiled: WebAssembly.Module, values?: readonly unknown[]) => { readonly exports: WebAssembly.Exports, readonly host: import('./types.ts').Counting }}
 */
export const loadCounting = load((values, { data, scratch, entries }) => jsHost(values, data, entries, emitA, scratch))

/**
 * The `fjs:host` imports a linked program may take: the contract rows,
 * `fn_same` among them, and `kind_ref`. `kind_ref` is outside §3. A debug
 * or checked program still imports it for the kind of a host reference.
 * A plain program does not.
 *
 * @type {readonly (keyof import('./types.ts').Imports)[]}
 */
const programImports = ['memory', 'table', 'data_base', 'table_base', 'fn_dup', 'fn_drop', 'fn_length', 'fn_text', 'fn_call', 'fn_same', 'kind_ref']

/**
 * Loads a linked program. The instance gets only the imports
 * {@link programImports} names, and no `fjs:l1-native`. A module that
 * imports any other row fails to instantiate. The same host function handed
 * in twice is two cells; `fn_same` compares the functions.
 *
 * @type {<H extends import('./types.ts').Counting>(factory: (values: readonly unknown[], layout: import('../../wasm/layout/types.ts').Layout) => H) => (compiled: WebAssembly.Module, values?: readonly unknown[]) => { readonly exports: WebAssembly.Exports, readonly host: H }}
 */
export const loadProgram = factory => (compiled, values = []) =>
    open(factory, compiled, values, 'fjs:host', host => Object.fromEntries(programImports.map(k => [k, host.imports[k]])))

/**
 * Whether `compiled` imports only the rows {@link programImports} names.
 *
 * @type {(compiled: WebAssembly.Module) => boolean}
 */
export const isProgram = compiled => WebAssembly.Module.imports(compiled).every(i => i.module === 'fjs:host' && programImports.some(k => k === i.name))

/**
 * Loads `compiled` with no first values, then admits `values` into the
 * module's IR heap and keeps them
 * ([D9](../../../../doc/sasha-gil/ir/host-boundary-inventory.md): a deep
 * copy at entry), so that the program reads them with no import: the
 * boxes to pass, in order, and `release`, which gives each back once.
 * Where the module has no IR objects (it holds no containers), a value stays
 * the host's own, as `admitHostObjects` says; String's heap module reads
 * only strings of the IR since no-Rust 7e5, so such a program refuses a
 * long string of the host's (until S2 removes that flag).
 *
 * @type {<H extends import('./types.ts').Counting>(factory: (values: readonly unknown[], layout: import('../../wasm/layout/types.ts').Layout) => H) => (compiled: WebAssembly.Module, values: readonly unknown[]) => { readonly exports: WebAssembly.Exports, readonly host: H, readonly first: readonly bigint[], readonly release: () => void }}
 */
export const loadAdmitting = factory => (compiled, values) => {
    const { exports, host } = (isProgram(compiled) ? loadProgram(factory) : load(factory))(compiled, [])
    const drop = host.imports.drop
    const admitted = admitHostObjects(exports, host.own, values, { drop, memory: host.imports.memory })
    host.keep()
    return {
        exports,
        host,
        first: admitted.map(a => a.box),
        release: () => { for (const a of admitted) { dropAdmitted(exports, drop, a) } },
    }
}
