/**
 * One loader for an emitted module
 * ([one-loader.md](./todo/one-loader.md) L1b): read its `fjs.layout`,
 * make a host for that layout, instantiate the module with the host's
 * imports, bind the host to the module's exports and to what its traps
 * read as, run `init` where the module has one, then `keep` what its
 * constants hold. Where a module constant throws, `init` throws that
 * value, as Node's import of the module does; any other trap of a debug
 * build's `init` throws its site's text
 * ([host-contract.md R8](../../../../doc/sasha-gil/ir/host-contract.md#5-rules)), and so does a trap that
 * `trapped` reads, which the loader gives for the caller's own calls of
 * the exports. Each kind of host
 * keeps its own emit policy and argument order in the factory that it
 * passes. A proof that must see the phases apart (the instrumented
 * [benchmark proof](../../benchmark/proof.mjs)) does not come through
 * here. A linked program goes through {@link loadProgram}, which offers
 * the contract imports, `fn_same` among them, and the debug check
 * `kind_ref`. No loader offers `fjs:l1-native`.
 *
 * @module
 */

import { layoutOf } from '../../wasm/layout.mjs'
import { reasonsOf } from '../../wasm/traps.mjs'
import { admitHostObjects, contractRows, dropAdmitted, reachesFunction } from '../../host/js/module.mjs'

/**
 * What a failed `init` throws to the loader's caller: the value that a
 * module constant threw, where one waits in the host, read as the host
 * reads a thrown value of a call (a `TypeError` of L1 is the string
 * `'TypeError: …'`), as Node's import of the module throws it; else the
 * trap as `trapped` reads it. The host takes the value over and recovers
 * at its top, as after any throw that reaches it. A value that holds a
 * function of the IR stays held, so that the function stays callable;
 * any other is given back at once.
 *
 * @type {(host: import('./types.ts').ContractHost, trapped: (e: unknown) => unknown, e: unknown) => unknown}
 */
const initThrown = (host, trapped, e) => {
    if (host.has_thrown() === 0) { return trapped(e) }
    const t = host.thrown()
    const value = host.take(t)
    host.recover()
    if (!reachesFunction(value)) { host.drop(t) }
    return value
}

/**
 * Instantiates `compiled` with the imports `importsOf` takes from the host,
 * then binds, runs `init` where the module has one, and keeps what the
 * constants hold.
 *
 * @type {<H extends import('./types.ts').ContractHost>(factory: (values: readonly unknown[], layout: import('../../wasm/layout/types.ts').Layout) => H, compiled: WebAssembly.Module, values: readonly unknown[], module: string, importsOf: (host: H) => WebAssembly.ModuleImports) => import('./types.ts').Loaded<H>}
 */
const open = (factory, compiled, values, module, importsOf) => {
    const host = factory(values, layoutOf(compiled))
    const { exports } = new WebAssembly.Instance(compiled, { [module]: importsOf(host) })
    const trapped = reasonsOf(compiled, exports)
    // a host callee reads the IR array of its arguments through the program's exports (no-Rust 7b1)
    host.bind?.(exports, trapped)
    const { init } = exports
    if (typeof init === 'function') {
        try { init() } catch (e) { throw initThrown(host, trapped, e) }
    }
    // a long string of the first values becomes the IR's, now that its heap is set up (Codex P2 on #4554)
    host.admitFirst?.()
    host.keep()
    return { exports, host, trapped }
}

/**
 * Loads `compiled` on a host that `factory` makes of `values`, the host's
 * first boxes, and the module's layout: the module's exports and the host.
 *
 * @type {<H extends import('./types.ts').ContractHost>(factory: (values: readonly unknown[], layout: import('../../wasm/layout/types.ts').Layout) => H) => (compiled: WebAssembly.Module, values?: readonly unknown[]) => import('./types.ts').Loaded<H>}
 */
export const load = factory => openL0(factory)

/**
 * {@link load} for any host: the host's imports as `fjs:l0`. On the
 * contract host a module that imports an L0 view row fails to instantiate.
 *
 * @type {<H extends import('./types.ts').ContractHost>(factory: (values: readonly unknown[], layout: import('../../wasm/layout/types.ts').Layout) => H) => (compiled: WebAssembly.Module, values?: readonly unknown[]) => import('./types.ts').Loaded<H>}
 */
const openL0 = factory => (compiled, values = []) =>
    // A module that imports `fjs:l1-native` fails here. A proof that still needs those rows instantiates with them itself.
    open(factory, compiled, values, 'fjs:l0', host => host.imports)


/**
 * Loads a linked program. The instance gets only the imports
 * `contractRows` names (the contract and the checked `kind_ref`), and no
 * `fjs:l1-native`, whichever host `factory` makes: a module that imports
 * any other row fails to instantiate. The [contract
 * host](../../host/js/module.mjs) `jsHost` answers no other row in the
 * first place. The same host function handed in twice is two cells;
 * `fn_same` compares the functions.
 *
 * @type {<H extends import('./types.ts').ContractHost>(factory: (values: readonly unknown[], layout: import('../../wasm/layout/types.ts').Layout) => H) => (compiled: WebAssembly.Module, values?: readonly unknown[]) => import('./types.ts').Loaded<H>}
 */
export const loadProgram = factory => (compiled, values = []) =>
    open(factory, compiled, values, 'fjs:host', host => Object.fromEntries(contractRows.map(k => [k, host.imports[k]])))

/**
 * Whether `compiled` imports only the `fjs:host` rows `contractRows` names.
 *
 * @type {(compiled: WebAssembly.Module) => boolean}
 */
export const isProgram = compiled => WebAssembly.Module.imports(compiled).every(i => i.module === 'fjs:host' && contractRows.some(k => k === i.name))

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
 * @type {<H extends import('./types.ts').ContractHost>(factory: (values: readonly unknown[], layout: import('../../wasm/layout/types.ts').Layout) => H) => (compiled: WebAssembly.Module, values: readonly unknown[]) => import('./types.ts').Loaded<H> & { readonly first: readonly bigint[], readonly release: () => void }}
 */
export const loadAdmitting = factory => (compiled, values) => {
    // a module that is not a program imports `fjs:l0` view rows, which only the test host answers: on the contract host it fails to instantiate
    const { exports, host, trapped } = (isProgram(compiled) ? loadProgram(factory) : openL0(factory))(compiled, [])
    const drop = host.drop
    const admitted = admitHostObjects(exports, host.own, values, { drop, memory: host.imports.memory, ...host.short === undefined ? {} : { short: host.short } })
    host.keep()
    return {
        exports,
        host,
        trapped,
        first: admitted.map(a => a.box),
        release: () => { for (const a of admitted) { dropAdmitted(exports, drop, a) } },
    }
}
