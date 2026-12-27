/**
 * B1 experiment: static assembly of the V3 packet providers and Wire with a
 * composition-private carrier bridge
 * ([spec at 887bca52](https://github.com/functionalscript/functionalscript/blob/887bca52288a21f44146486b38bfd4bb834fe8da/doc/sasha-gil/ir/composition-private-bridge-experiment.md),
 * [results](../../../doc/sasha-gil/ir/composition-private-bridge-results.md)).
 * Experimental, not a production linker.
 *
 * Each provider keeps its own module and sealed type. Its public interface
 * names `make` only; its bridge interface names `bits`, the word of a packet.
 * The exact {@link registry} selects the definitions and says which
 * composition may import which bridge. {@link gate} validates an assembly
 * request (B1b) against it before anything is compiled, and
 * {@link finalGate} validates the WASM import and export graph that the
 * pipeline actually emitted. Instantiation is the host's
 * ([module.mjs](./module.mjs)). Nothing here validates a raw word.
 *
 * @module
 *
 * @import { Interface, Module, Signature, Type } from '../types.ts'
 * @import { Module as WasmModule, FuncType } from '../../media/wasm/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Binding, Definition, Emitted, Graph, Link, Plan, Reflected, Registry } from './types.ts'
 */

import { assert, assertNotNullish, assertOk } from '../../asserts/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { structurallySame } from '../../types/object/module.f.js'
import { error, mapOk, ok, okThen } from '../../types/result/module.f.js'
import { disjoint } from '../encoded-v2/module.f.js'
import { inline } from '../inline/module.f.js'
import { definedBy, sealed, signature, unit } from '../module.f.js'
import { descriptor as a, provider as first } from '../providers-v3/a.f.js'
import { descriptor as b, provider as second } from '../providers-v3/b.f.js'
import { compose } from '../providers-v3/module.f.js'
import { emit } from '../wasm/module.f.js'
import { readyOf, wasmChecked } from '../pipeline/module.f.js'

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

/** The `name` of a WASM import or export, a property that FunctionalScript reads only by entry. @type {(x: { readonly name: string }) => string} */
const nameOf = x => assertNotNullish(entry(x, 'name'))

/** The value of `key` in a list of entries, or `undefined`. @type {<T>(list: readonly (readonly [string, T])[], key: string) => T | undefined} */
const at = (list, key) => list.find(([k]) => k === key)?.[1]

/** `x`, where `names` has it; a throw otherwise. @type {(names: readonly string[], x: string) => string} */
const assertIn = (names, x) => (assert(names.includes(x), `${x} is not among the interface's functions`), x)

/**
 * The interface of the exported functions `names` of a module that defines
 * sealed types, under its defining name. A type whose `kind` is not among
 * `names` is shown without it, so an importer cannot branch on it. A
 * counted type keeps its `dup`, `drop` and copy variants, and its hooks
 * are shown typed, as an interface declares them, though the module's
 * own work on the carrier's bits: `(v: T) -> T` and `(own v: T) -> unit`
 * ([types.ts, `Defines`](../types.ts)). They must be among `names`.
 *
 * @type {(m: Module, names: readonly string[]) => Interface}
 */
export const interfaceOf = (m, names) => {
    const name = assertNotNullish(definedBy(m))
    const { types } = assertNotNullish(m.defines)
    /** @type {(f: string) => Signature} */
    const typed = f => {
        const hooked = types.find(([, { dup, drop }]) => dup === f || drop === f)
        if (hooked === undefined) {
            const { params, result } = assertNotNullish(at(m.functions, f))
            return signature(params, result)
        }
        const [k, { dup }] = hooked
        const t = sealed(name, k)
        return dup === f ? signature([['v', t]], t) : signature([['v', t, 'own']], unit)
    }
    return {
        abi: name,
        types: types.map(([k, { variants, carrier, kind, dup, drop, copy }]) => [k, {
            variants,
            carrier,
            ...(kind !== undefined && names.includes(kind) ? { kind } : {}),
            ...(dup !== undefined && drop !== undefined ? { dup: assertIn(names, dup), drop: assertIn(names, drop) } : {}),
            ...(copy !== undefined ? { copy } : {}),
        }]),
        functions: names.map(f => [f, typed(f)]),
    }
}

