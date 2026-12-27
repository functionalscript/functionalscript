/** @import { Fn, Module } from '../types.ts' */
import { assertEq, assertNotNullish, assertOk } from '../../asserts/module.f.js'
import { call, codeUnit, fn, hint, i, int, make, n, or, shl, seal, signature, u, unit } from '../module.f.js'
import { check } from '../check/module.f.js'
import { inline } from '../inline/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { any, string } from '../l0/module.f.js'
import { write } from '../../media/wasm/binary/write/module.f.js'
import { emit } from '../wasm/module.f.js'
import { compatible, constructorOf, lower, project } from './module.f.js'
import { ownedReadyOf, readyOf, wasmChecked } from '../pipeline/module.f.js'

/** What the WASM emitter reads of a module that has its own `dup` and `drop`. */
const ownedWasm = ownedReadyOf(wasmChecked)

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

const protocol = /** @type {const} */ ([32, [
    [28n, 4n, 0xan], [16n, 12n, ['sequence', u(12)]], [0n, 16n, ['payload', u(16)]],
]])
const packet = () => assertNotNullish(constructorOf(...protocol))
const short = () => assertNotNullish(constructorOf(64, [
    [40n, 24n, 0x7ff000n], [8n, 16n, ['first', codeUnit]],
    [24n, 16n, ['second', codeUnit]], [0n, 8n, 0x28n],
]))
/** @type {(f: Fn) => Module} */
const one = f => ({ imports: [], functions: [['f', f]], exports: ['f'] })

