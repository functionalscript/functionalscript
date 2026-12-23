/**
 * Track lexical source regions, declaration origins and capture evidence.
 * Closing a region preserves its owning source function and ordered binding
 * events; closing a held function marks its outward captures as escaped.
 *
 * @module
 * @import { BindingEvent, BindingId, BindingScope } from '../../../js/ast/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { BindingOrigin } from '../types.ts'
 * @import { PersistentSet } from '../../../types/set/types.ts'
 * @import { _DeclarationKind, _Env, _Log, _Plan, _Scope } from './types.ts'
 */

import { concat, reverse, take } from '../../../types/list/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { empty, setReplace } from '../../../types/ordered_map/module.f.js'
import { add, empty as noIds, has, values } from '../../../types/set/module.f.js'
import { assertNotNullish } from '../../../asserts/module.f.js'
import { nameOf } from '../syntax/module.f.js'

/** The empty log. @type {_Log<never>} */
export const _noLog = { newest: null, length: 0 }

/** A log with `items` appended, in their order: one cons of the reversed batch, never a copy of the log. @type {<T>(log: _Log<T>, items: readonly T[]) => _Log<T>} */
export const _logged = (log, items) => items.length === 0 ? log : { newest: concat(items.toReversed())(log.newest), length: log.length + items.length }

/** An outer log with an inner one appended: a concatenation, never a copy. @type {<T>(outer: _Log<T>, inner: _Log<T>) => _Log<T>} */
export const _logMerged = (outer, inner) => inner.length === 0 ? outer : { newest: concat(inner.newest)(outer.newest), length: outer.length + inner.length }

/** The entries appended since the log had `start` entries, in order: as many steps as there are of them. @type {<T>(log: _Log<T>, start: number) => readonly T[]} */
export const _logSince = (log, start) => toArray(take(log.length - start)(log.newest)).toReversed()

/** Every entry, in order. @type {<T>(log: _Log<T>) => readonly T[]} */
export const _logArray = log => _logSince(log, 0)

/** The ids with `ids` added, in their order. @type {(set: PersistentSet<BindingId>, ids: readonly BindingId[]) => PersistentSet<BindingId>} */
export const _withIds = (set, ids) => ids.reduce((s, id) => add(id)(s), set)

/** @type {(scope: _Scope, events: readonly BindingEvent[]) => _Scope} */
export const _traced = (scope, events) => ({ ...scope, trace: { ...scope.trace, events: _logged(scope.trace.events, events) } })

/** Materialize ordered evidence once at a source function or region boundary. @type {(scope: _Scope) => BindingScope} */
export const _completedTrace = scope => ({ target: scope.trace.target, bindings: values(scope.trace.bindings), events: _logArray(scope.trace.events) })

/** @type {(plan: _Plan, kind: _DeclarationKind) => readonly BindingOrigin[]} */
export const _planOrigins = (plan, kind) => {
    /** @type {List<BindingOrigin>} */
    let origins = null
    let named = 0
    // Names follow their read indices, so each name and hidden read is visited once.
    for (let index = 0; index < plan.ids.length; index += 1) {
        const entry = plan.names[Number(named)]
        const name = entry !== undefined && entry[1] === index ? entry[0] : undefined
        if (name !== undefined) { named += 1 }
        origins = { first: { id: plan.ids[Number(index)], name: name === undefined ? null : nameOf(name), kind: name === undefined ? 'temporary' : kind, metadata: name?.metadata ?? plan.metadata }, tail: origins }
    }
    return toArray(reverse(origins))
}

/** Declare before initialization without making the name readable in its TDZ. @type {(scope: _Scope, plan: _Plan, kind: _DeclarationKind) => _Scope} */
export const _declared = (scope, plan, kind) => ({ ...scope, trace: { ...scope.trace, bindings: _withIds(scope.trace.bindings, plan.ids) }, sourceOrigins: _logged(scope.sourceOrigins, _planOrigins(plan, kind)) })

/** Whether a declaration's names are variables, which an assignment may rebind: a `let`'s and a parameter's. @type {(kind: _DeclarationKind) => boolean} */
export const _isVariable = kind => kind !== 'const'

/** Initialize each expanded identity once; aliases retain separate source IDs. @type {(scope: _Scope, plan: _Plan) => _Scope} */
export const _initialized = (scope, plan) => _traced({
    ...scope,
    origins: plan.names.reduce((origins, [name, index]) => setReplace(nameOf(name))(plan.ids[Number(index)])(origins), scope.origins),
}, plan.ids.map(id => ['initialize', id]))

/** @type {() => _Scope} */
export const _moduleScope = () => ({
    names: empty, origins: empty, count: 0, parameters: [], rest: null, enclosing: null, outer: null,
    self: null, selfBinding: null, selfVariable: false, captures: null, region: false, inFunction: false, blockCall: false,
    trace: { target: { kind: 'function', index: 0 }, bindings: noIds, events: _noLog }, sourceOrigins: _noLog,
})

/** A lexical region shares its source function target. @type {(outer: _Scope, names: _Env, enclosing: List<_Env>) => _Scope} */
export const _regionScope = (outer, names, enclosing) => ({
    names, origins: empty, count: 0, parameters: [], rest: null, enclosing, outer, self: null, selfBinding: null, selfVariable: false, captures: null, region: true, inFunction: outer.inFunction, blockCall: false,
    trace: { target: outer.trace.target, bindings: noIds, events: _noLog }, sourceOrigins: _noLog,
})

/**
 * Merge complete source evidence at a lexical boundary. The captures the
 * scope holds, still pending, of bindings it declares itself are decided:
 * harmless, since the function that made them was called inside the
 * binding's scope. The rest pass to the outer scope after the outer's own,
 * in document order — pending still, unless the scope is a function `held`
 * as a value, which makes them escaped. Source admission checks those
 * escaped captures against writes to their bindings.
 *
 * @type {(scope: _Scope, held: boolean) => _Scope}
 */
export const _restoredScope = (scope, held) => {
    const outer = assertNotNullish(scope.outer, 'a source region without its enclosing scope')
    const trace = _completedTrace(scope)
    /** @type {BindingEvent} */
    const event = scope.region ? ['region', trace.events] : ['function', trace]
    const kept = toArray(scope.captures).filter(capture => capture.escaped || !has(capture.id)(scope.trace.bindings))
    return {
        ..._traced({ ...outer, trace: scope.region ? { ...outer.trace, bindings: _withIds(outer.trace.bindings, trace.bindings) } : outer.trace }, [event]),
        sourceOrigins: _logMerged(outer.sourceOrigins, scope.sourceOrigins),
        ...(scope.groups === undefined ? {} : { groups: concat(outer.groups ?? null)(scope.groups) }),
        captures: concat(outer.captures)(held ? kept.map(capture => ({ ...capture, escaped: true })) : kept),
    }
}

