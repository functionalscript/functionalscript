/**
 * Construct an EDAG from immutable FAST values and explicit evaluations.
 * This pass knows no source declarations or mutable names. Value blocks do
 * not create functions; only ordinary functions establish invocation scopes.
 * Immutable summary and continuation worklists keep syntax depth off the host
 * stack, including the value blocks introduced by source logical lowering.
 *
 * @module
 * @import { Exp, ExpOp, Group, GroupMember } from '../types.ts'
 * @import { BindingId, Block, Definition, Exit, Function as FastFunction, Loop, Operator, Statement, Step, Value } from '../../js/ast/types.ts'
 * @import { Environment, Lowered, Transfer } from './types.ts'
 * @import { Binding, Context, ExitOwner, Link, Node, OrderScope, Scope, Summaries, Summary, Visit, _Anchor, _BlockTask, _Control, _ControlTask, _Demand, _Owning, _Pending, _ValueTask } from './private.ts'
 * @import { Task } from '../../js/ast/task/types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { Monoid } from '../../common/monoid/types.ts'
 * @import { PersistentMap } from '../../types/map/types.ts'
 * @import { ById, Ids } from '../../js/ast/by_id/types.ts'
 * @import { Stack } from '../../types/stack_walk/types.ts'
 */

import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { empty as noEntries, fromEntries as mapOf, mapEntries, mapGet, mapSet, size as mapSize } from '../../types/map/module.f.js'
import { fromValues as setOf, values as setValues } from '../../types/set/module.f.js'
import { empty as noNodes } from '../../types/ref_map/module.f.js'
import { fromBottom } from '../../types/stack_walk/module.f.js'
import { idGet, idHas, idRemove, idSet, idsOf, idsWith } from '../../js/ast/by_id/module.f.js'
import { isSpread, lengthOf, mapOperator, operatorOperands } from '../../js/ast/module.f.js'
import { scalarLoopOf } from '../../js/ast/loop/module.f.js'
import { invariantState } from '../../js/ast/loop/invariant/module.f.js'
import { exitValues, freeLoopBindings } from '../../js/ast/control/module.f.js'
import { aggregateHelper, aggregateWidth, argumentHelper, exitLoops, foldStep, rootLoopOf, scalarHelper } from './loop/module.f.js'
import { _directOwningInvocationRoot, directInvocationRoot, invocationRootOf } from './loop/root/module.f.js'
import { _owningTailCallsTask } from './loop/owning/module.f.js'
import { completeBlockTransfersTask, completeTransfersTask } from './loop/completions/module.f.js'
import { normalizeMemoTask } from '../../js/ast/memo/module.f.js'
import { liftReturnsTask, _forwardReturns } from '../../js/ast/returns/module.f.js'
import { bind, call, done, fresh, runFrom } from '../../js/ast/task/module.f.js'
import { after } from '../../js/ast/unique/module.f.js'
import { step } from '../../common/monoid/module.f.js'
import { maxLength } from '../../types/function/length/module.f.js'
import { demandedAfter, demandsInOrder, establish, requiredPrefixLength } from '../demand/module.f.js'
import { arrow, member } from '../module.f.js'

/** @type {<T>(items: readonly T[], tail: Link<T> | null) => Link<T> | null} */
const prepend = (items, tail) => items.reduceRight((tail, first) => ({ first, tail }), tail)

/** @type {(exp: Exp) => Lowered} */
const plain = exp => ({ exp, anchors: [] })

/** Retain the required prefix before the result's naturally demanded suffix. @type {(value: Lowered, established?: readonly Exp[], selected?: readonly (readonly [Exp, boolean])[]) => Exp} */
export const anchored = (value, established = [], selected = []) => {
    if (value.anchors.length === 0) { return value.exp }
    const base = establish(noNodes, [...established, ...selected.map(([test]) => test)])
    /** @type {Stack<_Anchor>} */
    let held = null
    for (const exp of value.anchors) {
        if (exp instanceof Array && exp[0] === 'undefined') { continue }
        // A following required root can own the preceding suffix before the
        // final result proves whether that root itself needs an anchor.
        while (held !== null && demandedAfter(exp, held.top.exp, held.top.before, selected)) { held = held.rest }
        held = { top: { exp, before: held === null ? base : establish(held.top.before, [held.top.exp]) }, rest: held }
    }
    const anchors = fromBottom(held).map(({ exp }) => exp)
    const count = requiredPrefixLength(value.exp, anchors, established, selected)
    return count === 0 ? value.exp : [',', [...anchors.slice(0, count), value.exp]]
}

/** @type {(values: readonly Lowered[]) => readonly Exp[]} */
const floated = values => values.flatMap(value => value.anchors)

/** Keep child requirements local unless the actual parent proves safe floating.
 * @type {(values: readonly Lowered[], construct: (values: readonly Exp[]) => Exp) => { readonly values: readonly Exp[]; readonly anchors: readonly Exp[] }}
 */
const orderedOperands = (values, construct) => {
    const anchors = floated(values)
    const local = values.map(value => anchored(value))
    return demandsInOrder(construct(local), anchors)
        ? { values: values.map(value => value.exp), anchors }
        : { values: local, anchors: [] }
}

/** @type {(scope: Scope, binding: BindingId) => Binding | undefined} */
const bindingOf = (scope, binding) => {
    let index = scope.index
    while (index !== null) {
        const found = mapGet(index.value, binding)
        if (found !== undefined) { return found }
        index = index.rest
    }
    return undefined
}

/** @type {(earlier: PersistentMap<BindingId, Binding>) => (later: PersistentMap<BindingId, Binding>) => PersistentMap<BindingId, Binding>} */
const mergeIndex = earlier => later => mapOf([...mapEntries(earlier), ...mapEntries(later)])

/** The index's runs under union, each weighing its size. @type {Monoid<PersistentMap<BindingId, Binding>>} */
const indexUnion = { identity: noEntries, operation: mergeIndex, weight: mapSize }

/** Immutable map runs avoid whole-scope copies; lookup examines logarithmically many runs. @type {(run: PersistentMap<BindingId, Binding>) => (index: Scope['index']) => Scope['index']} */
const appendIndex = step(indexUnion)

/** @type {Scope} */
const emptyScope = { index: null, entries: null, lazy: null }

/** A new chunk overrides older chunks; its first duplicate remains its value. @type {(environment: Environment, parent?: Scope) => Scope} */
const scopeOf = (environment, parent = emptyScope) => {
    /** @type {readonly BindingId[]} */
    const lazy = environment.flatMap(([id, , mode]) => mode === 'lazy' ? [id] : [])
    const parentEntries = entry(parent, 'entries')
    assert(parentEntries !== undefined)
    return {
        index: appendIndex(mapOf(environment.toReversed().map(entry => /** @type {const} */ ([entry[0], entry]))))(parent.index),
        entries: { head: parentEntries, tail: environment },
        lazy: lazy.length === 0 ? parent.lazy : { head: parent.lazy, tail: lazy },
    }
}

/** @type {(scope: Scope, binding: BindingId) => Exp} */
const lookup = (scope, binding) => assertNotNullish(bindingOf(scope, binding), 'unbound FAST value')[1]

/** @type {(scope: Scope) => Environment} */
const environmentOf = scope => {
    const entries = entry(scope, 'entries')
    assert(entries !== undefined)
    return toArray(entries)
}

/** @type {(scope: Scope, binding: BindingId) => boolean} */
const lazyBinding = (scope, binding) => bindingOf(scope, binding)?.[2] === 'lazy'

/** Deferred values whose initializer recipes belong to an enclosing owner. @type {(scope: Scope) => readonly BindingId[]} */
const lazyBindings = scope => setValues(setOf(toArray(scope.lazy).filter(id => lazyBinding(scope, id))))

