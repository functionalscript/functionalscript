/**
 * What a function computes the same way in every call, evaluated once
 * ([host values](../README.md)). The reduction of a body asks
 * nothing of what a value is: `reduceWith` takes the evaluation and the
 * literal of a value from its caller. The walk of a value is a host
 * value's.
 *
 * A function that changed is a new host function. A member of a group
 * whose captures changed is answered by a function of the new group, and
 * read twice it may be two host functions for the one member, as
 * [`../types.ts`](../types.ts) allows.
 *
 * @module
 *
 * @import { Exp, Primitive } from '../../types.ts'
 * @import { Node, Operand } from '../../analysis/types.ts'
 * @import { PersistentMap } from '../../../types/map/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Closure, Function as HostFunction, Group, Object as HostObject, Value, Values } from '../types.ts'
 * @import { RefMap } from '../../../types/ref_map/types.ts'
 */

import { generate } from '../../../types/array/module.f.js'
import { empty as noExps, mapGet, mapSet } from '../../../types/map/module.f.js'
import { empty as none } from '../../../types/ref_map/module.f.js'
import { ok, unwrap } from '../../../types/result/module.f.js'
import { arrow } from '../../module.f.js'
import { identityAnalysis, operandsOf, ownOperandsOf, restoreNode } from '../../analysis/module.f.js'
import { call } from '../call/module.f.js'
import { eachWith, invoke } from '../memo/module.f.js'
import { described } from '../operations/module.f.js'
import { is } from '../semantics/module.f.js'
import { copyExp, markOld, newCopies, policy } from './identity.mjs'

/**
 * The expression built for an entry. It may be `null`, a node evaluated to
 * it, so the answer is read as it is.
 *
 * @type {(built: PersistentMap<number, Exp>, i: number) => Exp}
 */
const at = (built, i) => /** @type {Exp} */ (mapGet(built, i))

/** The reads an invocation decides. */
const open = /** @type {readonly string[]} */ (['arg', 'rest', 'self'])

/** The entries operands name. @type {(operands: readonly Operand[]) => readonly number[]} */
const named = operands => operands.flatMap(x => x instanceof Array ? [x[1]] : [])

/** Whether a node computes anything: a read of a slot and a node with no operand at all do not. @type {(node: Node) => boolean} */
const computes = node => node.length > 1 && node[0] !== 'frame'

/**
 * An entry over the expressions built for its operands: the node it was
 * where none of them changed, since what exists is never made again.
 *
 * @type {(built: PersistentMap<number, Exp>, exps: readonly Exp[], node: Node, i: number) => Exp}
 */
const rebuilt = (built, exps, node, i) =>
    named(operandsOf(node)).every(j => mapGet(built, j) === exps[Number(j)]) ? exps[Number(i)] : restoreNode(built, node)

/**
 * The slots a body needs, and the body reading them by their new places:
 * a slot the body does not read goes, since a call made ahead leaves the
 * function it called unread and a writer refuses a slot no read reaches.
 * A slot in `unknown` stays, read or not: it is filled at a call.
 *
 * @type {(length: number, count: number, unknown: readonly number[], body: Exp) => readonly [kept: readonly number[], body: Exp]}
 */
const prune = (length, count, unknown, body) => {
    const all = generate(count, i => i)
    const { nodes, scope, exps } = unwrap(identityAnalysis(['=>', length, all.map(() => null), body]))
    const self = nodes.length - 1
    const used = nodes.flatMap((node, i) => scope[Number(i)] === self && node[0] === 'frame' ? [node[1]] : [])
    const kept = all.filter(i => used.includes(i) || unknown.includes(i))
    if (kept.length === count) { return [kept, body] }
    const built = nodes.reduce(
        (/** @type {PersistentMap<number, Exp>} */ before, node, i) => mapSet(before, i,
            scope[Number(i)] !== self ? exps[Number(i)]
            : node[0] === 'frame' && kept.indexOf(node[1]) !== node[1] ? ['frame', kept.indexOf(node[1])]
            : rebuilt(before, exps, node, i)),
        noExps)
    return [kept, body instanceof Array ? at(built, self - 1) : body]
}

