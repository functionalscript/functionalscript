/**
 * `buildArray` and `buildObject` of the L0 view, which
 * [the lowering](../module.f.js) writes as a builder of the heap and a loop
 * ([L0 design §22](../../../../doc/sasha-gil/wasm/l0-design.md#22-building-in-one-pass)).
 * A value of FAST is lowered by the `lowerValue` that each takes.
 *
 * @module
 *
 * @import { Function as FastFunction, Value } from '../../../js/ast/types.ts'
 * @import { _LoweredTerm, _LowerValue, _Scope } from '../types.ts'
 */

import { ok, okList } from '../../../types/result/module.f.js'
import { typeOf } from '../../check/module.f.js'
import { withLocals } from '../../check/scope/module.f.js'
import { string } from '../../l0/module.f.js'
import { add, equal, exact, f64, f64c, float, get, if_, let_, lit, loop, lt, next, u } from '../../module.f.js'
import { asAny, isFloat } from '../numbers/module.f.js'
import { arrayBuilderOf, objectBuilderOf } from '../spread/module.f.js'
import { refuse, settled } from '../scope/module.f.js'
import { show } from '../../print/module.f.js'
import { local, loose } from '../flow/module.f.js'
import { inlineTerms } from '../inlining/module.f.js'

/** Whether a value is a function literal. @type {(v: Value) => v is readonly ['function', FastFunction]} */
const isFunction = v => v instanceof Array && v[0] === 'function'

/**
 * `buildObject(n, s, next, keyAt, valueAt)` of the L0 view
 * ([L0 design §22](../../../../doc/sasha-gil/wasm/l0-design.md#22-building-in-one-pass)):
 * as `buildArray` is, of `begin_object`, `push_property` and `seal`. Each
 * round pushes `keyAt` and `valueAt` of the state; a key is a string, a
 * value a value of `any`. The callbacks are arrow literals of at most one
 * parameter, inlined, and they do not throw.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, vs: readonly Value[]) => _LoweredTerm}
 */
export const buildObjectOf = (lowerValue, scope, vs) => {
    const no = refuse(scope)
    const callbacks = vs.slice(2).flatMap(v => isFunction(v) && v[1].rest === null && v[1].parameters.length <= 1 ? [v[1]] : [])
    if (callbacks.length !== 3) { return no('a callback of buildObject that is not an arrow literal of at most one parameter is not in this slice') }
    const [step, keyAt, valueAt] = callbacks
    return settled(lowerValue, scope, vs.slice(0, 2), (s, [size, first]) => {
        const types = okList([size, first].map(x => typeOf(s.ir)(x)))
        if (types[0] === 'error') { return types }
        const [countType, firstType] = types[1]
        if (!isFloat(countType)) { return no(`buildObject of ${show(countType)} items is not in this slice`) }
        const state = loose(firstType)
        if (state === null) { return no(`a state of buildObject of ${show(firstType)} is not in this slice`) }
        const label = `B${s.depth}`
        const [b, st, i, key, item, pushed, later, stepped] = ['b', 's', 'i', 'key', 'item', 'pushed', 'i.next', 's.next'].map(k => `${label}.${k}`)
        const how = objectBuilderOf(s.ir.imports)
        /** @type {_Scope} */
        const inner = {
            ...s,
            ir: withLocals(s.ir, [[b, how.type], [st, state], [i, f64]]),
            depth: s.depth + 1,
            building: [label, ...s.building],
        }
        const kTerm = inlineTerms(lowerValue, inner, keyAt, [get(st)].slice(0, keyAt.parameters.length), local(inner))
        if (kTerm[0] === 'error') { return kTerm }
        const kType = typeOf(inner.ir)(kTerm[1])
        if (kType[0] === 'error') { return kType }
        if (!equal(kType[1], string)) { return no(`a key of buildObject is a string, and this one is ${show(kType[1])}`) }
        const vTerm = inlineTerms(lowerValue, inner, valueAt, [get(st)].slice(0, valueAt.parameters.length), local(inner))
        if (vTerm[0] === 'error') { return vTerm }
        const vType = typeOf(inner.ir)(vTerm[1])
        if (vType[0] === 'error') { return vType }
        const boxed = asAny(vType[1], vTerm[1])
        if (boxed === null) { return no(`a value of buildObject is a value of any, and this one is ${show(vType[1])}`) }
        const y = inlineTerms(lowerValue, inner, step, [get(st)].slice(0, step.parameters.length), local(inner))
        return y[0] === 'error' ? y : ok(exact(u(31), size, `${label}.n`, n => loop(
            label,
            [[b, how.type, how.begin(n)], [st, state, first], [i, f64, lit(f64c, 0)]],
            if_(
                lt(get(i), float(n)),
                let_(key, kTerm[1], let_(item, boxed, let_(pushed, how.put(get(b), get(key), get(item)), let_(later, add(get(i), lit(f64c, 1)),
                    let_(stepped, if_(lt(get(later), float(n)), y[1], get(st)), next(label, [[b, get(pushed)], [st, get(stepped)], [i, get(later)]])))))),
                how.seal(get(b), `${label}.object`),
            ),
        )))
    })
}

