/**
 * V2 protocol experiment. Each prefix describes an envelope only.
 * @module
 * @import { Layout } from './types.ts'
 * @import { Module, Term } from '../types.ts'
 */
import { and, call, eq, equal, fn, get, hint, if_, match, n, only, or, seal, sealed, shl, shr, u, unit, make, unseal } from '../module.f.js'

/** @type {Layout} */
export const packetA = ['A', 32, 0xan, 4, 12, 16]
/** @type {Layout} */
export const packetB = ['B', 32, 0xbn, 4, 20, 8]

/** @type {(layout: Layout) => readonly [bigint, bigint] | null} */
const cube = ([, bits, prefix, fixed, high, low]) => {
    if (![32, 64].includes(bits) || ![fixed, high, low].every(x => x > 0 && x % 1 === 0)
        || fixed + high + low !== bits || prefix < 0n || prefix > u(fixed)[2]) { return null }
    const place = BigInt(high + low)
    return [u(fixed)[2] << place, prefix << place]
}

/** @type {(a: Layout, b: Layout) => boolean} */
export const disjoint = (a, b) => {
    const x = cube(a)
    const y = cube(b)
    return x !== null && y !== null && a[1] === b[1] && ((x[1] ^ y[1]) & x[0] & y[0]) !== 0n
}

export const packet = sealed('Wire', 'Packet')
export const left = only(packet, 'A')
export const right = only(packet, 'B')

/** Hand-authored control and checked descriptor share the sealed interface.
 * @type {(a: Layout, b: Layout, manual: boolean) => Module | null}
 */
export const compose = (a, b, manual) => {
    if (!disjoint(a, b) || !equal(a, packetA) || !equal(b, packetB)) { return null }
    /** @type {(layout: Layout, word: Term) => Term} */
    const holds = ([, , prefix, fixed, high, low], word) => eq(and(word, n(u(fixed)[2] << BigInt(high + low))), n(prefix << BigInt(high + low)))
    /** @type {(layout: Layout, x: Term, y: Term) => Term} */
    const pack = ([, , prefix, , high, low], x, y) => or(or(n(prefix << BigInt(high + low)), shl(x, n(BigInt(low)))), y)
    const bits = unseal(get('v'))
    const read = match(get('v'), [
        [['A'], 'x', call('self', 'readA', [get('x')])],
        [null, 'y', call('self', 'readB', [get('y')])],
    ])
    return {
        imports: [],
        defines: { name: 'Wire', types: [['Packet', { variants: ['A', 'B'], carrier: 'i32', kind: 'kind',
            dup: 'dup', drop: 'drop', copy: ['A', 'B'] }]] },
        functions: [
            ['dup', fn([['x', u(32)]], u(32), x => x)],
            ['drop', fn([['x', u(32)]], unit, make([]))],
            ['kind', fn([['v', packet]], u(1), if_(manual ? eq(shr(bits, n(28n)), n(0xan)) : holds(a, bits), n(0n), n(1n)))],
            ['raw', fn([['w', u(32)]], u(2), w => if_(holds(a, w), n(0n), if_(holds(b, w), n(1n), n(2n))))],
            ['makeA', fn([['x', u(a[4])], ['y', u(a[5])]], left, (x, y) => seal(left,
                manual ? or(or(n(0xa000_0000n), shl(x, n(16n))), y) : pack(a, x, y)))],
            ['makeB', fn([['x', u(b[4])], ['y', u(b[5])]], right, (x, y) => seal(right,
                manual ? or(or(n(0xb000_0000n), shl(x, n(8n))), y) : pack(b, x, y)))],
            ['injectA', fn([['v', left]], packet, get('v'))],
            ['injectB', fn([['v', right]], packet, get('v'))],
            ['readA', hint({ inline: 'always' }, fn([['v', left]], u(16), and(bits, n(0xffffn))))],
            ['readB', hint({ inline: 'always' }, fn([['v', right]], u(8), and(bits, n(0xffn))))],
            ['tag', fn([['v', packet]], u(1), call('self', 'kind', [get('v')]))],
            ['read', fn([['v', packet]], u(16), read)],
        ],
        exports: ['tag', 'raw', 'makeA', 'makeB', 'injectA', 'injectB', 'read'],
    }
}
