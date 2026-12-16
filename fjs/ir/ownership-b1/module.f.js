/**
 * Ownership across the B1 composition boundary: two experiments with
 * existing IR ([results](../../../doc/sasha-gil/ir/composition-ownership-results.md)).
 * B1 ([bridge-b1](../bridge-b1/module.f.js)) says who may compose the
 * representations; this says how values and owners cross.
 *
 * - **O1, copyable packets.** The V3 modules with each packet type
 *   counted and every variant copy: `dup` gives the bits back and `drop`
 *   does nothing, both exported, and the interfaces show them typed. A
 *   copy value is plain, so no lifetime-written call reaches a hook.
 * - **O2, consuming injection.** The packets stay linear. The interfaces
 *   take an owner and give one: `bits(own v)`, `injectA(own v)`,
 *   `take(own w)`. Wire's `injectA` moves its owner into the bridge, and
 *   the bodies that end an owner, the bridge and `take`, end it with
 *   `release`, which only the defining module of a linear type may write.
 *
 * @module
 *
 * @import { Module, Term, Type } from '../types.ts'
 * @import { Definition, Graph, Link, Node, Registry } from '../bridge-b1/types.ts'
 */

import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { compositionOf, interfaceOf, wire } from '../bridge-b1/module.f.js'
import { add, and, call, fn, int, let_, make, n, only, release, seal, sealed, u, unit } from '../module.f.js'
import { descriptor as a, provider as first } from '../providers-v3/a.f.js'
import { descriptor as b, provider as second } from '../providers-v3/b.f.js'

/**
 * A module whose packet types become counted, with every variant copy: a
 * `dup` that gives the bits back and a `drop` that does nothing, both
 * exported. The bits of a pure packet are its value, so a copy of them is
 * a copy of the packet, and nothing is released. The witness's packets
 * are `i32`, and only those are taken.
 *
 * @type {(m: Module) => Module}
 */
export const copyable = m => {
    const defines = assertNotNullish(m.defines)
    assert(defines.types.every(([, { carrier }]) => carrier === 'i32'), 'only i32 packets are made copyable')
    return {
        ...m,
        defines: { ...defines, types: defines.types.map(([k, d]) => [k, { ...d, dup: 'dup', drop: 'drop', copy: d.variants }]) },
        functions: [...m.functions, ['dup', fn([['b', u(32)]], u(32), x => x)], ['drop', fn([['b', u(32)]], unit, make([]))]],
        exports: [...m.exports, 'dup', 'drop'],
    }
}

/** An O1 provider: public `make`, bridge `bits`, each with the typed hooks. @type {(m: Module, layout: import('../encoded-v2/types.ts').Layout) => Definition} */
const copyProvider = (m, layout) => ({ module: m, public: interfaceOf(m, ['make', 'dup', 'drop']), bridge: interfaceOf(m, ['bits', 'dup', 'drop']), layout })

const copyA = copyProvider(copyable(first[0]), a[1])
const copyB = copyProvider(copyable(second[0]), b[1])

/** O1's Wire: V3's Wire, importing the copyable bridges, its own packet copyable. */
export const copyWire = copyable({ ...wire, imports: [['PacketA', assertNotNullish(copyA.bridge)], ['PacketB', assertNotNullish(copyB.bridge)]] })

const copyW = compositionOf(copyWire, ['PacketA', 'PacketB'])

/** O1's registry: the B1 witness with copyable packets. Trusted. @type {Registry} */
export const copyRegistry = [['PacketA', copyA], ['PacketB', copyB], ['Wire', copyW]]

/** A field masked into a provider's domain: the client's own admission of an integer. @type {(bits: number, t: Term) => Term} */
const mask = (bits, t) => and(t, n((1n << BigInt(bits)) - 1n))

/** O1's ordinary client: make, inject and read with both providers, and one copy value used twice. Every export is boundary-exact. @type {Module} */
export const copyClient = {
    imports: [['PacketA', copyA.public], ['PacketB', copyB.public], ['Wire', copyW.public]],
    functions: [
        ['roundA', fn([['x', u(32)], ['y', u(32)]], u(16), (x, y) => call('Wire', 'read', [call('Wire', 'injectA', [call('PacketA', 'make', [mask(12, x), mask(16, y)])])]))],
        ['roundB', fn([['x', u(32)], ['y', u(32)]], u(16), (x, y) => call('Wire', 'read', [call('Wire', 'injectB', [call('PacketB', 'make', [mask(20, x), mask(8, y)])])]))],
        ['twice', fn([['x', u(32)], ['y', u(32)]], int(0n, 0x1_fffen), (x, y) => let_('p', call('PacketA', 'make', [mask(12, x), mask(16, y)]), p =>
            add(call('Wire', 'read', [call('Wire', 'injectA', [p])]), call('Wire', 'read', [call('Wire', 'injectA', [p])]))))],
    ],
    exports: ['roundA', 'roundB', 'twice'],
}

