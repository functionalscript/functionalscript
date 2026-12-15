/**
 * The host side of the B1 experiment: compiling and instantiating WASM is
 * the effect that a FunctionalScript module cannot perform.
 *
 * - B1a, {@link trusted}: a fixed static assembly. The loader instantiates
 *   PacketA, PacketB and Wire, gives Wire the two bridges, and keeps every
 *   instance. A client is checked by the IR pipeline and instantiated with
 *   the public bindings only. Nothing validates the client's interfaces:
 *   WASM binds by `(module, name)`.
 * - B1b, {@link validated}: the [gate](./module.f.js) validates the request
 *   and the emitted graph of the fixed pipeline, the compiled bytes are
 *   compared with the emitted graph, and only then are the instances made,
 *   each given the functions that its links name. The answer is the
 *   clients' published exports. No exported function instantiates a plan
 *   that a caller built.
 *
 * The loader is the trusted boundary in both: whoever holds
 * {@link trustedInternals} or {@link validatedInternals} holds every
 * private export of the instances it made. Any host code can still compile
 * and instantiate WASM of its own; confinement is of these instances.
 *
 * @module
 *
 * @import { Module } from '../types.ts'
 * @import { Module as WasmModule } from '../../media/wasm/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Exported, Graph, Instances, Plan, Registry } from './types.ts'
 * @import { StringMap } from '../../types/object/types.ts'
 */

import { write } from '../../media/wasm/binary/write/module.f.js'
import { error, ok } from '../../types/result/module.f.js'
import { provider as first } from '../providers-v3/a.f.js'
import { provider as second } from '../providers-v3/b.f.js'
import { assemble, pipeline, unlike, wire } from './module.f.js'

/** The compiled bytes of an emitted module. @type {(w: WasmModule) => WebAssembly.Module} */
export const compile = w => new WebAssembly.Module(Uint8Array.from(write(w)))

/** The pipeline's module, or a throw with its refusal. @type {(transform: (m: Module) => Result<WasmModule, string>, m: Module) => WasmModule} */
const emitted = (transform, m) => {
    const [t, w] = transform(m)
    if (t === 'error') { throw new Error(w) }
    return w
}

/**
 * The export `f` of an instance's exports, or a throw where there is none:
 * the maps are open, and a lookup says what it found.
 *
 * @type {(exports: StringMap<Exported> | undefined, f: string) => Exported}
 */
export const exportOf = (exports, f) => {
    const x = exports?.[f]
    if (x === undefined) { throw new Error(`no export ${f}`) }
    return x
}

/** An instance's exports as functions of `i32`s. @type {(m: WebAssembly.Module, imports: WebAssembly.Imports) => StringMap<Exported>} */
const instance = (m, imports) => /** @type {StringMap<Exported>} */ (new WebAssembly.Instance(m, imports).exports)

/**
 * B1a with its internals: every instance, and a client loader. Only the
 * trusted harness may hold this: it is the negative control of a leaked
 * provider instance, and `bridge` lets a measurement wrap the bridge
 * functions that Wire is given.
 *
 * @type {(transform: (m: Module) => Result<WasmModule, string>, bridge?: (f: Exported) => Exported) => { readonly PacketA: StringMap<Exported>, readonly PacketB: StringMap<Exported>, readonly Wire: StringMap<Exported>, readonly publicImports: WebAssembly.Imports, readonly client: (m: Module) => StringMap<Exported> }}
 */
export const trustedInternals = (transform, bridge = f => f) => {
    const PacketA = instance(compile(emitted(transform, first[0])), {})
    const PacketB = instance(compile(emitted(transform, second[0])), {})
    const Wire = instance(compile(emitted(transform, wire)), {
        PacketA: { bits: bridge(exportOf(PacketA, 'bits')) },
        PacketB: { bits: bridge(exportOf(PacketB, 'bits')) },
    })
    const publicImports = /** @type {const} */ ({
        PacketA: { make: exportOf(PacketA, 'make') },
        PacketB: { make: exportOf(PacketB, 'make') },
        Wire: { injectA: exportOf(Wire, 'injectA'), injectB: exportOf(Wire, 'injectB'), read: exportOf(Wire, 'read') },
    })
    return { PacketA, PacketB, Wire, publicImports, client: m => instance(compile(emitted(transform, m)), publicImports) }
}

/**
 * B1a, the trusted static assembly, as an ordinary caller gets it: a client
 * loader, and no instance.
 *
 * @type {(transform: (m: Module) => Result<WasmModule, string>) => { readonly client: (m: Module) => StringMap<Exported> }}
 */
export const trusted = transform => {
    const { client } = trustedInternals(transform)
    return Object.freeze({ client })
}

/**
 * Instantiates a plan that {@link assemble} answered: the compiled bytes
 * must show the emitted imports and exports, and each instance is given
 * only the functions that its links name, taken from the provider's own
 * instance. Not exported: no caller instantiates a plan it built itself.
 *
 * @type {(plan: Plan) => Result<Instances, readonly string[]>}
 */
const instances = ({ order }) => {
    const compiled = order.map(([id, w, binding]) => /** @type {const} */ ([id, w, binding, compile(w)]))
    const differ = compiled.flatMap(([id, w, , m]) =>
        unlike(w, { imports: WebAssembly.Module.imports(m), exports: WebAssembly.Module.exports(m) }).map(r => `${id}: ${r}`))
    if (differ.length > 0) { return error(differ) }
    return ok(compiled.reduce((done, [id, , binding, m]) => ({
        ...done,
        [id]: instance(m, Object.fromEntries(binding.map(([abi, provider, functions]) =>
            [abi, Object.fromEntries(functions.map(f => [f, exportOf(done[provider], f)]))]))),
    }), /** @type {Instances} */ ({})))
}

/**
 * B1b with its internals: gate, pipeline, emitted gate, then every
 * instance. Only the trusted harness may hold this, as it holds the
 * registry: it is how a proof reaches the words.
 *
 * @type {(registry: Registry, inlined: boolean) => (graph: Graph) => Result<Instances, readonly string[]>}
 */
export const validatedInternals = (registry, inlined) => graph => {
    const [t, plan] = assemble(registry, pipeline(inlined))(graph)
    return t === 'error' ? error(plan) : instances(plan)
}

/**
 * B1b, the validated static assembly: the request is refused before any
 * instance exists, or the answer is the clients' published exports, and
 * nothing else: no instance, no provider export, no bridge. The registry
 * is the trusted assembler's; the graph is the request it validates. The
 * pipeline is fixed: a caller cannot choose what is compiled after the
 * gate.
 *
 * @type {(registry: Registry, inlined: boolean) => (graph: Graph) => Result<Instances, readonly string[]>}
 */
export const validated = (registry, inlined) => graph => {
    const [t, plan] = assemble(registry, pipeline(inlined))(graph)
    if (t === 'error') { return error(plan) }
    const [it, all] = instances(plan)
    return it === 'error' ? error(all) : ok(Object.freeze(Object.fromEntries(plan.published.map(([id, names]) =>
        [id, Object.freeze(Object.fromEntries(names.map(f => [f, exportOf(all[id], f)])))]))))
}
