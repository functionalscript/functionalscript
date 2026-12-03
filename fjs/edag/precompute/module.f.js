/**
 * An experiment: evaluate once what a function computes the same way in
 * every call ([`../todo/precompute-closed-nodes.md`](../todo/precompute-closed-nodes.md)).
 *
 * A closure's captures are evaluated, so its frame is constant. A node of
 * its body is **closed** when it reaches no `['arg', N]`, `['rest']` or
 * `['self']`: its value is decided before any call. `precompute` evaluates
 * each closed node an open one reads, and the body where it is closed
 * itself, once, in one invocation over the closure's captures, calls
 * included:
 *
 * - a failure leaves the node where it is, so the function fails where and
 *   when it did;
 * - a primitive replaces the node;
 * - an array, an object or a function becomes one more capture, and the
 *   body reads it as `['frame', k]`.
 *
 * A capture the body no longer reads is dropped, and so is an operand of
 * a comma that was there to be evaluated and has been.
 *
 * The answer is an ordinary value every executor runs. It differs from the
 * one given only in what the
 * [value-identity proposal](../../../spec/todo/value-identity.md) leaves
 * unspecified: two calls can answer one array, object or function where
 * they answered two.
 *
 * **Nested functions.** A nested function with an open slot has a frame
 * that is partly known: a slot holding a constant is, the rest are filled
 * at a call. Its body is reduced over the known ones, and a value it lifts
 * becomes a capture of the outermost closure, handed down through a slot.
 * `x => y => [x, y, table(64)]` builds the table once.
 *
 * **Not reached.** A value a precomputation answers is not precomputed in
 * turn, and `['self']` is open.
 *
 * @module
 *
 * @import { Exp } from '../types.ts'
 * @import { Closure, EdagValue, Group, Runtime, Values } from '../value/types.ts'
 * @import { RefMap } from '../../types/ref_map/types.ts'
 */

import { empty as none } from '../../types/ref_map/module.f.js'
import { answer, each, reduceWith, same, single } from '../host/precompute/module.f.js'
import { eachWith } from '../memo/module.f.js'
import { is } from '../value/semantics/module.f.js'

/**
 * A value with no identity as the expression it is: a primitive, and
 * `undefined` as a node of the body's own, as the scope rule asks.
 *
 * @type {(value: EdagValue) => Exp | undefined}
 */
const literal = value => !(value instanceof Array) ? value : value[0] === 'undefined' ? ['undefined'] : undefined

/**
 * The closure with its closed nodes evaluated, or the closure itself where
 * nothing was.
 *
 * @type {(runtime: Runtime | undefined, steps: number) => (fn: Closure) => Closure}
 */
const closure = (runtime, steps) => fn => {
    const [, length, captures, body] = fn
    const reduced = reduceWith(eachWith(runtime, steps), literal)(length, captures, [], body)
    if (reduced === null) { return fn }
    const [kept, lifted, result] = reduced
    const all = [...captures, ...lifted]
    return ['=>', length, kept.map(i => all[Number(i)]), result]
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
 * @type {(fn: (seen: RefMap, closure: Closure) => readonly [RefMap, EdagValue & object]) => (seen: RefMap, value: EdagValue) => readonly [RefMap, EdagValue]}
 */
const values = fn => {
    /** An answer as a value, whatever literal it was written as. @type {(seen: RefMap, value: object, result: EdagValue & object) => readonly [RefMap, EdagValue]} */
    const answered = answer
    /** @type {(seen: RefMap, value: EdagValue) => readonly [RefMap, EdagValue]} */
    const walk = (seen, value) => {
        if (!(value instanceof Array)) { return [seen, value] }
        const [known] = seen(value)
        if (known !== undefined) { return [seen, /** @type {EdagValue} */ (known)] }
        switch (value[0]) {
            case '[]': {
                const [next, items] = each(walk)(seen, value[1])
                return answered(next, value, same(value[1], items) ? value : ['[]', items])
            }
            case '{}': {
                const [next, items] = each(walk)(seen, value[1].map(([, , item]) => item))
                return answered(next, value, same(value[1].map(([, , item]) => item), items) ? value
                    : ['{}', value[1].map((property, i) => property[2] === items[Number(i)] ? property : [':', property[1], items[Number(i)]])])
            }
            case '=>': {
                const [next, slots] = each(walk)(seen, value[2])
                const [last, result] = fn(next, same(value[2], slots) ? value : ['=>', value[1], slots, value[3]])
                return answered(last, value, result)
            }
            // a reference map holding entries: the map it was made from,
            // the key and the value
            case '.': {
                const [, [, map, entry]] = value
                const before = [map, ...entry]
                const [next, after] = each(walk)(seen, before)
                const [made, key, item] = after
                return answered(next, value, same(before, after) ? value : ['.', ['()', made, [key, item]], 1])
            }
            // A function of a group: its bodies are left as they are, and
            // its captures are answered as every other value's are, so a
            // value the group holds and another place holds too is one
            // answer in both. The group is answered once, for all of its
            // functions.
            case 'fn': {
                const [, group, index] = value
                const [known] = seen(group)
                if (known !== undefined) { return answered(seen, value, known === group ? value : ['fn', /** @type {Group} */ (known), index]) }
                const [next, slots] = each(walk)(seen, group[1])
                /** @type {Group} */
                const made = same(group[1], slots) ? group : ['group', slots, group[2]]
                return answered(next(group, made)[1], value, made === group ? value : ['fn', made, index])
            }
            // `undefined`, a helper and a built-in
            default: { return [seen, value] }
        }
    }
    return walk
}

/**
 * A value with each closure in it capturing a value once ({@link single}).
 * Nothing is evaluated, so it ends on any value.
 */
const once = values((seen, fn) => {
    const [, length, slots, body] = fn
    // by SameValue, never by which node holds the value: `undefined` and
    // a built-in are one value however many nodes spell them, and `0` and
    // `-0` are two
    const merged = single(length, slots.map(value => slots.findIndex(other => is(other, value))), body)
    return [seen, merged === null ? fn : ['=>', length, merged[0].map(i => slots[Number(i)]), merged[1]]]
})

/**
 * `value` with every closure in it precomputed over its precomputed
 * captures and capturing each value once, after the values `seen` has
 * answered, and those with the ones answered here ({@link values}).
 * `runtime` answers the member and static functions a closed call makes,
 * as it does for [`memo`](../memo/module.f.js).
 *
 * `steps` is how many nodes the closed nodes of one function may take to
 * evaluate between them: a node the count ends in is left where it is, as
 * a node that fails is, so a closed call that does not end is not waited
 * for, and the answer is the same on every run.
 *
 * A value a closed node answered is not precomputed in turn, which need
 * not end; its closures capture each value once all the same.
 *
 * @type {(runtime: Runtime | undefined, steps: number) => (seen: RefMap, value: EdagValue) => readonly [RefMap, EdagValue]}
 */
export const precomputeOver = (runtime, steps) => {
    const one = closure(runtime, steps)
    return values((seen, fn) => {
        const [next, result] = once(seen, one(fn))
        return [next, /** @type {EdagValue & object} */ (result)]
    })
}

/**
 * {@link precomputeOver} no values answered before: one value on its own.
 *
 * @type {(runtime: Runtime | undefined, steps: number) => (value: EdagValue) => EdagValue}
 */
export const precompute = (runtime, steps) => {
    const over = precomputeOver(runtime, steps)
    return value => over(none, value)[1]
}
