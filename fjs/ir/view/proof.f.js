/**
 * @import { Interface, SealedDef } from '../types.ts'
 */

import { assert, assertEq } from '../../asserts/module.f.js'
import { f64, product, sealed, signature, u } from '../module.f.js'
import { definitionOf, holds, interfacesView, isCounted, moduleView, signatureOf } from './module.f.js'

/** @type {SealedDef} */
const any = { variants: ['number', 'string'], copy: ['number'], kind: 'kind', carrier: 'i64' }

/** @type {SealedDef} */
const flag = { variants: ['on', 'off'], copy: ['on', 'off'], carrier: 'i32' }

/** @type {Interface} */
const host = {
    abi: 'host',
    types: [['any', any], ['flag', flag]],
    functions: [['kind', signature([['v', sealed('Host', 'any')]], u(1))], ['make', signature([], sealed('Host', 'any'))]],
}

const view = moduleView({ imports: [['Host', host]], defines: { name: 'Own', types: [['cell', { variants: ['a'], kind: 'tag', carrier: 'i32' }]] }, functions: [['tag', signature([], u(1))], ['f', signature([], f64)]] })

export const proof = {
    // A type's definition, of an interface that the module imports or of the one that it defines.
    definitionOf: () => {
        assertEq(definitionOf(view.imports, sealed('Host', 'any')), any)
        assertEq(definitionOf(view.imports, sealed('Own', 'cell')).kind, 'tag')
        assertEq(definitionOf(interfacesView([['Host', host]]), sealed('Host', 'flag')), flag)
    },
    // A function's signature, of the module's own or of an interface: the one that the module defines has only what its types name.
    signatureOf: () => {
        assertEq(signatureOf(view, 'self', 'f').result, f64)
        assertEq(signatureOf(view, 'Host', 'make'), host.functions[1][1])
        assertEq(signatureOf(view, 'Own', 'tag').params.length, 0)
    },
    // A type is counted where a variant that it may hold is not copy.
    isCounted: () => {
        assert(isCounted(view.imports, sealed('Host', 'any')))
        assert(!isCounted(view.imports, ['sealed', 'Host', 'any', ['number']]))
        assert(!isCounted(view.imports, sealed('Host', 'flag')))
        assert(!isCounted(view.imports, f64))
    },
    // A product holds a counted value where a field does, at any depth.
    holds: () => {
        const h = holds(view.imports)
        assert(h(sealed('Host', 'any')))
        assert(h(product([['x', f64], ['y', product([['z', sealed('Host', 'any')]])]])))
        assert(!h(product([['x', f64], ['y', sealed('Host', 'flag')]])))
        assert(!h(f64))
    },
}
