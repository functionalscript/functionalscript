/**
 * Proofs of `prepare`: the checker's view of a module's functions, imports
 * and constants, which a producer's scope may carry (`Scope['prepared']`)
 * so that typing a term does not make that view again. A view is reused
 * only for the very arrays that it was made of, and each of the three
 * replaced makes its part again, so a scope types a term the same with a
 * view, with a view of other arrays, and without one.
 *
 * @import { Scope, Signature, Term, Type } from '../types.ts'
 */

import { assert, assertEq, assertError } from '../../asserts/module.f.js'
import { l0 } from '../l0/module.f.js'
import { bool, call, constant, f64, get, signature, u } from '../module.f.js'
import { show } from '../print/module.f.js'
import { extend, prepare, typeOf } from './module.f.js'

/** @type {readonly (readonly [string, Signature])[]} */
const functions = [['g', signature([], f64)]]
/** @type {readonly (readonly [string, Signature])[]} */
const otherFunctions = [['g', signature([], bool)]]
/** @type {readonly (readonly [string, Signature])[]} */
const twice = [['g', signature([], f64)], ['g', signature([], f64)]]
/** @type {readonly (readonly [string, Type])[]} */
const constants = [['k', f64]]
/** @type {readonly (readonly [string, Type])[]} */
const otherConstants = [['k', bool]]

/** How a scope over these types a term, shown, or why it refuses. @type {(scope: Scope) => (t: Term) => string} */
const typed = scope => t => {
    const r = typeOf(scope)(t)
    return r[0] === 'ok' ? show(r[1]) : `error: ${r[1]}`
}

const view = prepare(functions, l0, constants)

