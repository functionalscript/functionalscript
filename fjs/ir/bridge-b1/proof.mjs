/**
 * Host proof of the B1 loaders ([module.mjs](./module.mjs)): instantiating
 * and calling WebAssembly is the effect. Each case names the layer that
 * decides it: the IR checker, the graph gate, the loader's capability
 * boundary, the WASM binding, or a trusted implementation.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)):
 * `node --test --test-name-pattern=bridge-b1 fjs/emergent_testing/js-only.mjs`.
 *
 * @import { Interface, Module } from '../types.ts'
 * @import { Graph, Instances, Registry } from './types.ts'
 */

import { assert, assertEq, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { write } from '../../media/wasm/binary/write/module.f.js'
import { call, fn, n, sealed, signature, u } from '../module.f.js'
import { descriptor as a, provider as first } from '../providers-v3/a.f.js'
import { endpoint } from '../providers-v3/endpoint.f.js'

import { compositionOf, pipeline, providerOf, registry, wire } from './module.f.js'
import { compile, exportOf, trusted, trustedInternals, validated, validatedInternals } from './module.mjs'

const typeA = sealed('PacketA', 'Packet')
const typeW = sealed('Wire', 'Packet')
const [[, defA], [, defB], [, defW]] = registry
/** The selected nodes and Wire's two bridges. @type {Graph} */
const selected = { nodes: registry.map(([id, { module }]) => [id, module]), links: [['Wire', 'PacketA', 'PacketA'], ['Wire', 'PacketB', 'PacketB']] }
/** The public imports of an ordinary client. @type {Module['imports']} */
const publics = [['PacketA', defA.public], ['PacketB', defB.public], ['Wire', defW.public]]
/** The graph with a client `C` linked to what it imports. @type {(m: Module) => Graph} */
const withClient = m => ({ nodes: [...selected.nodes, ['C', m]], links: [...selected.links, ...m.imports.map(([k]) => /** @type {const} */ (['C', k, k]))] })
const echo = /** @type {const} */ (['echo', fn([['x', u(32)]], u(32), x => x)])
/** A client over borrowed packets, publishing `echo`. @type {Module} */
const borrower = { imports: publics, functions: [['inject', fn([['v', typeA]], typeW, v => call('Wire', 'injectA', [v]))], echo], exports: ['echo'] }

/**
 * A client that rewrites Wire's interface so that injectA and read take
 * and answer integers. The IR takes it: an interface is the importer's
 * own claim. The physical signatures are Wire's.
 *
 * @type {Module}
 */
const rawInjector = (() => {
    /** @type {Interface} */
    const lie = { abi: 'Wire', types: [], functions: [['injectA', signature([['v', u(32)]], u(32))], ['read', signature([['v', u(32)]], u(16))]] }
    return { imports: [['Wire', lie]], functions: [['forge', fn([['w', u(32)]], u(16), w => call('Wire', 'read', [call('Wire', 'injectA', [w])]))]], exports: ['forge'] }
})()

/** A client that writes A's bridge into its own interface of A. @type {Module} */
const bitsReader = {
    imports: [['PacketA', { ...defA.public, functions: [...defA.public.functions, ...first[1].functions] }]],
    functions: [['peek', fn([['v', typeA]], u(32), v => call('PacketA', 'bits', [v]))], echo],
    exports: ['echo'],
}

/** V3's six packet cases: constructor, fields, the word, and what read answers. */
const cases = /** @type {const} */ ([
    ['A', 0, 0, 0xa000_0000],
    ['A', 0x123, 0x4567, 0xa123_4567],
    ['A', 0xfff, 0xffff, 0xafff_ffff],
    ['B', 0, 0, 0xb000_0000],
    ['B', 0x1_2345, 0x67, 0xb123_4567],
    ['B', 0xf_ffff, 0xff, 0xbfff_ffff],
])

/** The six cases through a set of instances, checked by the trusted harness. @type {(i: Instances) => void} */
const packets = i => {
    for (const [v, x, y, word] of cases) {
        const w = exportOf(i[`Packet${v}`], 'make')(x, y)
        assertEq(Number(w) >>> 0, word)
        const injected = exportOf(i.Wire, `inject${v}`)(w)
        assertEq(injected, w)
        assertEq(exportOf(i.Wire, 'read')(injected), y)
    }
}

/** Whether instantiation refuses `f` with a missing import. @type {(f: () => unknown) => boolean} */
const linkRefused = f => {
    try { f(); return false } catch (e) { return e instanceof WebAssembly.LinkError || e instanceof TypeError }
}

const text = new TextEncoder()

/** A string as a WASM name: its UTF-8 length, then its bytes. @type {(s: string) => readonly number[]} */
const enc = s => { const bytes = text.encode(s); return [bytes.length, ...bytes] }

/** A raw WASM module whose only import is the function `module.name` of type `(i32) -> i32`. @type {(module: string, name: string) => WebAssembly.Module} */
const importing = (module, name) => {
    /** @type {readonly number[]} */
    const body = [1, ...enc(module), ...enc(name), 0, 0]
    return new WebAssembly.Module(Uint8Array.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x06, 0x01, 0x60, 0x01, 0x7f, 0x01, 0x7f, 0x02, body.length, ...body]))
}