/** @type {(m: ExpOp, n: ExpOp) => boolean} */
const sameCapture = (m, n) => m === n || (['arg', 'rest', 'frame', 'self'].includes(m[0]) && m.length === n.length && m.every((x, i) => x === n[Number(i)]))

/** Positions whose anchors remain in their conditional region. @type {(operator: Operator<Value>, index: number) => boolean} */
const isLazyOperand = (operator, index) => {
    if (['?:', '&&', '||', '??', '?.', '?.()'].includes(operator[0])) { return index !== 0 }
    if (operator[0] === '.') { return index >= (operator[2] instanceof Array ? 2 : 1) }
    return false
}

/** @type {(node: Node) => readonly Node[]} */
const children = node => {
    if (node[0] === 'block') {
        return [
            ...node[1].statements.flatMap(statement => statement[0] === 'define' ? [/** @type {Node} */ (['value', statement[2]])]
                : statement[0] === 'block' ? [/** @type {Node} */ (['block', statement[2]])]
                    : statement[0] === 'if' ? [/** @type {Node} */ (['value', statement[2]]), /** @type {Node} */ (['block', statement[3]]), /** @type {Node} */ (['block', statement[4]])]
                        : [...statement[1].initial.map(value => /** @type {Node} */ (['value', value])), /** @type {Node} */ (['block', statement[1].body])]),
            ...exitValues(node[1].exit).map(value => /** @type {Node} */ (['value', value])),
            ...(node[1].exit[0] === 'loop' ? [/** @type {const} */ (['block', node[1].exit[1].body])] : []),
        ]
    }
    const value = node[1]
    if (!(value instanceof Array) || value[0] === 'ref') { return [] }
    if (value[0] === 'function') { return [...value[1].captures.map(capture => /** @type {Node} */ (['value', capture.value])), ['block', value[1].body]] }
    if (value[0] === 'block') { return [['block', value[1]]] }
    if (value[0] === 'if') { return [['value', value[1]], ['block', value[2]], ['block', value[3]]] }
    return operatorOperands(value).map(value => ['value', value])
}

/** @type {(dependencies: ById<readonly BindingId[]>, roots: readonly BindingId[]) => { readonly order: readonly BindingId[]; readonly ids: Ids }} */
const closure = (dependencies, roots) => {
    let pending = prepend(roots, null)
    /** @type {Stack<BindingId>} */
    let order = null
    /** @type {Ids} */
    let ids = null
    while (pending !== null) {
        const { first: id, tail } = pending
        pending = tail
        if (idHas(ids, id)) { continue }
        ids = idSet(ids, id, true)
        order = { top: id, rest: order }
        pending = prepend(idGet(dependencies, id) ?? [], pending)
    }
    return { order: fromBottom(order), ids }
}

/** Reads of preceding operands stay before the selected execution barrier. @type {(parts: readonly Summary[], divergent?: boolean) => readonly BindingId[]} */
const prefixReads = (parts, divergent = false) => {
    const barrier = parts.findIndex(part => part.diverges || !divergent && part.fails)
    return (barrier < 0 ? parts : parts.slice(0, barrier + 1)).flatMap(part => divergent ? part.demand : part.prefix)
}

/** Calls, runtime operators, coercions, and computed keys can invoke functions. @type {(value: Operator<Value>) => boolean} */
const invokes = value => {
    if (value[0] === '()' || value[0] === '?.()' || value[0] === 'Boolean') { return true }
    if ((value[0] === '.' || value[0] === '?.' || value[0] === 'memberPresent') && value[2] instanceof Array) { return true }
    if (value[0] === 'object' && value[1].some(entry => entry[0] === ':' && typeof entry[1] !== 'string')) { return true }
    if (value.length > 1 && !['array', 'object', '.', '?.', 'memberPresent', '?:', '&&', '||', '??', ',', '!', 'typeof', '===', '!==', 'instanceof', 'throw'].includes(value[0])
        && operatorOperands(value).some(operand => operand instanceof Array)) { return true }
    /** @type {Step<Value> | undefined} */
    let next = (value[0] === '.' || value[0] === '?.') && value.length === 4 ? /** @type {import('../../js/ast/types.ts')._ContinuedAccess<Value>} */ (value)[3] : undefined
    while (next !== undefined) {
        if (next[0] !== '|.' || next[1] instanceof Array) { return true }
        next = next[2]
    }
    return false
}

/** Expansion and key conversion execute before the following operand. @type {(value: Operator<Value>, divergent?: boolean) => number} */
const prefixEnd = (value, divergent = false) => {
    if (value[0] === 'array' || value[0] === '()') {
        const offset = value[0] === 'array' ? 0 : 1
        const items = value[0] === 'array' ? value[1] : value[2]
        const spread = items.findIndex(isSpread)
        return divergent || spread < 0 ? Infinity : offset + spread + 1
    }
    if (value[0] === 'object') {
        let offset = 0
        for (const entry of value[1]) {
            if (entry[0] === '...') {
                if (!divergent) { return offset + 1 }
                offset += 1
            } else {
                if (typeof entry[1] !== 'string') { return offset + 1 }
                offset += 2
            }
        }
    }
    return Infinity
}

/** @type {(id: BindingId) => _Demand} */
const enter = id => ['enter', id]

/**
 * A deferred or substituted graph read can execute work before later reads.
 * `walked` holds the ids earlier walks met, and whether each leads to work:
 * one that does ends this walk, and any other is passed over, so that the
 * references are only those no earlier walk met.
 * @type {(dependencies: ById<readonly BindingId[]>, opaque: Ids, roots: readonly BindingId[], walked?: ById<boolean>) => { readonly references: readonly BindingId[]; readonly work: boolean; readonly walked: ById<boolean> }}
 */
const firstDemands = (dependencies, opaque, roots, walked = null) => {
    let pending = prepend(roots.map(enter), null)
    /** @type {Stack<BindingId>} */
    let references = null
    let work = false
    while (!work && pending !== null) {
        const { first: [kind, id], tail } = pending
        pending = tail
        if (kind === 'leave') { continue }
        const known = kind === 'work' ? true : idGet(walked, id)
        if (known !== undefined) {
            work = known
            continue
        }
        walked = idSet(walked, id, false)
        references = { top: id, rest: references }
        const reads = idGet(dependencies, id) ?? []
        const isOpaque = idHas(opaque, id)
        if (reads.length === 0 && !isOpaque) { continue }
        /** @type {Link<_Demand>} */
        const leave = { first: ['leave', id], tail: pending }
        pending = prepend(reads.map(enter), isOpaque ? { first: ['work', id], tail: leave } : leave)
    }
    // Every id still open when the walk met work leads to it.
    while (pending !== null) {
        const { first: [kind, id], tail } = pending
        pending = tail
        if (kind === 'leave') { walked = idSet(walked, id, true) }
    }
    return { references: fromBottom(references), work, walked }
}

/** @type {_Pending} */
const nonePending = { failing: null, diverging: null }

/**
 * Keep failures ordered around divergence and distinct explicit thrown values.
 *
 * Every step leaves no pending computation that its walks met: what they read
 * is consumed, and work forces the rest. A computation that becomes pending
 * later is not read by an id defined before it. So the ids earlier steps
 * walked name nothing pending, and one walk of each is enough.
 *
 * @type {(scope: OrderScope, pending: _Pending, value: Pick<Summary, 'prefix' | 'demand' | 'fails' | 'diverges'>) => { readonly scope: OrderScope; readonly pending: _Pending; readonly required: readonly BindingId[]; readonly fails: boolean; readonly diverges: boolean }}
 */
