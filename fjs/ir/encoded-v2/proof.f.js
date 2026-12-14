/** @import { Module, Term } from '../types.ts' */

import { assertEq, assertError, assertNotNullish, assertOk } from '../../asserts/module.f.js'
import { call, codeUnit, eq, fn, get, if_, match, n, own, seal, signature, unit, u } from '../module.f.js'
import { check, checkPlain } from '../check/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { inline } from '../inline/module.f.js'
import { emit } from '../wasm/module.f.js'
import { compose, disjoint, packetA, packetB, packet, left } from './module.f.js'

const sample = () => assertNotNullish(compose(packetA, packetB, false))
/** @type {(m: Module) => ReturnType<typeof emit>} */
const wasm = m => emit(assertOk(check(assertOk(lifetime(assertOk(inline(m)))))))

export const proof = {
    layouts: () => {
        assertEq(disjoint(packetA, packetB), true)
        assertEq(disjoint(packetA, ['Other', 32, 0xan, 4, 12, 16]), false)
        assertEq(disjoint(packetA, ['B', 32, 5n, 3, 13, 16]), false)
        assertEq(disjoint(packetA, ['B', 64, 0xbn, 4, 44, 16]), false)
        assertEq(disjoint(packetA, ['B', 31, 0xbn, 4, 11, 16]), false)
        assertEq(disjoint(packetA, ['B', 32, -1n, 4, 12, 16]), false)
        assertEq(disjoint(packetA, ['B', 32, 16n, 4, 12, 16]), false)
        assertEq(disjoint(packetA, ['B', 32, 1n, 4, 11, 16]), false)
        assertEq(disjoint(packetA, ['B', 32, 1n, 4, 0, 28]), false)
        assertEq(disjoint(packetA, ['B', 32, 1n, 4, 1.5, 26.5]), false)
        assertEq(compose(packetA, packetA, false), null)
        assertEq(compose(packetB, packetA, false), null)
        assertEq(compose(packetA, ['C', 32, 0xbn, 4, 20, 8], false), null)
        assertEq(compose(['A', 32, 1n, 4, 0, 28], packetB, false), null)
    },
    branches: () => {
        const m = sample()
        wasm(m)
        wasm(assertNotNullish(compose(packetA, packetB, true)))
        const v = get('v')
        /** @type {(body: Term) => Module} */
        const using = body => ({ ...m, functions: [...m.functions, ['probe', fn([['v', packet]], u(16), body)]] })
        const direct = call('self', 'readA', [v])
        assertEq(checkPlain(using(direct))[0], 'error')
        assertEq(checkPlain(using(if_(eq(call('self', 'kind', [v]), n(0n)), direct, n(0n))))[0], 'error')
        assertEq(checkPlain(using(match(v, [[['B'], 'x', call('self', 'readA', [get('x')])], [null, null, n(0n)]])))[0], 'error')
        assertEq(checkPlain(using(call('self', 'readA', [n(0xa123_4567n)])))[0], 'error')
        assertEq(checkPlain(using(call('self', 'makeA', [n(0x1000n), n(0n)])))[0], 'error')
        const nested = match(v, [[['A'], 'x', match(get('x'), [[['A'], 'a', call('self', 'readA', [get('a')])]])], [null, null, n(0n)]])
        wasm(using(nested))
        // The provider can lie about its own copy variant.
        assertOk(checkPlain(using(call('self', 'readA', [seal(left, n(0xb000_0000n))]))))
        assertEq(checkPlain({ imports: [], functions: [['forge', fn([], codeUnit, n(65n))]], exports: [] })[0], 'error')
        assertEq(assertError(checkPlain({ imports: [['Wire', { abi: 'wire', types: assertNotNullish(m.defines).types,
            functions: [['dup', signature([['x', packet]], packet)], ['drop', signature([own('x', packet)], unit)], ['kind', signature([['x', packet]], u(1))]] }]], functions: [['forge', fn([], left, seal(left, n(0xa123_4567n)))]], exports: [] })).includes('only the module that defines Wire'), true)
    },
    once: () => {
        const m = sample()
        const input = /** @type {const} */ (['Input', { abi: 'input', types: [], functions: [
            ['first', signature([], u(12))], ['second', signature([], u(16))],
        ] }])
        const value = call('self', 'makeA', [call('Input', 'first', []), call('Input', 'second', [])])
        const read = match(call('self', 'injectA', [value]), [[['A'], 'a', call('self', 'readA', [get('a')])], [null, 'b', call('self', 'readB', [get('b')])]])
        const out = wasm({ ...m, imports: [input], functions: [...m.functions, ['once', fn([], u(16), read)]] })
        const calls = out.functions[Number(out.functions.length - 1)].body.filter(x => x[0] === 'call')
        assertEq(calls.map(x => x.join(' ')).join(), 'call 0,call 1,call 6,call 8,call 4')
    },
}
