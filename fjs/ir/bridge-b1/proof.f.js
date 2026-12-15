/**
 * @import { Interface, Module, Term, Type } from '../types.ts'
 * @import { Module as WasmModule } from '../../media/wasm/types.ts'
 * @import { Definition, Graph, Link, Node, Reflected, Registry } from './types.ts'
 */

import { assert, assertEq, assertError, assertNotNullish, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { checkPlain } from '../check/module.f.js'
import { inline } from '../inline/module.f.js'
import { and, call, eq, f64, fn, get, if_, int, make, n, seal, sealed, signature, u, unit } from '../module.f.js'
import { descriptor as a, provider as first } from '../providers-v3/a.f.js'
import { descriptor as b, provider as second } from '../providers-v3/b.f.js'
import { endpoint } from '../providers-v3/endpoint.f.js'
import { compose, left } from '../providers-v3/module.f.js'
import { assemble, callsOf, compositionOf, finalGate, gate, interfaceOf, pipeline, providerOf, registry, unlike, wire } from './module.f.js'

const typeA = sealed('PacketA', 'Packet')
const typeB = sealed('PacketB', 'Packet')
const typeW = sealed('Wire', 'Packet')
const [[, defA], [, defB], [, defW]] = registry
const publicA = defA.public
const publicB = defB.public
const publicW = defW.public
const bridgeA = first[1]

/** The selected nodes: the registered definitions under their identities. @type {readonly Node[]} */
const selected = registry.map(([id, { module }]) => [id, module])
/** Wire's two bridges. @type {readonly Link[]} */
const bridges = [['Wire', 'PacketA', 'PacketA'], ['Wire', 'PacketB', 'PacketB']]

/** An ordinary client that imports the three public interfaces. @type {(functions: Module['functions'], exports: readonly string[], imports?: Module['imports']) => Module} */
const client = (functions, exports, imports = [['PacketA', publicA], ['PacketB', publicB], ['Wire', publicW]]) => ({ imports, functions, exports })

/** The client's links: each import bound to the node it names. @type {(id: string, m: Module) => readonly Link[]} */
const linksOf = (id, m) => m.imports.map(([name]) => [id, name, name])

/** A graph of the selected nodes, Wire's bridges, and clients. @type {(...clients: readonly Node[]) => Graph} */
const graph = (...clients) => ({ nodes: [...selected, ...clients], links: [...bridges, ...clients.flatMap(([id, m]) => linksOf(id, m))] })

/** The refusals of a graph against the registry. @type {(g: Graph, r?: Registry) => readonly string[]} */
const refused = (g, r = registry) => gate(r)(g)

/** Whether one refusal of a graph is `reason`. @type {(g: Graph, reason: string, r?: Registry) => void} */
const refusedFor = (g, reason, r = registry) => assert(refused(g, r).includes(reason), `${reason} not in ${refused(g, r).join('; ')}`)

const x = get('x')
const y = get('y')
/** Client fields masked into the provider's field domains: the client's own admission of integers. @type {(bits: number) => (t: Term) => Term} */
const mask = bits => t => and(t, n(u(bits)[2]))

/** An ordinary client's functions over borrowed packets, and one published export of integers. */
const echo = /** @type {const} */ (['echo', fn([['x', u(32)]], u(32), x => x)])
const borrower = client([
    ['injectA', fn([['v', typeA]], typeW, v => call('Wire', 'injectA', [v]))],
    ['injectB', fn([['v', typeB]], typeW, v => call('Wire', 'injectB', [v]))],
    ['read', fn([['w', typeW]], u(16), w => call('Wire', 'read', [w]))],
    echo,
], ['echo'])

/** A make, injected and read in one function: the owned packet that make answers has no consumer. */
const roundTrip = client([
    ['roundA', fn([['x', u(32)], ['y', u(32)]], u(16), call('Wire', 'read', [call('Wire', 'injectA', [call('PacketA', 'make', [mask(12)(x), mask(16)(y)])])]))],
], ['roundA'])

/** The bridge `bits` of PacketA written into a client's own interface. @type {Interface} */
const expanded = { ...publicA, functions: [...publicA.functions, ...bridgeA.functions] }

/** A client that reads the word of a borrowed A through `i`. @type {(i: Interface) => Module} */
const bitsThrough = i => client([['peek', fn([['v', typeA]], u(32), v => call('PacketA', 'bits', [v]))], echo], ['echo'], [['PacketA', i]])

/** A module that claims Wire's identity and seals any word as a Wire packet. @type {Module} */
const forgedWire = {
    imports: [],
    defines: { name: 'Wire', types: [['Packet', { variants: ['A', 'B'], carrier: 'i32' }]] },
    functions: [['forge', fn([['w', u(32)]], typeW, w => seal(typeW, w))]],
    exports: ['forge'],
}

/** C, a third provider, registered, whose module imports A's bridge with A's exact signature. */
const packetC = (() => {
    const [m, bridge] = endpoint(['PacketC', ['C', 32, 0xcn, 4, 20, 8]])
    return providerOf([{ ...m, imports: [['PacketA', bridgeA]] }, bridge], ['C', 32, 0xcn, 4, 20, 8])
})()

/** The registry with PacketB's entry replaced. @type {(d: Definition) => Registry} */
const withB = d => [registry[0], ['PacketB', d], registry[2]]

/** Both pipelines: before and after the inline pass; each runs the lifetime pass and the checker with its owned stage. */
const pipelines = /** @type {const} */ ([pipeline(false), pipeline(true)])

/** A transform that runs `pipeline(false)` on `t(m)`. @type {(t: (m: Module) => Module) => (m: Module) => ReturnType<ReturnType<typeof pipeline>>} */
const after = t => m => pipeline(false)(t(m))

/** Ownership probe: `m` with counted copy packets, whose `dup` and `drop` are the identity on the bits and nothing. @type {(m: Module) => Module} */
const counted = m => ({
    ...m,
    defines: { ...assertNotNullish(m.defines), types: assertNotNullish(m.defines).types.map(([k, d]) => [k, { ...d, dup: 'dup', drop: 'drop', copy: d.variants }]) },
    functions: [['dup', fn([['b', u(32)]], u(32), b => b)], ['drop', fn([['b', u(32)]], unit, make([]))], ...m.functions],
})

/** Ownership probe: the interface of `names` in a counted module, with its typed `dup` and `drop`. @type {(m: Module, names: readonly string[]) => Interface} */
const typed = (m, names) => {
    const t = sealed(interfaceOf(m, names).abi, 'Packet')
    return {
        ...interfaceOf(m, names),
        types: assertNotNullish(m.defines).types.map(([k, { variants, carrier }]) => [k, { variants, carrier, dup: 'dup', drop: 'drop', copy: variants }]),
        functions: [...interfaceOf(m, names).functions, ['dup', signature([['v', t]], t)], ['drop', signature([['v', t, 'own']], unit)]],
    }
}

/** Wire with an extra function `probe(v)` whose body is `body`. @type {(body: Term) => Module} */
const probe = body => ({ ...wire, functions: [...wire.functions, ['probe', fn([['v', typeW]], u(16), body)]] })

/** A client publishing `f` with these parameters and result. @type {(ps: readonly (readonly [string, Type])[], r: Type) => Module} */
const params = (ps, r) => client([['f', fn(ps, r, n(0n))]], ['f'], [])

/** A transform that publishes Wire's private `kind`. @type {(m: Module) => Module} */
const publish = m => m === wire ? { ...m, exports: [...m.exports, 'kind'] } : m

/** A transform that gives the borrower an edge to A's bridge. @type {(m: Module) => Module} */
const bitsEdge = m => m === borrower ? { ...bitsThrough(expanded), imports: [...borrower.imports.slice(1), ['PacketA', expanded]] } : m

export const proof = {
    /** The registry is the V3 witness, and its graph and a client pass both gates through both pipelines. */
    selected: () => {
        assertStructurallySame(defA.module, first[0])
        assertStructurallySame(defB.module, second[0])
        assertStructurallySame(defW.module, compose(a, b))
        assertStructurallySame(publicA.functions.map(([f]) => f), ['make'])
        assertStructurallySame(publicW.functions.map(([f]) => f), ['injectA', 'injectB', 'read'])
        // Wire's type is opaque to a client: no kind, so no match.
        assertEq(publicW.types[0][1].kind, undefined)
        assertStructurallySame(publicW, interfaceOf(wire, wire.exports))
        assertEq(refused(graph()).length, 0)
        assertEq(refused(graph(['C', borrower])).length, 0)
        for (const p of pipelines) {
            const plan = assertOk(assemble(registry, p)(graph(['C', borrower])))
            assertStructurallySame(plan.order.map(([id]) => `${id}`), ['PacketA', 'PacketB', 'Wire', 'C'])
            assertStructurallySame(plan.order[2][2], [['PacketA', 'PacketA', ['bits']], ['PacketB', 'PacketB', ['bits']]])
            assertStructurallySame(plan.order[3][2], [['PacketA', 'PacketA', ['make']], ['PacketB', 'PacketB', ['make']], ['Wire', 'Wire', ['injectA', 'injectB', 'read']]])
            assertStructurallySame(plan.published, [['C', ['echo']]])
            // One bridge call per injection, before and after inlining.
            assertStructurallySame(callsOf(plan.order[2][1]), [['PacketA.bits', 1], ['PacketB.bits', 1]])
        }
    },
    /** Witness 4: the public interface has no bridge, so the IR refuses the call. */
    publicOmitsBits: () => {
        assertEq(assertError(checkPlain(bitsThrough(publicA))), 'peek: PacketA has no function bits')
        for (const p of pipelines) { assertError(p(bitsThrough(publicA))) }
    },
    /** Witness 6: a client writes the bridge into its own interface. The IR takes it; the graph gate refuses it. */
    fabricatedInterface: () => {
        assertOk(checkPlain(bitsThrough(expanded)))
        refusedFor(graph(['C', bitsThrough(expanded)]), 'C.PacketA is no interface that PacketA offers')
        // The exact bridge interface, imported by an ordinary client, is refused by edge authority.
        assertOk(checkPlain(bitsThrough(bridgeA)))
        refusedFor(graph(['C', bitsThrough(bridgeA)]), 'C may not import PacketA\'s bridge')
    },
    /** Witness 5: a second provider asks for the first provider's bridge, with its exact signature. */
    secondProvider: () => {
        const r = [...registry, /** @type {const} */ (['PacketC', packetC])]
        const g = graph()
        refusedFor({ nodes: [...g.nodes, ['PacketC', packetC.module]], links: [...g.links, ['PacketC', 'PacketA', 'PacketA']] }, 'PacketC may not import PacketA\'s bridge', r)
        // The registered PacketB, rewritten to import the bridge, is no longer the selected definition.
        refusedFor({ nodes: [selected[0], ['PacketB', { ...second[0], imports: [['PacketA', bridgeA]] }], selected[2]], links: [...bridges, ['PacketB', 'PacketA', 'PacketA']] },
            'PacketB is not the selected definition of PacketB')
    },
    /** Witness 7: a client claims Wire's identity. The IR lets the defining module seal any word; the gate refuses the claim. */
    wireIdentity: () => {
        assertOk(checkPlain(forgedWire))
        refusedFor({ nodes: [selected[0], selected[1], ['Wire', forgedWire]], links: [] }, 'Wire is not the selected definition of Wire')
        const g = graph(['Mallory', forgedWire])
        refusedFor(g, 'Mallory defines Wire, but only a selected definition defines types')
        refusedFor(g, 'two nodes define Wire')
        refusedFor({ nodes: [...selected, selected[2]], links: bridges }, 'Wire is two nodes')
    },
    /** Witness 8: ABI substitution with matching physical signatures. */
    abiSubstitution: () => {
        // Wire's import of A bound to B's instance: both bits are (i32) -> i32.
        refusedFor({ nodes: selected, links: [['Wire', 'PacketA', 'PacketB'], bridges[1]] }, 'Wire imports PacketA as PacketA, but the link binds PacketB')
        // A client's interface named PacketA whose ABI is PacketB: the IR takes it.
        const alias = client([['f', fn([['v', typeA]], typeW, v => call('Wire', 'injectA', [v]))]], [],
            [['PacketA', { ...publicA, abi: 'PacketB' }], ['PacketB', publicB], ['Wire', publicW]])
        assertOk(checkPlain(alias))
        refusedFor(graph(['C', alias]), 'C imports PacketA as PacketB, but the link binds PacketA')
        // B's body under A's identity has A's WASM signature, and is not A's selected definition.
        refusedFor({ nodes: [['PacketA', endpoint(['PacketA', b[1]])[0]], selected[1], selected[2]], links: bridges }, 'PacketA is not the selected definition of PacketA')
        // A registry whose interface disagrees with the module it names is refused too.
        refusedFor(graph(), 'PacketB offers an interface that its module does not export',
            withB({ ...defB, public: { ...publicB, functions: [['make', signature([['x', u(32)], ['y', u(8)]], typeB)]] } }))
        // The registry is trusted: one that publishes B's bridge and hides make agrees with B's module and passes.
        assertEq(refused(graph(), withB({ ...defB, public: interfaceOf(second[0], ['bits']), bridge: interfaceOf(second[0], ['make']) })).length, 0)
        /** @type {Module} */
        const bitsOnly = { ...second[0], exports: ['bits'] }
        refusedFor({ nodes: [selected[0], ['PacketB', bitsOnly], selected[2]], links: bridges }, 'PacketB offers an interface that its module does not export',
            withB({ ...defB, module: bitsOnly }))
        refusedFor({ nodes: [selected[0], ['PacketB', defA.module], selected[2]], links: bridges }, 'PacketB is registered under another defining name',
            withB({ ...defB, module: defA.module }))
    },
    /**
     * Ownership, a finding: V3 packets are linear and every typed operation
     * borrows, so a client that makes, injects and reads in one function is
     * refused by the owned stage: nothing consumes the packet that make
     * answers. A client over borrowed packets passes.
     */
    ownership: () => {
        assertOk(checkPlain(roundTrip))
        for (const p of pipelines) {
            assert(assertError(p(roundTrip)).includes('is left over, and Packet is linear: nothing drops it'))
            assertOk(p(borrower))
        }
    },
    /**
     * Ownership, a probe outside B1's registry: the same three modules with
     * counted copy types (`dup` and `drop` on the bits, every variant
     * copy) and interfaces that declare typed `dup` and `drop`, which no
     * importer calls. The round trip then passes the owned stage, with no
     * import of a hook. It changes V3's sealed types, so it is evidence for
     * a decision, not part of the selected witness.
     */
    countedCopy: () => {
        const [pa, pb] = [counted(defA.module), counted(defB.module)]
        const w = counted({ ...wire, imports: [['PacketA', typed(pa, ['bits'])], ['PacketB', typed(pb, ['bits'])]] })
        const c = client(roundTrip.functions, roundTrip.exports, [['PacketA', typed(pa, ['make'])], ['PacketB', typed(pb, ['make'])], ['Wire', typed(w, w.exports)]])
        for (const m of [pa, pb, w]) { assertOk(pipeline(true)(m)) }
        const emitted = assertOk(pipeline(false)(c))
        assertStructurallySame(callsOf(emitted).map(([f]) => f), ['PacketA.make', 'Wire.injectA', 'Wire.read'])
    },
    /** Witness 9: overlapping, unequal or malformed layouts, and a bridge without a layout. */
    layouts: () => {
        assertEq(compose(a, [b[0], ['B', 32, 0xan, 4, 20, 8]]), null)
        refusedFor(graph(), 'PacketA and PacketB overlap or differ', withB({ ...defB, layout: ['B', 32, 0xan, 4, 20, 8] }))
        refusedFor(graph(), 'PacketB\'s carrier is not Wire\'s', withB({ ...defB, layout: ['B', 64, 0xbn, 4, 52, 8] }))
        refusedFor(graph(), 'PacketA and PacketB overlap or differ', withB({ ...defB, layout: ['B', 32, 0xbn, 4, 20, 9] }))
        refusedFor(graph(), 'Wire bridges PacketB, which offers no bridge', withB({ module: defB.module, public: defB.public }))
        refusedFor(graph(), 'Wire bridges PacketB, which offers no bridge', [registry[0], registry[2]])
    },
    /** Witness 10: a raw integer or a B packet given to injectA, and a client sealing A. The IR refuses each, before and after the passes. */
    rawInjection: () => {
        const word = n(0xa123_4567n)
        const raw = client([['f', fn([], typeW, call('Wire', 'injectA', [word]))]], [])
        const foreign = client([['f', fn([], typeW, call('Wire', 'injectA', [call('PacketB', 'make', [n(0n), n(0n)])]))]], [])
        const sealing = client([['f', fn([], typeA, seal(typeA, word))]], [])
        for (const m of [raw, foreign, sealing]) {
            assertError(checkPlain(m))
            for (const p of pipelines) { assertError(p(m)) }
            assertError(assemble(registry, pipeline(true))(graph(['C', m])))
        }
        assert(assertError(checkPlain(sealing)).includes('only the module that defines PacketA'))
    },
    /** Witness 3: inside Wire, a projection needs the typed match; a Boolean kind test does not narrow. Unchanged by the inline pass. */
    narrowing: () => {
        const v = get('v')
        const direct = call('self', 'readA', [v])
        for (const m of [probe(direct), probe(if_(eq(call('self', 'kind', [v]), n(0n)), direct, n(0n)))]) {
            assertError(checkPlain(m))
            assertError(inline(m))
        }
        assertOk(checkPlain(probe(call('self', 'readA', [seal(left, n(0xa000_0000n))]))))
        assertOk(checkPlain(assertOk(inline(wire))))
    },
    /** Witness 12 at the gate: a client publishes only exports whose every WASM value is a value of its IR type. */
    published: () => {
        assertEq(refused(graph(['C', params([['x', u(32)], ['y', int(-(1n << 31n), (1n << 31n) - 1n)], ['z', u(64)], ['w', f64]], u(16))])).length, 0)
        assertEq(refused(graph(['C', params([], f64)])).length, 0)
        refusedFor(graph(['C', params([['x', u(12)]], u(16))]), 'C.f\'s x would take any raw word as a value of its type')
        const injector = client([['f', fn([['v', typeA]], typeW, v => call('Wire', 'injectA', [v]))]], ['f'])
        refusedFor(graph(['C', injector]), 'C.f\'s v would take any raw word as a value of its type')
        refusedFor(graph(['C', injector]), 'C.f would give an external caller a word of its result\'s type')
        // An export that names no function is the checker's to refuse.
        assertEq(refused(graph(['C', client([], ['nothing'], [])])).length, 0)
    },
    /** Links: each import bound once, to a selected node that exists, and no stray link. */
    links: () => {
        refusedFor({ nodes: selected, links: [bridges[0]] }, 'Wire.PacketB is bound by 0 links')
        refusedFor({ nodes: selected, links: [...bridges, bridges[0]] }, 'Wire.PacketA is bound by 2 links')
        refusedFor({ nodes: selected, links: [...bridges, ['PacketA', 'Wire', 'Wire']] }, 'the link PacketA.Wire binds no import')
        refusedFor({ nodes: selected, links: [...bridges, ['Nobody', 'Wire', 'Wire']] }, 'the link Nobody.Wire binds no import')
        refusedFor({ nodes: [selected[0], selected[2]], links: bridges }, 'Wire.PacketB is bound to no selected node')
        refusedFor(graph(['C', client([echo], ['echo'], [['PacketA', publicA], ['PacketA', publicA]])]), 'C imports PacketA twice')
        refusedFor(graph(), 'the registry selects PacketA twice', [...registry, registry[0]])
        const z = client([], [], [['Z', { abi: 'Z', types: [], functions: [] }]])
        refusedFor(graph(['C', z]), 'C.Z is bound to no selected node')
    },
    /** Witness 11 after transforms: the emitted graph is checked again; a transform may not add an edge or publish a private function. */
    transforms: () => {
        const g = graph(['C', borrower])
        assertStructurallySame(assertError(assemble(registry, after(publish))(g)), ['Wire exports injectA, injectB, read, kind, not injectA, injectB, read'])
        assertStructurallySame(assertError(assemble(registry, after(bitsEdge))(g)), ['C imports PacketA.bits, which no link authorizes'])
        assertStructurallySame(assertError(assemble(registry, () => ['error', 'refused'])(graph())), ['PacketA: refused', 'PacketB: refused', 'Wire: refused'])
        assertStructurallySame(assertError(assemble(registry, pipeline(false))({ nodes: selected, links: [] })), ['Wire.PacketA is bound by 0 links', 'Wire.PacketB is bound by 0 links'])
        const emitted = g.nodes.map(([id, m]) => /** @type {const} */ ([id, assertOk(pipeline(false)(m))]))
        assertEq(finalGate(registry)(g, emitted).length, 0)
        assertStructurallySame(finalGate(registry)(g, emitted.slice(1)), ['PacketA was not emitted', 'Wire imports PacketA.bits, which no link authorizes'])
        /** @type {(id: string, f: (w: WasmModule) => WasmModule) => readonly string[]} */
        const edit = (id, f) => finalGate(registry)(g, emitted.map(([k, w]) => [k, k === id ? f(w) : w]))
        // Wire's import of bits at another type than PacketA's export.
        assertStructurallySame(edit('PacketA', w => ({ ...w, types: w.types.map(t => ({ ...t, results: [] })) })),
            ['Wire imports PacketA.bits at another type than PacketA exports it'])
        // A published export whose emitted type is not its source signature's.
        assertStructurallySame(edit('C', w => ({ ...w, types: w.types.map(t => ({ ...t, params: [...t.params, 'i32'] })) })).slice(-1),
            ['C.echo is emitted at another type than its source signature'])
        const wide = client([['big', fn([['x', u(64)], ['y', int(-(1n << 31n), (1n << 31n) - 1n)], ['z', f64]], u(64), x => x)], ['small', fn([['x', u(32)]], int(-1n, 1n), n(0n))]], ['big', 'small'], [])
        assertEq(assertOk(assemble(registry, pipeline(false))(graph(['C', wide]))).published.length, 1)
        // A start function would run at instantiation; constants would need init.
        assertStructurallySame(edit('C', w => ({ ...w, start: 0 })), ['C has a start function'])
        /** @type {Module} */
        const constant = { ...borrower, constants: [['c', { type: u(32), value: n(5n) }]] }
        assertStructurallySame(assertError(assemble(registry, pipeline(false))(graph(['C', constant]))), ['C exports echo, init, not echo'])
        // A provider's export of an imported function, and a non-function import.
        assertStructurallySame(edit('PacketA', w => ({ ...w, imports: [{ module: 'X', name: 'y', desc: ['func', 0] }] })),
            ['PacketA imports X.y, which no link authorizes', 'Wire imports PacketA.bits at another type than PacketA exports it'])
        // An export that names an imported function.
        assertStructurallySame(edit('PacketA', w => ({ ...w, imports: [{ module: 'X', name: 'y', desc: ['func', 0] }], exports: [{ name: 'make', kind: 'func', index: 1 }, { name: 'bits', kind: 'func', index: 0 }] })),
            ['PacketA imports X.y, which no link authorizes', 'Wire imports PacketA.bits at another type than PacketA exports it'])
        assertStructurallySame(edit('C', w => ({ ...w, imports: [{ module: 'PacketA', name: 'make', desc: ['memory', { min: 1, max: null }] }] })),
            ['C imports PacketA.make, which no link authorizes', 'C.echo is emitted at another type than its source signature'])
        assertStructurallySame(edit('PacketA', w => ({ ...w, exports: [...w.exports, { name: 'mem', kind: 'memory', index: 0 }] })),
            ['PacketA exports make, bits, mem, not make, bits'])
        assertStructurallySame(edit('PacketA', w => ({ ...w, exports: w.exports.map(e => ({ ...e, kind: 'memory' })) })),
            ['PacketA exports make, bits, not make, bits', 'Wire imports PacketA.bits at another type than PacketA exports it'])
    },
    /** The reflected surface of the compiled bytes is compared with the emitted one. */
    reflected: () => {
        const w = assertOk(pipeline(false)(wire))
        /** @type {Reflected['imports']} */
        const imports = [{ module: 'PacketA', name: 'bits', kind: 'function' }, { module: 'PacketB', name: 'bits', kind: 'function' }]
        /** @type {Reflected['exports']} */
        const exports = [{ name: 'injectA', kind: 'function' }, { name: 'injectB', kind: 'function' }, { name: 'read', kind: 'function' }]
        assertEq(unlike(w, { imports, exports }).length, 0)
        assertEq(unlike(w, { imports, exports: [...exports, { name: 'kind', kind: 'function' }] }).length, 1)
        assertEq(unlike(w, { imports: imports.slice(1), exports }).length, 1)
        assertStructurallySame(compositionOf(wire, []).bridges, [])
        // A type whose kind is exported keeps it in the interface.
        assertEq(interfaceOf({ ...wire, exports: ['kind'] }, ['kind']).types[0][1].kind, 'kind')
    },
}
