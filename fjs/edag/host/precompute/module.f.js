/**
 * [`../../precompute`](../../precompute/module.f.js) over host values:
 * what a function computes the same way in every call, evaluated once
 * ([the issue](../../todo/host-values.md)). The reduction of a body is the
 * present module's, which asks nothing of what a value is; what is written
 * here is the walk of a value, since a host value is not a tagged tuple.
 *
 * A function that changed is a new host function. A member of a group
 * whose captures changed is answered by a function of the new group, and
 * read twice it may be two host functions for the one member, as
 * [`../types.ts`](../types.ts) allows.
 *
 * @module
 *
 * @import { Exp } from '../../types.ts'
 * @import { Closure, Function as HostFunction, Group, Object as HostObject, Value, Values } from '../types.ts'
 * @import { RefMap } from '../../../types/ref_map/types.ts'
 */

import { empty as none } from '../../../types/ref_map/module.f.js'
import { unwrap } from '../../../types/result/module.f.js'
import { reduceWith, single } from '../../precompute/module.f.js'
import { call } from '../call/module.f.js'
import { eachWith, invoke } from '../memo/module.f.js'
import { described } from '../operations/module.f.js'
import { is } from '../semantics/module.f.js'

/**
 * A value with no identity as the expression it is: a primitive, and
 * `undefined` as a node of the body's own, as the scope rule asks.
 *
 * @type {(value: Value) => Exp | undefined}
 */
const literal = value => value === undefined ? ['undefined']
    : typeof value === 'function' || typeof value === 'object' && value !== null ? undefined
    : value

/**
 * The closure with its closed nodes evaluated, or the function itself
 * where nothing was.
 *
 * @type {(runtime: HostObject | undefined, steps: number) => (fn: HostFunction, description: Closure) => HostFunction}
 */
const closure = (runtime, steps) => {
    const reduce = reduceWith(eachWith(runtime, steps), literal)
    return (fn, [, length, captures, body]) => {
        const reduced = reduce(length, captures, [], body)
        if (reduced === null) { return fn }
        const [kept, lifted, result] = reduced
        const all = [...captures, ...lifted]
        return described(['=>', length, kept.map(i => all[Number(i)]), result])
    }
}

/** Whether each value is the one it was. @type {(before: Values, after: Values) => boolean} */
const same = (before, after) => after.every((value, i) => value === before[Number(i)])

/**
 * The values of a container in order, the answered ones threaded through.
 *
 * @type {(one: (seen: RefMap, value: Value) => readonly [RefMap, Value]) => (seen: RefMap, values: Values) => readonly [RefMap, Values]}
 */
const each = one => (seen, values) => {
    /** @type {Values} */
    let items = []
    for (const value of values) {
        const [next, item] = one(seen, value)
        seen = next
        items = [...items, item]
    }
    return [seen, items]
}

/**
 * A value with `fn` of every closure in it, each over the answers of its
 * captures, after the values `seen` has answered, and those with the ones
 * answered here: a value reached twice is answered once, in one call or
 * across calls, so what was one array, object or function is one still,
 * and a value answered is its own answer. What exists is never made again:
 * an array, an object or a function nothing changed in is answered as
 * itself.
 *
 * @type {(fn: (seen: RefMap, closure: HostFunction, description: Closure) => readonly [RefMap, HostFunction]) => (seen: RefMap, value: Value) => readonly [RefMap, Value]}
 */
