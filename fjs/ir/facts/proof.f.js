/**
 * @import { Type, Typed } from '../types.ts'
 */

import { assert, assertEq, assertOk } from '../../asserts/module.f.js'
import { check } from '../check/module.f.js'
import {
    add, bool, call, call_ref, code, codeOf, constant, equal, f64, fn, get, let_, lit, sealed, u,
} from '../module.f.js'
import { allFacts, factsOf, moduleFacts, namesOf } from './module.f.js'

const x = get('x')

/** @type {(t: Typed[1], type?: Type) => Typed} */
const typed = (t, type = f64) => [type, t]

const tx = typed(['get', 'x'])

const host = sealed('Host', 'h')

/** A `match` of `h` of `type` whose arms take the variants `vs`. @type {(vs: readonly (readonly string[])[], type?: Type) => Typed} */
const matchOf = (vs, type = host) => typed(['match', typed(['get', 'h'], type), vs.map(v => [v, null, tx, v])])

export const proof = {
    // What a term names, before it has a type, in the order of its terms and as often as it does.
    names: () => {
        const t = let_('a', call('self', 'f', [constant('self', 'c'), call('Host', 'g', [x])]), () => call_ref(codeOf('f'), [constant('Host', 'd')]))
        assert(equal(namesOf(t), [['call', 'self', 'f'], ['constant', 'self', 'c'], ['call', 'Host', 'g'], ['code', 'f'], ['constant', 'Host', 'd']]))
        assertEq(namesOf(add(x, x)).length, 0)
    },
    // A typed term's calls: by name, by a known code, which the term takes too, and of a code value that may be any.
    calls: () => {
        /** @type {Type} */
        const f = code([['borrow', f64]], f64)
        assert(equal(factsOf(typed(['call', 'self', 'f', [tx]])), [['call', 'self', 'f']]))
        assert(equal(factsOf(typed(['call_ref', typed(['code', 'f'], f), [typed(['constant', 'self', 'c'])]])), [['run', 'f'], ['code', 'f'], ['constant', 'self', 'c']]))
        assert(equal(factsOf(typed(['call_ref', typed(['get', 'p'], f), [tx]])), [['unknown']]))
    },
    // A `match` of a sealed type asks its kind where an arm before the last takes a variant; one of a sum, or of one arm, asks nothing.
    kinds: () => {
        assert(equal(factsOf(matchOf([['a'], ['b']])), [['kind', 'Host', 'h', true]]))
        assert(equal(factsOf(matchOf([[], ['a', 'b']])), [['kind', 'Host', 'h', false]]))
        assertEq(factsOf(matchOf([['a', 'b']])).length, 0)
        assertEq(factsOf(matchOf([['true'], ['false']], bool)).length, 0)
    },
    // A trap that no mark excuses is a failure, a loop is one, and so are the codes kept and made and the literals of strings.
    rest: () => {
        assert(equal(factsOf(typed(['trap', 'no'])), [['trap', true]]))
        assert(equal(factsOf(typed(['trap', 'no', 'assumed'])), [['trap', false]]))
        assert(equal(factsOf(typed(['loop', 'l', [['i', f64, tx]], tx])), [['loop']]))
        /** @type {Type} */
        const f = code([], f64)
        assert(equal(factsOf(typed(['op', 'code_bits', [typed(['get', 'f'], f)]], u(31))), [['keeps', f]]))
        assert(equal(factsOf(typed(['op', 'code_at', [typed(['get', 'k'], u(31))]], f)), [['makes', f]]))
        assertEq(factsOf(typed(['op', 'add', [tx, tx]])).length, 0)
        assert(equal(factsOf(typed(['lit', host, 'hi'], host)), [['text', host, 'hi']]))
        assertEq(factsOf(typed(['lit', f64, 1])).length, 0)
    },
    // A module's facts stand in its order, and all of them are the functions' and then the constants'.
    module: () => {
        const facts = moduleFacts(assertOk(check({
            imports: [],
            constants: [['c', { type: f64, value: lit(f64, 1) }], ['d', { type: f64, value: constant('self', 'c') }]],
            functions: [['f', fn([], f64, constant('self', 'd'))], ['g', fn([], f64, call('self', 'f', []))]],
            exports: ['g'],
        })))
        assertEq(facts.functions.map(([k]) => k).join(), 'f,g')
        assertEq(facts.constants.map(([k, f]) => `${k} ${f.length}`).join(), 'c 0,d 1')
        assert(equal(allFacts(facts), [['constant', 'self', 'd'], ['call', 'self', 'f'], ['constant', 'self', 'c']]))
    },
}
