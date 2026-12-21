/**
 * Expand resolved source patterns, defaults and control flow, then give every
 * assignment an immutable value. Source declaration identities and complete
 * write/capture facts reach this pass before generated boundaries exist.
 *
 * @module
 *
 * @import { Binding, BindingEvent, BindingId, BindingScope, Block, Function as FastFunction, Loop, Operator, Statement, Value } from '../types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { ResolvedModule } from '../../../compiler/parser/types.ts'
 * @import { LogicalId } from '../../../edag/types.ts'
 * @import { ExpansionPlan, SourceBlock, SourceExit, SourceForOf, SourceFunction, SourceLoop, SourceOperator, SourceStatement, SourceSwitch, SourceValue } from './source.ts'
 * @import { Environment, Module, _ById, _Stack } from './types.ts'
 * @import { Task } from '../task/types.ts'
 * @import { Context, Established, _Sorted, _Evaluated, _EvaluatedValues, Normalized, _NormalizeBlock, _StateTask, _Recipes, _Established, Results, Work } from './private.ts'
 * @import { Sign } from '../../../types/function/compare/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 */

import { error, ok, unwrap } from '../../../types/result/module.f.js'
import { assert, assertNotNullish } from '../../../asserts/module.f.js'
import { mapOperator, nullishTest, operatorOperands } from '../module.f.js'
import { foldNodes, hasLoopTransfer } from '../control/module.f.js'
import { returnedBlock, hasRetainedReturn } from './completion/module.f.js'
import { _exposeOperands } from '../returns/module.f.js'
import { bind, call, done, run } from '../task/module.f.js'
import { after } from '../unique/module.f.js'
import { writes as sourceWrites } from './effects/module.f.js'
import { fromEntries, mapEntries, mapGet, mapHas } from '../../../types/map/module.f.js'
import { findValue } from '../../../types/btree/find/module.f.js'
import { set as btreeSet } from '../../../types/btree/set/module.f.js'
import { remove as btreeRemove } from '../../../types/btree/remove/module.f.js'
import { bsearch, cmp } from '../../../types/function/compare/module.f.js'
import { fromValues, has } from '../../../types/set/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { concat } from '../../../types/list/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'

/**
 * Every binding of a normalized module has a number of its own. One count
 * runs through the whole normalization: each function here is given `next`,
 * the first number no binding made so far has, numbers what it makes from
 * it, and answers the count after them, in `next` of its result or beside
 * it. This is `count` bindings numbered from `next`.
 *
 * @type {(next: number, count: number) => readonly BindingId[]}
 */
const bindings = (next, count) => generate(count, index => next + index)

/** @type {(id: BindingId) => Value} */
const reference = id => ['ref', id]

/** Order by binding identity, whatever an entry maps it to. @type {(id: BindingId) => (entry: readonly [BindingId, any]) => Sign} */
const byId = id => ([other]) => cmp(id)(other)

/** @type {<T>(map: _ById<T>, id: BindingId) => readonly [BindingId, T] | null} */
const idGet = (map, id) => findValue(byId(id))(map)

/** @type {<T>(map: _ById<T>, id: BindingId, value: T) => _ById<T>} */
const idSet = (map, id, value) => btreeSet(byId(id))(() => /** @type {const} */ ([id, value]))(map)

/** @type {<T>(map: _ById<T>, id: BindingId) => _ById<T>} */
const idRemove = (map, id) => btreeRemove(byId(id))(map)

/** @type {<T>(entries: readonly (readonly [BindingId, T])[]) => _ById<T>} */
const idFrom = entries => entries.reduce(
    /** @type {(map: _ById<any>, entry: readonly [BindingId, any]) => _ById<any>} */
    ((map, [id, value]) => idSet(map, id, value)),
    null)

/**
 * A map that is built once and only read, sorted by identity: of repeated
 * identities the last entry wins, as with `idSet`.
 *
 * @type {<T>(entries: readonly (readonly [BindingId, T])[]) => _Sorted<T>}
 */
const sortedFrom = entries => entries
    .toSorted(([a], [b]) => a - b)
    .filter(([id], k, sorted) => k === sorted.length - 1 || sorted[Number(k + 1)][0] !== id)

/** @type {<T>(map: _Sorted<T>, id: BindingId) => readonly [BindingId, T] | null} */
const sortedGet = (map, id) => {
    const place = bsearch(map.length)(middle => cmp(id)(map[Number(middle)][0]))
    return place < map.length && map[Number(place)][0] === id ? map[Number(place)] : null
}

/** Binding identities as a set that is only read. @type {(ids: readonly BindingId[]) => _Sorted<true>} */
const sortedSetOf = ids => sortedFrom(ids.map(id => /** @type {const} */ ([id, true])))

/** A binding's facts, where the context knows it. @type {(context: Context, id: BindingId) => Binding | undefined} */
const factOf = (context, id) => sortedGet(context.facts, id)?.[1]

/** @type {(context: Context, id: BindingId) => number} */
const placeOf = (context, id) => /** @type {readonly [BindingId, number]} */ (sortedGet(context.order, id))[1]

/**
 * Known bindings, once each, in the order they are declared: sorted by
 * place, so a repeat is next to its first.
 *
 * @type {(context: Context, ids: readonly BindingId[]) => readonly BindingId[]}
 */
const inOrder = (context, ids) => ids.toSorted((a, b) => placeOf(context, a) - placeOf(context, b))
    .filter((id, i, sorted) => i === 0 || sorted[Number(i - 1)] !== id)

/**
 * The context with only the `kept` bindings known, as their declarations
 * are ordered.
 *
 * @type {(context: Context, kept: readonly BindingId[]) => Context}
 */
const restricted = (context, kept) => {
    const ids = inOrder(context, kept.filter(id => factOf(context, id) !== undefined))
    const facts = ids.map(id => /** @type {Binding} */ (factOf(context, id)))
    return { ...context, bindings: facts, facts: sortedFrom(facts.map(fact => /** @type {const} */ ([fact.id, fact]))) }
}

/** The new versions of the sources a loop writes. @type {(sources: readonly BindingId[], writes: readonly BindingId[], results: readonly BindingId[]) => readonly (readonly [BindingId, Value])[]} */
const written = (sources, writes, results) => {
    const writing = sortedSetOf(writes)
    return sources.flatMap((source, index) => sortedGet(writing, source) !== null ? [/** @type {const} */ ([source, reference(results[Number(index)])])] : [])
}


/**
 * Up to this many versions an environment keeps no tree: a lookup reads
 * them, newest first. Past it the tree is built once and kept.
 *
 * @type {number}
 */
const smallEnvironment = 64

/** A binding's latest version, newest first among the few there are. @type {(versions: _Stack<readonly [BindingId, Value]>, id: BindingId) => readonly [BindingId, Value] | null} */
const scanned = (versions, id) => {
    let rest = versions
    while (rest !== null) {
        if (rest.first[0] === id) { return rest.first }
        rest = rest.tail
    }
    return null
}

/** A binding's latest version, or `null` before it has one. @type {(environment: Environment, id: BindingId) => readonly [BindingId, Value] | null} */
export const _versionOf = (environment, id) => environment.latest === undefined
    ? scanned(environment.versions, id)
    : idGet(environment.latest, id)

/** The latest immutable version of one original source declaration. @type {(environment: Environment, id: BindingId) => Value} */
const lookup = (environment, id) => {
    const version = _versionOf(environment, id)
    assert(version !== null, 'uninitialized source binding')
    return /** @type {readonly [BindingId, Value]} */ (version)[1]
}

/** Whether a source binding has a version yet. @type {(environment: Environment, id: BindingId) => boolean} */
const holds = (environment, id) => _versionOf(environment, id) !== null

/** Of the bindings written, the outer ones the context knows, in declaration order. @type {(before: Environment, writes: readonly BindingId[], context: Context) => readonly BindingId[]} */
const changedIn = (before, writes, context) => inOrder(context, writes
    .filter(id => factOf(context, id) !== undefined && holds(before, id)))

/** No source binding has a version yet. @type {Environment} */
export const _noEnvironment = { versions: null, count: 0, latest: undefined }

/**
 * The tree after one more version: none while the environment is small;
 * built from all the versions, oldest first, once it outgrows that; else
 * the old tree with the new version set.
 *
 * @type {(latest: _ById<Value> | undefined, versions: _Stack<readonly [BindingId, Value]>, count: number, pair: readonly [BindingId, Value]) => _ById<Value> | undefined}
 */
const latestOf = (latest, versions, count, pair) => latest !== undefined
    ? idSet(latest, pair[0], pair[1])
    : count <= smallEnvironment
    ? undefined
    : idFrom(toArray(versions).toReversed())

/** @type {(environment: Environment, pair: readonly [BindingId, Value]) => Environment} */
const extendedBy = (environment, pair) => {
    /** @type {_Stack<readonly [BindingId, Value]>} */
    const versions = { first: pair, tail: environment.versions }
    const count = environment.count + 1
    return { versions, count, latest: latestOf(environment.latest, versions, count, pair) }
}

/** New versions, appended in order: one step each, nothing copied. @type {(environment: Environment, pairs: readonly (readonly [BindingId, Value])[]) => Environment} */
export const _extended = (environment, pairs) => pairs.reduce(extendedBy, environment)

/**
 * The bindings `after` gave versions to since it was `before`, in order:
 * `after` extends `before`, so they are its newest entries.
 *
 * @type {(after: Environment, before: Environment) => readonly BindingId[]}
 */
const writtenSince = (after, before) => {
    /** @type {_Stack<BindingId>} */
    let ids = null
    let versions = after.versions
    for (let k = after.count - before.count; k > 0 && versions !== null; k -= 1) {
        ids = { first: versions.first[0], tail: ids }
        versions = versions.tail
    }
    return toArray(ids)
}