const values = fn => {
    /** A value with its answer, and the answer as its own. @type {(seen: RefMap, value: Value & object, result: Value & object) => readonly [RefMap, Value]} */
    const answer = (seen, value, result) => [seen(value, result)[1](result, result)[1], result]
    /** @type {(seen: RefMap, value: HostFunction) => readonly [RefMap, Value]} */
    const walkFunction = (seen, value) => {
        const description = value()
        switch (description[0]) {
            case '=>': {
                const [, length, captures, body] = description
                const [next, slots] = each(walk)(seen, captures)
                /** @type {Closure} */
                const over = ['=>', length, slots, body]
                const [last, result] = same(captures, slots) ? fn(next, value, description) : fn(next, described(over), over)
                return answer(last, value, result)
            }
            // a reference map holding entries: the map it was made from,
            // the key and the value; the empty one is itself
            case 'refMap': {
                if (description.length === 2) { return [seen, value] }
                const [, , map, key, item] = description
                const before = [map, key, item]
                const [next, after] = each(walk)(seen, before)
                const [made, newKey, newItem] = after
                return answer(next, value, same(before, after) ? value
                    : /** @type {readonly [Value, HostFunction]} */ (unwrap(call(made, [newKey, newItem], invoke)))[1])
            }
            // A function of a group: its bodies are left as they are, and
            // its captures are answered as every other value's are, so a
            // value the group holds and another place holds too is one
            // answer in both. The group is answered once, for all of its
            // functions.
            case 'fn': {
                const [, group, index] = description
                const [known] = seen(group)
                if (known !== undefined) { return answer(seen, value, known === group ? value : described(['fn', /** @type {Group} */ (known), index])) }
                const [, captures, members] = group
                const [next, slots] = each(walk)(seen, captures)
                /** @type {Group} */
                const made = same(captures, slots) ? group : ['group', slots, members]
                return answer(next(group, made)[1], value, made === group ? value : described(['fn', made, index]))
            }
            // a helper and a built-in
            default: { return [seen, value] }
        }
    }
    /** @type {(seen: RefMap, value: Value) => readonly [RefMap, Value]} */
    const walk = (seen, value) => {
        if (typeof value !== 'function' && (typeof value !== 'object' || value === null)) { return [seen, value] }
        const [known] = seen(value)
        if (known !== undefined) { return [seen, /** @type {Value} */ (known)] }
        if (typeof value === 'function') { return walkFunction(seen, value) }
        if (value instanceof Array) {
            const [next, items] = each(walk)(seen, value)
            return answer(next, value, same(value, items) ? value : items)
        }
        const entries = Object.entries(value)
        const held = entries.map(([, item]) => item)
        const [next, items] = each(walk)(seen, held)
        return answer(next, value, same(held, items) ? value : Object.fromEntries(entries.map(([key], i) => [key, items[Number(i)]])))
    }
    return walk
}

/**
 * A value with each closure in it capturing a value once
 * ([`single`](../../precompute/module.f.js)). Nothing is evaluated, so it
 * ends on any value.
 */
const once = values((seen, fn, [, length, slots, body]) => {
    // by SameValue, never by which node holds the value: `0` and `-0` are
    // two, and a member of a group is one whichever function stands for it
    const merged = single(length, slots.map(value => slots.findIndex(other => is(other, value))), body)
    return [seen, merged === null ? fn : described(['=>', length, merged[0].map(i => slots[Number(i)]), merged[1]])]
})

/**
 * `value` with every closure in it precomputed over its precomputed
 * captures and capturing each value once, after the values `seen` has
 * answered, and those with the ones answered here. `runtime` answers the
 * member and static functions a closed call makes, as it does for
 * [`memo`](../memo/module.f.js).
 *
 * `steps` is how many nodes the closed nodes of one function may take to
 * evaluate between them: a node the count ends in is left where it is, as
 * a node that fails is, so a closed call that does not end is not waited
 * for, and the answer is the same on every run.
 *
 * A value a closed node answered is not precomputed in turn, which need
 * not end; its closures capture each value once all the same.
 *
 * @type {(runtime: HostObject | undefined, steps: number) => (seen: RefMap, value: Value) => readonly [RefMap, Value]}
 */
export const precomputeOver = (runtime, steps) => {
    const one = closure(runtime, steps)
    return values((seen, fn, description) => {
        const [next, result] = once(seen, one(fn, description))
        return [next, /** @type {HostFunction} */ (result)]
    })
}

/**
 * {@link precomputeOver} no values answered before: one value on its own.
 *
 * @type {(runtime: HostObject | undefined, steps: number) => (value: Value) => Value}
 */
export const precompute = (runtime, steps) => {
    const over = precomputeOver(runtime, steps)
    return value => over(none, value)[1]
}
