/**
 * The guarded reads and calls of the [lowering](../module.f.js): `o?.k`,
 * `f?.(...)` and `o.name?.(...)`, with the steps after them.
 *
 * @module
 *
 * @import { BindingId, Item, Step, Value } from '../../../js/ast/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Term } from '../../types.ts'
 * @import { _LowerValue, _Scope } from '../types.ts'
 */

import { mapOk } from '../../../types/result/module.f.js'
import { typeOf } from '../../check/module.f.js'
import { withLocals } from '../../check/scope/module.f.js'
import { any, kinds } from '../../l0/module.f.js'
import { match, only } from '../../module.f.js'
import { show } from '../../print/module.f.js'
import { choiceOf } from '../flow/module.f.js'
import { asAny, isFloat } from '../numbers/module.f.js'
import { pure, refuse, standIn, standsFor } from '../scope/module.f.js'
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
 * @type {(lowerValue: _LowerValue, scope: _Scope, receiver: Value, first: (id: BindingId) => Value, step: Step<Value> | null, what: string) => Result<Term, string>}
 */
export const guarded = (lowerValue, scope, receiver, first, step, what) => {
    const r = lowerValue(scope, receiver)
    if (r[0] === 'error') { return r }
    return pure(scope, r[1], (s, x) => {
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
        return mapOk(/** @type {(u: Term) => Term} */ (u => match(x, [[nullish, null, u], [others, binder, body[1]]])))(none())
    })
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
 * @type {(lowerValue: _LowerValue, scope: _Scope, receiver: Value, name: string, items: readonly Item<Value>[], step: Step<Value> | null) => Result<Term, string>}
 */
export const guardedMethod = (lowerValue, scope, receiver, name, items, step) => {
    const r = lowerValue(scope, receiver)
    if (r[0] === 'error') { return r }
    return pure(scope, r[1], (s, x) => {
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
        return choiceOf(lowerValue, inner, owns, () => lowerValue(inner, read),
            () => guarded(lowerValue, inner, ['.', ref, name], m => ['()', ['ref', m], items], step, '?.()'))
    })
}