const orderedStep = (scope, pending, value) => {
    const first = firstDemands(scope.reads, scope.opaque, value.prefix, scope.readsWalked)
    const beforeDivergence = firstDemands(scope.demands, scope.deferred, value.demand, scope.demandsWalked)
    const { fails: mayFail, diverges: mayDiverge } = value
    const fails = mayFail || first.work
    const diverges = mayDiverge || beforeDivergence.work
    // Work that diverges forces all before it, so one diverging computation
    // is pending at most, and reading any of its results consumes it.
    const divergingRead = first.references.some(id => idHas(pending.diverging, id))
    const failingRead = beforeDivergence.references.filter(id => idHas(pending.failing, id))
    const diverging = divergingRead ? null : pending.diverging
    const failing = failingRead.reduce(idRemove, pending.failing)
    return {
        scope: { ...scope, readsWalked: first.walked, demandsWalked: beforeDivergence.walked },
        pending: diverges ? nonePending : { failing, diverging: fails ? null : diverging },
        required: diverges ? [...idsOf(failing), ...idsOf(diverging)] : fails ? idsOf(diverging) : [],
        fails: fails || divergingRead || failingRead.length !== 0,
        diverges: diverges || divergingRead,
    }
}

/** The computation of `bindings` waits for the next work. @type {(pending: _Pending, bindings: readonly BindingId[], diverges: boolean) => _Pending} */
const waiting = (pending, bindings, diverges) => diverges
    ? { ...pending, diverging: idsWith(null, bindings) }
    : { ...pending, failing: idsWith(pending.failing, bindings) }

/** The groups in the order they were pushed, as one list. @type {(groups: Stack<readonly BindingId[]>) => readonly BindingId[]} */
const flattened = groups => fromBottom(groups).flatMap(ids => ids)

/** @type {(ids: readonly BindingId[], value: Value) => number} */
const peerIndex = (ids, value) => value instanceof Array && value[0] === 'ref' ? ids.indexOf(value[1]) : -1

/** @type {(node: Node, parts: readonly Summary[], external: Ids) => Summary} */
const summary = (node, parts, external) => {
    /** @type {Summary} */
    const empty = { references: [], required: null, reached: null, entry: null, returns: false, normal: true, prefix: [], demand: [], fails: false, diverges: false }
    if (node[0] === 'value') {
        const value = node[1]
        if (!(value instanceof Array)) { return empty }
        if (value[0] === 'ref') { return { ...empty, references: [value[1]], prefix: [value[1]], demand: [value[1]], fails: idHas(external, value[1]), diverges: idHas(external, value[1]) } }
        if (value[0] === 'function') {
            const group = value[1].group
            const captures = group === undefined ? parts.slice(0, -1) : parts.slice(0, -1).filter((_, i) => peerIndex(group, value[1].captures[Number(i)].value) < 0)
            return { ...empty, references: captures.flatMap(part => part.references), prefix: prefixReads(captures), demand: prefixReads(captures, true), fails: captures.some(part => part.fails), diverges: captures.some(part => part.diverges) }
        }
        if (value[0] === 'block') { return { ...empty, references: parts[0].references, prefix: parts[0].prefix, demand: parts[0].demand, fails: parts[0].fails, diverges: parts[0].diverges } }
        if (value[0] === 'if') { return { ...empty, references: parts[0].references, prefix: parts[0].prefix, demand: parts[0].demand, fails: parts.some(part => part.fails), diverges: parts.some(part => part.diverges) } }
        const eager = parts.filter((_, index) => !isLazyOperand(value, index))
        const end = prefixEnd(value)
        const demandEnd = prefixEnd(value, true)
        const numeric = ['+', '-', '*', '/', '%', '**', '~', '&', '|', '^', '<<', '>>', '>>>', '<', '<=', '>', '>=', 'Number', 'String'].includes(value[0]) && operatorOperands(value).every(operand => typeof operand === 'number')
        const total = value.length === 1 || numeric || ['!', 'typeof', '===', '!==', 'instanceof', ',', '?:', '&&', '||', '??'].includes(value[0])
            || value[0] === 'array' && value[1].every(item => !(item instanceof Array) || item[0] !== '...')
            || value[0] === 'object' && value[1].every(entry => entry[0] === ':' && typeof entry[1] === 'string')
        return { ...empty, references: eager.flatMap(part => part.references), prefix: prefixReads(parts.filter((_, index) => index < end && !isLazyOperand(value, index))), demand: prefixReads(parts.filter((_, index) => index < demandEnd && !isLazyOperand(value, index)), true), fails: !total || parts.some(part => part.fails), diverges: invokes(value) || parts.some(part => part.diverges) }
    }
    /** @type {ById<readonly BindingId[]>} */
    let relations = null
    /** @type {OrderScope} */
    let orderScope = { reads: null, opaque: external, readsWalked: null, demands: null, deferred: external, demandsWalked: null }
    /** @type {Stack<readonly BindingId[]>} */
    let required = null
    /** @type {Stack<readonly BindingId[]>} */
    let entry = null
    let entering = true
    let position = 0
    let active = 0
    let returns = false
    let normal = true
    let pending = nonePending
    /** @type {Stack<readonly BindingId[]>} */
    let ordered = null
    /** @type {Stack<Summary>} */
    let executions = null
    for (const statement of node[1].statements) {
        if (!normal) { break }
        active += 1
        const part = parts[Number(position)]
        if (statement[0] === 'define') {
            relations = idSet(relations, statement[1], part.references)
            orderScope = { ...orderScope, reads: idSet(orderScope.reads, statement[1], part.prefix), demands: idSet(orderScope.demands, statement[1], part.demand) }
            if (statement[3] === 'required') {
                required = { top: part.references, rest: required }
                if (entering) { entry = { top: part.references, rest: entry } }
                const order = orderedStep(orderScope, pending, part)
                pending = order.fails || order.diverges ? waiting(order.pending, [statement[1]], order.diverges) : order.pending
                orderScope = order.scope
                ordered = { top: order.required, rest: ordered }
                executions = { top: { ...part, fails: order.fails, diverges: order.diverges }, rest: executions }
            } else if (part.fails || part.diverges) {
                orderScope = { ...orderScope, opaque: idSet(orderScope.opaque, statement[1], true), deferred: part.diverges ? idSet(orderScope.deferred, statement[1], true) : orderScope.deferred }
            }
            position += 1
        } else if (statement[0] === 'block') {
            const order = orderedStep(orderScope, pending, part)
            pending = order.pending
            orderScope = order.scope
            ordered = { top: order.required, rest: ordered }
            executions = { top: { ...part, fails: order.fails, diverges: order.diverges }, rest: executions }
            required = { top: part.references, rest: required }
            if (entering) {
                entry = { top: part.references.filter(binding => idHas(part.entry, binding)), rest: entry }
            }
            entering = false
            returns = returns || part.returns
            normal = part.normal
            position += 1
        } else if (statement[0] === 'if') {
            const arms = parts.slice(position + 1, position + 3)
            const execution = /** @type {Summary} */ ({ ...part, fails: part.fails || arms.some(part => part.fails), diverges: part.diverges || arms.some(part => part.diverges) })
            const order = orderedStep(orderScope, pending, execution)
            pending = order.pending
            orderScope = order.scope
            ordered = { top: order.required, rest: ordered }
            executions = { top: execution, rest: executions }
            required = { top: part.references, rest: required }
            if (entering) { entry = { top: part.references, rest: entry } }
            entering = false
            returns = returns || parts[Number(position + 1)].returns || parts[Number(position + 2)].returns
            normal = parts[Number(position + 1)].normal || parts[Number(position + 2)].normal
            position += 3
        } else {
            const length = statement[1].initial.length
            /** @type {readonly BindingId[]} */
            const references = [...parts.slice(position, position + length).flatMap(part => part.references), ...freeLoopBindings(statement[1])]
            /** @type {readonly BindingId[]} */
            const prefix = [...freeLoopBindings(statement[1]), ...prefixReads(parts.slice(position, position + length))]
            /** @type {readonly BindingId[]} */
            const demand = [...freeLoopBindings(statement[1]), ...prefixReads(parts.slice(position, position + length), true)]
            /** @type {Summary} */
            const execution = { ...empty, prefix, demand, fails: true, diverges: true }
            const order = orderedStep(orderScope, pending, execution)
            pending = waiting(order.pending, statement[1].results, true)
            orderScope = order.scope
            ordered = { top: order.required, rest: ordered }
            executions = { top: execution, rest: executions }
            required = { top: references, rest: required }
            if (entering) { entry = { top: references, rest: entry } }
            position += length + 1
        }
    }
    const exit = node[1].exit
    const terminalLoop = exit[0] === 'loop' ? exit[1] : null
    const end = parts.length - (terminalLoop === null ? 0 : 1)
    const exits = parts.slice(end - exitValues(exit).length, end)
    const free = terminalLoop === null ? [] : freeLoopBindings(terminalLoop)
    /** @type {readonly BindingId[]} */
    const references = [...exits.flatMap(part => part.references), ...free]
    /** @type {readonly Summary[]} */
    const tail = terminalLoop === null ? exits : [{ ...empty, references, prefix: [...free, ...prefixReads(exits)], demand: [...free, ...prefixReads(exits, true)],
        normal: false, returns: parts[Number(parts.length - 1)].returns, fails: true, diverges: true }]
    const terminal = orderedStep(orderScope, pending, { prefix: prefixReads(tail), demand: prefixReads(tail, true),
        fails: exit[0] === 'throw' || tail.some(part => part.fails), diverges: exit[0] === 'throw' || tail.some(part => part.diverges) })
    const reached = closure(relations, [...(normal ? references : []), ...flattened(required)])
    const unused = node[1].statements.slice(0, active).flatMap(statement => statement[0] === 'define' && statement[3] === 'required' && !idHas(reached.ids, statement[1]) ? [statement[1]] : [])
    const local = relations
    /** @type {readonly Summary[]} */
    const execution = [...fromBottom(executions), ...tail]
    return {
        references: reached.order.filter(id => !idHas(local, id)),
        required: idsWith(null, [...flattened(ordered), ...terminal.required, ...unused]),
        reached: reached.ids,
        entry: closure(relations, [...flattened(entry), ...(entering ? references : [])]).ids,
        returns: returns || (normal && (exit[0] === 'return' || terminalLoop !== null && parts[Number(parts.length - 1)].returns)),
        normal: normal && exit[0] === 'yield',
        prefix: firstDemands(orderScope.reads, orderScope.opaque, prefixReads(execution)).references.filter(id => !idHas(local, id)),
        demand: firstDemands(orderScope.demands, orderScope.deferred, prefixReads(execution, true)).references.filter(id => !idHas(local, id)),
        fails: execution.some(part => part.fails) || terminal.fails,
        diverges: execution.some(part => part.diverges) || terminal.diverges,
    }
}

