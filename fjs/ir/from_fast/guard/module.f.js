/**
 * The guarded reads and calls of the [lowering](../module.f.js): `o?.k`,
 * `f?.(...)` and `o.name?.(...)`, with the steps after them, and the
 * guard of what an array pattern or a `for...of` reads.
 *
 * @module
 *
 * @import { BindingId, Block, Item, Key, Step, Value } from '../../../js/ast/types.ts'
 * @import { Term } from '../../types.ts'
 * @import { _LoweredTerm, _LowerValue, _Scope } from '../types.ts'
 */

import { isGuard } from '../../../edag/to_fast/source/for_of/module.f.js'
import { ok } from '../../../types/result/module.f.js'
import { typeOf } from '../../check/module.f.js'
import { withLocals } from '../../check/scope/module.f.js'
import { any, kinds } from '../../l0/module.f.js'
import { get, match, only } from '../../module.f.js'
import { show } from '../../print/module.f.js'
import { bind, choiceOf, joinHints, meaning } from '../flow/module.f.js'
import { asAny, isFloat } from '../numbers/module.f.js'
import { bindTerm, knowing, mapTyped, pure, refuse, standIn, standsFor, typeHint } from '../scope/module.f.js'
import { localOf } from '../view/module.f.js'

/**
 * A member read or a call that goes on by `step`, as the read or call of
 * what it goes on from: `a.b.c` is `(a.b).c` and `o.f(x)` is `(o.f)(x)`,
 * since FunctionalScript has no `this`, and a guarded call `f?.(x)` the
 * guarded call of what it goes on from, with the steps after it. The call
 * of a chain in parentheses, `(o?.k)(x)`, is the call of what the chain
 * gives where nothing short-circuits it.
 *
 * @type {(v: Value, step: Step<Value>) => Value}
 */
export const unstep = (v, step) => {
    // A guarded call takes the steps after it, which it short-circuits.
    if (step[0] === '|?.()') { return step.length === 2 ? ['?.()', v, step[1]] : ['?.()', v, step[1], step[2]] }
    /** @type {Value} */
    const head = step[0] === '|.' ? ['.', v, step[1]] : ['()', v, step[1]]
    return step.length === 2 ? head : unstep(head, step[2])
}

/**
 * What a chain gives where it is short-circuited: `undefined`, or, where
 * the steps end with the call of the chain in parentheses, `(o?.k)(x)`,
 * which a short circuit does not skip, the call of `undefined`, which does
 * its arguments and then throws, as JavaScript does.
 *
 * @type {(step: Step<Value> | null) => Value}
 */
const skipped = step => step === null ? undefined
    : step[0] === '|!()' ? ['()', undefined, step[1]]
    : skipped(step.length === 2 ? null : step[2])

/**
 * `o?.k` or `f?.(...)`, and the steps after it, in a program that links
 * L1: `undefined` where `o` is `undefined` or `null`, which short-circuits
 * the whole chain, arguments included, but not a call of the chain in
 * parentheses (`skipped`), and else what `first` makes of a
 * binding that stands for `o` at its other kinds, named `o.value`, and the
 * steps after it. `o` is read once, where it stands.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, receiver: Value, first: (id: BindingId) => Value, step: Step<Value> | null, what: string) => _LoweredTerm}
 */
export const guarded = (lowerValue, scope, receiver, first, step, what) => {
    const r = lowerValue(scope, receiver)
    if (r[0] === 'error') { return r }
    return pure(knowing(scope, r), r[1], (s, x) => {
        const no = refuse(s)
        const t = typeOf(s.ir)(x)
        if (t[0] === 'error') { return t }
        // A float or a boolean is boxed, as JavaScript reads its members.
        const y = asAny(t[1], x)
        if (y === null) { return no(`${what} of ${show(t[1])} is not in this slice`) }
        const ty = t[1]
        const held = ty[0] === 'sealed' ? ty[3] ?? kinds : [isFloat(ty) ? 'number' : 'boolean']
        /** @type {readonly string[]} */
        const nullish = held.filter(k => k === 'undefined' || k === 'null')
        const others = held.filter(k => !nullish.includes(k))
        const none = () => lowerValue(s, skipped(step))
        if (others.length === 0) { return none() }
        // A binding of no FAST binding stands for the receiver where it is no `undefined` or `null`.
        const id = standIn(s)
        const head = first(id)
        const read = step === null ? head : unstep(head, step)
        const base = localOf(x, '?.')
        const binder = `${base}.value`
        if (nullish.length === 0) { return lowerValue(standsFor(s, id, ['term', y]), read) }
        /** @type {_Scope} */
        const narrowed = /** @type {const} */ ({ ...s, ir: withLocals(s.ir, [[binder, only(any, ...others)]]) })
        const inner = standsFor(narrowed, id, ['local', binder])
        const body = lowerValue(inner, read)
        if (body[0] === 'error') { return body }
        const u = none()
        return mapTyped(/** @type {(u: Term) => Term} */ (y => match(x, [[nullish, null, y], [others, binder, body[1]]])), joinHints(s, [typeHint(u), typeHint(body)]))(u)
    }, typeHint(r))
}

