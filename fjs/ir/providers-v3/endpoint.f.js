/**
 * A pure protocol endpoint. One constructor and a carrier bridge.
 * @module
 * @import { Provider } from './types.ts'
 * @import { Module, Interface } from '../types.ts'
 */
import { fn, get, n, or, seal, sealed, shl, signature, u, unseal } from '../module.f.js'

/** @type {(provider: Provider) => readonly [Module, Interface]} */
export const endpoint = ([name, [variant, , prefix, , high, low]]) => {
    const packet = sealed(name, 'Packet')
    const types = /** @type {const} */ ([['Packet', { variants: [variant], carrier: 'i32' }]])
    const tag = n(prefix << BigInt(high + low))
    return [{
        imports: [],
        defines: { name, types },
        functions: [
            ['make', fn([['x', u(high)], ['y', u(low)]], packet, (x, y) =>
                seal(packet, or(tag, or(shl(x, n(BigInt(low))), y))))],
            ['bits', fn([['v', packet]], u(32), unseal(get('v')))],
        ],
        exports: ['make', 'bits'],
    }, { abi: name, types, functions: [['bits', signature([['v', packet]], u(32))]] }]
}
