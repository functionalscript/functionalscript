/**
 * @import { FactsOf } from '../../facts/types.ts'
 * @import { Interface, Typed } from '../../types.ts'
 */

import { assert, assertEq } from '../../../asserts/module.f.js'
import { values } from '../../../types/string_set/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { factsOf } from '../../facts/module.f.js'
import { code, f64, mayFail, sealed, signature, u } from '../../module.f.js'
import { moduleView } from '../../view/module.f.js'
import { failing, givesCode, misplaced, uncoded } from './module.f.js'

const any = sealed('Host', 'any')

/** @type {Interface} */
const host = {
    abi: 'host',
    types: [['any', { variants: ['a', 'b'], kind: 'tag', carrier: 'i64' }], ['odd', { variants: ['a', 'b'], kind: 'risky', carrier: 'i64' }]],
    functions: [
        ['tag', signature([['v', any]], u(1))],
        ['risky', mayFail(signature([['v', any]], u(1)))],
        ['dup', { ...signature([['b', u(64)]], u(64)), counts: 'dup' }],
    ],
}

const view = moduleView({ imports: [['Host', host]], defines: { name: 'Own', types: [['cell', { variants: ['a', 'b'], kind: 'kind', carrier: 'i32' }]] }, functions: [['kind', signature([], u(1))]] })

/** The functions of `functions` that may fail, in the order of their names. @type {(functions: FactsOf) => string} */
const failed = functions => toArray(values(failing(view, 'Own', functions))).join()

const b = /** @type {Typed} */ ([u(64), ['get', 'b']])

/** @type {(x: Typed) => Typed} */
const dup = x => [u(64), ['call', 'Host', 'dup', [x]]]

const f = code([['borrow', f64]], f64)

/** @type {Typed} */
const index = [u(31), ['op', 'code_bits', [[f, ['code', 'g']]]]]

/** @type {Typed} */
const made = [f, ['op', 'code_at', [[u(31), ['get', 'k']]]]]

/** Why a module of the terms `xs` may not make its codes, with the interfaces `imports`. @type {(imports: readonly (readonly [string, Interface])[], xs: readonly Typed[]) => string | null} */
const why = (imports, xs) => uncoded(imports, xs.map(x => [x, factsOf(x)]))

export const proof = {
    // A function fails by a trap with no mark, by a call of an unknown code or of what an interface says may fail, and by a kind that may.
    itself: () => {
        assertEq(failed([
            ['assumes', [['trap', false], ['loop'], ['code', 'traps'], ['constant', 'self', 'c']]],
            ['asks', [['kind', 'Host', 'any', true]]],
            ['calls', [['call', 'Host', 'tag']]],
            ['picks', [['kind', 'Host', 'odd', false]]],
            ['risks', [['call', 'Host', 'risky']]],
            ['tests', [['kind', 'Host', 'odd', true]]],
            ['traps', [['trap', true]]],
            ['unknown', [['unknown']]],
        ]), 'risks,tests,traps,unknown')
    },
    // A function that runs one that may fail may fail: by its name, by its known code or as the kind of a type of the module. A cycle alone cannot.
    through: () => {
        assertEq(failed([
            ['a', [['call', 'self', 'b'], ['call', 'self', 'b']]],
            ['b', [['run', 'kind']]],
            ['c', [['kind', 'Own', 'cell', true]]],
            ['d', [['call', 'self', 'e']]],
            ['e', [['call', 'self', 'd']]],
            ['kind', [['trap', true]]],
        ]), 'a,b,c,kind')
    },
    // What counts on bits stands only as the last term.
    misplaced: () => {
        const at = misplaced(view)
        assertEq(at(dup(b), true), null)
        assertEq(at(dup(dup(b)), true), 'Host.dup')
        assertEq(at([u(64), ['let', 'x', b, dup(b)]], true), null)
        assertEq(at([u(64), ['let', 'x', dup(b), b]], true), 'Host.dup')
        assertEq(at([u(64), ['match', b, [[['a'], null, b, ['a']], [['b'], null, dup(b), ['b']]]]], true), null)
        assertEq(at([u(64), ['call', 'self', 'g', [b]]], false), null)
        assertEq(at([f64, ['call', 'Host', 'tag', [b]]], false), null)
    },
    // An import gives a code by a function's result or by a constant.
    givesCode: () => {
        assert(!givesCode([['Host', host]]))
        assert(givesCode([['Host', { ...host, functions: [['get', signature([], f)]] }]]))
        assert(givesCode([['Host', { ...host, constants: [['c', f]] }]]))
        assert(!givesCode([['Host', { ...host, constants: [['c', f64]] }]]))
    },
    // A code is made again only of a type that the module keeps, and only to call it or to give it to an import.
    uncoded: () => {
        /** @type {Typed} */
        const called = [f64, ['call_ref', made, [[f64, ['get', 'x']]]]]
        /** @type {Typed} */
        const given = [f64, ['call', 'Host', 'save', [made]]]
        assertEq(why([], [index]), null)
        assertEq(why([], [index, called]), null)
        assertEq(why([['Host', host]], [index, given]), null)
        assertEq(why([], [called]), 'code_at of code([f64], f64): the module keeps no code value of that type as its index with code_bits, and code_at makes only such a type')
        /** @type {string} */
        const placed = 'code_at: a code that code_at makes is only called with call_ref or given to an import while no import answers a code, so that no code_bits keeps its type'
        assertEq(why([], [index, made]), placed)
        assertEq(why([], [index, [f64, ['call_ref', [f, ['get', 'g']], [made]]]]), placed)
        assertEq(why([], [index, [f64, ['let', 'c', made, called]]]), placed)
        assertEq(why([['Host', { ...host, functions: [['get', signature([], f)]] }]], [index, given]), placed)
    },
}
