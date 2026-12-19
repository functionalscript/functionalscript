/**
 * R8. Separate Code IR emissions, real active segments and nested calls.
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { call, fn, let_, lit, signature, u } from '../module.f.js'
import { l0, memory, string, words } from '../l0/module.f.js'
import { compiledOf } from './proof.mjs'
import { layoutOf } from './layout.mjs'

const scratch = call('Words', 'scratch', [])

/** @param {string} text */
const compile = text => compiledOf({
    imports: [...l0, memory, words, ['Peer', {
        abi: 'test:peer',
        types: [],
        functions: [
            ['read', signature([['p', u(32)]], u(16))],
            ['touch', signature([], u(16))],
        ],
    }]],
    functions: [
        ['length', fn([], u(31), call('String', 'length', [lit(string, text)]))],
        ['read', fn([['p', u(32)]], u(16), p => call('Memory', 'load16', [p]))],
        ['send', fn([['p', u(32)]], u(16), p => call('Peer', 'read', [p]))],
        ['touch', fn([], u(16), let_('p', scratch, p =>
            let_('write', call('Memory', 'store16', [p, lit(u(16), BigInt(text.charCodeAt(0)))]), () =>
                call('Memory', 'load16', [p]))))],
        ['nested', fn([], u(16), let_('p', scratch, p =>
            let_('write', call('Memory', 'store16', [p, lit(u(16), 0x41n)]), () =>
                let_('other', call('Peer', 'touch', []), () => call('Memory', 'load16', [p])))))],
    ],
    exports: ['length', 'read', 'send', 'touch', 'nested'],
})

const unexpected = () => { throw new Error('unbound peer') }
const base = /** @type {const} */ (0x100)
const a = compile('AAAA')
const b = compile('BBBB')
const layout = layoutOf(a)
const next = base + layout.data + layout.scratch
/** @param {bigint} bits */
const handleOf = bits => new WebAssembly.Global({ value: 'i64', mutable: false }, bits)
const fresh = () => new WebAssembly.Memory({ initial: 1 })

/**
 * The only string operation is length. Check the actual segment address
 * and use its unit count as an opaque test handle.
 * @param {WebAssembly.Module} module
 * @param {WebAssembly.Memory} mem
 * @param {number} start
 * @param {WebAssembly.Exports} [peer]
 * @param {number} [slot]
 */
const load = (module, mem, start, peer, slot = start + layoutOf(module).data) => {
    const instance = new WebAssembly.Instance(module, {
        'test:peer': peer ?? { read: unexpected, touch: unexpected },
        'fjs:l0': {
            memory: mem, data_base: start, scratch: () => slot,
            undefined: handleOf(0n), null: handleOf(1n), true: handleOf(2n), false: handleOf(3n),
            /** @param {number} p @param {number} size */
            make_string: (p, size) => {
                assertEq(p, start)
                return BigInt(size)
            },
            /** @param {bigint} handle */
            length: handle => Number(handle),
        },
    })
    const { read, send, touch, nested, length } = instance.exports
    assert(typeof read === 'function' && typeof send === 'function' &&
        typeof touch === 'function' && typeof nested === 'function' && typeof length === 'function')
    assertEq(length(), 4)
    return { read, send, touch, nested, exports: instance.exports }
}

export const proof = /** @type {const} */ ({
    separate: () => {
        assertStructurallySame(layout, { data: 8, scratch: 8, entries: 0 })
        assertStructurallySame(layoutOf(b), layout)
        const q = load(b, fresh(), base)
        const p = load(a, fresh(), base, q.exports)
        assertEq(p.read(base), 0x41)
        assertEq(p.send(base), 0x42)
    },
    disjoint: () => {
        const mem = fresh()
        const q = load(b, mem, next)
        const p = load(a, mem, base, q.exports)
        assertEq(p.send(base), 0x41)
        assertEq(p.read(next), 0x42)
        assertEq(p.nested(), 0x41)
        assertEq(q.read(next + layout.data), 0x42)
    },
    activeSegment: () => {
        const mem = fresh()
        const q = load(b, mem, base)
        assertEq(q.read(base), 0x42)
        const p = load(a, mem, base, q.exports)
        assertEq(p.send(base), 0x41)
        assertEq(q.read(base), 0x41)
    },
    scratchOverData: () => {
        const mem = fresh()
        const q = load(b, mem, base + layout.data)
        const p = load(a, mem, base, q.exports)
        assertEq(q.read(base + layout.data), 0x42)
        assertEq(p.touch(), 0x41)
        assertEq(q.read(base + layout.data), 0x41)
    },
    sharedScratch: () => {
        const mem = fresh()
        const slot = next + layout.data
        const q = load(b, mem, next)
        const p = load(a, mem, base, q.exports, slot)
        assertEq(p.touch(), 0x41)
        assertEq(q.touch(), 0x42)
        assertEq(p.nested(), 0x42)
        assertEq(p.read(base), 0x41)
        assertEq(q.read(next), 0x42)
    },
})