/**
 * Drop a generated binding's one version, made fresh, and keep the ones
 * after it: the versions above it are set aside and put back.
 *
 * @type {(environment: Environment, id: BindingId) => Environment}
 */
export const _without = (environment, id) => {
    /** @type {_Stack<readonly [BindingId, Value]>} */
    let above = null
    let count = 0
    let versions = environment.versions
    while (versions !== null && versions.first[0] !== id) {
        above = { first: versions.first, tail: above }
        count += 1
        versions = versions.tail
    }
    assert(versions !== null, 'the binding has no version')
    /** @type {Environment} */
    const below = { versions: /** @type {NonNullable<_Stack<readonly [BindingId, Value]>>} */ (versions).tail, count: environment.count - 1 - count, latest: environment.latest === undefined ? undefined : idRemove(environment.latest, id) }
    return _extended(below, toArray(above))
}

/** @type {(a: readonly [BindingId, number], b: readonly [BindingId, number]) => number} */
const byIdThenPlace = ([a, i], [b, j]) => a - b || i - j

/** @type {(a: readonly [BindingId, number], b: readonly [BindingId, number]) => number} */
const byPlace = ([, i], [, j]) => i - j

/**
 * Up to this many identities, a search of the few before is cheaper than
 * two sorts; the work it does is bounded by this number squared.
 *
 * @type {number}
 */
const smallList = 32

/**
 * Each binding once, where it first occurs. A short list is searched; a
 * longer one is sorted by identity, so a repeat is next to its first
 * occurrence, and the firsts are put back in place.
 *
 * @type {(ids: readonly BindingId[]) => readonly BindingId[]}
 */
const firstEach = ids => ids.length <= smallList
    ? ids.filter((id, place) => ids.indexOf(id) === place)
    : ids
    .map((id, place) => /** @type {const} */ ([id, place]))
    .toSorted(byIdThenPlace)
    .filter(([id], k, sorted) => k === 0 || sorted[Number(k - 1)][0] !== id)
    .toSorted(byPlace)
    .map(([id]) => id)

/** Events on top of a stack, the first on top. @type {(events: readonly BindingEvent[], below: _Stack<BindingEvent>) => _Stack<BindingEvent>} */
const pushedOver = (events, below) => events.reduceRight(
    /** @type {(stack: _Stack<BindingEvent>, event: BindingEvent) => _Stack<BindingEvent>} */
    ((stack, event) => ({ first: event, tail: stack })),
    below)

/** Source regions retain their function; only ordinary functions add scopes. @type {(root: BindingScope) => readonly BindingScope[]} */
const scopesOf = root => {
    /** @type {_Stack<BindingScope>} */
    let scopes = null
    /** @type {_Stack<BindingEvent>} */
    let pending = { first: ['function', root], tail: null }
    while (pending !== null) {
        /** @type {BindingEvent} */
        const event = pending.first
        // nested events go on top of the rest, first on top: each event is
        // pushed once, and nothing the walk has yet to read is copied
        pending = event[0] === 'function' ? pushedOver(event[1].events, pending.tail)
            : event[0] === 'region' ? pushedOver(event[1], pending.tail) : pending.tail
        if (event[0] === 'function') { scopes = { first: event[1], tail: scopes } }
    }
    return toArray(scopes).toReversed()
}

/**
 * Source references and writes in first-use order, including nested scopes.
 * @type {(events: readonly BindingEvent[]) => { readonly references: readonly BindingId[], readonly writes: readonly BindingId[] }}
 */
const eventFacts = events => {
    /** @type {_Stack<BindingId>} */
    let found = null
    /** @type {_Stack<BindingId>} */
    let writes = null
    let pending = pushedOver(events, null)
    while (pending !== null) {
        /** @type {BindingEvent} */
        const event = pending.first
        pending = event[0] === 'function' ? pushedOver(event[1].events, pending.tail)
            : event[0] === 'region' ? pushedOver(event[1], pending.tail) : pending.tail
        if (event[0] !== 'function' && event[0] !== 'region') {
            const id = event[1]
            if (event[0] !== 'initialize') { found = { first: id, tail: found } }
            if (event[0] === 'write') { writes = { first: id, tail: writes } }
        }
    }
    return { references: firstEach(toArray(found).toReversed()), writes: firstEach(toArray(writes).toReversed()) }
}

/**
 * Shared facts choose external source declarations. The event order preserves
 * first reference order, including forwarding needed to construct a child.
 * No mutability or capture predicate is recomputed from executable values.
 *
 * @type {(context: Context, fn: SourceFunction) => readonly BindingId[]}
 */
const captureSources = (context, fn) => {
    const scope = assertNotNullish(mapGet(context.scopes, fn.target), 'missing source function facts')
    const scopes = scopesOf(scope)
    const own = sortedSetOf(scopes.flatMap(scope => scope.bindings))
    const targets = fromValues(scopes.map(scope => scope.target))
    /** @type {(id: BindingId) => boolean} */
    const eligible = id => {
        const fact = factOf(context, id)
        return fact !== undefined && id !== fn.self && sortedGet(own, id) === null && fact.capturedBy.some(target => has(target)(targets))
    }
    return eventFacts(scope.events).references.filter(eligible)
}

/**
 * Shared whole-scope write facts choose state; the preserved loop trace chooses
 * references. Outer declaration order fixes both signatures. Loop-local names
 * are absent from the entry environment and never become loop state.
 * @type {(used: readonly BindingId[], environment: Environment, context: Context) => readonly BindingId[]}
 */
const loopSources = (used, environment, context) => inOrder(context, used
    .filter(id => factOf(context, id)?.isMutable === true && holds(environment, id)))

/** Every `ref`, newest first, repeats included. @type {(root: Block) => _Stack<BindingId>} */
const allReferences = foldNodes(
    /** @type {(found: _Stack<BindingId>, node: Value | Block) => _Stack<BindingId>} */
    (found, node) => node instanceof Array && node[0] === 'ref' ? { first: node[1], tail: found } : found,
    null)

/**
 * Capture and rest pruning follows normalized uses after unused aliases have
 * disappeared. Nested functions expose their established capture values alone,
 * as `control`'s `children` gives a function's captures and not its body: every
 * binding a `ref` reads, once each, in lexical order.
 *
 * @type {(root: Block) => readonly BindingId[]}
 */
const references = root => firstEach(toArray(allReferences(root)).toReversed())


/**
 * An established read carries no evaluation or identity of its own.
 * @param {Statement} statement
 * @returns {statement is readonly ['define', BindingId, readonly ['ref', BindingId], 'required' | 'lazy']}
 */
const readAlias = statement => statement[0] === 'define' && statement[2] instanceof Array && statement[2][0] === 'ref'

/**
 * Used source aliases retain their lexical order for helper capture signatures.
 * Discarding an unused established read must not introduce an unused capture.
 * Results include state values whose continue is installed by the enclosing loop.
 * @type {(block: Block, results: readonly Value[]) => Block}
 */
const pruneAliases = (block, results) => {
    if (!block.statements.some(readAlias)) { return block }
    let used = idFrom([
        ...references({ ...block, statements: block.statements.filter(statement => !readAlias(statement)) }),
        ...references({ statements: [], exit: ['yield', results] }),
    ].map(id => /** @type {const} */ ([id, true])))
    // walked from the end, so the kept statements stack up in order
    /** @type {_Stack<Statement>} */
    let statements = null
    for (const statement of block.statements.toReversed()) {
        if (readAlias(statement)) {
            if (idGet(used, statement[1]) === null) { continue }
            used = idSet(used, statement[2][1], true)
        }
        statements = { first: statement, tail: statements }
    }
    return { ...block, statements: toArray(statements) }
}

/**
 * Alias declarations preserve the established value rather than minting a
 * second node. Retained reads preserve lexical capture order without adding an
 * evaluation demand. A real initializer stays required even when overwritten.
 *
 * @type {(environment: Environment, id: BindingId, value: Value, alias: boolean, next: number) => Established}
 */
const establish = (environment, id, value, alias, next) => {
    if (alias) { return { environment: extendedBy(environment, [id, value]), statements: [], next } }
    const version = next
    return { environment: extendedBy(environment, [id, reference(version)]), statements: [['define', version, value, value instanceof Array && value[0] === 'ref' ? 'lazy' : 'required']], next: next + 1 }
}

/** An entry belongs to an object rest exactly when its key was not selected.
 * The excluded keys are literals, so the generated callback captures nothing.
 * Its one parameter is `pair`, the caller's binding.
 * @type {(excluded: readonly string[], pair: BindingId) => Value}
 */
const objectRestPredicate = (excluded, pair) => {
    /** @type {FastFunction['target']} */
    const target = { kind: 'function', index: 0 }
    /** @type {Value} */
    const key = ['.', reference(pair), 0]
    /** @type {Value} */
    let accepted = true
    for (const name of excluded.toReversed()) { accepted = ['?:', ['!==', key, name], accepted, false] }
    return ['function', {
        target, parameters: [pair], rest: null, self: null, captures: [],
        body: { statements: [], exit: ['return', target, accepted] },
    }]
}

/** Copy an object's remaining entries through the existing runtime operations.
 * A rest-only pattern needs no filter, but still constructs a fresh object.
 * `pair` is the binding a filter's callback takes.
 * @type {(source: Value, excluded: readonly string[], pair: BindingId) => Value}
 */