/**
 * `buildArray(n, s, next, at)` of the L0 view
 * ([L0 design §22](../../../../doc/sasha-gil/wasm/l0-design.md#22-building-in-one-pass)):
 * `n` and `s` read where they stand, as arguments are, then `begin_array`
 * of `n`, which must hold an index exactly, and a loop, labelled by its
 * depth, `B0`, of the builder, the state and the count of items pushed.
 * Each round pushes `at` of the state and then, before the last item,
 * steps the state by `next`, the view's order; the round after the last
 * seals the builder. The callbacks are arrow literals of at most one
 * parameter, inlined where they stand, with no closure made. Their items are values
 * of `any`, and they do not throw: a throw would leave the builder, which
 * is linear, behind. A call inside them that fails abandons it, as a
 * trap does.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, vs: readonly Value[]) => _LoweredTerm}
 */
export const buildArrayOf = (lowerValue, scope, vs) => {
    const no = refuse(scope)
    const callbacks = vs.slice(2).flatMap(v => isFunction(v) && v[1].rest === null && v[1].parameters.length <= 1 ? [v[1]] : [])
    if (callbacks.length !== 2) { return no('a callback of buildArray that is not an arrow literal of at most one parameter is not in this slice') }
    const [step, at] = callbacks
    return settled(lowerValue, scope, vs.slice(0, 2), (s, [size, first]) => {
        const types = okList([size, first].map(x => typeOf(s.ir)(x)))
        if (types[0] === 'error') { return types }
        const [countType, firstType] = types[1]
        if (!isFloat(countType)) { return no(`buildArray of ${show(countType)} items is not in this slice`) }
        const state = loose(firstType)
        if (state === null) { return no(`a state of buildArray of ${show(firstType)} is not in this slice`) }
        const label = `B${s.depth}`
        const [b, st, i, item, pushed, later, stepped] = ['b', 's', 'i', 'item', 'pushed', 'i.next', 's.next'].map(k => `${label}.${k}`)
        const how = arrayBuilderOf(s.ir.imports)
        /** @type {_Scope} */
        const inner = {
            ...s,
            ir: withLocals(s.ir, [[b, how.type], [st, state], [i, f64]]),
            depth: s.depth + 1,
            building: [label, ...s.building],
        }
        const x = inlineTerms(lowerValue, inner, at, [get(st)].slice(0, at.parameters.length), local(inner))
        if (x[0] === 'error') { return x }
        const t = typeOf(inner.ir)(x[1])
        if (t[0] === 'error') { return t }
        const boxed = asAny(t[1], x[1])
        if (boxed === null) { return no(`an item of buildArray is a value of any, and this one is ${show(t[1])}`) }
        const y = inlineTerms(lowerValue, inner, step, [get(st)].slice(0, step.parameters.length), local(inner))
        return y[0] === 'error' ? y : ok(exact(u(31), size, `${label}.n`, k => loop(
            label,
            [[b, how.type, how.begin(k)], [st, state, first], [i, f64, lit(f64c, 0)]],
            if_(
                lt(get(i), float(k)),
                let_(item, boxed, let_(pushed, how.put(get(b), get(item)), let_(later, add(get(i), lit(f64c, 1)),
                    let_(stepped, if_(lt(get(later), float(k)), y[1], get(st)), next(label, [[b, get(pushed)], [st, get(stepped)], [i, get(later)]]))))),
                how.seal(get(b), `${label}.array`),
            ),
        )))
    })
}