/**
 * A function whose slots each hold a value no other does: `first` is, for
 * each slot, the first slot holding its value, itself where it is the only
 * one. Answers the slots kept and the body reading them by their new
 * places, or `null` where every slot was the only one, here and in every
 * function the body makes. Two slots of one value are one capture: a
 * source function captures a value once, and a writer refuses a slot that
 * repeats another.
 *
 * @type {(length: number, first: readonly number[], body: Exp) => readonly [kept: readonly number[], body: Exp] | null}
 */
export const single = (length, first, body) => {
    const kept = first.filter((slot, i) => slot === i)
    const [kind, table] = identityAnalysis(['=>', length, first.map(() => null), body])
    if (kind === 'error' || table.nodes.length < 2) { return null }
    const { nodes, scope, exps } = table
    const self = nodes.length - 1
    /** The place a read of a slot has among the slots kept. @type {(slot: number) => number} */
    const place = slot => kept.indexOf(first[Number(slot)])
    let changed = kept.length !== first.length
    /** @type {PersistentMap<number, Exp>} */
    let built = noExps
    for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[Number(i)]
        if (scope[Number(i)] !== self) {
            built = mapSet(built, i, exps[Number(i)])
        } else if (node[0] === 'frame' && place(node[1]) !== node[1]) {
            built = mapSet(built, i, ['frame', place(node[1])])
        } else if (node[0] === '=>') {
            // Two slots of a function the body makes hold one value where
            // both read one slot of this one.
            const [, innerLength, innerSlots, innerBody, innerOption] = node
            const reads = innerSlots.map((x, j) => {
                const slot = x instanceof Array ? nodes[Number(x[1])] : null
                return slot !== null && slot[0] === 'frame' ? place(slot[1]) : -1 - j
            })
            const inner = single(
                innerLength,
                reads.map(read => reads.indexOf(read)),
                innerBody instanceof Array ? exps[Number(innerBody[1])] : innerBody)
            if (inner === null) {
                built = mapSet(built, i, rebuilt(built, exps, node, i))
            } else {
                const before = built
                const [innerKept, merged] = inner
                changed = true
                built = mapSet(built, i, arrow(innerLength, innerKept.map(k => {
                    const x = innerSlots[Number(k)]
                    return x instanceof Array ? at(before, x[1]) : x
                }), merged, innerOption))
            }
        } else {
            built = mapSet(built, i, rebuilt(built, exps, node, i))
        }
    }
    return changed ? [kept, at(built, self - 1)] : null
}

/**
 * A function over `slots`, the ones in `unknown` filled only at a call,
 * with the closed nodes of `body` evaluated: the slots it then has, each
 * by its place in `slots` followed by the values lifted, those values, and
 * the body; or `null` where nothing was evaluated.
 *
 * A nested function with an open slot is the same question one level
 * down: its closed slots are known, the rest are not, and a value its body
 * lifts is lifted here and handed to it through a slot.
 *
 * It asks nothing of what a value is, so one reduction serves every
 * representation: `each` evaluates the closed nodes over the slots, a slot
 * unknown here given as `null` and never read, and `literal` answers the
 * expression that is a value, or `undefined` where the value has an
 * identity and is lifted.
 *
 * @template V
 * @param {(slots: readonly (V | Primitive)[], roots: readonly Exp[]) => readonly Result<V, unknown>[]} each
 * @param {(value: V) => Exp | undefined} literal
 * @returns {(length: number, slots: readonly (V | Primitive)[], unknown: readonly number[], body: Exp) => readonly [kept: readonly number[], lifted: readonly V[], body: Exp] | null}
 */