export const proof = {
    binaries: () => {
        const seq = /** @type {const} */ (['s', u(12)])
        const payload = /** @type {const} */ (['p', u(16)])
        const first = /** @type {const} */ (['a', codeUnit])
        const second = /** @type {const} */ (['b', codeUnit])
        const wire = /** @type {const} */ ([32, [[28n, 4n, 0xan], [16n, 12n, seq], [0n, 16n, payload]]])
        const pair = /** @type {const} */ ([64, [[40n, 24n, 0x7ff000n], [8n, 16n, first], [24n, 16n, second], [0n, 8n, 0x28n]]])
        const cases = /** @type {const} */ ([
            [wire, [seq, payload], fn([seq, payload], u(32), (s, p) => or(or(n(0xa000_0000n), shl(s, n(16n))), p)), 73],
            [pair, [first, second], fn([first, second], u(64), (a, b) =>
                or(or(n(0x7ff0_0000_0000_0028n), shl(a, n(8n))), shl(b, n(24n)))), 83],
        ])
        const bytes = /** @type {(f: Fn) => readonly number[]} */ (f => [...write(emit(assertOk(ownedWasm(one(f)))))])
        for (const [layout, parts, baseline, size] of cases) {
            const expected = bytes(baseline)
            assertEq(expected.length, size)
            assertEq(bytes(assertNotNullish(constructorOf(layout[0], layout[1]))).join(), expected.join())
            assertEq(bytes(assertNotNullish(lower(['packed', layout]))).join(), expected.join())
            assertEq(bytes(assertNotNullish(lower(['product', parts, layout]))).join(), expected.join())
        }
    },
    evaluation: () => {
        const pack = hint({ inline: 'always' }, packet())
        const input = /** @type {const} */ (['Input', { abi: 'test:v1', types: [], functions: [
            ['seq', signature([], int(0x123n, 0x123n))], ['payload', signature([], u(16))],
        ] }])
        const packed = call('self', 'pack', [call('Input', 'seq', []), call('Input', 'payload', [])])
        const m = /** @type {const} */ ({ imports: [input], functions: [
            ['pack', pack], ['read', fn([], u(16), assertNotNullish(project(protocol, 'payload', packed)))],
        ], exports: ['read'] })
        const inlined = assertOk(inline(m))
        const wasm = emit(assertOk(readyWasm(inlined)))
        const calls = wasm.functions[0].body.filter(x => x[0] === 'call')
        assertEq(calls.map(x => x.join(' ')).join(), 'call 0,call 1')
    },
    authority: () => {
        const value = short()
        const owner = /** @type {const} */ ({ name: 'Any', types: [['any', {
            variants: ['string'], carrier: 'i64', kind: 'tag', dup: 'dup', drop: 'drop',
        }]] })
        /** @type {(body: import('../types.ts').Term) => Module} */
        const defining = body => ({ defines: owner, imports: [], exports: [], functions: [
            ['tag', fn([['v', any]], u(0), n(0n))],
            ['dup', fn([['b', u(64)]], u(64), b => b)],
            ['drop', fn([['b', u(64)]], unit, make([]))],
            ['f', fn(value.params, string, seal(string, body))],
        ] })
        assertOk(check(assertOk(lifetime(defining(value.body)))))
        assertEq(lifetime(defining(n(0xa123_4567n)))[0], 'error')
        assertEq(lifetime(defining(n(0x7ff0_0000_4200_4128n)))[0], 'error')
    },
    identities: () => {
        const parts = /** @type {const} */ ([['x', u(16)], ['y', u(16)]])
        const xy = /** @type {const} */ ([32, [[16n, 16n, parts[0]], [0n, 16n, parts[1]]]])
        const yx = /** @type {const} */ ([32, [[0n, 16n, parts[0]], [16n, 16n, parts[1]]]])
        const p2 = /** @type {const} */ (['packed', xy])
        const p3 = /** @type {const} */ (['product', parts, xy])
        assertEq(compatible(p2, p2), true)
        assertEq(compatible(p2, ['packed', yx]), false)
        assertEq(compatible(p3, ['product', parts, yx]), false)
        assertEq(compatible(p3, ['product', parts, 'flat']), false)
        assertEq(lower(['product', parts, 'flat']), null)
        assertEq(lower(['product', parts, [32, []]]), null)
        assertEq(lower(['product', [], xy]), null)
        assertEq(emit(assertOk(ownedWasm(one(assertNotNullish(lower(p2)))))).functions[0].body.join(),
            emit(assertOk(ownedWasm(one(assertNotNullish(lower(p3)))))).functions[0].body.join())
    },
    constructors: () => {
        assertEq(emit(assertOk(ownedWasm(one(packet())))).functions[0].body.length, 7)
        assertOk(check(one(short())))
        assertOk(check(one(fn([['w', u(32)]], u(12), w => assertNotNullish(project(protocol, 'sequence', w))))))
        assertOk(check(one(fn([['w', u(32)]], u(16), w => assertNotNullish(project(protocol, 'payload', w))))))
    },
    refused: () => {
        assertEq(constructorOf(32, [[0n, 16n, ['x', u(16)]], [16n, 16n, ['x', u(16)]]]), null)
        assertEq(constructorOf(64, [[0n, 64n, ['owner', any]]]), null)
        assertEq(check({ imports: [], functions: [['pack', packet()],
            ['bad', fn([], u(32), call('self', 'pack', [n(0x1000n), n(0n)]))]], exports: [] })[0], 'error')
        assertEq(project([32, []], 'x', n(0n)), null)
        assertEq(project(protocol, 'unknown', n(0n)), null)
        assertEq(constructorOf(32, []), null)
        assertEq(constructorOf(32, [[-1n, 1n, 0n]]), null)
        assertEq(constructorOf(32, [[0n, 0n, 0n]]), null)
        assertEq(constructorOf(32, [[1n, 32n, 0n]]), null)
        assertEq(constructorOf(32, [[0n, 17n, 0n], [16n, 16n, 0n]]), null)
        assertEq(constructorOf(32, [[0n, 32n, -1n]]), null)
        assertEq(constructorOf(32, [[0n, 32n, 0x1_0000_0000n]]), null)
        assertEq(constructorOf(32, [[0n, 32n, ['x', unit]]]), null)
        assertEq(constructorOf(32, [[0n, 32n, ['x', i(8)]]]), null)
        assertEq(constructorOf(32, [[0n, 12n, ['x', u(16)]]]), null)
        assertEq(check({ imports: [], functions: [['pack', short()],
            ['bad', fn([], u(64), call('self', 'pack', [n(0x41n), n(0x42n)]))]], exports: [] })[0], 'error')
    },
}