const objectRest = (source, excluded, pair) => {
    /** @type {Value} */
    const entries = ['()', ['Object.entries'], [source]]
    /** @type {Value} */
    const remaining = excluded.length === 0 ? entries
        : ['()', ['.', entries, 'filter'], [objectRestPredicate(excluded, pair)]]
    return ['()', ['Object.fromEntries'], [remaining]]
}

/** @type {(value: Value, environment: Environment, next: number) => _Evaluated} */
const unchangedValue = (value, environment, next) => ({ value, environment, statements: [], normal: true, next })

/** Updated outer identities, in declaration order, independently of their immutable versions. @type {(before: Environment, after: Environment, context: Context) => readonly BindingId[]} */
const changedSources = (before, after, context) => changedIn(before, writtenSince(after, before), context)




/** Normal completion supplies its expression value and current outer versions together. @type {(value: _Evaluated, sources: readonly BindingId[]) => Block} */
const valueResults = (value, sources) => ({ statements: value.statements,
    exit: ['yield', value.normal ? [value.value, ...sources.map(source => lookup(value.environment, source))] : []] })

/**
 * Lazy branches join both their value and any changed source bindings. The
 * three were evaluated one after another, and `next` is the count after the
 * last of them, whichever that was: none of theirs is read.
 * @type {(test: _Evaluated, then: _Evaluated, otherwise: _Evaluated, context: Context, next: number) => _Evaluated}
 */
const conditionalValue = (test, then, otherwise, context, next) => {
    const sources = changedIn(test.environment, [
        ...(then.normal ? writtenSince(then.environment, test.environment) : []),
        ...(otherwise.normal ? writtenSince(otherwise.environment, test.environment) : [])], context)
    if (sources.length === 0 && then.statements.length === 0 && otherwise.statements.length === 0 && then.normal && otherwise.normal) {
        return { ...test, value: ['?:', test.value, then.value, otherwise.value], next }
    }
    const result = next
    const results = bindings(next + 1, sources.length)
    return { statements: [...test.statements, ['if', [result, ...results], test.value, valueResults(then, sources), valueResults(otherwise, sources)]],
        value: reference(result), environment: _extended(test.environment, sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))),
        normal: then.normal || otherwise.normal, next: next + 1 + sources.length }
}

/**
 * A logical operator whose right operand leaves no changed source binding
 * and no statement behind is the operator itself, its right operand lazy. One
 * that does needs both versions joined, so the left value is named and the
 * operator is the conditional it selects with: `&&` takes the right operand
 * where the left is truthy, `||` where it is not, `??` where it is nullish.
 * @type {(tag: LogicalId, left: _Evaluated, right: _Evaluated, context: Context) => _Evaluated}
 */
const logicalState = (tag, left, right, context) => {
    if (right.normal && right.statements.length === 0 && changedSources(left.environment, right.environment, context).length === 0) {
        return { ...left, value: [tag, left.value, right.value], next: right.next }
    }
    const id = right.next
    const value = reference(id)
    const prefix = { ...left, statements: [...left.statements, /** @type {Statement} */ (['define', id, left.value, 'required'])], value: tag === '??' ? nullishTest(value) : value }
    const same = unchangedValue(value, left.environment, id + 1)
    return tag === '||' ? conditionalValue(prefix, same, right, context, id + 1) : conditionalValue(prefix, right, same, context, id + 1)
}

/** Source expressions thread changed immutable versions through their evaluation regions. @type {(stateTask: _StateTask) => (environment: Environment, context: Context, next: number) => (source: SourceValue) => _Evaluated} */
const normalizedStateWith = stateTask => (environment, context, next) => source => run(stateTask(source, environment, context, next))

/** The single owner of checked pattern expansion. @type {(stateTask: _StateTask) => (plan: ExpansionPlan, value: Value, environment: Environment, alias: boolean, context: Context, next: number) => Established} */
const expandedWith = stateTask => (plan, value, environment, alias, context, next) => {
    let inner = environment
    let count = next
    /** @type {List<Statement>} */
    let statements = null
    for (let index = 0; index < plan.reads.length; index += 1) {
        const { source, spread, default: fallback } = plan.reads[Number(index)]
        const read = source === null ? value
            : typeof source === 'number' || source.length === 1 ? source
            : source[0] === 'slice' ? /** @type {Value} */ (['()', ['.', lookup(inner, plan.ids[Number(source[1])]), 'slice'], [source[2]]])
            : source[0] === 'object-rest' ? objectRest(lookup(inner, plan.ids[Number(source[1])]), source[2], count)
            : /** @type {Value} */ (['.', lookup(inner, plan.ids[Number(source[0])]), source[1]])
        // one for an object rest's callback, taken or not, and one for a
        // default's raw read
        count = count + 1
        let selected = read
        if (fallback !== undefined) {
            const raw = count
            const retained = reference(raw)
            statements = concat(statements)([['define', raw, read, 'required']])
            const supplied = normalizedStateWith(stateTask)(inner, context, count + 1)(fallback.value)
            const chosen = conditionalValue(unchangedValue(['===', retained, undefined], inner, supplied.next), supplied, unchangedValue(retained, inner, supplied.next), context, supplied.next)
            selected = chosen.value
            inner = chosen.environment
            statements = concat(statements)(chosen.statements)
            count = chosen.next
        }
        // An array pattern reads what it is given as an iterable: a copy
        // of it, which fails for what cannot be iterated and takes a
        // string by its characters. An array is read as it is: iterating
        // one gives the elements its indices give, so the copy would be
        // the same array again, made at every read of the pattern.
        if (spread) {
            const held = count
            const given = reference(held)
            statements = concat(statements)([['define', held, selected, 'required']])
            selected = ['?:', ['instanceof', given, 'Array'], given, ['array', [['...', given]]]]
            count = count + 1
        }
        const made = establish(inner, plan.ids[Number(index)], selected, fallback === undefined && !spread && source === null && alias, count)
        inner = made.environment
        statements = concat(statements)(made.statements)
        count = made.next
    }
    return { environment: inner, statements: toArray(statements), next: count }
}

/**
 * Discarded source names and function values establish no computation. Flatten
 * only discarded commas; the last operand retains its value and lazy regions.
 *
 * @type {(values: readonly SourceValue[]) => readonly SourceValue[]}
 */
const commaValues = values => {
    let pending = values.slice(0, -1)
    /** @type {readonly SourceValue[]} */
    let kept = []
    while (pending.length !== 0) {
        const [value, ...rest] = pending
        if (value instanceof Array && value[0] === ',') { pending = [...value[1], ...rest]; continue }
        if (value !== null && typeof value === 'object' && value[0] !== 'ref' && value[0] !== 'function' && value.length !== 1) { kept = [...kept, value] }
        pending = rest
    }
    return [...kept, values[Number(values.length - 1)]]
}

/** Source writes that the current expression can execute, excluding held functions. @type {(root: SourceValue, environment: Environment, context: Context) => boolean} */
const writesOuter = (root, environment, context) => (mapGet(context.writes, root) ?? []).some(id => holds(environment, id))

/** An expression already ended execution; keep its reached prefix in an abrupt region. @type {(value: _Evaluated) => Block} */
const evaluatedBlock = value => ({ statements: value.statements, exit: ['yield', []] })

/** An inlined value region returns updated outer bindings instead of dropping them. @type {(normalizedBlock: _NormalizeBlock) => (source: SourceBlock, outer: Environment, inner: Environment, context: Context, next: number) => _Evaluated} */
const enclosedValueWith = normalizedBlock => (source, outer, inner, context, next) => {
    const retained = context.bindings.filter(fact => holds(outer, fact.id)).map(fact => fact.id)
    const made = normalizedBlock(source, inner, context, next, retained)
    const sources = made.normal ? changedSources(outer, made.environment, context) : []
    if (!made.normal) { return { value: undefined, environment: outer, statements: [['block', [], made.block]], normal: false, next: made.next } }
    if (sources.length === 0) { return unchangedValue(['block', made.block], outer, made.next) }
    const result = made.next
    const results = bindings(made.next + 1, sources.length)
    assert(made.block.exit[0] === 'yield', 'a normal value region does not yield')
    return { statements: [['block', [result, ...results], { ...made.block,
        exit: ['yield', [...made.block.exit[1], ...sources.map(source => lookup(made.environment, source))]] }]],
        value: reference(result), environment: _extended(outer, sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))), normal: true,
        next: made.next + 1 + sources.length }
}