/**
 * `o.name?.(...)` of a method in the lowering's `methods`, in a program that links
 * L1 and its body of `name`: the method of a receiver whose kind has it
 * (an array's or a string's `at`, a string's `charCodeAt`, an array's
 * `every` and `filter`), which L1's body calls as its `methodCall`
 * does, and of any other receiver the guarded
 * call of its member `name`, which is `undefined` where the member is
 * `undefined` or `null`. `o` is read once, where it stands.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, receiver: Value, name: string, items: readonly Item<Value>[], step: Step<Value> | null) => _LoweredTerm}
 */
export const guardedMethod = (lowerValue, scope, receiver, name, items, step) => {
    const r = lowerValue(scope, receiver)
    if (r[0] === 'error') { return r }
    return pure(knowing(scope, r), r[1], (s, x) => {
        // A binding of no FAST binding stands for the receiver.
        const id = standIn(s)
        const inner = standsFor(s, id, ['term', x])
        /** @type {Value} */
        const ref = ['ref', id]
        /** @type {Value} */
        const called = ['()', ['.', ref, name], items]
        const read = step === null ? called : unstep(called, step)
        /** @type {Value} */
        const isArray = ['instanceof', ref, 'Array']
        /** @type {Value} */
        const isString = ['===', ['typeof', ref], 'string']
        // Only `at` is both an array's and a string's; `charCodeAt` is a string's alone, `every` and `filter` an array's.
        /** @type {Value} */
        const owns = name === 'at' ? ['||', isArray, isString] : name === 'charCodeAt' ? isString : isArray
        return choiceOf(lowerValue, inner, owns, u => lowerValue(u, read),
            u => guarded(lowerValue, u, ['.', ref, name], m => ['()', ['ref', m], items], step, '?.()'))
    }, typeHint(r))
}

/**
 * What an array pattern or a `for...of` reads: `x` where it is an array,
 * and `[...x]` where it is not. The guard's test, its new array, and the
 * local that `x` is; `null` where the value is no such guard, or `x` is
 * not a local that may be either.
 *
 * @type {(scope: _Scope, v: Value) => readonly [Value, Block, string] | null}
 */
const sourceOf = (scope, v) => {
    if (!(v instanceof Array) || v[0] !== 'if' || !isGuard(v)) { return null }
    const [, test, , copied] = v
    const x = /** @type {readonly ['instanceof', Value, 'Array']} */ (test)[1]
    const m = x instanceof Array && x[0] === 'ref' ? meaning(scope, x[1]) : null
    if (m === null || m[0] !== 'local') { return null }
    const t = typeOf(scope.ir)(get(m[1]))
    const held = t[0] === 'ok' && t[1][0] === 'sealed' ? t[1][3] ?? kinds : []
    return held.includes('array') && held.length !== 1 ? [test, copied, m[1]] : null
}

/**
 * A binding of a {@link sourceOf} value, then what follows it, or `null`
 * for any other value.
 *
 * The new array, if there is one, gets a local of its own, `undefined`
 * where `x` is an array, and the binding borrows one of the two. One local
 * for both would own its value, as the new array has to be dropped, and so
 * copy each array that is only read.
 *
 * @type {(value: _LowerValue, scope: _Scope, b: BindingId, v: Value, rest: (scope: _Scope) => _LoweredTerm) => _LoweredTerm | null}
 */
export const guardedSource = (value, scope, b, v, rest) => {
    const source = sourceOf(scope, v)
    if (source === null) { return null }
    const [test, copied, x] = source
    const made = value(scope, ['if', test, { statements: [], exit: ['yield', [undefined]] }, copied])
    return made[0] === 'error' ? made : bindTerm(knowing(scope, made), made[1], (s, name) => {
        /** A local as a borrow, which the name of an arm is. @type {(local: string) => () => _LoweredTerm} */
        const borrowed = local => () => ok(match(get(local), [[null, `${name}.of`, get(`${name}.of`)]]))
        return bind(s, b, choiceOf(value, s, test, borrowed(x), borrowed(name)), rest)
    }, typeHint(made))
}

/** The one read `v.key` of a {@link sourceOf} value, which FAST does not bind, as the read of a binding of it; `null` of any other value. @type {(scope: _Scope, v: Value, key: Key<Value>) => Value | null} */
export const sourceRead = (scope, v, key) => {
    if (sourceOf(scope, v) === null) { return null }
    const b = standIn(scope)
    return ['block', { statements: [['define', b, v, 'required']], exit: ['yield', [['.', ['ref', b], key]]] }]
}