/**
 * Immutable postorder dependency facts. Result blocks resolve local definition
 * chains once; enclosing values read their external dependencies directly.
 * The walk includes skipped regions so later lowering has their own facts.
 * @type {(root: Node, known?: Summaries, external?: readonly BindingId[]) => Summaries}
 */
const summaries = (root, known = noEntries, external = []) => {
    const substituted = idsWith(null, external)
    /** @type {Link<Visit> | null} */
    let work = { first: ['enter', root], tail: null }
    /** @type {Link<Summary> | null} */
    let results = null
    /** @type {List<readonly [Node[1], Summary]>} */
    let entries = null
    while (work !== null) {
        const visit = work.first
        work = work.tail
        if (visit[0] === 'enter') {
            const prior = mapGet(known, visit[1][1])
            if (prior !== undefined) { results = { first: prior, tail: results }; continue }
            const nested = children(visit[1])
            work = prepend(nested.map(node => /** @type {Visit} */ (['enter', node])), { first: ['finish', visit[1], nested], tail: work })
            continue
        }
        /** @type {List<Summary>} */
        let parts = null
        for (const _ of visit[2]) {
            const result = assertNotNullish(results)
            results = result.tail
            parts = { first: result.first, tail: parts }
        }
        const value = summary(visit[1], toArray(parts), substituted)
        results = { first: value, tail: results }
        entries = { first: [visit[1][1], value], tail: entries }
    }
    return mapOf(toArray(entries))
}

/** The summaries with those of a further root. @type {(known: Summaries, added: Summaries) => Summaries} */
const withSummaries = (known, added) => mapEntries(added).reduce((/** @type {Summaries} */ all, [node, value]) => mapSet(all, node, value), known)

/** @type {(block: Block, context: Context) => Summary} */
const blockSummary = (block, context) => mapGet(context.summaries, block) ?? assertNotNullish(mapGet(summaries(['block', block], context.summaries, context.external), block))

/** @type {(valueTask: _ValueTask, input: readonly Value[], context: Context) => Task<readonly Lowered[]>} */
const lowerValues = (valueTask, input, context) => {
    /** @type {(index: number, values: List<Lowered>) => Task<readonly Lowered[]>} */
    const each = (index, values) => call(() => index === input.length ? done(toArray(values).toReversed())
        : bind(valueTask(input[Number(index)], context), value => each(index + 1, { first: value, tail: values })))
    return each(0, null)
}

/** The canonical scalar invocation loop reuses its owning function. @type {(blockTask: _BlockTask, valueTask: _ValueTask, fn: FastFunction, loop: Loop, context: Context, self: Exp) => Task<Lowered>} */
const scalarRoot = (blockTask, valueTask, fn, loop, context, self) => call(() => {
    const parts = assertNotNullish(scalarLoopOf(loop))
    /** @type {(index: number, scope: Scope) => Task<Lowered>} */
    const aliases = (index, scope) => call(() => {
        if (index < fn.body.statements.length - 1) {
            const alias = /** @type {Definition} */ (fn.body.statements[Number(index)])
            return bind(valueTask(alias[2], { ...context, scope }), value => aliases(index + 1, scopeOf([[alias[1], value.exp]], scope)))
        }
        return bind(valueTask(loop.initial[0], { ...context, scope }), parameter => {
            const inner = { ...context, scope: scopeOf([[loop.parameters[0], parameter.exp]], scope) }
            return bind(valueTask(parts.condition, inner), condition =>
                bind(blockTask(parts.step, { ...inner, transfer: { kind: 'scalar', self } }), step =>
                    done({ exp: ['?:', condition.exp, anchored(step), parameter.exp], anchors: [...parameter.anchors, ...condition.anchors] })))
        })
    })
    return aliases(0, context.scope)
})

/**
 * {@link exitLoops}, unless a self tail call would then cross a loop. A self
 * tail call that follows a loop is the function's own, and the shared
 * tail-loop recovery makes a `while` of it; moved into the loop's break it
 * would be the helper's, relayed to the invocation as a packet. Such a
 * function keeps its loops as statements, and so does one that is its
 * invocation loop already.
 * @type {(owning: _Owning) => Task<_Owning>}
 */
const exitedTask = owning => {
    if (owning.root !== null) { return done(owning) }
    const exited = exitLoops(owning.fn)
    return exited === owning.fn ? done(owning) : bind(_owningTailCallsTask(exited), moved => done(moved.root === null ? moved : owning))
}

/**
 * A function as graph construction reads it. Each pass it goes through
 * numbers the bindings it makes from the supply of the one run, so no two
 * of them, in this function or another, have one number. Exported, as its
 * `_` says, for the proof that reads the bindings a preparation makes.
 * @type {(source: FastFunction) => Task<FastFunction>}
 */
