/**
 * Resolve the consecutive named function declarations in a lexical block.
 * A forward read is admitted exactly when the declarations spanning it make
 * one strongly connected component. Dependencies are resolved captures, so
 * parameter shadowing and references inside nested closures need no syntax walk.
 *
 * @module
 * @import { BindingId } from '../../../js/ast/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { ParseError } from '../types.ts'
 * @import { Const, Let } from '../syntax/types.ts'
 * @import { ModuleTokenWithMetadata } from '../../tokenizer/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { PersistentMap } from '../../../types/map/types.ts'
 * @import { _FunctionRun, _Plan, _Ref, _RunEdge, _Scope } from '../scope/types.ts'
 */
import { empty, setReplace } from '../../../types/ordered_map/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { concat } from '../../../types/list/module.f.js'
import { empty as emptyMap, mapGet, mapSet } from '../../../types/map/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { assertNotNullish } from '../../../asserts/module.f.js'
import { nameOf } from '../syntax/module.f.js'
import { isFunctionGroup } from '../../../edag/group/module.f.js'
import { sourceBinding } from '../../../js/ast/sugar/pattern/module.f.js'

/** The name token of a named function declaration. @type {(declaration: Const | Let) => ModuleTokenWithMetadata | null} */
export const functionName = declaration => declaration.target[0] === 'name' && declaration.value?.[0] === '=>'
    ? declaration.target[1] : null

/** Save a member's resolved dependencies on other declarations in its run. @type {(outer: _Scope, fn: _Scope) => _Scope} */
export const memberClosed = (outer, fn) => {
    const run = outer.run
    if (run === undefined || fn.selfBinding === null) { return outer }
    // a member is known by its place in the run, not by its number: only a
    // member's declaration closes while its run is open
    const from = assertNotNullish(mapGet(run.places, fn.selfBinding))
    const edges = toArray(fn.captures).flatMap(({ id, refusal }) => {
        const to = mapGet(run.places, id)
        return to === undefined ? [] : [{ from, to, metadata: refusal.metadata }]
    })
    return { ...outer, run: { ...run, edges: concat(run.edges)(edges) } }
}

/**
 * The edges of a run by the member they leave, each list in reverse order
 * of closing: what one member's span is read from.
 *
 * @type {(m: PersistentMap<number, List<_RunEdge>>, edge: _RunEdge) => PersistentMap<number, List<_RunEdge>>}
 */
const addEdge = (m, edge) => mapSet(m, edge.from, { first: edge, tail: mapGet(m, edge.from) ?? null })

/** Partition at the earliest complete definition. Only spans containing a
 * forward read need the two reachability checks. A span is grown from the
 * edges of its own members, and checked with those alone, so every edge is
 * read a bounded number of times however many spans the run has.
 * @type {(run: _FunctionRun) => Result<readonly (readonly BindingId[])[], ParseError>} */
const partition = run => {
    const all = toArray(run.edges)
    const byFrom = all.reduce(addEdge, emptyMap)
    /** @type {(i: number) => readonly _RunEdge[]} */
    const leaving = i => toArray(mapGet(byFrom, i) ?? null)
    /** @type {List<readonly BindingId[]>} */
    let groups = null
    let next = 0
    for (const forward of all) {
        const start = forward.from
        if (start < next || forward.to <= start) { continue }
        let last = forward.to
        for (let i = start; i <= last; i += 1) {
            for (const edge of leaving(i)) {
                if (edge.to > last) { last = edge.to }
            }
        }
        /** @type {List<_RunEdge>} */
        let span = null
        for (let i = start; i <= last; i += 1) { span = concat(span)(leaving(i)) }
        if (!isFunctionGroup(start, last, toArray(span))) {
            return error({ message: 'const not found', metadata: forward.metadata })
        }
        groups = concat(groups)([run.ids.slice(start, last + 1)])
        next = last + 1
    }
    return ok(toArray(groups))
}

/** At a statement boundary, finish the preceding run and reserve identities
 * only for consecutively declared functions. Reservations remain separate
 * from initialized names and ordinary duplicate-name checks.
 * @type {(scope: _Scope, index: number, nameAt: (index: number) => ModuleTokenWithMetadata | null) => Result<_Scope, ParseError>}
 */
export const scopeAt = (scope, index, nameAt) => {
    const previous = scope.run
    if (previous !== undefined) {
        if (index < previous.end) { return ok(scope) }
        const [tag, groups] = partition(previous)
        if (tag === 'error') { return error(groups) }
        scope = { ...scope, run: undefined, ...(groups.length === 0 ? {} : { groups: concat(scope.groups ?? null)(groups) }) }
    }
    let word = nameAt(index)
    if (word === null || nameAt(index + 1) === null) { return ok(scope) }
    /** @type {_FunctionRun['names']} */
    let names = empty
    /** @type {_FunctionRun['places']} */
    let places = emptyMap
    /** @type {List<BindingId>} */
    let ids = null
    let end = index
    while (word !== null) {
        const id = sourceBinding(word)
        names = setReplace(nameOf(word))(/** @type {_Ref} */ ({ id, kind: 'own', assignable: false }))(names)
        places = mapSet(places, id, end - index)
        ids = { first: id, tail: ids }
        end += 1
        word = nameAt(end)
    }
    return ok({ ...scope, run: { names, ids: toArray(ids).toReversed(), places, end, edges: null } })
}

/** A bare function declaration uses its reserved identity when its own
 * initializer is resolved. @type {(scope: _Scope, index: number, plan: _Plan) => _Plan} */
export const memberPlan = (scope, index, plan) => scope.run === undefined ? plan
    : { ...plan, ids: [scope.run.ids[Number(index - scope.run.end + scope.run.ids.length)]] }
