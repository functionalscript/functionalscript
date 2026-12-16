/**
 * Host proof of O1 through B1b's loader ([bridge-b1/module.mjs](../bridge-b1/module.mjs)):
 * an ordinary IR client makes, injects and reads packets (O1) or makes,
 * injects and takes them, each owner moved once (O2), and an external
 * caller reaches only its published numeric exports. Instantiating and
 * calling WebAssembly is the effect. No raw packet call: the harness never
 * touches a provider or Wire instance.
 *
 * `node --test --test-name-pattern=ownership-b1 fjs/emergent_testing/js-only.mjs`
 */

import { assertEq, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { pipeline } from '../bridge-b1/module.f.js'
import { compile, exportOf, validated } from '../bridge-b1/module.mjs'
import { copyClient, copyGraph, copyRegistry, copyWire, ownA, ownClient, ownGraph, ownRegistry, ownWire } from './module.f.js'

/** The imports of a module's compiled bytes, as `module.name`. @type {(m: WebAssembly.Module) => readonly string[]} */
const importsOf = m => WebAssembly.Module.imports(m).map(({ module, name }) => `${module}.${name}`)

export const proof = {
    /** Both providers' zero, interior and maximal fields, and a copy used twice, through the published boundary only. */
    copyRoundTrip: () => {
        for (const inlined of [false, true]) {
            const published = assertOk(validated(copyRegistry, inlined)(copyGraph(copyClient)))
            assertStructurallySame(Object.keys(published), ['C'])
            const c = published.C
            assertStructurallySame(Object.keys(c ?? {}), ['roundA', 'roundB', 'twice'])
            const [roundA, roundB, twice] = ['roundA', 'roundB', 'twice'].map(f => exportOf(c, f))
            for (const [xa, ya] of [[0, 0], [0x123, 0x4567], [0xfff, 0xffff]]) { assertEq(roundA(xa, ya), ya) }
            for (const [xb, yb] of [[0, 0], [0x1_2345, 0x67], [0xf_ffff, 0xff]]) { assertEq(roundB(xb, yb), yb) }
            // Out-of-domain fields are masked by the client before make: the published entry takes any u32.
            assertEq(roundA(0x1000, 0x1_4567), 0x4567)
            assertEq(twice(0x123, 0x4567), 2 * 0x4567)
        }
    },
    /** The actual WASM imports: no hook is imported by Wire or the client, and Wire's bridge imports are V3's. */
    copyImports: () => {
        for (const inlined of [false, true]) {
            assertStructurallySame(importsOf(compile(assertOk(pipeline(inlined)(copyWire)))), ['PacketA.bits', 'PacketB.bits'])
            assertStructurallySame(importsOf(compile(assertOk(pipeline(inlined)(copyClient)))), ['PacketA.make', 'PacketB.make', 'Wire.injectA', 'Wire.injectB', 'Wire.read'])
            assertStructurallySame(WebAssembly.Module.exports(compile(assertOk(pipeline(inlined)(copyWire)))).map(({ name }) => name), ['injectA', 'injectB', 'read', 'dup', 'drop'])
        }
    },
    /** O2: linear packets, each owner moved once, through the published boundary only. */
    ownRoundTrip: () => {
        for (const inlined of [false, true]) {
            const published = assertOk(validated(ownRegistry, inlined)(ownGraph(ownClient)))
            assertStructurallySame(Object.keys(published), ['C'])
            const c = published.C
            assertStructurallySame(Object.keys(c ?? {}), ['roundA', 'roundB'])
            const [roundA, roundB] = ['roundA', 'roundB'].map(f => exportOf(c, f))
            for (const [xa, ya] of [[0, 0], [0x123, 0x4567], [0xfff, 0xffff]]) { assertEq(roundA(xa, ya), ya) }
            for (const [xb, yb] of [[0, 0], [0x1_2345, 0x67], [0xf_ffff, 0xff]]) { assertEq(roundB(xb, yb), yb) }
            assertEq(roundA(0x1000, 0x1_4567), 0x4567)
        }
    },
    /** O2's actual WASM imports and exports: the consuming bridge and take, no hook anywhere. */
    ownImports: () => {
        for (const inlined of [false, true]) {
            /** @type {(m: import('../types.ts').Module) => readonly string[]} */
            const exportsOf = m => WebAssembly.Module.exports(compile(assertOk(pipeline(inlined)(m)))).map(({ name }) => name)
            assertStructurallySame(importsOf(compile(assertOk(pipeline(inlined)(ownA)))), [])
            assertStructurallySame(exportsOf(ownA), ['make', 'bits'])
            assertStructurallySame(importsOf(compile(assertOk(pipeline(inlined)(ownWire)))), ['PacketA.bits', 'PacketB.bits'])
            assertStructurallySame(exportsOf(ownWire), ['injectA', 'injectB', 'take'])
            assertStructurallySame(importsOf(compile(assertOk(pipeline(inlined)(ownClient)))), ['PacketA.make', 'PacketB.make', 'Wire.injectA', 'Wire.injectB', 'Wire.take'])
        }
    },
}