/** Ordinary invocation bindings and source parameter expansion share one scope. The function, and the count after it. @type {(normalizedBlock: _NormalizeBlock, stateTask: _StateTask) => (source: SourceFunction, environment: Environment, context: Context, next: number) => readonly [FastFunction, number]} */
const functionValueWith = (normalizedBlock, stateTask) => (source, environment, context, next) => {
    context = { ...context, loop: null, breakRegion: null }
    const sources = captureSources(context, source)
    // A parameter from the first default on is a parameter as the ones
    // before it are, read where the call passed it and `undefined` where
    // not, and only `length` stops short of it. The rest array is the
    // arguments after them all.
    const count = source.parameters.length
    const parameters = bindings(next, count)
    const rest = next + count
    const self = next + count + 1
    const captures = sources.map((id, i) => ({ binding: next + count + 2 + i, value: lookup(environment, id) }))
    const captured = _extended(_noEnvironment, sources.map((id, i) => /** @type {const} */ ([id, reference(captures[Number(i)].binding)])))
    /** @type {_Established} */
    let current = { environment: source.self === null ? captured : extendedBy(captured, [source.self, reference(self)]), statements: [], next: next + count + 2 + sources.length }
    for (let index = 0; index < count; index += 1) {
        const parameter = source.parameters[Number(index)]
        const raw = reference(parameters[Number(index)])
        // a default of `undefined` is what an omitted argument is read as
        const supplied = parameter.default === null || parameter.default.value === undefined ? null
            : normalizedStateWith(stateTask)(current.environment, context, current.next)(parameter.default.value)
        const selected = supplied === null ? unchangedValue(raw, current.environment, current.next)
            : conditionalValue(unchangedValue(['===', raw, undefined], current.environment, supplied.next), supplied, unchangedValue(raw, current.environment, supplied.next), context, supplied.next)
        const made = expandedWith(stateTask)(parameter.plan, selected.value, selected.environment, supplied === null, context, selected.next)
        current = { environment: made.environment, statements: concat(concat(current.statements)(selected.statements))(made.statements), next: made.next }
    }
    if (source.rest !== null) {
        const made = expandedWith(stateTask)(source.rest, reference(rest), current.environment, true, context, current.next)
        current = { environment: made.environment, statements: concat(current.statements)(made.statements), next: made.next }
    }
    const completion = normalizedBlock(returnedBlock(source.body), current.environment, context, current.next)
    const normalized = completion.block
    /** @type {Block} */
    const body = { statements: toArray(concat(current.statements)(normalized.statements)), exit: normalized.exit }
    const used = references(body)
    return [{
        target: source.target, parameters, ...count === source.length ? {} : { length: source.length },
        rest: used.includes(rest) ? rest : null, self: used.includes(self) ? self : null,
        captures: captures.filter(capture => used.includes(capture.binding)),
        body: { ...body, exit: completion.normal && body.exit[0] === 'yield' ? ['return', source.target, body.exit[1][0]] : body.exit },
    }, completion.next]
}

/**
 * The unchanged-value path keeps its established expression-block spelling.
 * Its source environment may be dropped only because normalizedState routes
 * outer writes through enclosedValue and explicit state results instead.
 * `inner` also includes this block's own invocation bindings where applicable.
 *
 * The block, and the count after it.
 *
 * @type {(normalizedBlock: _NormalizeBlock) => (source: SourceBlock, outer: Environment, inner: Environment, context: Context, next: number) => readonly [Block, number]}
 */
const enclosedWith = normalizedBlock => (source, outer, inner, context, next) => {
    const made = normalizedBlock(source, inner, context, next)
    assert(writtenSince(made.environment, inner).every(id => !holds(outer, id)), 'a write escapes its block')
    return [made.block, made.next]
}

/** @type {(normalizedBlock: _NormalizeBlock, stateTask: _StateTask) => (environment: Environment, context: Context, value: SourceValue, next: number) => { readonly value: Value, readonly next: number } | null} */
const leafWith = (normalizedBlock, stateTask) => (environment, context, value, next) => {
    if (value === null || typeof value !== 'object') { return { value, next } }
    if (value[0] === 'ref') { return { value: lookup(environment, value[1]), next } }
    if (value[0] === 'function') {
        const [fn, after] = functionValueWith(normalizedBlock, stateTask)(value[1], environment, context, next)
        return { value: ['function', fn], next: after }
    }
    if (value[0] === 'block') {
        const [block, after] = enclosedWith(normalizedBlock)(returnedBlock(value[1]), environment, environment, context, next)
        return { value: ['block', block], next: after }
    }
    if (value[0] === '()' && value[2].length === 0 && value[1] instanceof Array && value[1][0] === 'function') {
        const source = value[1][1]
        const [fn, made] = functionValueWith(normalizedBlock, stateTask)(source, environment, context, next)
        const completion = returnedBlock(source.body)
        if (fn.parameters.length === 0 && fn.rest === null && !hasRetainedReturn(completion)) {
            const expanded = source.rest === null ? null : expandedWith(stateTask)(source.rest, undefined, environment, true, context, made)
            const [body, after] = enclosedWith(normalizedBlock)(completion, environment, expanded === null ? environment : expanded.environment,
                { ...context, loop: null, breakRegion: null }, expanded === null ? made : expanded.next)
            return { value: ['block', body], next: after }
        }
        return { value: ['()', ['function', fn], []], next: made }
    }
    return null
}

/** Explicit work preserves unbounded source operator chains and occurrence order. The value, and the count after it. @type {(normalizedBlock: _NormalizeBlock, stateTask: _StateTask) => (environment: Environment, context: Context) => (root: SourceValue, next: number) => readonly [Value, number]} */
const normalizedValueWith = (normalizedBlock, stateTask) => (environment, context) => (root, next) => {
    /** @type {Work} */
    let work = { kind: 'expand', value: root, rest: null }
    /** @type {Results} */
    let results = null
    let count = next
    while (work !== null) {
        if (work.kind === 'expand') {
            const found = leafWith(normalizedBlock, stateTask)(environment, context, work.value, count)
            if (found !== null) { results = { value: found.value, rest: results }; count = found.next; work = work.rest; continue }
            const source = /** @type {SourceOperator<SourceValue>} */ (work.value)
            const operator = source[0] === ',' ? /** @type {Operator<SourceValue>} */ ([',', commaValues(source[1])]) : /** @type {Operator<SourceValue>} */ (source)
            const operands = operatorOperands(operator)
            work = operands.reduceRight((rest, value) => ({ kind: 'expand', value, rest }), /** @type {Work} */ ({ kind: 'operator', value: operator, operands, rest: work.rest }))
            continue
        }
        /** @type {readonly Value[]} */
        let values = []
        let remaining = results
        for (const _ of work.operands) {
            const result = assertNotNullish(remaining, 'missing normalized operand')
            values = [result.value, ...values]
            remaining = result.rest
        }
        const completed = values
        results = { value: mapOperator((_, index) => completed[Number(index)])(work.value), rest: remaining }
        count = count + 1
        work = work.rest
    }
    return [assertNotNullish(results, 'missing normalized value').value, count]
}

/** Snapshot earlier operand computations before any later state-changing prefix. @type {<T>(inputs: readonly T[], environment: Environment, next: number, evaluate: (source: T, environment: Environment, next: number) => Task<_Evaluated>) => Task<_EvaluatedValues>} */
const evaluatedValues = (inputs, environment, next, evaluate) => {
    /** @type {(index: number, inner: Environment, made: number, newest: _Stack<_Evaluated>) => Task<_EvaluatedValues>} */
    const each = (index, inner, made, newest) => call(() => {
        if (index !== inputs.length && (newest === null || newest.first.normal)) {
            return bind(evaluate(inputs[Number(index)], inner, made), part => each(index + 1, part.environment, part.next, { first: part, tail: newest }))
        }
        const parts = toArray(newest).toReversed()
        let count = made
        const lifted = parts.some(part => part.statements.length !== 0)
        /** @type {List<Statement>} */
        let statements = null
        /** @type {_Stack<Value>} */
        let values = null
        for (const part of parts) {
            statements = concat(statements)(part.statements)
            if (!part.normal) { break }
            if (lifted) {
                const id = count
                count = count + 1
                statements = concat(statements)([['define', id, part.value, 'required']])
                values = { first: reference(id), tail: values }
            } else { values = { first: part.value, tail: values } }
        }
        return done({ statements: toArray(statements), values: toArray(values).toReversed(), environment: inner, normal: parts.every(part => part.normal), next: count })
    })
    return each(0, environment, next, null)
}

/** Append state results to an already explicit operand region. @type {(made: Normalized, sources: readonly BindingId[]) => Block} */
const skeletonResults = (made, sources) => made.normal && made.block.exit[0] === 'yield'
    ? { ...made.block, exit: ['yield', [...made.block.exit[1], ...sources.map(source => lookup(made.environment, source))]] } : made.block

/**
 * The shared operand sequencer owns lookup, spreads and optional regions.
 * Its generated bindings stay immutable; only recipe references revisit source.
 * @type {(stateTask: _StateTask) => (source: Value, environment: Environment, context: Context, recipes: _Recipes, next: number) => Task<_Evaluated>}
 */
const skeletonValueWith = stateTask => (source, environment, context, recipes, next) => call(() => {
    if (source === null || typeof source !== 'object') { return done(unchangedValue(source, environment, next)) }
    if (source[0] === 'ref') {
        const recipe = mapGet(recipes, source[1])
        return mapHas(recipes, source[1]) ? stateTask(/** @type {SourceValue} */ (recipe), environment, context, next) : done(unchangedValue(source, environment, next))
    }
    // Only operator shells and their generated immutable reads are here;
    // source regions and functions are evaluated through recipe references.
    assert(source[0] !== 'function' && source[0] !== 'block' && source[0] !== 'if', 'the operand skeleton contains a source region')
    const operands = operatorOperands(source)
    return bind(evaluatedValues(operands, environment, next, (value, inner, made) => skeletonValueWith(stateTask)(value, inner, context, recipes, made)), made => {
        const values = assertNotNullish(entry(made, 'values'))
        return done({ ...made, value: made.normal ? source[0] === 'String' && typeof values[0] === 'string'
            ? values[0] : mapOperator((_, index) => values[Number(index)])(source) : undefined })
    })
})