export const _prepareFunction = source => call(() => {
    if (source.parameters.length > maxLength) { throw 'a function exceeds the fixed-parameter limit' }
    return bind(liftReturnsTask(source.body, source.target), raw =>
        bind(normalizeMemoTask(_forwardReturns(raw, source.target), [], source.target, source.self), memoized =>
            bind(_owningTailCallsTask(memoized === source.body ? source : { ...source, body: memoized }), unmoved => bind(exitedTask(unmoved), owning => {
                const prepared = owning.fn
                const originalScalar = rootLoopOf(prepared)
                const originalRoot = owning.root ?? (originalScalar !== null && scalarLoopOf(originalScalar) !== null ? originalScalar : invocationRootOf(prepared))
                return bind(completeTransfersTask(prepared, originalRoot), normalized => {
                    const scalar = rootLoopOf(normalized)
                    const matched = scalar !== null && scalarLoopOf(scalar) !== null ? null : invocationRootOf(normalized)
                    if (owning.root === null && matched === null) { return done(normalized) }
                    // the self a resolved root reads, where the function has none
                    return bind(fresh(), self => done(owning.root !== null ? _directOwningInvocationRoot(normalized, owning.root.target, self)
                        : directInvocationRoot(normalized, assertNotNullish(matched), self)))
                })
            }))))
})

/** {@link _prepareFunction} of each function in order. @type {(sources: readonly FastFunction[]) => Task<readonly FastFunction[]>} */
const prepareFunctions = sources => {
    /** @type {(index: number, prepared: List<FastFunction>) => Task<readonly FastFunction[]>} */
    const each = (index, prepared) => call(() => index === sources.length ? done(toArray(prepared).toReversed())
        : bind(_prepareFunction(sources[Number(index)]), fn => each(index + 1, { first: fn, tail: prepared })))
    return each(0, null)
}

/** Lay out all eager captures once. Only operations need frame slots.
 * @type {(captures: readonly Lowered[]) => { readonly captured: readonly Exp[]; readonly slots: readonly ExpOp[]; readonly anchors: readonly Exp[] }}
 */
const captureFrame = captures => {
    const placed = orderedOperands(captures, values => ['[]', values])
    const values = assertNotNullish(entry(placed, 'values'))
    const candidates = values.filter(exp => exp instanceof Array)
    const slots = candidates.filter((node, i) => candidates.findIndex(other => sameCapture(other, node)) === i)
    return { captured: values, slots, anchors: placed.anchors }
}

/** Each invocation scope has its own read nodes, including when several bodies share a frame.
 * @type {(blockTask: _BlockTask, valueTask: _ValueTask, source: FastFunction, fn: FastFunction, captures: Environment, self: Exp, context: Context) => Task<GroupMember>}
 */
const functionBody = (blockTask, valueTask, source, fn, captures, self, context) => {
    /** @type {Environment} */
    const inner = [
        ...fn.parameters.map((id, i) => /** @type {const} */ ([id, ['arg', i]])),
        ...(fn.rest === null ? [] : [/** @type {const} */ ([fn.rest, ['rest']])]),
        ...(fn.self === null ? [] : [/** @type {const} */ ([fn.self, self])]),
        ...captures,
    ]
    const known = context.external.length === 0 ? context.summaries : noEntries
    /** @type {Context} */
    const local = { ...context, external: [], summaries: fn === source && context.external.length === 0 ? known : withSummaries(known, summaries(['block', fn.body], known)), scope: scopeOf(inner), transfer: { kind: 'default' }, functionTarget: fn.target, memoPrepared: true }
    const root = rootLoopOf(fn)
    const length = lengthOf(fn)
    // A rest array starts after the parameters, and the node's `length`
    // says only where the first of them past it is: the ones between the
    // two are its `option`. A function with no rest array has none, its
    // parameters past the `length` being the arguments they are read as:
    // a rest binding is one the body reads, a producer pruning one it
    // does not, so a function written with an `option` reads `['rest']`,
    // as `checked` requires.
    const option = fn.rest === null || fn.parameters.length === length ? undefined : fn.parameters.length - length
    return bind(root === null ? blockTask(fn.body, local) : scalarRoot(blockTask, valueTask, fn, root, local, self), body =>
        done(member(length, anchored(body), option)))
}

/** @type {(exp: Exp, slots: readonly ExpOp[], reads: readonly Exp[]) => Exp} */
const frameRead = (exp, slots, reads) => exp instanceof Array ? reads[Number(slots.findIndex(slot => sameCapture(slot, exp)))] : exp

/** @type {(blockTask: _BlockTask, valueTask: _ValueTask, fn: FastFunction, context: Context) => Task<Lowered>} */
const functionValue = (blockTask, valueTask, source, context) => bind(_prepareFunction(source), fn => {
    return bind(lowerValues(valueTask, fn.captures.map(capture => capture.value), { ...context, transfer: { kind: 'default' } }), captures => {
        const frame = captureFrame(captures)
        const reads = frame.slots.map((_, i) => /** @type {Exp} */ (['frame', i]))
        const bindings = fn.captures.map((capture, i) => /** @type {const} */ ([capture.binding, frameRead(frame.captured[Number(i)], frame.slots, reads)]))
        return bind(functionBody(blockTask, valueTask, source, fn, bindings, ['self'], context), ([arity, body, option]) =>
            done({ exp: arrow(arity, frame.slots, body, option), anchors: frame.anchors }))
    })
})

/** Peer captures are reads of the member's own group. All other captures are
 * evaluated at the declaration site, in member and capture order.
 * @type {(blockTask: _BlockTask, valueTask: _ValueTask, statements: readonly Statement[], start: number, ids: readonly BindingId[], context: Context) => Task<{ readonly scope: Scope; readonly anchors: readonly Exp[] }>}
 */
const groupTask = (blockTask, valueTask, statements, start, ids, context) => {
    const sources = ids.map((id, i) => {
        const definition = statements[Number(start + i)]
        assert(definition[0] === 'define' && definition[1] === id && definition[2] instanceof Array && definition[2][0] === 'function')
        return definition[2][1]
    })
    return bind(prepareFunctions(sources), functions => {
        const external = functions.flatMap(fn => fn.captures.filter(capture => peerIndex(ids, capture.value) < 0))
        return bind(lowerValues(valueTask, external.map(capture => capture.value), { ...context, transfer: { kind: 'default' } }), values => {
            const frame = captureFrame(values)
            /** @type {(index: number, offset: number, bodies: List<GroupMember>) => Task<{ readonly scope: Scope; readonly anchors: readonly Exp[] }>} */
            const each = (index, offset, bodies) => call(() => {
                if (index === ids.length) {
                    /** @type {Group} */
                    const group = ['group', frame.slots, toArray(bodies).toReversed()]
                    return done({ scope: scopeOf(ids.map((id, i) => [id, ['fn', group, i]]), context.scope), anchors: [...frame.anchors, ...frame.slots] })
                }
                const fn = functions[Number(index)]
                const peers = ids.map((_, i) => /** @type {Exp} */ (['self', i]))
                const reads = frame.slots.map((_, i) => /** @type {Exp} */ (['frame', i]))
                /** @type {Environment} */
                let bindings = []
                let next = offset
                for (const capture of fn.captures) {
                    const peer = peerIndex(ids, capture.value)
                    const value = peer >= 0 ? peers[Number(peer)] : frameRead(frame.captured[Number(next)], frame.slots, reads)
                    if (peer < 0) { next += 1 }
                    bindings = [...bindings, [capture.binding, value]]
                }
                const following = next
                return bind(functionBody(blockTask, valueTask, sources[Number(index)], fn, bindings, peers[Number(index)], context), body =>
                    each(index + 1, following, { first: body, tail: bodies }))
            })
            return each(0, 0, null)
        })
    })
}

/** A call of the first value with the rest as its arguments. @type {(values: readonly Exp[]) => Exp} */
const invoke = values => ['()', values[0], values.slice(1)]