export const reduceWith = (each, literal) => {
    /** @type {(length: number, slots: readonly (V | Primitive)[], unknown: readonly number[], body: Exp) => readonly [kept: readonly number[], lifted: readonly V[], body: Exp] | null} */
    const go = (length, slots, unknown, body, top = true) => {
        const [kind, table] = identityAnalysis(['=>', length, slots.map(() => null), body])
        // A body the analysis refuses, and a primitive one, stay as they are.
        if (kind === 'error' || table.nodes.length < 2) { return null }
        const { nodes, scope, exps } = table
        // The function is the last entry, and its body the one before it.
        const self = nodes.length - 1
        const root = self - 1

        // A node follows its operands, so each is decided by the ones before it.
        const closed = nodes.reduce(
            (/** @type {readonly boolean[]} */ before, node, i) => [
                ...before,
                scope[Number(i)] === self
                    && !open.includes(node[0])
                    && !(node[0] === 'frame' && unknown.includes(node[1]))
                    && named(ownOperandsOf(node)).every(j => before[Number(j)]),
            ],
            [])

        // PROTOTYPE (identity.mjs): nodes kept computed at each call
        /** @type {readonly number[]} */
        let pinned = []
        /** @type {readonly number[]} */
        let copied = []
        /** @type {readonly number[]} */
        let reached = []
        /** @type {readonly Result<V, unknown>[]} */
        let results = []
        /** @type {readonly number[]} */
        let done = []
        for (;;) {
            const kept = pinned
            const read = [root, ...nodes.flatMap((node, i) => scope[Number(i)] === self && (!closed[Number(i)] || kept.includes(i)) ? named(ownOperandsOf(node)) : [])]
            reached = nodes.flatMap((_, i) => closed[Number(i)] && !kept.includes(i) && read.includes(i) ? [i] : [])
            results = each(slots, reached.map(i => exps[Number(i)]))
            const now = results
            const all = reached
            done = reached.filter((i, at) => now[Number(at)][0] === 'ok' && computes(nodes[Number(i)]))
            const { pin, copy } = policy({ table, self, slots, unknown, reached: all, results: now, done, top })
            copied = copy
            if (pin.length === 0) { break }
            pinned = [...pinned, ...pin]
        }
        const anyPinned = pinned.length > 0

        /** @type {PersistentMap<number, Exp>} */
        let built = noExps
        /** @type {readonly V[]} */
        let lifted = []
        let changed = false
        for (let i = 0; i < nodes.length; i += 1) {
            const node = nodes[Number(i)]
            if (done.includes(i)) {
                const value = unwrap(results[Number(reached.indexOf(i))])
                const exp = copied.includes(i) ? copyExp(value, (/** @type {V} */ old) => {
                    lifted = [...lifted, old]
                    return ['frame', slots.length + lifted.length - 1]
                }, newCopies()) : literal(value)
                changed = true
                if (exp !== undefined) {
                    built = mapSet(built, i, exp)
                } else {
                    built = mapSet(built, i, ['frame', slots.length + lifted.length])
                    lifted = [...lifted, value]
                }
            } else if (scope[Number(i)] !== self || (closed[Number(i)] && !anyPinned)) {
                built = mapSet(built, i, exps[Number(i)])
            } else if (node[0] === ',' && node[1].some((x, j, all) => j < all.length - 1 && x instanceof Array && done.includes(x[1]) && !copied.includes(x[1]))) {
                // An operand before the last is there to be evaluated, and
                // one that has been is done: it goes, and a comma left with
                // its last operand alone is that operand.
                const before = built
                const left = node[1]
                    .filter((x, j, all) => j === all.length - 1 || !(x instanceof Array && done.includes(x[1]) && !copied.includes(x[1])))
                    .map(x => x instanceof Array ? at(before, x[1]) : x)
                built = mapSet(built, i, left.length === 1 ? left[0] : [',', left])
            } else if (node[0] === '=>') {
                // A slot is known where it is a primitive or a closed node
                // that answered; the function is reduced over those.
                const [, innerLength, innerSlots, innerBody, innerOption] = node
                const known = innerSlots.map(x => {
                    if (!(x instanceof Array)) { return ok(x) }
                    const at = reached.indexOf(x[1])
                    // a value made anew at each call is not the one evaluated here
                    return at === -1 || copied.includes(x[1]) ? undefined : results[Number(at)]
                })
                const inner = go(
                    innerLength,
                    known.map(r => r !== undefined && r[0] === 'ok' ? r[1] : null),
                    known.flatMap((r, j) => r !== undefined && r[0] === 'ok' ? [] : [j]),
                    innerBody instanceof Array ? exps[Number(innerBody[1])] : innerBody, false)
                if (inner === null) {
                    built = mapSet(built, i, rebuilt(built, exps, node, i))
                } else {
                    const [kept, values, reduced] = inner
                    /** @type {readonly Exp[]} */
                    let handed = []
                    for (const k of kept) {
                        if (k < innerSlots.length) {
                            const x = innerSlots[Number(k)]
                            handed = [...handed, x instanceof Array ? at(built, x[1]) : x]
                        } else {
                            handed = [...handed, ['frame', slots.length + lifted.length]]
                            lifted = [...lifted, values[Number(k - innerSlots.length)]]
                        }
                    }
                    changed = true
                    built = mapSet(built, i, arrow(innerLength, handed, reduced, innerOption))
                }
            } else {
                built = mapSet(built, i, rebuilt(built, exps, node, i))
            }
        }
        if (!changed) { return null }
        const [kept, pruned] = prune(length, slots.length + lifted.length, unknown, at(built, root))
        return [kept, lifted, pruned]
    }
    return go
}

