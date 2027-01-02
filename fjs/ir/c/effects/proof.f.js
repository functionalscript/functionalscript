/** @import { Module } from '../../types.ts' */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { entries } from '../../../types/ordered_map/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { check } from '../../check/module.f.js'
import { moduleFacts } from '../../facts/module.f.js'
import { constant, fn, lit, match, sealed, signature, u } from '../../module.f.js'
import { hosted, made, modules } from '../testlib.f.js'
import { effectsOf } from './module.f.js'

/** The marks of a module's functions, each as `name mark`, where C knows `known` of its constants, and each literal where `literal`. @type {(m: Module, debug: boolean, known: readonly string[], literal: boolean) => string} */
const shown = (m, debug, known, literal) => {
    const checked = assertOk(check(m))
    return toArray(entries(effectsOf(checked, moduleFacts(checked), debug, k => known.includes(k), () => literal))).map(([k, v]) => `${k} ${v}`).join()
}

/** The functions of `hinted` that only compute, but those that read a constant. */
const computing = /** @type {const} */ (['from0 const', 'from48 const', 'from63 const', 'hole const', 'in32 const', 'kindOf const'])

/** A value of `Host`, which a host gives. */
const h = sealed('Host', 'h')

export const proof = {
    // Not a store, a trap, a loop, a recursion, a guarded constant, nor what calls one, nor what answers nothing.
    hinted: () => assertEq(shown(modules.hinted, false, ['word', 'half', 'again', 'bits'], true), [
        ...computing, 'load pure', 'loads pure', 'outsideMask const', 'pages pure', 'readAgain const', 'readBits const', 'readHalf const',
        'readLeft pure', 'readMinus pure', 'readSum pure', 'readWord const', 'size const', 'to47 const',
    ].join()),
    // A debug build checks the address of a load, and a constant that C knows not is state.
    debug: () => assertEq(shown(modules.hinted, true, [], true), [
        ...computing, 'outsideMask const', 'pages pure', 'readAgain pure', 'readBits pure', 'readHalf pure',
        'readLeft pure', 'readMinus pure', 'readSum pure', 'readWord pure', 'size const', 'to47 const',
    ].join()),
    // A string literal that a maker gives is state.
    literals: () => {
        assertEq(shown(made, false, [], true), 'hi const')
        assertEq(shown(made, false, [], false), 'hi pure')
    },
    // A call of a code value may do anything.
    pointers: () => assertEq(shown(modules.pointers, false, [], true), 'eight pure,inc const,index pure,keep const,keepEnd const,seven const,ten pure,twice const'),
    // A function of the host may do anything, a sealed type's `kind` too; a constant of the host is a constant.
    hosted: () => {
        assertEq(shown(hosted, false, [], true), '')
        assertEq(shown({
            imports: [['Host', {
                abi: 'test:host',
                types: [['h', { variants: ['x', 'y'], kind: 'kind', carrier: 'i64' }]],
                functions: [['kind', signature([['v', h]], ['int', 0n, 1n])]],
                constants: [['origin', u(64)]],
            }]],
            functions: [
                ['origin', fn([], u(64), () => constant('Host', 'origin'))],
                ['kindOf', fn([['v', h]], u(8), v => match(v, [[['x'], null, lit(u(8), 1n)], [null, null, lit(u(8), 2n)]]))],
            ],
            exports: [],
        }, false, [], true), 'origin const')
    },
}
