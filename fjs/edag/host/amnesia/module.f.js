/**
 * Interpret EDAG over host values without remembering newly evaluated
 * nodes. Every incoming edge evaluates its target again, except established
 * nodes and function groups. Call results exposing a group are retained to
 * preserve member identity. Function invocations start with no established
 * nodes. A call in tail position of a body is made in the invocation's
 * place.
 *
 * @module
 * @import { Exp } from '../../types.ts'
 * @import { Value, Values, Object as HostObject } from '../types.ts'
 * @import { Invoke, Outcome, ValueResult } from '../call/types.ts'
 * @import { Context, Evaluation, Tail } from '../operations/types.ts'
 * @import { Established } from './types.ts'
 * @import { List, NonEmpty } from '../../../types/list/types.ts'
 */

import { isArray } from '../../../types/array/module.f.js'
import { empty } from '../../../types/ref_map/module.f.js'
import { ok } from '../../../types/result/module.f.js'
import { invokerWith, operation } from '../operations/module.f.js'
import { settle } from '../call/module.f.js'

/** The values a function holds: a closure's captures, and a reference map's older map, key and value. @type {(fn: () => import('../types.ts').Description) => Values | undefined} */
const held = fn => {
    const description = fn()
    switch (description[0]) {
        case 'fn': { return undefined }
        case '=>': { return description[2] }
        case 'refMap': { return description.length === 2 ? [] : [description[2], description[3], description[4]] }
        default: { return [] }
    }
}

/**
 * Whether recomputing a call's result could recreate a group reached through
 * that result. A closure's captures are already values, its body is still code;
 * a reference map holds its keys and values.
 * Shared parts of a returned value are inspected once.
 * @type {(value: Value) => boolean}
 */
const holdsMember = value => {
    /** @type {List<Value>} */
    let pending = { first: value, tail: null }
    let seen = empty
    while (pending !== null) {
        const { first, tail } = /** @type {NonEmpty<Value>} */ (pending)
        pending = tail
        if (first === null || typeof first !== 'object' && typeof first !== 'function') { continue }
        const [known, next] = seen(first, true)
        if (known !== undefined) { continue }
        seen = next
        // An object's values as the host holds them: `undefined` here is a
        // value of the program, not a key the record lacks, so this is no
        // record to read with `definedValues`.
        const children = typeof first === 'function' ? held(first) : isArray(first) ? first : Object.values(first)
        if (children === undefined) { return true }
        for (const child of children) { pending = { first: child, tail: pending } }
    }
    return false
}

/** An expression in tail position, under the nodes the caller established: its value, or the call it leaves. @type {(context: Context, invoke: Invoke, memo: Established) => (e: Exp) => Outcome} */
const outcome = (context, invoke, memo) => {
    const settled = settle(invoke)
    /**
     * Groups and call results exposing their members must survive a repeated
     * edge within this invocation. Every other value can be recomputed.
     * @type {(e: Exp, groups: Established, tail: boolean) => Tail<Established>}
     */
    const evaluate = (e, groups, tail) => {
        if (!isArray(e)) { return [groups, ok(e)] }
        const established = memo.find(([node]) => node === e) ?? groups.find(([node]) => node === e)
        if (established !== undefined) { return [groups, ok(established[1])] }
        const run = operation({
            context,
            operand: (child, state) => /** @type {Evaluation<Established>} */ (evaluate(child, state, false)),
            tail: (child, state) => evaluate(child, state, tail),
            expression: child => child,
            invoke,
        })
        const [next, result] = run(e, groups)
        if (tail) { return [next, result] }
        const value = settled(result)
        const canCall = e[0] === '()' || e[0] === '?.()' || (e[0] === '.' || e[0] === '?.') && e.length === 4
        const keep = value[0] === 'ok' && (e[0] === 'group' || canCall && holdsMember(value[1]))
        return keep ? [[...next, [e, value[1]]], value] : [next, value]
    }
    return e => evaluate(e, [], true)[1]
}

/**
 * The invoker of an executor given `runtime`, its closure bodies walked
 * afresh under each invocation's context (`invokerWith`).
 *
 * @type {(runtime: HostObject | undefined) => Invoke}
 */
export const invokeWith = runtime => invokerWith((root, context) => outcome(context, invokeWith(context.runtime), [])(root))(runtime)

/** {@link invokeWith} no runtime: every member function it answers is one the dispatcher implements natively. @type {Invoke} */
export const invoke = invokeWith(undefined)

/**
 * An evaluator under `context`, and under the nodes the caller established,
 * none unless given. They are the caller's for this evaluation alone: a
 * function it calls starts with none.
 *
 * @type {(context: Context, memo?: Established) => (e: Exp) => ValueResult}
 */
export const vm = (context, memo = []) => {
    const invoke = invokeWith(context.runtime)
    const last = outcome(context, invoke, memo)
    const settled = settle(invoke)
    return e => settled(last(e))
}
