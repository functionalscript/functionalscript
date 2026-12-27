/**
 * A scope of the checker as a producer extends it, and the type of a term
 * from the types of its parts: what the lowering asks in place of the type
 * of a whole term, which the checker would read again in full.
 *
 * @module
 *
 * @import { Param, Scope, ScopeLabel, Term, Type } from '../../types.ts'
 */

import { at, setReplace } from '../../../types/ordered_map/module.f.js'
import { bool, equal } from '../../module.f.js'
import { _scopeParts, prepare } from '../module.f.js'

const { viewEnv, unheld, label_, scopeEnv, value, term, learned, joinAll, isNever, localsViewOf, labelsViewOf, fitsIn, unlooped } = _scopeParts

/**
 * A scope with more locals after its own, and the checker's view of them
 * all, of which it reads only the new: a producer that asks for the type
 * of a term at each local that it adds extends its scope with each, so
 * that the checker does not read every local of the scope at each
 * question.
 *
 * @type {(scope: Scope, added: readonly Param[]) => Scope}
 */
export const withLocals = (scope, added) => {
    const { functions, imports, constants, prepared } = scope
    const own = prepare(functions, imports, constants, prepared)
    const view = localsViewOf(scope, own)
    const env = viewEnv(own)
    const locals = /** @type {const} */ ([...scope.locals, ...added])
    return {
        ...scope,
        locals,
        localsView: {
            of: locals,
            imports,
            types: added.reduce((m, [k, t]) => setReplace(k)(t)(m), view.types),
            why: view.why ?? added.map(([, t]) => unheld(env, t)).find(x => x !== null) ?? null,
        },
    }
}

/**
 * A scope with more labels inside its own, and the checker's view of them
 * all, of which it reads only the new, as {@link withLocals} adds locals.
 *
 * @type {(scope: Scope, added: readonly (readonly [name: string, label: ScopeLabel])[]) => Scope}
 */
export const withLabels = (scope, added) => {
    const view = labelsViewOf(scope)
    const labels = /** @type {const} */ ([...scope.labels ?? [], ...added])
    return { ...scope, labels, labelsView: { of: labels, result: scope.result, labels: added.reduce((m, [k, l]) => label_(k, l)(m), view.labels) } }
}

/**
 * The type of `let name = e in body` in a scope, of the type of `e` there
 * and the type of `body` where `name` is a local of that type, or `null`
 * where the two types do not tell it: where the checker refuses the `let`
 * whatever its body is. A producer that knows both asks this in place of
 * the type of the whole term, which reads all of it again.
 *
 * @type {(scope: Scope) => (name: string, e: Type, body: Type) => Type | null}
 */
export const letType = scope => {
    const [why, env] = scopeEnv(scope)
    return (name, e, body) => why !== null || at(name)(env.locals) !== null || isNever(e) ? null : body
}

/**
 * The type of `if_(c, a, b)` in a scope, of the condition and the types of
 * its arms there, or `null` where those do not tell it: where the checker
 * refuses the `if` whatever its arms are, or where an arm learns the range
 * of a local from the condition, so that its type there may be another.
 *
 * @type {(scope: Scope) => (c: Term, a: Type, b: Type) => Type | null}
 */
export const ifType = scope => {
    const [why, env] = scopeEnv(scope)
    return (c, a, b) => {
        if (why !== null) { return null }
        const [tag, operand] = value(term, env, c)
        if (tag === 'error') { return null }
        const [ct] = operand
        if (!equal(ct, bool)) { return null }
        if (learned(operand, ['true']).length > 0 || learned(operand, ['false']).length > 0) { return null }
        const type = joinAll(env, [a, b])
        return type === null || unheld(env, type) !== null ? null : type
    }
}

/**
 * Whether a value of the type `a` is one of the type `b` in a scope, as an
 * argument fits a parameter and what a `br` gives fits its label.
 *
 * @type {(scope: Scope) => (a: Type, b: Type) => boolean}
 */
export const fits = scope => {
    const env = scopeEnv(scope)[1]
    return (a, b) => fitsIn(env, a, b)
}

/**
 * The type of `loop(label, params, body)` in a scope, of each parameter's
 * name, its type and the type of its first value there, and the type of
 * the body where the parameters and the label are in scope: the body's, or
 * `null` where the checker refuses the loop whatever its body is.
 *
 * @type {(scope: Scope) => (label: string, params: readonly (readonly [string, Type, Type])[], body: Type) => Type | null}
 */
export const loopType = scope => {
    const [why, env] = scopeEnv(scope)
    return (label, params, body) => why !== null || unlooped(env, label, params) !== null ? null : body
}