/** The links of a graph: Wire's bridges and the client's public imports. @type {readonly Link[]} */
const links = [['Wire', 'PacketA', 'PacketA'], ['Wire', 'PacketB', 'PacketB'], ['C', 'PacketA', 'PacketA'], ['C', 'PacketB', 'PacketB'], ['C', 'Wire', 'Wire']]

/** O1's graph with client `m`. @type {(m: Module) => Graph} */
export const copyGraph = m => ({ nodes: [...copyRegistry.map(([id, { module }]) => /** @type {Node} */ ([id, module])), ['C', m]], links })

// O2: linear packets, consuming signatures

const typeA = sealed('PacketA', 'Packet')
const typeB = sealed('PacketB', 'Packet')
const typeW = sealed('Wire', 'Packet')

/** An owning parameter. @type {(name: string, t: Type) => readonly [string, Type, 'own']} */
const own = (name, t) => [name, t, 'own']

/**
 * A consuming bridge: `bits` takes the provider's owner over and ends it
 * with `release`, which gives the carrier's bits. The packet type stays
 * linear: no `dup`, no `drop`, no copy variant.
 *
 * @type {(m: Module) => Module}
 */
const consuming = m => ({
    ...m,
    functions: m.functions.map(([k, f]) => [k, k === 'bits' ? fn(f.params.map(([p, t]) => own(p, t)), f.result, v => release(v)) : f]),
})

/** O2's providers: V3's, with `bits` taking its packet over. */
export const ownA = consuming(first[0])
export const ownB = consuming(second[0])

/**
 * O2's Wire: injections that move the owner into the provider's consuming
 * bridge and seal the word, and `take`, which reads a Wire owner's low
 * field with V3's `read`, then ends the owner. V3's `kind` and `read`
 * stay, and are not exported.
 *
 * @type {Module}
 */
export const ownWire = {
    imports: [['PacketA', interfaceOf(ownA, ['bits'])], ['PacketB', interfaceOf(ownB, ['bits'])]],
    defines: assertNotNullish(wire.defines),
    functions: [
        ...wire.functions.filter(([k]) => !k.startsWith('inject')),
        ['injectA', fn([own('v', typeA)], typeW, v => seal(only(typeW, 'A'), call('PacketA', 'bits', [v])))],
        ['injectB', fn([own('v', typeB)], typeW, v => seal(only(typeW, 'B'), call('PacketB', 'bits', [v])))],
        ['take', fn([own('w', typeW)], u(16), w => let_('r', call('self', 'read', [w]), r => let_('bits', release(w), () => r)))],
    ],
    exports: ['injectA', 'injectB', 'take'],
}

/** An O2 provider: public `make`, consuming bridge `bits`. @type {(m: Module, layout: import('../encoded-v2/types.ts').Layout) => Definition} */
const ownProvider = (m, layout) => ({ module: m, public: interfaceOf(m, ['make']), bridge: interfaceOf(m, ['bits']), layout })

const defA = ownProvider(ownA, a[1])
const defB = ownProvider(ownB, b[1])
const defW = compositionOf(ownWire, ['PacketA', 'PacketB'])

/** O2's registry: the B1 witness with consuming signatures, packets linear. Trusted. @type {Registry} */
export const ownRegistry = [['PacketA', defA], ['PacketB', defB], ['Wire', defW]]

/** The interfaces an O2 client imports: the providers' `make`, Wire's consuming signatures. @type {Module['imports']} */
export const ownPublics = [['PacketA', defA.public], ['PacketB', defB.public], ['Wire', defW.public]]

/** O2's ordinary client: make, inject and take with both providers. Every export is boundary-exact. @type {Module} */
export const ownClient = {
    imports: ownPublics,
    functions: [
        ['roundA', fn([['x', u(32)], ['y', u(32)]], u(16), (x, y) => call('Wire', 'take', [call('Wire', 'injectA', [call('PacketA', 'make', [mask(12, x), mask(16, y)])])]))],
        ['roundB', fn([['x', u(32)], ['y', u(32)]], u(16), (x, y) => call('Wire', 'take', [call('Wire', 'injectB', [call('PacketB', 'make', [mask(20, x), mask(8, y)])])]))],
    ],
    exports: ['roundA', 'roundB'],
}

/** O2's graph with client `m`. @type {(m: Module) => Graph} */
export const ownGraph = m => ({ nodes: [...ownRegistry.map(([id, { module }]) => /** @type {Node} */ ([id, module])), ['C', m]], links })