/**
 * Whether each value is the one it was, in any representation: by
 * SameValue, so `NaN` is the value it was.
 *
 * @type {(before: readonly unknown[], after: readonly unknown[]) => boolean}
 */
export const same = (before, after) => after.every((value, i) => Object.is(value, before[Number(i)]))

/**
 * The values of a container in order, the answered ones threaded through.
 *
 * @template V
 * @param {(seen: RefMap, value: V) => readonly [RefMap, V]} one
 * @returns {(seen: RefMap, values: readonly V[]) => readonly [RefMap, readonly V[]]}
 */
export const each = one => (seen, values) => {
    /** @type {readonly V[]} */
    let items = []
    for (const value of values) {
        const [next, item] = one(seen, value)
        seen = next
        items = [...items, item]
    }
    return [seen, items]
}

/**
 * A value with its answer, and the answer as its own.
 *
 * @template {object} V
 * @param {RefMap} seen
 * @param {object} value
 * @param {V} result
 * @returns {readonly [RefMap, V]}
 */
export const answer = (seen, value, result) => [seen(value, result)[1](result, result)[1], result]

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
    markOld(runtime)
    const reduce = reduceWith(eachWith(runtime, steps), literal)
    return (fn, [, length, captures, body, option]) => {
        const reduced = reduce(length, captures, [], body)
        if (reduced === null) { return fn }
        const [kept, lifted, result] = reduced
        /** @type {Values} */
        const all = [...captures, ...lifted]
        return described(arrow(length, kept.map(i => all[Number(i)]), result, option))
    }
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
    /** @type {(seen: RefMap, value: HostFunction) => readonly [RefMap, Value]} */
    const walkFunction = (seen, value) => {
        const description = value()
        switch (description[0]) {
            case '=>': {
                const [, length, captures, body, option] = description
                const [next, slots] = each(walk)(seen, captures)
                /** @type {Closure} */
                const over = arrow(length, slots, body, option)
                const [last, result] = same(captures, slots) ? fn(next, value, description) : fn(next, described(over), over)
                return answer(last, value, result)
            }
            // a reference map holding entries: the map it was made from,
            // the key and the value; the empty one is itself
            case 'refMap': {
                if (description.length === 2) { return [seen, value] }
                const [, , map, key, item] = description
                /** @type {Values} */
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
 * (`single`). Nothing is evaluated, so it
 * ends on any value.
 */
const once = values((seen, fn, [, length, slots, body, option]) => {
    // by SameValue, never by which node holds the value: `0` and `-0` are
    // two, and a member of a group is one whichever function stands for it
    const merged = single(length, slots.map(value => slots.findIndex(other => is(other, value))), body)
    return [seen, merged === null ? fn : described(arrow(length, merged[0].map(i => slots[Number(i)]), merged[1], option))]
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