/** Every key reachable in a published object: the confinement surface. @type {(o: object) => readonly string[]} */
const surface = o => Object.entries(o).flatMap(([k, v]) => typeof v === 'function' ? [k] : surface(v).map(x => `${k}.${x}`))

const pipelines = /** @type {const} */ ([['plain', pipeline(false), false], ['inlined', pipeline(true), true]])

/** The size of `m`'s WASM binary, before or after the inline pass. @type {(m: Module, inlined: boolean) => number} */
const bytes = (m, inlined) => write(assertOk(pipeline(inlined)(m))).length

export const proof = {
    /** Witnesses 1 and 2, B1a: zero, interior and maximal fields; injection keeps the word; read projects after narrowing. Trusted harness. */
    b1aPackets: () => {
        for (const [, p] of pipelines) {
            const { PacketA, PacketB, Wire } = trustedInternals(p)
            packets({ PacketA, PacketB, Wire })
        }
    },
    /** Witnesses 1 and 2, B1b: the same cases through the validated assembly's instances. Trusted harness. */
    b1bPackets: () => {
        for (const [, , inlined] of pipelines) { packets(assertOk(validatedInternals(registry, inlined)(selected))) }
    },
    /** Witness 12: an external caller of B1b gets the clients' published integer exports, nothing else. */
    b1bSurface: () => {
        for (const [, p, inlined] of pipelines) {
            const published = assertOk(validated(registry, inlined)(withClient(borrower)))
            assertStructurallySame(surface(published), ['C.echo'])
            assertEq(exportOf(published.C, 'echo')(7), 7)
            // The maps are open: a name that was not published is absent, and a lookup of it refuses.
            assertEq(published.C?.missing, undefined)
            assertEq(published.D, undefined)
            // A u(64) export is an i64 in WASM: JavaScript calls it with a bigint and gets one, as Exported says.
            const wide = assertOk(validated(registry, inlined)(withClient({ imports: [], functions: [['echo', fn([['x', u(64)]], u(64), x => x)]], exports: ['echo'] })))
            assertEq(exportOf(wide.C, 'echo')(7n), 7n)
            assert(Object.isFrozen(published) && Object.isFrozen(published.C))
            // The private export exists at the WASM level; only the loader sees it.
            assert(WebAssembly.Module.exports(compile(assertOk(p(defA.module)))).some(({ name }) => name === 'bits'))
        }
    },
    /** Witness 12, B1a: the bridge is not among the public bindings, so a client that asks for it fails to instantiate: the WASM binding refuses. */
    b1aBridgeRefused: () => {
        const b1a = trusted(pipeline(false))
        assertStructurallySame(Object.keys(b1a), ['client'])
        assert(linkRefused(() => b1a.client(bitsReader)))
        const { publicImports } = trustedInternals(pipeline(false))
        assert(linkRefused(() => new WebAssembly.Instance(importing('PacketA', 'bits'), publicImports)))
        // A raw module importing injectA is not refused by name: B1a's public bindings hold Wire's typed entries, which take an i32.
        assert(!linkRefused(() => new WebAssembly.Instance(importing('Wire', 'injectA'), publicImports)))
    },
    /**
     * Witnesses 6 and 10 at the erased boundary: B1a instantiates a client
     * that rewrote Wire's interface to take integers, and it publishes a
     * raw nominal injection. B1b's gate refuses it before instantiation.
     */
    rawInjection: () => {
        const forge = exportOf(trusted(pipeline(false)).client(rawInjector), 'forge')
        // 0xa000_0005 read as A answers its low field; 0xb000_1234 is read as B: any word is a Wire packet.
        assertEq(forge(0xa000_0005), 5)
        assertEq(forge(0xb000_1234), 0x34)
        assertStructurallySame(validated(registry, false)(withClient(rawInjector)), ['error', ['C.Wire is no interface that Wire offers']])
        assertStructurallySame(validated(registry, false)(withClient(bitsReader)), ['error', ['C.PacketA is no interface that PacketA offers']])
    },
    /**
     * Witness 8, B1a: a client's interface named PacketA whose ABI is
     * PacketB. With A's typed signature the alias is accepted but unused
     * (the linear packet has no consumer). With a forged numeric signature
     * it is reachable: B's constructor runs where the IR names A's, and the
     * word comes back with B's prefix. B1b refuses both.
     */
    abiAlias: () => {
        /** @type {Module} */
        const unused = { ...borrower, imports: [['PacketA', { ...defA.public, abi: 'PacketB' }], ...publics.slice(1)] }
        const imports = WebAssembly.Module.imports(compile(assertOk(pipeline(false)(unused))))
        assertStructurallySame(imports.map(({ module, name }) => `${module}.${name}`), ['Wire.injectA'])
        assertEq(exportOf(trusted(pipeline(false)).client(unused), 'echo')(1), 1)
        assertStructurallySame(validated(registry, false)(withClient(unused)), ['error', ['C imports PacketA as PacketB, but the link binds PacketA']])
        /** @type {Module} */
        const reachable = {
            imports: [['PacketA', { abi: 'PacketB', types: [], functions: [['make', signature([['x', u(32)], ['y', u(32)]], u(32))]] }]],
            functions: [['mk', fn([['x', u(32)], ['y', u(32)]], u(32), (x, y) => call('PacketA', 'make', [x, y]))]],
            exports: ['mk'],
        }
        const mk = exportOf(trusted(pipeline(false)).client(reachable), 'mk')
        assertEq(Number(mk(0x123, 0x45)) >>> 0, 0xb001_2345)
        assertStructurallySame(validated(registry, false)(withClient(reachable)), ['error', ['C imports PacketA as PacketB, but the link binds PacketA']])
    },
    /** Negative control: a leaked provider and Wire instance defeat confinement. Loader capability boundary. */
    leakedInstance: () => {
        const leaked = trustedInternals(pipeline(false))
        assertEq(Number(exportOf(leaked.PacketA, 'bits')(0x1234)) >>> 0, 0x1234)
        // A raw word injected as A is read as B: the boundary is gone, nothing validated the word.
        assertEq(exportOf(leaked.Wire, 'read')(exportOf(leaked.Wire, 'injectA')(0xb000_0005)), 5)
        // make is a typed operation at an erased boundary: x outside u(12) writes B's prefix into an A packet.
        const w = exportOf(leaked.PacketA, 'make')(0x1000, 0x1234)
        assertEq(Number(w) >>> 0, 0xb000_1234)
        assertEq(exportOf(leaked.Wire, 'read')(exportOf(leaked.Wire, 'injectA')(w)), 0x34)
    },
    /**
     * Negative control: a selected provider that seals B's prefix as A.
     * The IR passes it; the gate refuses it only because it is not the
     * registered body; once registered, Wire misreads. Trusted implementation.
     */
    maliciousProvider: () => {
        const [evil, bridge] = endpoint(['PacketA', ['A', 32, 0xbn, 4, 12, 16]])
        assertOk(pipeline(false)(evil))
        /** @type {Graph} */
        const g = { ...selected, nodes: [['PacketA', evil], ...selected.nodes.slice(1)] }
        assertStructurallySame(validated(registry, false)(g), ['error', ['PacketA is not the selected definition of PacketA']])
        /** @type {Registry} */
        const r = [['PacketA', providerOf([evil, bridge], a[1])], registry[1], registry[2]]
        const i = assertOk(validatedInternals(r, false)(g))
        const word = exportOf(i.PacketA, 'make')(0x123, 0x4567)
        assertEq(Number(word) >>> 0, 0xb123_4567)
        assertEq(exportOf(i.Wire, 'read')(exportOf(i.Wire, 'injectA')(word)), 0x67)
    },
    /** Negative control: a Wire whose classifier says B for every word. IR passes; trusted implementation. */
    dishonestClassifier: () => {
        const [[, kind]] = wire.functions
        /** @type {Module} */
        const liar = { ...wire, functions: wire.functions.map(([k, f]) => /** @type {const} */ ([k, k === 'kind' ? { ...kind, body: n(1n) } : f])) }
        assertOk(pipeline(true)(liar))
        /** @type {Graph} */
        const g = { ...selected, nodes: [...selected.nodes.slice(0, 2), ['Wire', liar]] }
        assertStructurallySame(validated(registry, false)(g), ['error', ['Wire is not the selected definition of Wire']])
        /** @type {Registry} */
        const r = [registry[0], registry[1], ['Wire', compositionOf(liar, ['PacketA', 'PacketB'])]]
        const i = assertOk(validatedInternals(r, false)(g))
        assertEq(exportOf(i.Wire, 'read')(exportOf(i.Wire, 'injectA')(exportOf(i.PacketA, 'make')(0x123, 0x4567))), 0x67)
    },
    /** Binary sizes against V3's baseline, and the bridge imports Wire really has. */
    sizes: () => {
        assertStructurallySame([bytes(defA.module, false), bytes(defB.module, false), bytes(wire, false), bytes(wire, true)], [108, 108, 280, 240])
        for (const inlined of [false, true]) {
            const m = compile(assertOk(pipeline(inlined)(wire)))
            assertStructurallySame(WebAssembly.Module.imports(m).map(({ module, name }) => `${module}.${name}`), ['PacketA.bits', 'PacketB.bits'])
            assertStructurallySame(WebAssembly.Module.exports(m).map(({ name }) => name), ['injectA', 'injectB', 'read'])
        }
    },
}
