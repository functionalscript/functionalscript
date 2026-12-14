/**
 * Static composition of two selected protocol endpoints.
 * @module
 * @import { Provider } from './types.ts'
 * @import { Module } from '../types.ts'
 */
import { and, call, eq, equal, fn, get, hint, if_, match, n, only, seal, sealed, shr, u, unseal } from '../module.f.js'
import { disjoint } from '../encoded-v2/module.f.js'
import { descriptor as a, provider as first } from './a.f.js'
import { descriptor as b, provider as second } from './b.f.js'

export const packet = sealed('Wire', 'Packet')
export const left = only(packet, 'A')
export const right = only(packet, 'B')

/** The descriptors select known definitions. Callers cannot supply code.
 * @type {(x: Provider, y: Provider) => Module | null}
 */
export const compose = (x, y) => {
    if (!disjoint(x[1], y[1]) || !equal(x, a) || !equal(y, b)) { return null }
    const bits = unseal(get('v'))
    return {
        imports: [[a[0], first[1]], [b[0], second[1]]],
        defines: { name: 'Wire', types: [['Packet', { variants: ['A', 'B'], carrier: 'i32', kind: 'kind' }]] },
        functions: [
            ['kind', fn([['v', packet]], u(1), if_(eq(shr(bits, n(BigInt(32 - a[1][3]))), n(a[1][2])), n(0n), n(1n)))],
            ['injectA', fn([['v', sealed(a[0], 'Packet')]], packet, v => seal(left, call(a[0], 'bits', [v])))],
            ['injectB', fn([['v', sealed(b[0], 'Packet')]], packet, v => seal(right, call(b[0], 'bits', [v])))],
            ['readA', hint({ inline: 'always' }, fn([['v', left]], u(a[1][5]), and(bits, n(u(a[1][5])[2]))))],
            ['readB', hint({ inline: 'always' }, fn([['v', right]], u(b[1][5]), and(bits, n(u(b[1][5])[2]))))],
            ['read', fn([['v', packet]], u(16), match(get('v'), [
                [['A'], 'x', call('self', 'readA', [get('x')])],
                [null, 'y', call('self', 'readB', [get('y')])],
            ]))],
        ],
        exports: ['injectA', 'injectB', 'read'],
    }
}