export const proof = {
    /** The same three arrays: the view itself. */
    same: () => {
        assert(prepare(functions, l0, constants, view) === view, 'reused')
    },
    /** Other constants: the functions' and imports' views are kept, the constants' made again. */
    constants: () => {
        const p = prepare(functions, l0, otherConstants, view)
        assert(p !== view, 'a new view')
        assert(p.view.functions === view.view.functions && p.view.imports === view.view.imports, 'functions and imports kept')
        assertEq(typed({ name: 'f', locals: [], functions, imports: l0, prepared: view })(constant('self', 'k')).startsWith('error: '), true)
        assertEq(typed({ name: 'f', locals: [], functions, imports: l0, constants: otherConstants, prepared: view })(constant('self', 'k')), 'bool')
    },
    /** A view extended by constants types a term as the view of all of them does, and keeps the functions' and imports' views. */
    extended: () => {
        const more = extend(view, [['m', bool]])
        assert(more.view.functions === view.view.functions && more.view.imports === view.view.imports, 'functions and imports kept')
        for (const k of ['k', 'm', 'n']) {
            /** @type {Pick<Scope, 'name' | 'locals' | 'functions' | 'imports'>} */
            const scope = { name: 'f', locals: [], functions, imports: l0 }
            assertEq(typed({ ...scope, constants: more.of[2] ?? [], prepared: more })(constant('self', k)), typed({ ...scope, constants: [...constants, ...otherConstants.map(([, t]) => /** @type {const} */ (['m', t]))] })(constant('self', k)))
        }
    },
    /** A constant of a type that no module may write refuses each term of the scope, by the first such, after a local's type. */
    unfit: () => {
        /** @type {readonly (readonly [string, Type])[]} */
        const bad = [['k', f64], ['w', u(65)], ['x', u(66)]]
        const why = `f: ${show(u(65))} needs more than one word`
        /** @type {Pick<Scope, 'name' | 'functions' | 'imports'>} */
        const scope = { name: 'f', functions, imports: l0 }
        const p = extend(extend(view, bad.slice(1, 2)), bad.slice(2))
        assertEq(typed({ ...scope, locals: [], constants: p.of[2] ?? [], prepared: p })(constant('self', 'k')), `error: ${why}`)
        assertEq(typed({ ...scope, locals: [], constants: bad, prepared: view })(constant('self', 'k')), `error: ${why}`)
        assertEq(typed({ ...scope, locals: [], constants: bad })(constant('self', 'k')), `error: ${why}`)
        assertEq(typed({ ...scope, locals: [['l', u(67)]], constants: bad })(constant('self', 'k')), `error: f: ${show(u(67))} needs more than one word`)
    },
    /** Other functions or imports: everything made again, not the view's. */
    functions: () => {
        assert(prepare(otherFunctions, l0, constants, view).view.functions !== view.view.functions, 'functions made again')
        assert(prepare(functions, [...l0], constants, view).view.imports !== view.view.imports, 'imports made again')
        assertEq(typed({ name: 'f', locals: [], functions: otherFunctions, imports: l0, constants, prepared: view })(call('self', 'g', [])), 'bool')
    },
    /**
     * An interface changed, each typed by the imports that the scope gives,
     * not by the view's: `Any.same` with another signature, and dropped; and
     * `Any.kind` with another, which the interface's own rules refuse, so
     * the view's verdict on the imports is not kept either.
     */
    imports: () => {
        const any = l0.filter(([k]) => k === 'Any')[0][1]
        /** @type {(name: string, f: (s: Signature) => readonly Signature[]) => typeof l0} */
        const changed = (name, f) => l0.map(e => e[0] === 'Any' ? /** @type {const} */ (['Any', { ...any, functions: any.functions.flatMap(([k, s]) => k === name ? f(s).map(t => /** @type {const} */ ([k, t])) : [[k, s]]) }]) : e)
        const retyped = changed('same', () => [signature([], f64)])
        const dropped = changed('same', () => [])
        const badKind = changed('kind', () => [signature([], f64)])
        const same = call('Any', 'same', [])
        const viewed = (/** @type {typeof l0} */ imports) => typed({ name: 'f', locals: [], functions, imports, constants, prepared: view })
        const fresh = (/** @type {typeof l0} */ imports) => typed({ name: 'f', locals: [], functions, imports, constants })
        assert(fresh(l0)(same) !== 'f64', 'l0 types the call otherwise')
        assertEq(viewed(retyped)(same), 'f64')
        assert(viewed(dropped)(same).startsWith('error: '), 'a dropped function')
        assert(viewed(badKind)(same).startsWith('error: Any: kind'), 'the changed interface refused')
        for (const imports of [retyped, dropped, badKind]) {
            assertEq(viewed(imports)(same), fresh(imports)(same))
            assert(prepare(functions, imports, constants, view).view.imports !== view.view.imports, 'imports made again')
        }
    },
    /** A view of other arrays types a term as no view does, refusals included. */
    stale: () => {
        const t = call('self', 'g', [])
        for (const [fs, cs] of /** @type {const} */ ([[functions, constants], [otherFunctions, otherConstants], [twice, constants]])) {
            const without = typed({ name: 'f', locals: [], functions: fs, imports: l0, constants: cs })(t)
            assertEq(typed({ name: 'f', locals: [], functions: fs, imports: l0, constants: cs, prepared: view })(t), without)
            assertEq(typed({ name: 'f', locals: [], functions: fs, imports: l0, constants: cs, prepared: prepare(fs, l0, cs) })(t), without)
        }
        assertError(typeOf({ name: 'f', locals: [], functions: twice, imports: l0, constants, prepared: view })(t))
    },
    /** A view holds no local: two scopes that share it type their own locals. */
    locals: () => {
        assertEq(typed({ name: 'f', locals: [['x', f64]], functions, imports: l0, constants, prepared: view })(get('x')), 'f64')
        assertEq(typed({ name: 'f', locals: [['x', bool]], functions, imports: l0, constants, prepared: view })(get('x')), 'bool')
        assertEq(typed({ name: 'f', locals: [], functions, imports: l0, constants, prepared: view })(get('x')).startsWith('error: '), true)
    },
}
