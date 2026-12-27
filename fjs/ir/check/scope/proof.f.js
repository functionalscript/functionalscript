/**
 * @import { Scope } from '../../types.ts'
 */

import { assert, assertEq, assertError, assertNotNullish, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { l0 } from '../../l0/module.f.js'
import { bool, br, f64, f64c, get, if_, let_, lit, loop, lt, n, never, next, product, return_, true_, u } from '../../module.f.js'
import { show } from '../../print/module.f.js'
import { typeOf } from '../module.f.js'
import { fits, ifType, letType, loopType, withLabels, withLocals } from './module.f.js'

const one_ = lit(f64c, 1)

export const proof = {
    // A scope that a producer adds locals to keeps the checker's view of them, which reads as the locals do.
    withLocals: () => {
        /** @type {Scope} */
        const base = /** @type {const} */ ({ name: 'f', locals: [['a', u(8)]], result: f64, functions: [], imports: l0 })
        const scope = withLocals(withLocals(base, [['x', f64]]), [['c', bool], ['a', bool]])
        assertStructurallySame(scope.locals, [['a', u(8)], ['x', f64], ['c', bool], ['a', bool]])
        assertEq(show(assertOk(typeOf(scope)(get('x')))), 'f64')
        // a later local of a name is the one that the name reads, as in a scope of the same locals without a view
        assertEq(show(assertOk(typeOf(scope)(get('a')))), 'bool')
        assertEq(show(assertOk(typeOf({ ...scope, localsView: undefined })(get('a')))), 'bool')
        // a view of other locals, or over other imports, is not read
        assertEq(show(assertOk(typeOf({ ...scope, locals: [['x', bool]] })(get('x')))), 'bool')
        assertEq(show(assertOk(typeOf({ ...scope, imports: [] })(get('x')))), 'f64')
        // a local of a type that none may hold refuses every term of the scope, added or there before
        const empty = product([['p', never]])
        const whyEmpty = assertError(typeOf({ ...base, locals: [['e', empty]] })(one_))
        assertEq(assertError(typeOf(withLocals(base, [['e', empty]]))(one_)), whyEmpty)
        assertEq(assertError(typeOf(withLocals(withLocals(base, [['e', empty]]), [['x', f64]]))(one_)), whyEmpty)
        assertEq(assertError(typeOf(withLocals({ ...base, locals: [['e', empty]] }, [['x', f64]]))(one_)), whyEmpty)
    },
    // A scope that a producer adds labels to keeps the checker's view of them, which reads as the labels do.
    withLabels: () => {
        /** @type {Scope} */
        const base = /** @type {const} */ ({ name: 'f', locals: [], result: f64, functions: [], imports: l0 })
        const scope = withLabels(withLabels(base, [['a', ['block', bool]]]), [['b', ['open']]])
        assertStructurallySame(scope.labels, [['a', ['block', bool]], ['b', ['open']]])
        for (const s of [scope, { ...scope, labelsView: undefined }]) {
            assertEq(show(assertOk(typeOf(s)(br('a', true_)))), 'never')
            assertEq(show(assertOk(typeOf(s)(br('b', one_)))), 'never')
            assertEq(show(assertOk(typeOf(s)(return_(one_)))), 'never')
            assertEq(assertError(typeOf(s)(br('a', one_))), 'f: a takes bool, not f64c')
        }
        // a view of other labels, or of another result, is not read
        assertEq(assertError(typeOf({ ...scope, labels: [] })(br('a', true_))), 'f: no label a')
        assertEq(assertError(typeOf({ ...scope, result: bool })(return_(one_))), 'f: return takes bool, not f64c')
        const { result: _, ...resultless } = scope
        assertEq(assertError(typeOf(resultless)(return_(one_))), 'f: no label return')
        assertEq(show(assertOk(typeOf(withLabels(resultless, [['c', ['open']]]))(br('c', one_)))), 'never')
    },
    // The type of a `let` and of an `if` from the types of their parts is the type of the whole term, or not told.
    partTypes: () => {
        /** @type {Scope} */
        const scope = /** @type {const} */ ({ name: 'f', locals: [['a', u(8)], ['x', f64], ['c', bool]], result: f64, functions: [], imports: l0 })
        /** @type {Scope} */
        const unfit = { ...scope, locals: [['e', product([['p', never]])], ['c', bool]] }
        assertEq(letType(scope)('y', bool, f64), f64)
        assertEq(show(assertOk(typeOf(scope)(let_('y', get('c'), get('x'))))), 'f64')
        assertEq(letType(scope)('x', bool, f64), null)
        assertEq(letType(scope)('y', never, f64), null)
        assertEq(letType(unfit)('y', bool, f64), null)
        assertEq(show(assertNotNullish(ifType(scope)(get('c'), f64c, f64))), 'f64')
        assertEq(show(assertOk(typeOf(scope)(if_(get('c'), one_, get('x'))))), 'f64')
        assertEq(ifType(scope)(get('x'), f64, f64), null)
        assertEq(ifType(scope)(get('nope'), f64, f64), null)
        assertEq(ifType(scope)(get('c'), f64, bool), null)
        assertEq(ifType(unfit)(get('c'), f64, f64), null)
        // an arm that learns a local's range from the condition may be of another type than it is before the `if`
        assertEq(ifType(scope)(lt(get('a'), n(3n)), f64, f64), null)
        assertEq(ifType(scope)(lt(n(3n), get('a')), f64, f64), null)
        assertEq(show(assertOk(typeOf(scope)(if_(lt(get('a'), n(3n)), get('a'), n(0n))))), 'int(0, 2)')
    },
    // A loop is of its body's type where the checker's rule for its label, its parameters and their first values holds.
    loopType: () => {
        /** @type {Scope} */
        const scope = { name: 'f', locals: [['a', u(8)]], result: f64, functions: [], imports: l0 }
        assert(fits(scope)(u(8), u(16)))
        assert(!fits(scope)(u(16), u(8)))
        assertEq(loopType(scope)('L', [['i', f64, f64]], never), never)
        assertEq(show(assertOk(typeOf(scope)(loop('L', [['i', f64, one_]], next('L', [['i', get('i')]]))))), 'never')
        // a first value that the parameter does not hold, a parameter that is bound, of `never`, or named twice, a label in scope
        assertEq(loopType(scope)('L', [['i', u(8), u(16)]], never), null)
        assertEq(loopType(scope)('L', [['a', f64, f64]], never), null)
        assertEq(loopType(scope)('L', [['i', never, never]], never), null)
        assertEq(loopType(scope)('L', [['i', f64, f64], ['i', f64, f64]], never), null)
        assertEq(loopType(scope)('L', [['i', product([['p', never]]), f64]], never), null)
        assertEq(loopType(withLabels(scope, [['L', ['open']]]))('L', [['i', f64, f64]], never), null)
        // a scope that refuses every term
        assertEq(loopType({ ...scope, locals: [['e', product([['p', never]])]] })('L', [['i', f64, f64]], never), null)
    },
}
