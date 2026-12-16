/**
 * @import { Module, Term, Type } from '../types.ts'
 * @import { Graph, Link, Node } from '../bridge-b1/types.ts'
 */

import { assert, assertEq, assertError, assertNotNullish, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { check, checkPlain } from '../check/module.f.js'
import { assemble, callsOf, gate, pipeline, registry } from '../bridge-b1/module.f.js'
import { add, and, call, fn, int, let_, make, n, release, seal, sealed, trap, u, unit, unseal } from '../module.f.js'
import { provider as first } from '../providers-v3/a.f.js'
import { copyClient, copyGraph, copyRegistry, copyWire, ownA, ownB, ownClient, ownGraph, ownPublics, ownRegistry, ownWire } from './module.f.js'

const typeA = sealed('PacketA', 'Packet')
const x = n(0x123n)
const y = n(0x4567n)
const pipelines = /** @type {const} */ ([pipeline(false), pipeline(true)])

// O1

const [[, copyA], , [, copyW]] = copyRegistry

// O2

/** An O2 client of one function `f` answering `t`. @type {(body: Term, t?: Type) => Module} */
const clientOf = (body, t = u(16)) => ({ imports: ownPublics, functions: [['f', fn([], t, body)]], exports: ['f'] })
const makeA = call('PacketA', 'make', [x, y])
/** `Wire.take(Wire.injectA(p))`. @type {(p: Term) => Term} */
const round = p => call('Wire', 'take', [call('Wire', 'injectA', [p])])

/** A provider whose `bits` has body `body` and parameter mode `own`. @type {(body: (v: Term) => Term, mine?: boolean) => Module} */
const bitsOf = (body, mine = true) => ({ ...ownA, functions: ownA.functions.map(([k, f]) =>
    [k, k === 'bits' ? fn([mine ? ['v', typeA, 'own'] : ['v', typeA]], u(32), body) : f]) })

/** The plain checker's refusal of a release that only the pass may write. @type {string} */
const released = "release: only the lifetime pass releases a value, as the argument of its type's drop"

export const proof = {
    /** O1: an uncounted sealed type cannot be copy; copy variants need a counted type. Checker rule. */
    uncountedCopy: () => {
        /** @type {Module} */
        const m = { ...first[0], defines: { name: 'PacketA', types: [['Packet', { variants: ['A'], carrier: 'i32', copy: ['A'] }]] } }
        assert(assertError(checkPlain(m)).includes('names copy variants, and only a counted type has them'))
    },
    /** O1: the copyable registry passes B1b's gate; the interfaces show the module's own hooks typed. */
    copyGate: () => {
        assertEq(gate(copyRegistry)(copyGraph(copyClient)).length, 0)
        assertStructurallySame(copyA.public.functions.map(([f]) => f), ['make', 'dup', 'drop'])
        assertStructurallySame(copyA.public.types, [['Packet', { variants: ['A'], carrier: 'i32', dup: 'dup', drop: 'drop', copy: ['A'] }]])
        assertStructurallySame(copyW.public.functions.map(([f]) => f), ['injectA', 'injectB', 'read', 'dup', 'drop'])
        assertStructurallySame(copyWire.exports, ['injectA', 'injectB', 'read', 'dup', 'drop'])
    },
    /** O1: the ordinary client's round trip passes the owned stage, before and after inlining, and no hook is imported anywhere. */
    copyRoundTrip: () => {
        for (const p of pipelines) {
            const plan = assertOk(assemble(copyRegistry, p)(copyGraph(copyClient)))
            assertStructurallySame(plan.order.map(([id, w]) => [id, callsOf(w)]), [
                ['PacketA', []],
                ['PacketB', []],
                ['Wire', [['PacketA.bits', 1], ['PacketB.bits', 1]]],
                ['C', [['PacketA.make', 2], ['PacketB.make', 1], ['Wire.injectA', 3], ['Wire.injectB', 1], ['Wire.read', 4]]],
            ])
            assertStructurallySame(plan.published, [['C', ['roundA', 'roundB', 'twice']]])
        }
    },
    /** O1 keeps B1's refusals: the bridge is not public, and the V3 registry still refuses the round trip. */
    copyKeepsB1: () => {
        /** @type {Module} */
        const peek = { ...copyClient, functions: [...copyClient.functions, ['peek', fn([['v', typeA]], u(32), v => call('PacketA', 'bits', [v]))]] }
        assertEq(assertError(checkPlain(peek)), 'peek: PacketA has no function bits')
        /** @type {Module} */
        const v3 = { ...copyClient, imports: [['PacketA', registry[0][1].public], ['PacketB', registry[1][1].public], ['Wire', registry[2][1].public]] }
        assert(assertError(pipeline(false)(v3)).includes('Packet is linear: nothing drops it'))
        // A client sealing an O1 packet is still refused.
        assert(assertError(checkPlain({ ...copyClient, functions: [['f', fn([], typeA, seal(typeA, n(0xb000_0000n)))]], exports: [] }))
            .includes('only the module that defines PacketA'))
    },
    /** O2: the consuming bridge and the terminal take end their owner with `release`, and pass both pipelines. */
    consumingBridge: () => {
        for (const p of pipelines) {
            for (const m of [ownA, ownB]) { assertStructurallySame(callsOf(assertOk(p(m))), []) }
            assertStructurallySame(callsOf(assertOk(p(ownWire))), [['PacketA.bits', 1], ['PacketB.bits', 1]])
        }
        // The packets stay linear: no hook, no copy variant.
        for (const m of [ownA, ownB, ownWire]) {
            assertStructurallySame(assertNotNullish(m.defines).types.map(([, d]) => [d.dup, d.drop, d.copy]), [[undefined, undefined, undefined]])
        }
    },
    /** The rule's limits: only the defining module ends an owned value of a linear type it defines, once, and not a borrow. */
    releaseLimits: () => {
        /** @type {readonly (readonly [Module, string])[]} */
        const refused = [
            // a borrow would need a copy, which a linear type has none of
            [bitsOf(v => release(v), false), 'a copy of v is needed, and Packet is linear: nothing copies it'],
            // a use after the end, or a second end, would need a copy too
            [bitsOf(v => and(release(v), release(v))), 'a copy of v is needed, and Packet is linear: nothing copies it'],
            [bitsOf(v => and(release(v), unseal(v))), 'a copy of v is needed, and Packet is linear: nothing copies it'],
            // bits are no owner
            [bitsOf(v => release(unseal(v))), released],
            // a counted type's bits hold what its drop gives back
            [{ ...copyA.module, functions: copyA.module.functions.map(([k, f]) => [k, k === 'bits' ? fn([['v', typeA, 'own']], u(32), v => release(v)) : f]) }, released],
            // an importer may not end a provider's owner
            [clientOf(and(release(makeA), n(0xffffn))), released],
        ]
        for (const [m, reason] of refused) {
            assert(assertError(pipeline(false)(m)).includes(reason), reason)
        }
        // The check of the owned stage refuses the same, written by hand, so a mistake of the pass is a refusal.
        assertEq(assertError(check(bitsOf(v => and(release(v), release(v))))), 'bits: v is used after it was consumed')
        assertEq(assertError(check(bitsOf(v => unseal(v)))), 'bits: v is left over')
        // A read before the end lends.
        for (const p of pipelines) { assertOk(p(bitsOf(v => and(unseal(v), release(v))))) }
        // An affine type, a drop and no dup, is still no type of the IR.
        /** @type {Module} */
        const affine = { ...ownA, defines: { name: 'PacketA', types: [['Packet', { variants: ['A'], carrier: 'i32', drop: 'drop' }]] },
            functions: [...ownA.functions, ['drop', fn([['b', u(32)]], unit, make([]))]] }
        assert(assertError(checkPlain(affine)).includes('names a drop and no dup, and a counted type names both'))
    },
    /** O2 through B1b's gate: the client's round trips assemble, with each owner moved once along make, inject, bits, take. */
    consumingGate: () => {
        assertEq(gate(ownRegistry)(ownGraph(ownClient)).length, 0)
        for (const p of pipelines) {
            const plan = assertOk(assemble(ownRegistry, p)(ownGraph(ownClient)))
            assertStructurallySame(plan.order.map(([id, w]) => [id, callsOf(w)]), [
                ['PacketA', []],
                ['PacketB', []],
                ['Wire', [['PacketA.bits', 1], ['PacketB.bits', 1]]],
                ['C', [['PacketA.make', 1], ['PacketB.make', 1], ['Wire.injectA', 1], ['Wire.injectB', 1], ['Wire.take', 2]]],
            ])
            assertStructurallySame(plan.published, [['C', ['roundA', 'roundB']]])
        }
    },
    /** O2 client contract: the round trip type-checks, and every misuse is refused on the normal path. */
    consumingClient: () => {
        for (const p of pipelines) {
            const w = assertOk(p(clientOf(round(makeA))))
            assertStructurallySame(callsOf(w), [['PacketA.make', 1], ['Wire.injectA', 1], ['Wire.take', 1]])
        }
        const twice = let_('p', makeA, p => let_('w', call('Wire', 'injectA', [p]), w => let_('v', call('Wire', 'injectA', [p]), v =>
            add(call('Wire', 'take', [w]), call('Wire', 'take', [v])))))
        /** @type {readonly (readonly [Module, string])[]} */
        const refused = [
            [clientOf(let_('p', makeA, p => let_('r', round(p), r => add(r, round(p)))), int(0n, 0x1_fffen)), 'a copy of p is needed, and Packet is linear: nothing copies it'],
            [clientOf(twice, int(0n, 0x1_fffen)), 'a copy of p is needed, and Packet is linear: nothing copies it'],
            [clientOf(let_('w', call('Wire', 'injectA', [makeA]), () => n(0n))), 'w is left over, and Packet is linear: nothing drops it'],
            [clientOf(round(call('PacketB', 'make', [n(0n), n(0n)]))), 'Wire.injectA\'s v is Packet, not Packet'],
            [clientOf(and(unseal(makeA), n(0xffffn))), 'only the module that defines PacketA sees its carrier'],
            [clientOf(round(seal(typeA, n(0xa000_0000n)))), 'only the module that defines PacketA'],
        ]
        for (const [m, reason] of refused) {
            for (const p of pipelines) { assert(assertError(p(m)).includes(reason), reason) }
        }
        // A trap abandons every owner: the normal path is what the owned stage checks.
        assertOk(pipeline(false)(clientOf(let_('w', call('Wire', 'injectA', [makeA]), () => trap('abandoned')))))
    },
}
