/**
 * @import { Interface, SealedDef } from '../types.ts'
 */

import { assert, assertEq, assertNotNullish } from '../../asserts/module.f.js'
import { lookup } from '../../types/ordered_map/module.f.js'
import { f64, product, sealed, signature, u } from '../module.f.js'
import { definitionOf, holds, isCounted, kindOf, moduleView, signatureOf, viewOf } from './module.f.js'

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
    // An interface's view keeps the interface, and has its constants' types by their names, none where it has no constants.
    viewOf: () => {
        /** @type {Interface} */
        const named = { ...host, constants: [['one', f64]] }
        const { functions, imports } = viewOf([], [['Host', host], ['Named', named]])
        const plain = assertNotNullish(lookup('Host', imports))
        const { of, constants } = assertNotNullish(lookup('Named', imports))
        assertEq(functions, null)
        assertEq(of, named)
        assertEq(lookup('one', constants), f64)
        assertEq(plain.constants, null)
    },
    // A type's definition, of an interface that the module imports or of the one that it defines.
    definitionOf: () => {
        assertEq(definitionOf(view, sealed('Host', 'any')), any)
        assertEq(definitionOf(view, sealed('Own', 'cell')).kind, 'tag')
        assertEq(definitionOf(view, sealed('Host', 'flag')), flag)
    },
    // The function that is a type's kind, by its name in the interface of the type.
    kindOf: () => {
        assertEq(kindOf(view, ['kind', 'Host', 'any', true]), 'kind')
        assertEq(kindOf(view, ['kind', 'Own', 'cell', false]), 'tag')
    },
    // A function's signature, of the module's own or of an interface: the one that the module defines has only what its types name.
    signatureOf: () => {
        assertEq(signatureOf(view, 'self', 'f').result, f64)
        assertEq(signatureOf(view, 'Host', 'make'), host.functions[1][1])
        assertEq(signatureOf(view, 'Own', 'tag').params.length, 0)
    },
    // A type is counted where a variant that it may hold is not copy.
    isCounted: () => {
        assert(isCounted(view, sealed('Host', 'any')))
        assert(!isCounted(view, ['sealed', 'Host', 'any', ['number']]))
        assert(!isCounted(view, sealed('Host', 'flag')))
        assert(!isCounted(view, f64))
    },
    // A product holds a counted value where a field does, at any depth.
    holds: () => {
        assert(holds(view, sealed('Host', 'any')))
        assert(holds(view, product([['x', f64], ['y', product([['z', sealed('Host', 'any')]])]])))
        assert(!holds(view, product([['x', f64], ['y', sealed('Host', 'flag')]])))
        assert(!holds(view, f64))
    },
}