/** Normalize the sequencer's explicit statement and branch regions. @type {(stateTask: _StateTask) => (source: Block, environment: Environment, context: Context, recipes: _Recipes, next: number) => Task<Normalized>} */
const skeletonBlockWith = stateTask => (source, environment, context, recipes, next) => {
    /** @type {(statements: List<Statement>, inner: Environment, count: number) => Task<Normalized>} */
    const abrupt = (statements, inner, count) => done({ block: { statements: toArray(statements), exit: ['yield', []] }, environment: inner, normal: false, hasLoopExit: false, hasFunctionExit: false, next: count })
    /** @type {(index: number, inner: Environment, statements: List<Statement>, count: number) => Task<Normalized>} */
    const each = (index, inner, statements, count) => call(() => {
        if (index === source.statements.length) {
            assert(source.exit[0] === 'yield', 'the operand sequencer introduced an abrupt exit')
            // The kernel established every source operand in its definitions;
            // final operations contain generated immutable reads alone.
            return done({ block: { statements: toArray(statements), exit: source.exit }, environment: inner, normal: true, hasLoopExit: false, hasFunctionExit: false, next: count })
        }
        const statement = source.statements[Number(index)]
        if (statement[0] === 'define') {
            return bind(skeletonValueWith(stateTask)(statement[2], inner, context, recipes, count), made => !made.normal ? abrupt(concat(statements)(made.statements), made.environment, made.next)
                : each(index + 1, made.environment, concat(concat(statements)(made.statements))([['define', statement[1], made.value, statement[3]]]), made.next))
        }
        assert(statement[0] !== 'loop', 'the operand sequencer introduced a loop')
        if (statement[0] === 'block') {
            return bind(skeletonBlockWith(stateTask)(statement[2], inner, context, recipes, count), made => {
                const sources = made.normal ? changedSources(inner, made.environment, context) : []
                const results = bindings(made.next, sources.length)
                /** @type {List<Statement>} */
                const following = concat(statements)([['block', [...statement[1], ...results], skeletonResults(made, sources)]])
                return !made.normal ? abrupt(following, inner, made.next) : each(index + 1,
                    _extended(inner, sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))), following, made.next + sources.length)
            })
        }
        return bind(skeletonValueWith(stateTask)(statement[2], inner, context, recipes, count), test => {
            assert(test.normal, 'a generated optional guard contains a source recipe')
            return bind(skeletonBlockWith(stateTask)(statement[3], test.environment, context, recipes, test.next), branch =>
                bind(skeletonBlockWith(stateTask)(statement[4], test.environment, context, recipes, branch.next), otherwise => {
                    const current = test.environment
                    assert(otherwise.normal, 'a skipped optional region contains a source recipe')
                    const sources = changedIn(current, [...(branch.normal ? writtenSince(branch.environment, current) : []), ...writtenSince(otherwise.environment, current)], context)
                    const results = bindings(otherwise.next, sources.length)
                    /** @type {List<Statement>} */
                    const following = concat(concat(statements)(test.statements))([['if', [...statement[1], ...results], test.value, skeletonResults(branch, sources), skeletonResults(otherwise, sources)]])
                    return each(index + 1,
                        _extended(current, sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))), following, otherwise.next + sources.length)
                }))
        })
    })
    return each(0, environment, null, next)
}

/** A normalized source region as one expression result, retaining abrupt work. @type {(made: Normalized) => _Evaluated} */
const regionValue = made => {
    if (!made.normal) { return { value: undefined, environment: made.environment, statements: [['block', [], made.block]], normal: false, next: made.next } }
    assert(made.block.exit[0] === 'yield' && made.block.exit[1].length === 1, 'a source value region does not yield one value')
    return { statements: made.block.statements, value: made.block.exit[1][0], environment: made.environment, normal: true, next: made.next }
}

/** Expose one operator with placeholders, then evaluate its source recipes in the shared order. @type {(stateTask: _StateTask) => (source: Operator<SourceValue>, environment: Environment, context: Context, next: number) => Task<_Evaluated>} */
const sequencedOperatorWith = stateTask => (source, environment, context, next) => {
    const member = source[0] === '()' && source[1] instanceof Array && source[1][0] === '.' && source[1].length === 3 ? source[1] : null
    const operator = member === null ? source : /** @type {Operator<SourceValue>} */ (['.', member[1], member[2], ['|()', source[2]]])
    const inputs = operatorOperands(operator)
    const placeholders = bindings(next, inputs.length)
    const recipes = fromEntries(placeholders.map((id, index) => /** @type {const} */ ([id, inputs[Number(index)]])))
    const exposed = _exposeOperands(mapOperator((_, index) => reference(placeholders[Number(index)]))(operator), next + inputs.length, null, next + inputs.length + 1)
    assert(exposed.statement !== null && exposed.statement[0] === 'block', 'a stateful expression has no operand region')
    // the exposure numbers what it makes from the count it is given and
    // answers no count: the region it made says how far it went
    const exposedTo = Math.max(next + inputs.length + 1, after(exposed.statement[2]))
    return bind(skeletonBlockWith(stateTask)(exposed.statement[2], environment, context, recipes, exposedTo), made => done(regionValue(made)))
}

/** Recipe re-entry shares the worklist with operand regions, including deep source chains. @type {(normalizedBlock: _NormalizeBlock) => (source: SourceValue, environment: Environment, context: Context, next: number) => Task<_Evaluated>} */
const stateTaskWith = normalizedBlock => (source, environment, context, next) => call(() => {
    const stateTask = stateTaskWith(normalizedBlock)
    if (!writesOuter(source, environment, context)) {
        const [value, made] = normalizedValueWith(normalizedBlock, stateTask)(environment, context)(source, next)
        return done(unchangedValue(value, environment, made))
    }
    assert(source instanceof Array, 'a stateful value is no source expression')
    if (source[0] === 'block') { return done(enclosedValueWith(normalizedBlock)(returnedBlock(source[1]), environment, environment, context, next)) }
    // A literal callee has no observable construction work. Snapshot its
    // captures after argument evaluation, when JavaScript's direct call reads
    // the enclosing variables, rather than retaining versions an argument
    // block can replace. Materializing the argument list preserves spread
    // order and lets the ordinary sequencer own any following chain steps.
    if ((source[0] === '()' || source[0] === '?.()') && source[1] instanceof Array && source[1][0] === 'function'
        && source[2].some(argument => writesOuter(argument instanceof Array && argument[0] === '...' ? argument[1] : argument, environment, context))) {
        return bind(sequencedOperatorWith(stateTask)(['array', source[2]], environment, context, next), argumentsValue => {
            if (!argumentsValue.normal) { return done(argumentsValue) }
            const id = argumentsValue.next
            const inner = extendedBy(argumentsValue.environment, [id, reference(id)])
            const invocation = /** @type {Operator<SourceValue>} */ ([source[0], source[1], [['...', ['ref', id]]], ...source.length === 4 ? [source[3]] : []])
            return bind(sequencedOperatorWith(stateTask)(invocation, inner, context, argumentsValue.next + 1), result => done({ ...result,
                statements: [...argumentsValue.statements, ['define', id, argumentsValue.value, 'required'], ...result.statements],
                environment: _without(result.environment, id),
            }))
        })
    }
    if (source[0] === '()' && source[2].length === 0 && source[1] instanceof Array && source[1][0] === 'function') {
        const fn = source[1][1]
        assert(fn.parameters.length === 0 && fn.rest === null, 'a stateful immediate call has invocation bindings')
        return done(enclosedValueWith(normalizedBlock)(returnedBlock(fn.body), environment, environment, { ...context, loop: null, breakRegion: null }, next))
    }
    if (source[0] === '?:' || source[0] === '&&' || source[0] === '||' || source[0] === '??') {
        return bind(stateTask(source[1], environment, context, next), left => {
            if (!left.normal) { return done(left) }
            if (source[0] === '?:') {
                return bind(stateTask(source[2], left.environment, context, left.next), a =>
                    bind(stateTask(source[3], left.environment, context, a.next), b => done(conditionalValue(left, a, b, context, b.next))))
            }
            const tag = /** @type {LogicalId} */ (source[0])
            return bind(stateTask(source[2], left.environment, context, left.next), right => done(logicalState(tag, left, right, context)))
        })
    }
    return sequencedOperatorWith(stateTask)(/** @type {Operator<SourceValue>} */ (source), environment, context, next)
})

/** Ordered labels share one discriminant and short-circuit before the next label. The condition, and the count after it. @type {(discriminant: BindingId, labels: readonly SourceValue[], value: (source: SourceValue, next: number) => readonly [Value, number], next: number) => readonly [Value, number]} */
const caseCondition = (discriminant, labels, value, next) => {
    assert(labels.length !== 0, 'switch case without a label')
    /** @type {Value} */
    let condition = false
    let count = next
    for (let index = 0; index < labels.length; index += 1) {
        const [label, made] = value(labels[Number(index)], count)
        /** @type {Value} */
        const test = ['===', reference(discriminant), label]
        condition = index === 0 ? test : ['||', condition, test]
        count = made
    }
    return [condition, count]
}

/** Terminal branches retain their established value spelling when no retained state escapes. `next` is the count after all three. @type {(test: _Evaluated, branch: Normalized, otherwise: Normalized, context: Context, retained: readonly BindingId[], next: number) => Normalized} */
const terminalConditional = (test, branch, otherwise, context, retained, next) => {
    const join = restricted(context, retained)
    const sources = changedIn(test.environment, [
        ...(branch.normal ? writtenSince(branch.environment, test.environment) : []), ...(otherwise.normal ? writtenSince(otherwise.environment, test.environment) : [])], join)
    const selected = sources.length === 0 ? { statements: test.statements, value: /** @type {Value} */ (['if', test.value, branch.block, otherwise.block]),
        environment: test.environment, normal: branch.normal || otherwise.normal, next }
        : conditionalValue(test, regionValue(branch), regionValue(otherwise), join, next)
    return { block: { statements: selected.statements, exit: ['yield', [selected.value]] }, environment: selected.environment,
        normal: selected.normal, hasLoopExit: branch.hasLoopExit || otherwise.hasLoopExit, hasFunctionExit: branch.hasFunctionExit || otherwise.hasFunctionExit, next: selected.next }
}

