/** @import { Fn, Module, Term } from '../../../fjs/ir/types.ts' */
import assert from 'node:assert/strict'
import { compose, packetA, packetB } from '../../../fjs/ir/encoded-v2/module.f.js'
import { and, eq, fn, if_, n, or, shl, shr, u } from '../../../fjs/ir/module.f.js'
import { check } from '../../../fjs/ir/check/module.f.js'
import { inline } from '../../../fjs/ir/inline/module.f.js'
import { lifetime } from '../../../fjs/ir/lifetime/module.f.js'
import { emit } from '../../../fjs/ir/wasm/module.f.js'
import { write } from '../../../fjs/media/wasm/binary/write/module.f.js'
import { functions } from '../../../fjs/media/wasm/wat/module.f.js'

// Parse the lengths of code entries, including local declarations and end.
/** @param {Uint8Array} bytes */
function sizes(bytes) {
    let cursor = 8
    function length() {
        let result = 0
        let scale = 1
        for (;;) {
            const byte = bytes[cursor++]
            result += (byte & 0x7f) * scale
            if (byte < 0x80) return result
            scale *= 128
        }
    }
    while (cursor < bytes.length) {
        const id = bytes[cursor++]
        const size = length()
        if (id === 10) {
            return Array.from({ length: length() }, () => {
                const count = length()
                cursor += count
                return count
            })
        }
        cursor += size
    }
    throw Error('missing code section')
}

/** @template T @param {readonly ['ok', T] | readonly ['error', string]} pair @returns {T} */
function ok(pair) {
    const [status, result] = pair
    if (status === 'error') throw Error(result)
    return result
}

/** @param {string} label @param {Module} source @returns {Record<string, (...args: number[]) => number>} */
function run(label, source) {
    const checked = ok(check(ok(lifetime(source))))
    const module = emit(checked)
    const bytes = Uint8Array.from(write(module))
    console.log(label, bytes.length, sizes(bytes), functions(module).join('\n'))
    return /** @type {Record<string, (...args: number[]) => number>} */ (new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports)
}

/** @param {Term} w */
const kind = w => eq(shr(w, n(28n)), n(0xan))
/** @type {readonly (readonly [string, Fn])[]} */
const scalar = [
    ['makeA', fn([['x', u(12)], ['y', u(16)]], u(32), (x, y) => or(or(n(0xa000_0000n), shl(x, n(16n))), y))],
    ['makeB', fn([['x', u(20)], ['y', u(8)]], u(32), (x, y) => or(or(n(0xb000_0000n), shl(x, n(8n))), y))],
    ['tag', fn([['w', u(32)]], u(1), w => if_(kind(w), n(0n), n(1n)))],
    ['read', fn([['w', u(32)]], u(16), w => if_(kind(w), and(w, n(0xffffn)), and(w, n(0xffn))))],
]
const reference = run('scalar', { imports: [], functions: scalar, exports: scalar.map(([name]) => name) })
const tagged = run('explicit tag', { imports: [], exports: ['read'], functions: [
    ['read', fn([['tag', u(1)], ['w', u(32)]], u(16), (tag, w) =>
        if_(eq(tag, n(0n)), and(w, n(0xffffn)), and(w, n(0xffn))))],
] })
const a = compose(packetA, packetB, true)
const b = compose(packetA, packetB, false)
assert(a && b)
const variants = [run('A', ok(inline(a))), run('B before inline', b), run('B', ok(inline(b)))]
for (const api of variants) {
    for (const [name, tag, x, y, expected] of /** @type {const} */ ([
        ['A', 0, 0, 0, 0xa000_0000], ['A', 0, 0x123, 0x4567, 0xa123_4567], ['A', 0, 0xfff, 0xffff, 0xafff_ffff],
        ['B', 1, 0, 0, 0xb000_0000], ['B', 1, 0x12345, 0x67, 0xb123_4567], ['B', 1, 0xfffff, 0xff, 0xbfff_ffff],
    ])) {
        const word = api['make' + name](x, y)
        assert.equal(word >>> 0, expected)
        assert.equal(word, reference['make' + name](x, y))
        assert.equal(api['inject' + name](word), word)
        assert.equal(api.tag(word), tag)
        assert.equal(reference.tag(word), tag)
        assert.equal(api.raw(word), tag)
        assert.equal(api.read(word), y)
        assert.equal(reference.read(word), y)
        assert.equal(tagged.read(tag, word), y)
    }
    for (let i = 0; i < 16; i++) assert.equal(api.raw(i << 28), i === 10 ? 0 : i === 11 ? 1 : 2)
}
for (const [name, read] of /** @type {const} */ ([['scalar', reference.read], ['A', variants[0].read], ['B', variants[2].read]])) {
    const samples = []
    for (let round = 0; round < 8; round++) {
        let sum = 0
        const start = performance.now()
        for (let i = 0; i < 1_000_000; i++) sum += read(i % 2 ? 0xa123_4567 : 0xb123_4567)
        const elapsed = performance.now() - start
        assert.equal(sum, 500_000 * (0x4567 + 0x67))
        if (round) samples.push(elapsed)
    }
    console.log(name, 'median ms per million JS calls', samples.sort((x, y) => x - y)[3])
}
console.log('3 modules passed 6 packet cases and 16 raw prefixes each')