/** Memo admission leaves only established values to capture. @type {(blockTask: _BlockTask, valueTask: _ValueTask, loop: Loop, context: Context) => Task<{ readonly value: Lowered; readonly bindings: Environment; readonly results: readonly BindingId[] }>} */
const loopTask = (blockTask, valueTask, loop, context) => call(() => {
    const fold = loop.fold
    if (fold !== undefined) {
        return bind(fresh(), state => bind(functionValue(blockTask, valueTask, foldStep(loop, state), context), step =>
            bind(valueTask(['array', loop.initial], context), initial => {
                const iteration = /** @type {Exp} */ (['=>', 2, [step.exp], ['()', ['frame', 0], [true, ['arg', 0], ['arg', 1]]]])
                const completion = /** @type {Exp} */ (['=>', 1, [step.exp], ['.', ['()', ['frame', 0], [false, ['undefined'], ['arg', 0]]], 1]])
                const value = /** @type {Lowered} */ ({
                    exp: ['tryFold', iteration, completion, lookup(context.scope, fold.source), anchored(initial)],
                    anchors: step.anchors,
                })
                return done({ value, results: loop.results, bindings: loop.results.map((binding, i) => [binding, ['.', value.exp, i]]) })
            })))
    }
    const state = invariantState(loop, [...lazyBindings(context.scope), ...context.external])
    return bind(lowerValues(valueTask, state.aliases.map(alias => alias.value), context), aliases => {
        const local = /** @type {Context} */ ({ ...context, scope: scopeOf(state.aliases.map((alias, index) => [alias.parameter, aliases[Number(index)].exp]), context.scope) })
        const scalar = scalarLoopOf(state.loop) !== null
        // State values travel as the helper's arguments, up to the
        // function-length limit; wider state travels as one array.
        const direct = !scalar && state.loop.parameters.length <= maxLength
        const single = scalar || direct && state.loop.results.length === 1
        // a helper's argument, state and result bindings are its own
        return bind(scalar ? done(0) : fresh(direct ? 1 : aggregateWidth), next => {
            const helper = scalar ? scalarHelper(state.loop) : direct ? argumentHelper(state.loop, next) : aggregateHelper(state.loop, next)
            return bind(functionValue(blockTask, valueTask, helper, local), fn =>
                bind(lowerValues(valueTask, scalar || direct ? state.loop.initial : [['array', state.loop.initial]], local), initial => {
                    // An optimized-away source read can leave an invariant entry
                    // outside the helper's captures. Its required demand remains.
                    const demanded = state.aliases.flatMap((alias, index) => {
                        const value = aliases[Number(index)].exp
                        return !(value instanceof Array) || initial.some(entry => entry.exp === value) || helper.captures.some(capture => capture.binding === alias.parameter) ? [] : [value]
                    })
                    const placed = orderedOperands([fn, ...initial], invoke)
                    /** @type {Lowered} */
                    const value = { exp: invoke(assertNotNullish(entry(placed, 'values'))), anchors: [...demanded, ...placed.anchors] }
                    return done({ value, results: state.loop.results, bindings: [
                        ...state.loop.results.map((binding, i) => /** @type {Environment[number]} */ ([binding, single ? value.exp : ['.', value.exp, i]])),
                        ...state.aliases.map((alias, index) => /** @type {Environment[number]} */ ([alias.result, aliases[Number(index)].exp])),
                    ] })
                }))
        })
    })
})
/** @type {(source: Operator<Value>, values: readonly Lowered[]) => Lowered} */
const combined = (source, values) => {
    if (source[0] === ',') {
        const before = values.slice(0, -1).flatMap(value => value.exp instanceof Array ? [...value.anchors, value.exp] : value.anchors)
        const last = values[Number(values.length - 1)]
        return { exp: last.exp, anchors: [...before, ...last.anchors] }
    }
    /** @type {(values: readonly Exp[]) => Exp} */
    const construct = values => {
        const mapped = mapOperator((_, index) => values[Number(index)])(source)
        if (mapped[0] === 'array') { return ['[]', mapped[1]] }
        if (mapped[0] === 'object') { return ['{}', mapped[1]] }
        if (mapped[0] === '-' && mapped.length === 2 && (typeof mapped[1] === 'number' || typeof mapped[1] === 'bigint')) { return -mapped[1] }
        return /** @type {Exp} */ (mapped)
    }
    const placed = orderedOperands(values.map((value, index) => isLazyOperand(source, index) ? plain(anchored(value)) : value), construct)
    return { exp: construct(assertNotNullish(entry(placed, 'values'))), anchors: placed.anchors }
}

/** Operand owners retain completion boundaries; eager memo planning runs once. @type {(blockTask: _BlockTask, block: Block, context: Context, normalize?: boolean) => Task<Lowered>} */
const regionTask = (blockTask, block, context, normalize = false) => call(() => {
    if (block.exit[0] !== 'yield' && block.exit[0] !== 'throw' && block.exit[0] !== 'loop') { throw 'nonlocal transfers in value regions require structured completion lowering' }
    if (!normalize) { return blockTask(block, context) }
    return bind(context.memoPrepared ? done(block) : normalizeMemoTask(block, lazyBindings(context.scope)), memoized => {
        if (memoized !== block && context.transfer.kind !== 'default') { throw 'memo normalization requires the default transfer owner' }
        return bind(completeBlockTransfersTask(memoized), normalized => blockTask(normalized, { ...context,
            functionTarget: null,
            memoPrepared: true,
            summaries: normalized === block ? context.summaries : withSummaries(context.summaries, summaries(['block', normalized], context.summaries, context.external)),
        }))
    })
})

/** @type {(blockTask: _BlockTask, valueTask: _ValueTask, condition: Value, then: Block, otherwise: Block, context: Context, normalize?: boolean) => Task<Lowered>} */
const conditional = (blockTask, valueTask, condition, then, otherwise, context, normalize = false) => call(() => bind(valueTask(condition, context), test =>
    bind(regionTask(blockTask, then, context, normalize), a => bind(regionTask(blockTask, otherwise, context, normalize), b =>
        done({ exp: ['?:', test.exp, anchored(a), anchored(b)], anchors: test.anchors })))))

/** Lower nested values through their owning block task. @type {(blockTask: _BlockTask) => _ValueTask} */
const valueTaskWith = blockTask => {
    /** @type {_ValueTask} */
    const valueTask = (root, context) => call(() => {
        if (root === undefined) { return done(plain(['undefined'])) }
        if (root === null || typeof root !== 'object') { return done(plain(root)) }
        if (root[0] === 'ref') { return done(plain(lookup(context.scope, root[1]))) }
        if (root[0] === 'function') { return functionValue(blockTask, valueTask, root[1], context) }
        if (root[0] === 'block') { return regionTask(blockTask, root[1], context, true) }
        if (root[0] === 'if') { return conditional(blockTask, valueTask, root[1], root[2], root[3], context, true) }
        // A direct member callee retains its receiver and lookup boundary.
        // Wrapped member values remain detached ordinary calls.
        if (root[0] === '()' && root[1] instanceof Array && root[1][0] === '.' && root[1].length === 3) {
            return valueTask(['.', root[1][1], root[1][2], ['|()', root[2]]], context)
        }
        return bind(lowerValues(valueTask, operatorOperands(root), context), values => done(combined(root, values)))
    })
    return valueTask
}

/** One result stays scalar; other signatures use their declared order. @type {(values: readonly Lowered[]) => Lowered} */
const resultsValue = values => {
    if (values.length === 1) { return values[0] }
    const placed = orderedOperands(values, values => ['[]', values])
    return { exp: ['[]', assertNotNullish(entry(placed, 'values'))], anchors: placed.anchors }
}