/** Stacked labels evaluate lazily and keep the versions established by reached labels. @type {(normalizedBlock: _NormalizeBlock, stateTask: _StateTask) => (discriminant: BindingId, labels: readonly SourceValue[], environment: Environment, context: Context, next: number) => _Evaluated} */
const caseStateWith = (normalizedBlock, stateTask) => (discriminant, labels, environment, context, next) => {
    /** @type {(remaining: readonly SourceValue[], inner: Environment, count: number) => Task<_Evaluated>} */
    const each = (remaining, inner, count) => call(() => {
        if (!remaining.some(label => writesOuter(label, inner, context))) {
            const [condition, made] = caseCondition(discriminant, remaining, normalizedValueWith(normalizedBlock, stateTask)(inner, context), count)
            return done(unchangedValue(condition, inner, made))
        }
        const label = assertNotNullish(remaining[0], 'switch case without a label')
        const made = normalizedStateWith(stateTask)(inner, context, count)(label)
        const test = { ...made, value: /** @type {Value} */ (['===', reference(discriminant), made.value]) }
        if (!made.normal || remaining.length === 1) { return done(test) }
        return bind(each(remaining.slice(1), made.environment, made.next), following =>
            done(conditionalValue(test, unchangedValue(true, made.environment, following.next), following, context, following.next)))
    })
    return run(each(labels, environment, next))
}

/** Source terminal branches yield their value and retain their final source versions. @type {(normalizedBlock: _NormalizeBlock, stateTask: _StateTask) => (exit: Exclude<SourceExit, readonly ['terminal-loop', SourceLoop]>, environment: Environment, context: Context, retained: readonly BindingId[], next: number) => Normalized} */
const normalizedExitWith = (normalizedBlock, stateTask) => (exit, environment, context, retained, next) => {
    if (exit[0] === 'throw' || exit[0] === 'yield' || exit[0] === 'return') {
        const made = normalizedStateWith(stateTask)(environment, context, next)(exit[0] === 'return' ? exit[2] : exit[1])
        return { block: { statements: made.statements, exit: exit[0] === 'throw' ? ['throw', made.value] : ['yield', [made.value]] }, environment: made.environment,
            normal: made.normal && exit[0] !== 'throw', hasLoopExit: false, hasFunctionExit: false, next: made.next }
    }
    const test = normalizedStateWith(stateTask)(environment, context, next)(exit[1])
    if (!test.normal) { return { block: evaluatedBlock(test), environment: test.environment, normal: false, hasLoopExit: false, hasFunctionExit: false, next: test.next } }
    const keep = retained
    if (exit[0] === 'if') {
        const branch = normalizedBlock(exit[2], test.environment, context, test.next, keep)
        const otherwise = normalizedBlock(exit[3], test.environment, context, branch.next, keep)
        return terminalConditional(test, branch, otherwise, context, keep, otherwise.next)
    }
    const discriminant = test.next
    /** @type {(index: number, inner: Environment, count: number) => Task<Normalized>} */
    const each = (index, inner, count) => call(() => {
        if (index === exit[2].length) { return done(normalizedBlock(exit[3], inner, context, count, keep)) }
        const arm = exit[2][Number(index)]
        const condition = caseStateWith(normalizedBlock, stateTask)(discriminant, arm.labels, inner, context, count)
        if (!condition.normal) { return done({ block: evaluatedBlock(condition), environment: condition.environment, normal: false, hasLoopExit: false, hasFunctionExit: false, next: condition.next }) }
        const branch = normalizedBlock(arm.body, condition.environment, context, condition.next, keep)
        return bind(each(index + 1, condition.environment, branch.next), following => done(terminalConditional(condition, branch, following, context, keep, following.next)))
    })
    const tail = run(each(0, test.environment, test.next + 1))
    return { ...tail, block: { statements: [...test.statements, ['define', discriminant, test.value, 'required'], ...tail.block.statements], exit: tail.block.exit } }
}

/** Reached switch labels pass their state to the chosen case or the following label. @type {(normalizedBlock: _NormalizeBlock, stateTask: _StateTask) => (source: SourceSwitch, environment: Environment, context: Context, next: number) => Normalized} */
const statefulSwitchWith = (normalizedBlock, stateTask) => (source, environment, context, next) => {
    const selected = normalizedStateWith(stateTask)(environment, context, next)(source.discriminant)
    if (!selected.normal) { return { block: evaluatedBlock(selected), environment: selected.environment, normal: false, hasLoopExit: false, hasFunctionExit: false, next: selected.next } }
    const sources = loopSources(eventFacts(source.events).writes, selected.environment, context)
    const discriminant = selected.next
    const local = { ...context, breakRegion: { target: source.target, sources } }
    /** @type {(made: Normalized) => Block} */
    const completed = made => made.normal ? { ...made.block, exit: ['break', source.target, sources.map(source => lookup(made.environment, source))] } : made.block
    /** @type {(index: number, inner: Environment, count: number) => Task<{ readonly block: Block, readonly alternatives: readonly Normalized[], readonly next: number }>} */
    const each = (index, inner, count) => call(() => {
        if (index === source.cases.length) {
            const made = normalizedBlock(source.otherwise, inner, local, count, sources)
            return done({ block: completed(made), alternatives: [made], next: made.next })
        }
        const arm = source.cases[Number(index)]
        const condition = caseStateWith(normalizedBlock, stateTask)(discriminant, arm.labels, inner, context, count)
        if (!condition.normal) { return done({ block: evaluatedBlock(condition), alternatives: [], next: condition.next }) }
        const made = normalizedBlock(arm.body, condition.environment, local, condition.next, sources)
        return bind(each(index + 1, condition.environment, made.next), following => done({
            block: { statements: [...condition.statements, ['if', [], condition.value, completed(made), following.block]], exit: ['yield', []] },
            alternatives: [made, ...following.alternatives],
            next: following.next,
        }))
    })
    const { block: body, alternatives, next: reached } = run(each(0, selected.environment, selected.next + 1))
    const normal = alternatives.some(made => made.normal || hasLoopTransfer(made.block, source.target))
    const results = normal ? bindings(reached, sources.length) : []
    /** @type {Loop} */
    const loop = { target: source.target, parameters: [], initial: [], results,
        body: { ...body, exit: ['throw', 'a normalized switch case fell through'] } }
    /** @type {readonly Statement[]} */
    const statements = [...selected.statements, ['define', discriminant, selected.value, 'required']]
    return {
        block: normal ? { statements: [...statements, ['loop', loop]], exit: ['yield', []] }
            : { statements, exit: ['loop', loop] },
        environment: normal ? _extended(selected.environment, sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))) : selected.environment,
        normal,
        hasLoopExit: alternatives.some(made => made.hasLoopExit), hasFunctionExit: alternatives.some(made => made.hasFunctionExit),
        next: reached + results.length,
    }
}

/**
 * A switch is a one-pass transfer region. Its breaks supply normal state;
 * continues retain the enclosing loop and returns retain their function.
 * With no normal successor, its loop is the block exit and supplies no results
 * to an enclosing join.
 * @type {(normalizedBlock: _NormalizeBlock, stateTask: _StateTask) => (source: SourceSwitch, environment: Environment, context: Context, next: number) => Normalized}
 */
const normalizedSwitchWith = (normalizedBlock, stateTask) => (source, environment, context, next) => {
    if (writesOuter(source.discriminant, environment, context)
        || source.cases.some(arm => arm.labels.some(label => writesOuter(label, environment, context)))) {
        return statefulSwitchWith(normalizedBlock, stateTask)(source, environment, context, next)
    }
    const sources = loopSources(eventFacts(source.events).writes, environment, context)
    /** @type {Context} */
    const inner = { ...context, breakRegion: { target: source.target, sources } }
    const discriminant = next
    let count = next + 1
    /** @type {_Stack<Normalized>} */
    let newest = null
    for (const region of [...source.cases.map(arm => arm.body), source.otherwise]) {
        const made = normalizedBlock(region, environment, inner, count, sources)
        newest = { first: made, tail: newest }
        count = made.next
    }
    const alternatives = toArray(newest).toReversed()
    /** @type {(made: Normalized) => Block} */
    const completed = made => made.normal ? { ...made.block, exit: ['break', source.target, sources.map(source => lookup(made.environment, source))] } : made.block
    const value = normalizedValueWith(normalizedBlock, stateTask)(environment, context)
    let body = completed(alternatives[Number(alternatives.length - 1)])
    for (let index = source.cases.length - 1; index >= 0; index = index - 1) {
        const [condition, made] = caseCondition(discriminant, source.cases[Number(index)].labels, value, count)
        count = made
        body = { statements: [['if', [], condition, completed(alternatives[Number(index)]), body]], exit: ['yield', []] }
    }
    const [selected, reached] = value(source.discriminant, count)
    // Every case transfers, including the unmatched arm. Keep the unreachable
    // root terminal without inventing state reads or helper captures.
    body = { ...body, exit: ['throw', 'a normalized switch case fell through'] }
    const normal = alternatives.some(made => made.normal || hasLoopTransfer(made.block, source.target))
    const results = normal ? bindings(reached, sources.length) : []
    /** @type {Loop} */
    const loop = { target: source.target, parameters: [], initial: [], results, body }
    /** @type {readonly Statement[]} */
    const statements = [['define', discriminant, selected, 'required']]
    return {
        block: normal ? { statements: [...statements, ['loop', loop]], exit: ['yield', []] }
            : { statements, exit: ['loop', loop] },
        environment: normal ? _extended(environment, sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))) : environment,
        normal,
        hasLoopExit: alternatives.some(made => made.hasLoopExit),
        hasFunctionExit: alternatives.some(made => made.hasFunctionExit),
        next: reached + results.length,
    }
}