/** A selected provider: public `make`, private bridge `bits`, and its layout. @type {(p: readonly [Module, Interface], layout: import('../encoded-v2/types.ts').Layout) => Definition} */
export const providerOf = ([m, bridge], layout) => ({ module: m, public: interfaceOf(m, ['make']), bridge, layout })

/** Wire, composed by V3 from the selected descriptors. */
export const wire = assertNotNullish(compose(a, b))

/** A selected composition: its exports are public, and it may import the bridges of `bridges`. @type {(m: Module, bridges: readonly string[]) => Definition} */
export const compositionOf = (m, bridges) => ({ module: m, public: interfaceOf(m, m.exports), bridges })

/** The exact registry of the bounded witness. Trusted. @type {Registry} */
export const registry = [
    ['PacketA', providerOf(first, a[1])],
    ['PacketB', providerOf(second, b[1])],
    ['Wire', compositionOf(wire, ['PacketA', 'PacketB'])],
]

/** The refusals of a list where an element repeats: `say` names it. @type {(xs: readonly string[], say: (x: string) => string) => readonly string[]} */
const repeats = (xs, say) => xs.flatMap((x, i) => xs.indexOf(x) === i ? [] : [say(x)])

/** The width of each carrier. @type {readonly (readonly [string, number])[]} */
const widths = [['i32', 32], ['i64', 64]]

/** The carriers of the types a module defines. @type {(m: Module) => readonly ('i32' | 'i64')[]} */
const carriers = m => assertNotNullish(m.defines).types.map(([, { carrier }]) => carrier)

/**
 * Why a registry entry disagrees with its own definition: its identity is
 * not its defining name, or an interface it offers is not what its module
 * exports.
 *
 * @type {(id: string, d: Definition) => readonly string[]}
 */
const disagrees = (id, d) => {
    /** @type {readonly Interface[]} */
    const offered = [d.public, ...(d.bridge === undefined ? [] : [d.bridge])]
    const agree = offered.every(i => {
        const names = i.functions.map(([f]) => f)
        return names.every(f => d.module.exports.includes(f)) && structurallySame(i, interfaceOf(d.module, names))
    })
    return definedBy(d.module) !== id ? [`${id} is registered under another defining name`]
        : agree ? [] : [`${id} offers an interface that its module does not export`]
}

/**
 * Why a composition may not use the bridges it is registered for: a
 * provider without a layout, carriers that differ, a layout whose width is
 * not the carrier's, or two layouts that one word could satisfy.
 *
 * @type {(registry: Registry) => (id: string, d: Definition) => readonly string[]}
 */
const incompatible = registry => (id, d) => {
    const bridged = (d.bridges ?? []).map(p => /** @type {const} */ ([p, at(registry, p)]))
    const mine = carriers(d.module)
    const each = bridged.flatMap(([p, pd]) => {
        const layout = pd?.layout
        return pd === undefined || layout === undefined || pd.bridge === undefined ? [`${id} bridges ${p}, which offers no bridge`]
            : carriers(pd.module).every(c => at(widths, c) === layout[1] && mine.every(x => x === c)) ? []
            : [`${p}'s carrier is not ${id}'s`]
    })
    const pairs = bridged.flatMap(([p, pd], i) => bridged.slice(i + 1).flatMap(([q, qd]) =>
        pd?.layout === undefined || qd?.layout === undefined || disjoint(pd.layout, qd.layout) ? [] : [`${p} and ${q} overlap or differ`]))
    return [...each, ...pairs]
}