/** @type {(blockTask: _BlockTask, valueTask: _ValueTask, exit: Exit, context: Context) => Task<Lowered>} */
const transferTask = (blockTask, valueTask, exit, context) => call(() => {
    if (exit[0] === 'loop') { return bind(loopTask(blockTask, valueTask, exit[1], context), result => done(result.value)) }
    const owner = context.transfer
    if (owner.kind === 'custom') { return done(owner.transfer(exit, environmentOf(context.scope))) }
    if (owner.kind === 'scalar' && exit[0] !== 'yield' && exit[0] !== 'throw') {
        // scalarLoopOf admits the owning continue here; no other nonlocal
        // transfer can reach a scalar step in this baseline domain.
        const continued = /** @type {Extract<Exit, readonly ['continue', ...unknown[]]>} */ (exit)
        return bind(valueTask(continued[2][0], context), next => done({ exp: ['()', owner.self, [next.exp]], anchors: next.anchors }))
    }
    const plainContext = { ...context, transfer: /** @type {ExitOwner} */ ({ kind: 'default' }) }
    if (exit[0] === 'yield') { return bind(lowerValues(valueTask, exit[1], plainContext), values => done(resultsValue(values))) }
    if (exit[0] === 'return') { return valueTask(exit[2], plainContext) }
    if (exit[0] === 'throw') { return bind(valueTask(exit[1], plainContext), value => done({ exp: ['throw', value.exp], anchors: value.anchors })) }
    throw 'a loop transfer requires its owning loop'
})

/** Bind ordered results without changing their established identity. @type {(bindings: readonly BindingId[], exp: Exp) => Environment} */
const resultBindings = (bindings, exp) => bindings.map((binding, i) => [binding, bindings.length === 1 ? exp : ['.', exp, i]])

/** Deferred initializers plan their own regions; control paths anchor required work. @type {(valueTask: _ValueTask, statement: Definition, context: Context, required: Ids, eager?: boolean) => Task<{ readonly scope: Scope; readonly anchors: readonly Exp[] }>} */
const definitionTask = (valueTask, statement, context, required, eager = false) => bind(valueTask(statement[2], statement[3] === 'lazy' ? { ...context, memoPrepared: false } : context), value => {
    const initializer = statement[2]
    const deferred = statement[3] === 'lazy' && initializer !== null && typeof initializer === 'object'
        && (initializer[0] !== 'ref' || lazyBinding(context.scope, initializer[1]))
    const scope = scopeOf([deferred ? [statement[1], anchored(value), 'lazy'] : [statement[1], statement[3] === 'lazy' ? anchored(value) : value.exp]], context.scope)
    const anchors = statement[3] === 'required' ? [...value.anchors, ...(eager || idHas(required, statement[1]) ? [value.exp] : [])] : []
    return done({ scope, anchors })
})

/** Established invariant result aliases do not demand the helper itself. @type {(results: readonly BindingId[], value: Lowered, reached: Ids, eager?: boolean) => readonly Exp[]} */
const loopAnchors = (results, value, reached, eager = false) => [...value.anchors, ...(eager || !results.some(binding => idHas(reached, binding)) ? [value.exp] : [])]

/** @type {(statement: Extract<Statement, readonly ['block' | 'if', ...unknown[]]>, context: Context) => boolean} */
const regionHasControl = (statement, context) => {
    if (statement[0] === 'block') {
        const part = blockSummary(statement[2], context)
        return part.returns || !part.normal
    }
    const then = blockSummary(statement[3], context)
    const otherwise = blockSummary(statement[4], context)
    return then.returns || otherwise.returns || !(then.normal || otherwise.normal)
}

/** Prefix nodes carry the original expression identities into both projections. @type {(anchors: readonly Exp[], next: _Control) => _Control} */
const controlPrefix = (anchors, next) => anchors.length === 0 ? next : { normal: next.normal, node: { kind: 'prefix', anchors, next } }

/**
 * Every normal path has completed its selected tests before entering a join.
 * Only common test identities cross that join; yielded values and prefixes
 * still acquire their evaluation from the emitted continuation itself.
 * @type {(flow: _Control) => Task<readonly Exp[] | null>}
 */
const normalTests = flow => call(() => {
    const node = flow.node
    if (node.kind === 'normal') { return done([]) }
    if (node.kind === 'terminal') { return done(null) }
    if (node.kind === 'prefix') { return normalTests(node.next) }
    if (node.kind === 'join') {
        return bind(normalTests(node.body), body => bind(normalTests(node.next), next =>
            done(next === null ? null : [...assertNotNullish(body), ...next])))
    }
    return bind(normalTests(node.then), a => bind(normalTests(node.otherwise), b => {
        const common = a === null ? b : b === null ? a : a.filter(value => b.includes(value))
        return done(common === null ? null : setValues(setOf([...node.test.anchors, node.test.exp, ...common])))
    }))
})

/**
 * Only normal predecessors supply a joined result. Terminal predecessors are
 * not a null-valued alternative, and prefixes retain their execution in the
 * enclosing control tree before the projected result is demanded.
 * @type {(flow: _Control) => Task<{ readonly exp: Exp } | null>}
 */
const normalResults = flow => call(() => {
    const node = flow.node
    if (node.kind === 'normal') { return done({ exp: anchored(resultsValue(assertNotNullish(entry(node, 'values')))) }) }
    if (node.kind === 'terminal') { return done(null) }
    if (node.kind === 'prefix' || node.kind === 'join') { return normalResults(node.next) }
    return bind(normalResults(node.then), a => bind(normalResults(node.otherwise), b =>
        done(a === null ? b : b === null ? a : { exp: ['?:', node.test.exp, a.exp, b.exp] })))
})

/**
 * A join lowers its following graph once, then supplies that exact expression
 * to every normal leaf. Terminal computations are selected directly, never
 * evaluated inside a completion product or a generated continuation function.
 * @type {(flow: _Control, normal: (values: readonly Lowered[], established: readonly Exp[], selected: readonly (readonly [Exp, boolean])[]) => Exp, terminal: (value: Lowered, established: readonly Exp[], selected: readonly (readonly [Exp, boolean])[]) => Exp, established?: readonly Exp[], selected?: readonly (readonly [Exp, boolean])[]) => Task<Exp>}
 */
const emitControl = (flow, normal, terminal, established = [], selected = []) => call(() => {
    const node = flow.node
    if (node.kind === 'normal') { return done(normal(assertNotNullish(entry(node, 'values')), established, selected)) }
    if (node.kind === 'terminal') { return done(terminal(node.value, established, selected)) }
    if (node.kind === 'prefix') { return bind(emitControl(node.next, normal, terminal, established, selected), exp => done(anchored({ exp, anchors: node.anchors }, established, selected))) }
    if (node.kind === 'join') {
        return bind(node.results ? normalTests(node.body) : done([]), tests => bind(emitControl(node.next, normal, terminal, setValues(setOf([...established, ...assertNotNullish(tests)])), selected), next =>
            emitControl(node.body, () => next, terminal, established, selected)))
    }
    const completed = setValues(setOf([...established, ...node.test.anchors, node.test.exp]))
    const preceding = selected.filter(([test]) => !Object.is(test, node.test.exp))
    return bind(emitControl(node.then, normal, terminal, completed, [...preceding, [node.test.exp, true]]), a => bind(emitControl(node.otherwise, normal, terminal, completed, [...preceding, [node.test.exp, false]]), b =>
        done(anchored({ exp: ['?:', node.test.exp, a, b], anchors: node.test.anchors }, established, selected))))
})

/** @type {(controlTask: _ControlTask, valueTask: _ValueTask, statement: Extract<Statement, readonly ['block' | 'if', ...unknown[]]>, context: Context) => Task<_Control>} */
const controlRegion = (controlTask, valueTask, statement, context) => statement[0] === 'block' ? controlTask(statement[2], context, statement[1].length)
    : bind(valueTask(statement[2], context), test => bind(controlTask(statement[3], context, statement[1].length), a =>
        bind(controlTask(statement[4], context, statement[1].length), b => done({ normal: a.normal || b.normal, node: { kind: 'if', test, then: a, otherwise: b } }))))