/**
 * Run a resolved update or post-test check before its owning continues. Inner loops and functions
 * own their transfers; resolved header identities survive body shadowing.
 * @type {(block: SourceBlock, step: SourceBlock) => SourceBlock}
 */
const continuedSteps = (block, step) => ({
    ...block,
    statements: block.statements.flatMap(/** @type {(statement: SourceStatement) => readonly SourceStatement[]} */ (statement => {
        if (statement[0] === 'continue') { return [...step.statements, statement] }
        if (statement[0] === 'if') {
            return [['if', statement[1], continuedSteps(statement[2], step), continuedSteps(statement[3], step)]]
        }
        if (statement[0] === 'switch') {
            const region = statement[1]
            return [['switch', { ...region,
                cases: region.cases.map(arm => ({ ...arm, body: continuedSteps(arm.body, step) })),
                otherwise: continuedSteps(region.otherwise, step),
            }]]
        }
        return [statement]
    })),
})

/**
 * Ordinary and terminal loops share state and transfer normalization. Admission
 * has proved a terminal loop's literal condition and absence of an owning
 * break, so it has no normal results or condition-false continuation.
 * @type {(normalizedBlock: _NormalizeBlock, stateTask: _StateTask) => (loop: SourceLoop, environment: Environment, context: Context, terminal: boolean, next: number) => Normalized}
 */
const normalizedLoopWith = (normalizedBlock, stateTask) => (loop, environment, context, terminal, next) => {
    if (loop.postTest) {
        const check = /** @type {SourceBlock} */ ({ statements: [['if', loop.condition,
            { statements: [], exit: ['yield', undefined] },
            { statements: [['break', loop.target]], exit: ['yield', undefined] },
        ]], exit: ['yield', undefined] })
        return normalizedLoopWith(normalizedBlock, stateTask)({ target: loop.target, events: loop.events, body: loop.body, condition: true, step: check }, environment, context, false, next)
    }
    const events = eventFacts(loop.events)
    const sources = loopSources(events.references, environment, context)
    const parameters = bindings(next, sources.length)
    let results = terminal ? [] : bindings(next + sources.length, sources.length)
    const scope = _extended(environment, sources.map((source, index) => /** @type {const} */ ([source, reference(parameters[Number(index)])])))
    /** @type {NonNullable<Context['loop']>} */
    const transfer = { target: loop.target, sources }
    const condition = normalizedStateWith(stateTask)(scope, context, next + 2 * sources.length)(loop.condition)
    let sourceBody = loop.body
    if (loop.step !== undefined) {
        const continued = continuedSteps(loop.body, loop.step)
        sourceBody = { ...continued, statements: [...continued.statements, ...loop.step.statements] }
    }
    const step = normalizedBlock(sourceBody, condition.environment, { ...context, loop: transfer, breakRegion: transfer }, condition.next, sources)
    terminal ||= condition.value === true && condition.statements.length === 0 && !hasLoopTransfer(step.block, loop.target, 'break')
    if (terminal) { results = [] }
    /** @type {Block} */
    const continuing = step.normal && step.block.exit[0] === 'yield'
        ? { ...step.block, exit: ['continue', loop.target, sources.map(source => lookup(step.environment, source))] }
        : step.block
    /** @type {Block} */
    const body = terminal || condition.value === true && condition.statements.length === 0 && step.hasLoopExit ? continuing : {
        statements: [...condition.statements, ['if', [], condition.value,
            continuing,
            { statements: [], exit: ['break', loop.target, sources.map(source => lookup(condition.environment, source))] },
        ]],
        exit: ['yield', []],
    }
    /** @type {Loop} */
    const normalized = { target: loop.target, parameters, initial: sources.map(source => lookup(environment, source)), results, body }
    const resultIds = results
    return {
        block: terminal ? { statements: [], exit: ['loop', normalized] }
            : { statements: [['loop', normalized]], exit: ['yield', []] },
        environment: terminal ? environment : _extended(environment, written(sources, events.writes, resultIds)),
        normal: !terminal,
        hasLoopExit: step.hasFunctionExit,
        hasFunctionExit: step.hasFunctionExit,
        next: step.next,
    }
}

/**
 * Spread supplies the existing iterable admission and Unicode behavior once at
 * entry. The callback bindings and source state use the ordinary structured-loop
 * helper; its scoped completion transport keeps break and function exits owned.
 * @type {(normalizedBlock: _NormalizeBlock, stateTask: _StateTask) => (loop: SourceForOf, environment: Environment, context: Context, next: number) => Normalized}
 */
const normalizedForOfWith = (normalizedBlock, stateTask) => (loop, environment, context, next) => {
    const entry = normalizedStateWith(stateTask)(environment, context, next)(loop.source)
    if (!entry.normal) {
        return { block: evaluatedBlock(entry), environment: entry.environment, normal: false, hasLoopExit: true, hasFunctionExit: true, next: entry.next }
    }
    const given = entry.next
    const items = entry.next + 1
    const active = entry.next + 2
    const item = entry.next + 3
    const events = eventFacts(loop.events)
    const sources = loopSources(events.references, entry.environment, context)
    const parameters = bindings(entry.next + 4, sources.length)
    const results = bindings(entry.next + 4 + sources.length, sources.length)
    const scope = _extended(entry.environment, [
        ...sources.map((source, index) => /** @type {const} */ ([source, reference(parameters[Number(index)])])),
        [loop.item, reference(item)],
    ])
    /** @type {NonNullable<Context['loop']>} */
    const transfer = { target: loop.target, sources }
    const step = normalizedBlock(loop.body, scope, { ...context, loop: transfer, breakRegion: transfer }, entry.next + 4 + 2 * sources.length, sources)
    /** @type {Block} */
    const continuing = step.block.exit[0] === 'yield'
        ? { ...step.block, exit: ['continue', loop.target, sources.map(source => lookup(step.environment, source))] }
        : step.block
    /** @type {Block} */
    const body = {
        statements: [['if', [], reference(active), continuing,
            { statements: [], exit: ['break', loop.target, parameters.map(reference)] },
        ]],
        exit: ['yield', []],
    }
    return {
        block: {
            // The loop reads what it is given as an iterable: a copy of it,
            // which fails for what cannot be iterated and takes a string by
            // its characters. An array is read as it is, as an array
            // pattern reads one: the copy would be the same array again.
            statements: [...entry.statements, ['define', given, entry.value, 'required'],
                ['define', items, ['?:', ['instanceof', reference(given), 'Array'], reference(given), ['array', [['...', reference(given)]]]], 'required'],
                ['loop', { target: loop.target, fold: { source: items, active, item }, parameters, initial: sources.map(source => lookup(entry.environment, source)), results, body }],
            ],
            exit: ['yield', []],
        },
        environment: _extended(entry.environment, written(sources, events.writes, results)),
        normal: true,
        hasLoopExit: step.hasFunctionExit,
        hasFunctionExit: step.hasFunctionExit,
        next: step.next,
    }
}

/**
 * Assignments retain their source identity until this complete scan. Source
 * loop inputs, iteration versions and results are chosen here, after analysis.
 *
 * @type {(source: SourceBlock, environment: Environment, context: Context, next: number, retained?: readonly BindingId[]) => Normalized}
 */