/** Every IR and WASM value of a type is one of the type, at the erased boundary. @type {(t: Type) => boolean} */
const exact = t => {
    if (t[0] !== 'int') { return t[0] === 'f64' }
    const [, lo, hi] = t
    return [32n, 64n].some(w => lo === 0n && hi === (1n << w) - 1n || lo === -(1n << w - 1n) && hi === (1n << w - 1n) - 1n)
}

/** The WASM value of a published number type: an exact parameter, or a result, by the width its range fits. @type {(t: Type) => 'i32' | 'i64' | 'f64'} */
const valueOf = t => {
    if (t[0] !== 'int') { return 'f64' }
    const [, lo, hi] = t
    return lo >= -(1n << 31n) && hi < (lo < 0n ? 1n << 31n : 1n << 32n) ? 'i32' : 'i64'
}

/** The WASM type that a published export of this signature has. @type {(s: Signature) => FuncType} */
const boundary = ({ params, result }) => ({ params: params.map(([, t]) => valueOf(t)), results: [valueOf(result)] })

/**
 * Why a client's export may not be given to an external caller: a
 * parameter that an `i32` or `i64` caller could fill with a value outside
 * its type, a sealed word among them, or a result that is not a number.
 * Refused, not admitted: the experiment invents no admission contract.
 *
 * @type {(id: string, name: string, s: Signature) => readonly string[]}
 */
const unpublishable = (id, name, { params, result }) => [
    ...params.flatMap(([p, t]) => exact(t) ? [] : [`${id}.${name}'s ${p} would take any raw word as a value of its type`]),
    ...(result[0] === 'int' || result[0] === 'f64' ? [] : [`${id}.${name} would give an external caller a word of its result's type`]),
]

/**
 * The B1b gate: why an assembly request may not be assembled, or nothing
 * where it may. It checks the request against the trusted registry: unique
 * node and defining identities; each selected node is exactly its
 * registered definition; no client claims a registered identity; each
 * import is bound by one link, to the selected provider it names, by its
 * ABI; each interface is one the provider offers; a bridge goes only to a
 * composition registered for it; the bridged layouts share a carrier and
 * are disjoint; and a client publishes only exports whose WASM values are
 * all values of their IR types. Self-declared names authenticate nothing:
 * identity is the registered source.
 *
 * @type {(registry: Registry) => (graph: Graph) => readonly string[]}
 */
export const gate = registry => ({ nodes, links }) => {
    const ids = nodes.map(([id]) => id)
    const node = (/** @type {string} */ id) => at(nodes, id)
    const definers = nodes.flatMap(([, m]) => { const d = definedBy(m); return d === null ? [] : [d] })
    const identity = nodes.flatMap(([id, m]) => {
        const d = at(registry, id)
        const claimed = definedBy(m)
        return d !== undefined ? (structurallySame(m, d.module) ? [...disagrees(id, d), ...incompatible(registry)(id, d)] : [`${id} is not the selected definition of ${id}`])
            : claimed !== null ? [`${id} defines ${claimed}, but only a selected definition defines types`]
            : []
    })
    /** @type {(id: string, name: string, i: Interface) => readonly string[]} */
    const edge = (id, name, i) => {
        const bound = links.filter(([x, n]) => x === id && n === name)
        if (bound.length !== 1) { return [`${id}.${name} is bound by ${bound.length} links`] }
        const [[, , provider]] = bound
        const pd = at(registry, provider)
        const imported = at(registry, id)
        return provider !== name || i.abi !== provider ? [`${id} imports ${name} as ${i.abi}, but the link binds ${provider}`]
            : pd === undefined || node(provider) === undefined ? [`${id}.${name} is bound to no selected node`]
            : structurallySame(i, pd.public) ? []
            : pd.bridge !== undefined && structurallySame(i, pd.bridge)
                ? (imported?.bridges?.includes(provider) === true ? [] : [`${id} may not import ${provider}'s bridge`])
            : [`${id}.${name} is no interface that ${provider} offers`]
    }
    const edges = nodes.flatMap(([id, m]) => m.imports.flatMap(([name, i]) => edge(id, name, i)))
    const stray = links.flatMap(([id, name]) => node(id)?.imports.some(([n]) => n === name) === true ? [] : [`the link ${id}.${name} binds no import`])
    const published = nodes.flatMap(([id, m]) => at(registry, id) !== undefined ? []
        : m.exports.flatMap(f => { const s = at(m.functions, f); return s === undefined ? [] : unpublishable(id, f, s) }))
    const imported = nodes.flatMap(([id, m]) => repeats(m.imports.map(([name]) => name), name => `${id} imports ${name} twice`))
    return [
        ...repeats(registry.map(([id]) => id), id => `the registry selects ${id} twice`),
        ...repeats(ids, id => `${id} is two nodes`),
        ...repeats(definers, d => `two nodes define ${d}`),
        ...identity, ...imported, ...edges, ...stray, ...published,
    ]
}