/**
 * Function statement regions retain lexical environments while normal results
 * converge on one following graph. Operand regions keep their separate owner.
 * @type {(blockTask: _BlockTask, valueTask: _ValueTask) => _ControlTask}
 */
const controlTaskWith = (blockTask, valueTask) => {
    /** @type {_ControlTask} */
    const controlTask = (block, context, expected) => call(() => {
        const { required, reached, entry } = blockSummary(block, context)
        /** @type {(index: number, scope: Scope, anchors: List<Exp>) => Task<_Control>} */
        const each = (index, scope, anchors) => call(() => {
            /** @type {Context} */
            const current = { ...context, scope }
            if (index === block.statements.length) {
                const exit = block.exit
                if (exit[0] === 'yield') {
                    if (expected !== null && exit[1].length !== expected) { throw 'invalid control region result signature' }
                    return bind(lowerValues(valueTask, exit[1], { ...current, transfer: { kind: 'default' } }), values =>
                        done(controlPrefix(toArray(anchors), { normal: true, node: { kind: 'normal', values } })))
                }
                if (exit[0] === 'return' && exit[1] !== context.functionTarget) { throw 'a control return must name its owning function' }
                return bind(transferTask(blockTask, valueTask, exit, current), value => done(controlPrefix(toArray(anchors), { normal: false, node: { kind: 'terminal', value } })))
            }
            const statement = block.statements[Number(index)]
            if (statement[0] === 'define') {
                const group = statement[2] instanceof Array && statement[2][0] === 'function' ? statement[2][1].group : undefined
                const task = group === undefined ? definitionTask(valueTask, statement, current, required, !idHas(entry, statement[1]))
                    : groupTask(blockTask, valueTask, block.statements, index, group, current)
                return bind(task, value => each(index + (group?.length ?? 1), value.scope, { head: anchors, tail: value.anchors }))
            }
            if (statement[0] === 'loop') {
                return bind(loopTask(blockTask, valueTask, statement[1], current), ({ value, bindings, results }) => each(index + 1, scopeOf(bindings, scope),
                    { head: anchors, tail: loopAnchors(results, value, reached, results.some(binding => idHas(required, binding)) || !results.some(binding => idHas(entry, binding))) }))
            }
            if (!regionHasControl(statement, current)) {
                const task = statement[0] === 'block' ? regionTask(blockTask, statement[2], current)
                    : conditional(blockTask, valueTask, statement[2], statement[3], statement[4], current)
                return bind(task, value => each(index + 1, scopeOf(resultBindings(statement[1], value.exp), scope),
                    { head: anchors, tail: [...value.anchors, value.exp] }))
            }
            return bind(controlRegion(controlTask, valueTask, statement, current), region => {
                if (!region.normal) { return done(controlPrefix(toArray(anchors), region)) }
                const hasResults = statement[1].length !== 0
                const selected = hasResults ? bind(normalResults(region), result => done(assertNotNullish(result).exp)) : done(0)
                return bind(selected, exp => bind(each(index + 1, hasResults ? scopeOf(resultBindings(statement[1], exp), scope) : scope, null), following =>
                    done(controlPrefix(toArray(anchors), {
                        normal: following.normal,
                        node: { kind: 'join', body: region, next: hasResults ? controlPrefix([exp], following) : following, results: hasResults },
                    }))))
            })
        })
        return each(0, context.scope, null)
    })
    return controlTask
}

/** @type {_BlockTask} */
const blockTask = (block, context) => {
    const valueTask = valueTaskWith(blockTask)
    return call(() => {
        const { required, reached, normal, returns } = blockSummary(block, context)
        const canControl = context.functionTarget !== null || context.transfer.kind === 'default' && !normal && !returns
        if (canControl && block.statements.some(statement => (statement[0] === 'block' || statement[0] === 'if') && regionHasControl(statement, context))) {
            const controlTask = controlTaskWith(blockTask, valueTask)
            return bind(controlTask(block, context, null), flow => bind(emitControl(flow, (values, established, selected) => anchored(resultsValue(values), established, selected), anchored), exp => done(plain(exp))))
        }
        /** @type {(index: number, scope: Scope, anchors: List<Exp>) => Task<Lowered>} */
        const each = (index, scope, anchors) => call(() => {
            const current = { ...context, scope }
            if (index === block.statements.length) {
                return bind(transferTask(blockTask, valueTask, block.exit, current), result => done({ exp: result.exp, anchors: [...toArray(anchors), ...result.anchors] }))
            }
            const statement = block.statements[Number(index)]
            if (statement[0] === 'define') {
                const group = statement[2] instanceof Array && statement[2][0] === 'function' ? statement[2][1].group : undefined
                const task = group === undefined ? definitionTask(valueTask, statement, current, required)
                    : groupTask(blockTask, valueTask, block.statements, index, group, current)
                return bind(task, value => each(index + (group?.length ?? 1), value.scope, { head: anchors, tail: value.anchors }))
            }
            if (statement[0] === 'loop') {
                return bind(loopTask(blockTask, valueTask, statement[1], current), ({ value, bindings, results }) => each(index + 1,
                    scopeOf(bindings, scope),
                    { head: anchors, tail: loopAnchors(results, value, reached, results.some(binding => idHas(required, binding))) }))
            }
            const task = statement[0] === 'block' ? regionTask(blockTask, statement[2], current)
                : conditional(blockTask, valueTask, statement[2], statement[3], statement[4], current)
            return bind(task, value => each(index + 1, scopeOf(resultBindings(statement[1], value.exp), scope),
                { head: anchors, tail: [...value.anchors, value.exp] }))
        })
        return each(0, context.scope, null)
    })
}

const valueTask = valueTaskWith(blockTask)

/** @type {(node: Node, environment: Environment, transfer?: Transfer, memoPrepared?: boolean) => Context} */
const contextFor = (node, environment, transfer, memoPrepared = false) => {
    const external = environment.flatMap(([binding, value]) => value instanceof Array && value.length !== 1 && !['arg', 'frame'].includes(value[0]) ? [binding] : [])
    return {
        scope: scopeOf(environment),
        transfer: transfer === undefined ? { kind: 'default' } : { kind: 'custom', transfer },
        summaries: summaries(node, noEntries, external),
        functionTarget: null,
        memoPrepared,
        external,
    }
}

/**
 * Where a conversion starts numbering the bindings it makes: after every
 * binding the tree declares or reads and every binding of its environment.
 * @type {(root: Value | Block, environment: Environment) => number}
 */
const startOf = (root, environment) => environment.reduce((next, [binding]) => Math.max(next, binding + 1), after(root))

/**
 * Lower a normalized expression, retaining distinct equal operation nodes.
 * @type {(root: Value, environment: Environment, transfer?: Transfer) => Lowered}
 */
export const lowerValue = (root, environment, transfer) => runFrom(valueTask(root, contextFor(['value', root], environment, transfer)), startOf(root, environment))[0]

/**
 * Required definitions retain eager anchors; lazy definitions provide node
 * identity without establishing an extra evaluation themselves.
 * @type {(block: Block, environment?: Environment, transfer?: Transfer) => Lowered}
 */
export const lowerBlock = (block, environment = [], transfer) => runFrom(bind(normalizeMemoTask(block, lazyBindings(scopeOf(environment))), memoized => {
    if (memoized !== block && transfer !== undefined) { throw 'memo normalization requires the default transfer owner' }
    return bind(completeBlockTransfersTask(memoized), normalized => blockTask(normalized, contextFor(['block', normalized], environment, transfer, true)))
}), startOf(block, environment))[0]

/** The graph at a normalized FAST block's result boundary. @type {(block: Block, environment?: Environment) => Exp} */
export const fromFast = (block, environment = []) => anchored(lowerBlock(block, environment))
