/** @import { Module } from '../../../fjs/ir/types.ts' */
import assert from 'node:assert/strict'
import { assertOk, assertNotNullish } from '../../../fjs/asserts/module.f.js'
import { check } from '../../../fjs/ir/check/module.f.js'
import { inline } from '../../../fjs/ir/inline/module.f.js'
import { lifetime } from '../../../fjs/ir/lifetime/module.f.js'
import { emit } from '../../../fjs/ir/wasm/module.f.js'
import { write } from '../../../fjs/media/wasm/binary/write/module.f.js'
import { functions } from '../../../fjs/media/wasm/wat/module.f.js'
import { provider as first, descriptor as a } from '../../../fjs/ir/providers-v3/a.f.js'
import { provider as second, descriptor as b } from '../../../fjs/ir/providers-v3/b.f.js'
import { compose } from '../../../fjs/ir/providers-v3/module.f.js'

/** @param {Module} source @param {WebAssembly.Imports} [imports] */
function run(source, imports = {}) {
    const module = emit(assertOk(check(assertOk(lifetime(source)))))
    const bytes = Uint8Array.from(write(module))
    const compiled = new WebAssembly.Module(bytes)
    console.log(bytes.length, WebAssembly.Module.imports(compiled), functions(module).join('\n'))
    return /** @type {Record<string, (...args: number[]) => number>} */ (new WebAssembly.Instance(compiled, imports).exports)
}

const PacketA = run(first[0])
const PacketB = run(second[0])
const wire = assertNotNullish(compose(a, b))
for (const source of [wire, assertOk(inline(wire))]) {
    const api = run(source, { PacketA, PacketB })
    for (const [make, inject, x, y, expected] of /** @type {const} */ ([
        [PacketA.make, api.injectA, 0, 0, 0xa000_0000],
        [PacketA.make, api.injectA, 0x123, 0x4567, 0xa123_4567],
        [PacketA.make, api.injectA, 0xfff, 0xffff, 0xafff_ffff],
        [PacketB.make, api.injectB, 0, 0, 0xb000_0000],
        [PacketB.make, api.injectB, 0x12345, 0x67, 0xb123_4567],
        [PacketB.make, api.injectB, 0xfffff, 0xff, 0xbfff_ffff],
    ])) {
        const word = make(x, y)
        assert.equal(word >>> 0, expected)
        assert.equal(inject(word), word)
        assert.equal(api.read(inject(word)), y)
    }
}
console.log('6 packet cases passed before and after inlining')