/**
 * The pipeline of one module: the inline pass where asked, the lifetime
 * pass, the checker with its owned stage, and the emitter.
 *
 * @type {(inlined: boolean) => (m: Module) => Result<WasmModule, string>}
 */
export const pipeline = inlined => m =>
    mapOk(emit)(okThen(readyWasm)(inlined ? inline(m) : ok(m)))

/** The type of the function `index` of a WASM module, `undefined` where it is an import. @type {(w: WasmModule, index: number) => FuncType | undefined} */
const funcType = (w, index) => {
    const t = w.functions[Number(index - w.imports.filter(({ desc }) => desc[0] === 'func').length)]?.type
    return t === undefined ? undefined : w.types[Number(t)]
}

/** The type of the export `name` of a WASM module. @type {(w: WasmModule, name: string) => FuncType | undefined} */
const exportType = (w, name) => {
    const e = w.exports.find(x => nameOf(x) === name && x.kind === 'func')
    return e === undefined ? undefined : funcType(w, e.index)
}

/** The export names that a node's emitted module must have exactly. @type {(registry: Registry) => (id: string, m: Module) => readonly string[]} */
const expected = registry => (id, m) => {
    const d = at(registry, id)
    const all = d === undefined ? m.exports : [...d.public.functions, ...(d.bridge?.functions ?? [])].map(([f]) => f)
    return all.filter((f, i) => all.indexOf(f) === i)
}

/**
 * The B1b gate on the emitted graph: why the WASM modules that the
 * pipeline emitted, after every transform, may not be instantiated. Each
 * import is a function of an interface that a link binds, the provider
 * exports it, and the types agree; each module exports exactly what its
 * registered interfaces or its source name, so a transform publishes no
 * private function and adds no edge; and no module has a start function,
 * which would run at instantiation. A module with constants exports
 * `init`, which no source names, so it is refused too. A client's
 * published export must have the WASM type of its source signature. The
 * gate checks names, edges and these types, not bodies: the pipeline and
 * the emitter are trusted to preserve what a body means.
 *
 * @type {(registry: Registry) => (graph: Graph, emitted: Emitted) => readonly string[]}
 */
export const finalGate = registry => ({ nodes, links }, emitted) => nodes.flatMap(([id, m]) => {
    const w = at(emitted, id)
    if (w === undefined) { return [`${id} was not emitted`] }
    const imports = w.imports.flatMap(i => {
        const { module, desc } = i
        const name = nameOf(i)
        const link = links.find(([x, n]) => x === id && n === module)
        const p = link === undefined ? undefined : at(emitted, link[2])
        const declared = at(m.imports, module)?.functions.some(([f]) => f === name) === true
        const t = desc[0] === 'func' ? w.types[Number(desc[1])] : undefined
        return p === undefined || !declared || t === undefined ? [`${id} imports ${module}.${name}, which no link authorizes`]
            : structurallySame(exportType(p, name), t) ? [] : [`${id} imports ${module}.${name} at another type than ${link?.[2]} exports it`]
    })
    const names = w.exports.map(nameOf)
    const want = expected(registry)(id, m)
    const exports = names.length === want.length && want.every(f => names.includes(f)) && w.exports.every(({ kind }) => kind === 'func')
        ? [] : [`${id} exports ${names.join(', ')}, not ${want.join(', ')}`]
    const start = w.start === null ? [] : [`${id} has a start function`]
    const published = at(registry, id) !== undefined ? [] : m.exports.flatMap(f => {
        const s = at(m.functions, f)
        return s === undefined || structurallySame(exportType(w, f), boundary(s)) ? [] : [`${id}.${f} is emitted at another type than its source signature`]
    })
    return [...imports, ...exports, ...start, ...published]
})