const normalizedBlock = (source, environment, context, next, retained = []) => {
    const stateTask = stateTaskWith(normalizedBlock)
    let inner = environment
    let count = next
    /** @type {List<Statement>} */
    let statements = null
    let hasLoopExit = false
    let hasFunctionExit = false
    for (let index = 0; index < source.statements.length; index += 1) {
        const statement = source.statements[Number(index)]
        if (statement[0] === 'return' || statement[0] === 'throw') {
            const made = normalizedStateWith(stateTask)(inner, context, count)(statement[0] === 'return' ? statement[2] : statement[1])
            const exit = statement[0] === 'return' ? /** @type {const} */ (['return', statement[1], made.value]) : /** @type {const} */ (['throw', made.value])
            return { block: pruneAliases({ statements: toArray(concat(statements)(made.statements)), exit }, []), environment: made.environment, normal: false, hasLoopExit: true, hasFunctionExit: true, next: made.next }
        }
        if (statement[0] === 'break' || statement[0] === 'continue') {
            const loop = assertNotNullish(statement[0] === 'break' && context.breakRegion?.target === statement[1] ? context.breakRegion : context.loop, 'a source transfer has no target')
            assert(loop.target === statement[1], 'a source loop exit targets another loop')
            const current = inner
            const values = loop.sources.map(source => lookup(current, source))
            return { block: pruneAliases({ statements: toArray(statements), exit: [statement[0], loop.target, values] }, []), environment: inner, normal: false,
                hasLoopExit: hasLoopExit || loop === context.loop, hasFunctionExit, next: count }
        }
        if (statement[0] === 'initialize') {
            const members = context.groups.find(group => group[0] === statement[1].ids[0])
            if (members !== undefined) {
                const group = bindings(count, members.length)
                count = count + members.length
                inner = _extended(inner, members.map((id, i) => /** @type {const} */ ([id, reference(group[Number(i)])])))
                for (let i = 0; i < group.length; i += 1) {
                    const member = source.statements[Number(index + i)]
                    assert(member[0] === 'initialize' && member[2] instanceof Array && member[2][0] === 'function')
                    const [fn, made] = functionValueWith(normalizedBlock, stateTask)(member[2][1], inner, context, count)
                    count = made
                    statements = concat(statements)([['define', group[Number(i)], ['function', { ...fn, group }], 'required']])
                }
                index += group.length - 1
                continue
            }
            const value = normalizedStateWith(stateTask)(inner, context, count)(statement[2])
            statements = concat(statements)(value.statements)
            if (!value.normal) { return { block: pruneAliases({ statements: toArray(statements), exit: ['yield', []] }, []), environment: value.environment, normal: false, hasLoopExit, hasFunctionExit, next: value.next } }
            const made = expandedWith(stateTask)(statement[1], value.value, value.environment, false, context, value.next)
            inner = made.environment
            statements = concat(statements)(made.statements)
            count = made.next
            continue
        }
        if (statement[0] === 'write') {
            assert(factOf(context, statement[1])?.isMutable === true, 'write without complete source analysis')
            const value = normalizedStateWith(stateTask)(inner, context, count)(statement[2])
            statements = concat(statements)(value.statements)
            if (!value.normal) { return { block: pruneAliases({ statements: toArray(statements), exit: ['yield', []] }, []), environment: value.environment, normal: false, hasLoopExit, hasFunctionExit, next: value.next } }
            const made = establish(value.environment, statement[1], value.value, false, value.next)
            inner = made.environment
            statements = concat(statements)(made.statements)
            count = made.next
            continue
        }
        if (statement[0] === 'compound-write') {
            const [, id, tag, operand] = statement
            assert(factOf(context, id)?.isMutable === true, 'compound write without complete source analysis')
            const current = lookup(inner, id)
            const right = normalizedStateWith(stateTask)(inner, context, count)(operand)
            const lazy = tag === '&&' || tag === '||' || tag === '??'
            if (!lazy || right.normal && right.statements.length === 0 && changedSources(inner, right.environment, context).length === 0) {
                statements = concat(statements)(right.statements)
                if (!right.normal) { return { block: pruneAliases({ statements: toArray(statements), exit: ['yield', []] }, []), environment: right.environment, normal: false, hasLoopExit, hasFunctionExit, next: right.next } }
                const made = establish(right.environment, id, /** @type {Value} */ ([tag, current, right.value]), false, right.next)
                inner = made.environment
                statements = concat(statements)(made.statements)
                count = made.next
                continue
            }
            const made = right.normal ? establish(right.environment, id, right.value, false, right.next) : null
            const selected = made === null ? right : { ...right, statements: [...right.statements, ...made.statements],
                environment: made.environment, value: lookup(made.environment, id), next: made.next }
            const skipped = unchangedValue(current, inner, selected.next)
            const test = unchangedValue(tag === '??' ? nullishTest(current) : current, inner, selected.next)
            const joined = conditionalValue(test, tag === '||' ? skipped : selected, tag === '||' ? selected : skipped, context, selected.next)
            statements = concat(statements)(joined.statements)
            inner = joined.environment
            count = joined.next
            continue
        }
        if (statement[0] === 'if') {
            const test = normalizedStateWith(stateTask)(inner, context, count)(statement[1])
            statements = concat(statements)(test.statements)
            inner = test.environment
            if (!test.normal) { return { block: pruneAliases({ statements: toArray(statements), exit: ['yield', []] }, []), environment: inner, normal: false, hasLoopExit, hasFunctionExit, next: test.next } }
            // Both arms' final versions must survive alias pruning before
            // the changed outer names become its explicit result signature.
            const current = inner
            const outer = context.bindings.filter(fact => holds(current, fact.id)).map(fact => fact.id)
            const branch = normalizedBlock(statement[2], inner, context, test.next, outer)
            const otherwise = normalizedBlock(statement[3], inner, context, branch.next, outer)
            hasLoopExit = hasLoopExit || branch.hasLoopExit || otherwise.hasLoopExit
            hasFunctionExit = hasFunctionExit || branch.hasFunctionExit || otherwise.hasFunctionExit
            const writes = sortedSetOf([...(branch.normal ? writtenSince(branch.environment, inner) : []), ...(otherwise.normal ? writtenSince(otherwise.environment, inner) : [])])
            const sources = outer.filter(id => sortedGet(writes, id) !== null)
            const results = bindings(otherwise.next, sources.length)
            count = otherwise.next + sources.length
            statements = concat(statements)([['if', results, test.value,
                branch.normal ? { ...branch.block, exit: ['yield', sources.map(source => lookup(branch.environment, source))] } : branch.block,
                otherwise.normal ? { ...otherwise.block, exit: ['yield', sources.map(source => lookup(otherwise.environment, source))] } : otherwise.block,
            ]])
            if (!branch.normal && !otherwise.normal) { return { block: pruneAliases({ statements: toArray(statements), exit: ['yield', []] }, []), environment: inner, normal: false, hasLoopExit, hasFunctionExit, next: count } }
            inner = _extended(inner, sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])])))
            continue
        }
        if (statement[0] === 'switch') {
            const made = normalizedSwitchWith(normalizedBlock, stateTask)(statement[1], inner, context, count)
            statements = concat(statements)(made.block.statements)
            hasLoopExit = hasLoopExit || made.hasLoopExit
            hasFunctionExit = hasFunctionExit || made.hasFunctionExit
            if (!made.normal) { return { block: pruneAliases({ statements: toArray(statements), exit: made.block.exit }, []), environment: inner, normal: false, hasLoopExit, hasFunctionExit, next: made.next } }
            inner = made.environment
            count = made.next
            continue
        }
        const made = statement[0] === 'for-of' ? normalizedForOfWith(normalizedBlock, stateTask)(statement[1], inner, context, count) : normalizedLoopWith(normalizedBlock, stateTask)(statement[1], inner, context, false, count)
        statements = concat(statements)(made.block.statements)
        hasLoopExit = hasLoopExit || made.hasLoopExit
        hasFunctionExit = hasFunctionExit || made.hasFunctionExit
        if (!made.normal) { return { block: pruneAliases({ statements: toArray(statements), exit: made.block.exit }, []), environment: made.environment, normal: false, hasLoopExit, hasFunctionExit, next: made.next } }
        inner = made.environment
        count = made.next
    }
    if (source.exit[0] === 'terminal-loop') {
        const terminal = normalizedLoopWith(normalizedBlock, stateTask)(source.exit[1], inner, context, true, count)
        return {
            block: pruneAliases({ statements: toArray(concat(statements)(terminal.block.statements)), exit: terminal.block.exit }, []),
            environment: inner,
            normal: false,
            hasLoopExit: hasLoopExit || terminal.hasLoopExit,
            hasFunctionExit: hasFunctionExit || terminal.hasFunctionExit,
            next: terminal.next,
        }
    }
    const terminal = normalizedExitWith(normalizedBlock, stateTask)(source.exit, inner, context, retained, count)
    return { block: pruneAliases({ statements: toArray(concat(statements)(terminal.block.statements)), exit: terminal.block.exit }, retained.map(id => lookup(terminal.environment, id))),
        environment: terminal.environment, normal: terminal.normal, hasLoopExit: hasLoopExit || terminal.hasLoopExit, hasFunctionExit: hasFunctionExit || terminal.hasFunctionExit,
        next: terminal.next }
}

/**
 * Import aliases share supplied graph identities. Required input definitions
 * keep unused or lazy-only module loads eager; graph construction removes
 * anchors already reached through eager dependencies.
 *
 * @type {(resolved: ResolvedModule, imports: readonly unknown[]) => Result<Module, string>}
 */
export const tryNormalize = (resolved, imports) => {
    // the count starts after every binding the source has, those of its
    // nested functions included (`origins` names them all), so that a
    // number is one binding's across the source and what is made from it.
    // The parser numbers its bindings below zero, so the start is zero for
    // what it parsed.
    const start = resolved.origins.reduce((next, origin) => Math.max(next, origin.id + 1),
        resolved.bindings.reduce((next, fact) => Math.max(next, fact.id + 1), 0))
    const parameters = bindings(start, resolved.imports.length)
    const established = bindings(start + resolved.imports.length, resolved.imports.length)
    const representatives = resolved.imports.map((_, i) => imports.findIndex(value => Object.is(value, imports[Number(i)])))
    const environment = _extended(_noEnvironment, resolved.imports.flatMap((imported, i) => imported.binding === null ? [] : [/** @type {const} */ ([imported.binding, reference(established[Number(representatives[Number(i)])])])]))
    const scopes = scopesOf(resolved.scope)
    /** @type {Context} */
    const context = { bindings: resolved.bindings, facts: sortedFrom(resolved.bindings.map(fact => /** @type {const} */ ([fact.id, fact]))),
        order: sortedFrom(resolved.bindings.map((fact, place) => /** @type {const} */ ([fact.id, place]))),
        scopes: fromEntries(scopes.map(scope => /** @type {const} */ ([scope.target, scope]))), groups: resolved.groups ?? [], loop: null, breakRegion: null,
        writes: sourceWrites(resolved.body, fromEntries(scopes.map(scope => /** @type {const} */ ([scope.target, eventFacts(scope.events).writes])))) }
    const nodes = mapEntries(context.writes).map(([node]) => node)
    const equality = nodes.find(node => node instanceof Array && (node[0] === '==' || node[0] === '!='))
    if (equality instanceof Array) { return error(`${equality[0]} AST-to-FAST conversion is not implemented`) }
    const normalized = normalizedBlock(resolved.body, environment, context, start + 2 * resolved.imports.length).block
    const prefix = parameters.flatMap((id, i) => representatives[Number(i)] === i ? [/** @type {Statement} */ (['define', established[Number(i)], reference(id), 'required'])] : [])
    return ok({ parameters, body: { statements: [...prefix, ...normalized.statements], exit: normalized.exit } })
}

/** Normalize an admitted source module; throws its conversion refusal otherwise. @type {(resolved: ResolvedModule, imports: readonly unknown[]) => Module} */
export const normalize = (resolved, imports) => unwrap(tryNormalize(resolved, imports))