/** The bridge calls of an emitted module: each imported function and its static call count. @type {(w: WasmModule) => readonly (readonly [string, number])[]} */
export const callsOf = w => w.imports.map((i, k) =>
    [`${i.module}.${nameOf(i)}`, w.functions.flatMap(({ body }) => body).filter(([op, x]) => op === 'call' && x === k).length])

/** A node's depth in the import graph: providers first. @type {(links: readonly Link[]) => (id: string) => number} */
const depth = links => id => Math.max(0, ...links.filter(([x]) => x === id).map(([, , p]) => 1 + depth(links)(p)))

/**
 * Assembles a request: the source gate, the pipeline of every node, then
 * the emitted gate. The answer is the instantiation order, what each
 * node's instance is given, function by function, and what the clients
 * publish, or every refusal. Nothing is instantiated here.
 *
 * @type {(registry: Registry, transform: (m: Module) => Result<WasmModule, string>) => (graph: Graph) => Result<Plan, readonly string[]>}
 */
export const assemble = (registry, transform) => graph => {
    const source = gate(registry)(graph)
    if (source.length > 0) { return error(source) }
    const results = graph.nodes.map(([id, m]) => /** @type {const} */ ([id, transform(m)]))
    const failed = results.flatMap(([id, [t, r]]) => t === 'error' ? [`${id}: ${r}`] : [])
    if (failed.length > 0) { return error(failed) }
    /** @type {Emitted} */
    const emitted = results.map(([id, r]) => [id, assertOk(r)])
    const final = finalGate(registry)(graph, emitted)
    if (final.length > 0) { return error(final) }
    const d = depth(graph.links)
    /** @type {(id: string, m: Module) => Binding} */
    const binding = (id, m) => m.imports.map(([name, { functions }]) =>
        [name, assertNotNullish(graph.links.find(([x, n]) => x === id && n === name))[2], functions.map(([f]) => f)])
    /** @type {Plan} */
    const plan = {
        order: graph.nodes.flatMap((_, k) => graph.nodes.filter(([id]) => d(id) === k)).map(([id, m]) => [id, assertNotNullish(at(emitted, id)), binding(id, m)]),
        published: graph.nodes.flatMap(([id, m]) => at(registry, id) === undefined ? [[id, m.exports]] : []),
    }
    return ok(plan)
}

/** WASM's import and export kinds, as `WebAssembly.Module` names them. @type {readonly (readonly [string, string])[]} */
const kinds = [['func', 'function'], ['table', 'table'], ['memory', 'memory'], ['global', 'global']]

/** @type {(k: string) => string | undefined} */
const kindOf = k => at(kinds, k)

/**
 * Why the compiled bytes do not show the emitted graph: their reflected
 * imports and exports, as `WebAssembly.Module` reports them, against the
 * emitted module's.
 *
 * @type {(w: WasmModule, r: Reflected) => readonly string[]}
 */
export const unlike = (w, r) => {
    const imports = w.imports.map(i => ({ module: i.module, name: nameOf(i), kind: kindOf(i.desc[0]) }))
    const exports = w.exports.map(e => ({ name: nameOf(e), kind: kindOf(e.kind) }))
    return structurallySame(imports, r.imports) && structurallySame(exports, r.exports) ? [] : ['the compiled module does not show the emitted imports and exports']
}
