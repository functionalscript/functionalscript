/**
 * Expand resolved source patterns, defaults and control flow, then give every
 * assignment an immutable value. Source declaration identities and complete
 * write/capture facts reach this pass before generated boundaries exist.
 *
 * @module
 *
 * @import { BindingEvent, BindingId, BindingScope, Block, Function as FastFunction, Loop, Operator, Statement, Value } from '../types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { ResolvedModule } from '../../../compiler/parser/types.ts'
 * @import { LogicalId } from '../../../edag/types.ts'
 * @import { ExpansionPlan, SourceBlock, SourceExit, SourceForOf, SourceFunction, SourceLoop, SourceOperator, SourceStatement, SourceSwitch, SourceValue } from './source.ts'
 * @import { Module } from './types.ts'
 * @import { Task } from '../task/types.ts'
 * @import { Context, Environment, Established, _Evaluated, _EvaluatedValues, Normalized, _NormalizeBlock, _StateTask, _Recipes, Results, Work } from './private.ts'
 */

import { error, ok, unwrap } from '../../../types/result/module.f.js'
import { assert, assertNotNullish } from '../../../asserts/module.f.js'
import { mapOperator, nullishTest, operatorOperands, undefinedDefaults } from '../module.f.js'
import { foldNodes, hasLoopTransfer } from '../control/module.f.js'
import { returnedBlock, hasRetainedReturn } from './completion/module.f.js'
import { _exposeOperands } from '../returns/module.f.js'
import { bind, call, done, run } from '../task/module.f.js'
import { after } from '../unique/module.f.js'
import { writes as sourceWrites } from './effects/module.f.js'
import { fromEntries, mapEntries, mapGet, mapHas } from '../../../types/map/module.f.js'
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

/** The latest immutable version of one original source declaration. @type {(environment: Environment, id: BindingId) => Value} */
const lookup = (environment, id) => assertNotNullish(environment.findLast(([source]) => source === id), 'uninitialized source binding')[1]

/** Source regions retain their function; only ordinary functions add scopes. @type {(root: BindingScope) => readonly BindingScope[]} */
const scopesOf = root => {
    /** @type {readonly BindingScope[]} */
    let scopes = []
    /** @type {readonly BindingEvent[]} */
    let pending = [['function', root]]
    while (pending.length !== 0) {
        const [event, ...rest] = pending
        if (event[0] === 'function') { scopes = [...scopes, event[1]]; pending = [...event[1].events, ...rest] }
        else { pending = event[0] === 'region' ? [...event[1], ...rest] : rest }
    }
    return scopes
}

/**
 * Source references and writes in first-use order, including nested scopes.
 * @type {(events: readonly BindingEvent[]) => { readonly references: readonly BindingId[], readonly writes: readonly BindingId[] }}
 */
const eventFacts = events => {
    /** @type {readonly BindingId[]} */
    let found = []
    /** @type {readonly BindingId[]} */
    let writes = []
    let pending = events
    while (pending.length !== 0) {
        const [event, ...rest] = pending
        if (event[0] === 'function') { pending = [...event[1].events, ...rest]; continue }
        if (event[0] === 'region') { pending = [...event[1], ...rest]; continue }
        if (event[0] !== 'initialize' && !found.includes(event[1])) { found = [...found, event[1]] }
        if (event[0] === 'write' && !writes.includes(event[1])) { writes = [...writes, event[1]] }
        pending = rest
    }
    return { references: found, writes }
}

/**
 * Shared facts choose external source declarations. The event order preserves
 * first reference order, including forwarding needed to construct a child.
 * No mutability or capture predicate is recomputed from executable values.
 *
 * @type {(context: Context, fn: SourceFunction) => readonly BindingId[]}
 */
const captureSources = (context, fn) => {
    const scope = assertNotNullish(context.scopes.find(scope => scope.target === fn.target), 'missing source function facts')
    const scopes = scopesOf(scope)
    const own = scopes.flatMap(scope => scope.bindings)
    const targets = scopes.map(scope => scope.target)
    const eligible = context.bindings.filter(fact => fact.id !== fn.self && !own.includes(fact.id) && fact.capturedBy.some(target => targets.includes(target))).map(fact => fact.id)
    return eventFacts(scope.events).references.filter(id => eligible.includes(id))
}

/**
 * Shared whole-scope write facts choose state; the preserved loop trace chooses
 * references. Outer declaration order fixes both signatures. Loop-local names
 * are absent from the entry environment and never become loop state.
 * @type {(used: readonly BindingId[], environment: Environment, context: Context) => readonly BindingId[]}
 */
const loopSources = (used, environment, context) => context.bindings.filter(fact => fact.isMutable && used.includes(fact.id) && environment.some(([id]) => id === fact.id)).map(fact => fact.id)

/**
 * Capture and rest pruning follows normalized uses after unused aliases have
 * disappeared. Nested functions expose their established capture values alone,
 * as `control`'s `children` gives a function's captures and not its body: every
 * binding a `ref` reads, once each, in lexical order.
 *
 * @type {(root: Block) => readonly BindingId[]}
 */
const references = foldNodes(
    /** @type {(found: readonly BindingId[], node: Value | Block) => readonly BindingId[]} */
    (found, node) => node instanceof Array && node[0] === 'ref' && !found.includes(node[1]) ? [...found, node[1]] : found,
    [])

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
    let used = [
        ...references({ ...block, statements: block.statements.filter(statement => !readAlias(statement)) }),
        ...references({ statements: [], exit: ['yield', results] }),
    ]
    /** @type {readonly Statement[]} */
    let statements = []
    for (const statement of block.statements.toReversed()) {
        if (readAlias(statement)) {
            if (!used.includes(statement[1])) { continue }
            used = [...used, statement[2][1]]
        }
        statements = [statement, ...statements]
    }
    return { ...block, statements }
}

/**
 * Alias declarations preserve the established value rather than minting a
 * second node. Retained reads preserve lexical capture order without adding an
 * evaluation demand. A real initializer stays required even when overwritten.
 *
 * @type {(environment: Environment, id: BindingId, value: Value, alias: boolean, next: number) => Established}
 */
const establish = (environment, id, value, alias, next) => {
    if (alias) { return { environment: [...environment, [id, value]], statements: [], next } }
    const version = next
    return { environment: [...environment, [id, reference(version)]], statements: [['define', version, value, value instanceof Array && value[0] === 'ref' ? 'lazy' : 'required']], next: next + 1 }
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
const changedSources = (before, after, context) => {
    const writes = after.slice(before.length).map(([id]) => id)
    return context.bindings.filter(fact => writes.includes(fact.id) && before.some(([id]) => id === fact.id)).map(fact => fact.id)
}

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
    const sources = changedSources(test.environment, [...test.environment,
        ...(then.normal ? then.environment.slice(test.environment.length) : []),
        ...(otherwise.normal ? otherwise.environment.slice(test.environment.length) : [])], context)
    if (sources.length === 0 && then.statements.length === 0 && otherwise.statements.length === 0 && then.normal && otherwise.normal) {
        return { ...test, value: ['?:', test.value, then.value, otherwise.value], next }
    }
    const result = next
    const results = bindings(next + 1, sources.length)
    return { statements: [...test.statements, ['if', [result, ...results], test.value, valueResults(then, sources), valueResults(otherwise, sources)]],
        value: reference(result), environment: [...test.environment, ...sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))],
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
    /** @type {readonly Statement[]} */
    let statements = []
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
            statements = [...statements, ['define', raw, read, 'required']]
            const supplied = normalizedStateWith(stateTask)(inner, context, count + 1)(fallback.value)
            const chosen = conditionalValue(unchangedValue(['===', retained, undefined], inner, supplied.next), supplied, unchangedValue(retained, inner, supplied.next), context, supplied.next)
            selected = chosen.value
            inner = chosen.environment
            statements = [...statements, ...chosen.statements]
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
            statements = [...statements, ['define', held, selected, 'required']]
            selected = ['?:', ['instanceof', given, 'Array'], given, ['array', [['...', given]]]]
            count = count + 1
        }
        const made = establish(inner, plan.ids[Number(index)], selected, fallback === undefined && !spread && source === null && alias, count)
        inner = made.environment
        statements = [...statements, ...made.statements]
        count = made.next
    }
    return { environment: inner, statements, next: count }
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
const writesOuter = (root, environment, context) => (mapGet(context.writes, root) ?? []).some(id => environment.some(([outer]) => outer === id))

/** An expression already ended execution; keep its reached prefix in an abrupt region. @type {(value: _Evaluated) => Block} */
const evaluatedBlock = value => ({ statements: value.statements, exit: ['yield', []] })

/** An inlined value region returns updated outer bindings instead of dropping them. @type {(normalizedBlock: _NormalizeBlock) => (source: SourceBlock, outer: Environment, inner: Environment, context: Context, next: number) => _Evaluated} */
const enclosedValueWith = normalizedBlock => (source, outer, inner, context, next) => {
    const retained = context.bindings.filter(fact => outer.some(([id]) => id === fact.id)).map(fact => fact.id)
    const made = normalizedBlock(source, inner, context, next, retained)
    const sources = made.normal ? changedSources(outer, made.environment, context) : []
    if (!made.normal) { return { value: undefined, environment: outer, statements: [['block', [], made.block]], normal: false, next: made.next } }
    if (sources.length === 0) { return unchangedValue(['block', made.block], outer, made.next) }
    const result = made.next
    const results = bindings(made.next + 1, sources.length)
    assert(made.block.exit[0] === 'yield', 'a normal value region does not yield')
    return { statements: [['block', [result, ...results], { ...made.block,
        exit: ['yield', [...made.block.exit[1], ...sources.map(source => lookup(made.environment, source))]] }]],
        value: reference(result), environment: [...outer, ...sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))], normal: true,
        next: made.next + 1 + sources.length }
}

/** Ordinary invocation bindings and source parameter expansion share one scope. The function, and the count after it. @type {(normalizedBlock: _NormalizeBlock, stateTask: _StateTask) => (source: SourceFunction, environment: Environment, context: Context, next: number) => readonly [FastFunction, number]} */
const functionValueWith = (normalizedBlock, stateTask) => (source, environment, context, next) => {
    context = { ...context, loop: null, breakRegion: null }
    const sources = captureSources(context, source)
    // A parameter from the first default on is a parameter as the ones
    // before it are, read where the call passed it and `undefined` where
    // not, which is its default here: the one it was written with is a
    // test in the body. Beside a rest parameter it is an element of the
    // rest array instead, which then starts at the function's `length`.
    const count = source.rest === null ? source.parameters.length : source.length
    const parameters = bindings(next, count)
    const rest = next + count
    const self = next + count + 1
    const captures = sources.map((id, i) => ({ binding: next + count + 2 + i, value: lookup(environment, id) }))
    /** @type {Environment} */
    const captured = sources.map((id, i) => [id, reference(captures[Number(i)].binding)])
    /** @type {Established} */
    let current = { environment: source.self === null ? captured : [...captured, [source.self, reference(self)]], statements: [], next: next + count + 2 + sources.length }
    for (let index = 0; index < source.parameters.length; index += 1) {
        const parameter = source.parameters[Number(index)]
        const read = index < count ? reference(parameters[Number(index)]) : /** @type {Value} */ (['.', reference(rest), index - count])
        const rawBinding = current.next
        const raw = index < count ? read : reference(rawBinding)
        /** @type {readonly Statement[]} */
        const prefix = index >= count ? [...current.statements, ['define', rawBinding, read, 'required']] : current.statements
        // a default of `undefined` is what an omitted argument is read as
        const supplied = parameter.default === null || parameter.default.value === undefined ? null
            : normalizedStateWith(stateTask)(current.environment, context, current.next + 1)(parameter.default.value)
        const selected = supplied === null ? unchangedValue(raw, current.environment, current.next + 1)
            : conditionalValue(unchangedValue(['===', raw, undefined], current.environment, supplied.next), supplied, unchangedValue(raw, current.environment, supplied.next), context, supplied.next)
        const made = expandedWith(stateTask)(parameter.plan, selected.value, selected.environment, supplied === null, context, selected.next)
        current = { environment: made.environment, statements: [...prefix, ...selected.statements, ...made.statements], next: made.next }
    }
    if (source.rest !== null) {
        const late = source.parameters.length - source.length
        const value = late === 0 ? reference(rest) : /** @type {Value} */ (['()', ['.', reference(rest), 'slice'], [late]])
        const made = expandedWith(stateTask)(source.rest, value, current.environment, late === 0, context, current.next)
        current = { environment: made.environment, statements: [...current.statements, ...made.statements], next: made.next }
    }
    const completion = normalizedBlock(returnedBlock(source.body), current.environment, context, current.next)
    const normalized = completion.block
    /** @type {Block} */
    const body = { statements: [...current.statements, ...normalized.statements], exit: normalized.exit }
    const used = references(body)
    return [{
        target: source.target, parameters, ...undefinedDefaults(source.length, count),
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
    assert(made.environment.slice(inner.length).every(([id]) => !outer.some(([established]) => established === id)), 'a write escapes its block')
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
    /** @type {(index: number, inner: Environment, made: number, parts: readonly _Evaluated[]) => Task<_EvaluatedValues>} */
    const each = (index, inner, made, parts) => call(() => {
        if (index !== inputs.length && (parts.length === 0 || parts[Number(parts.length - 1)].normal)) {
            return bind(evaluate(inputs[Number(index)], inner, made), part => each(index + 1, part.environment, part.next, [...parts, part]))
        }
        let count = made
        const lifted = parts.some(part => part.statements.length !== 0)
        /** @type {readonly Statement[]} */
        let statements = []
        /** @type {readonly Value[]} */
        let values = []
        for (const part of parts) {
            statements = [...statements, ...part.statements]
            if (!part.normal) { break }
            if (lifted) {
                const id = count
                count = count + 1
                statements = [...statements, ['define', id, part.value, 'required']]
                values = [...values, reference(id)]
            } else { values = [...values, part.value] }
        }
        return done({ statements, values, environment: inner, normal: parts.every(part => part.normal), next: count })
    })
    return each(0, environment, next, [])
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
    /** @type {(statements: readonly Statement[], inner: Environment, count: number) => Task<Normalized>} */
    const abrupt = (statements, inner, count) => done({ block: { statements, exit: ['yield', []] }, environment: inner, normal: false, hasLoopExit: false, hasFunctionExit: false, next: count })
    /** @type {(index: number, inner: Environment, statements: readonly Statement[], count: number) => Task<Normalized>} */
    const each = (index, inner, statements, count) => call(() => {
        if (index === source.statements.length) {
            assert(source.exit[0] === 'yield', 'the operand sequencer introduced an abrupt exit')
            // The kernel established every source operand in its definitions;
            // final operations contain generated immutable reads alone.
            return done({ block: { statements, exit: source.exit }, environment: inner, normal: true, hasLoopExit: false, hasFunctionExit: false, next: count })
        }
        const statement = source.statements[Number(index)]
        if (statement[0] === 'define') {
            return bind(skeletonValueWith(stateTask)(statement[2], inner, context, recipes, count), made => !made.normal ? abrupt([...statements, ...made.statements], made.environment, made.next)
                : each(index + 1, made.environment, [...statements, ...made.statements, ['define', statement[1], made.value, statement[3]]], made.next))
        }
        assert(statement[0] !== 'loop', 'the operand sequencer introduced a loop')
        if (statement[0] === 'block') {
            return bind(skeletonBlockWith(stateTask)(statement[2], inner, context, recipes, count), made => {
                const sources = made.normal ? changedSources(inner, made.environment, context) : []
                const results = bindings(made.next, sources.length)
                const following = /** @type {readonly Statement[]} */ ([...statements, ['block', [...statement[1], ...results], skeletonResults(made, sources)]])
                return !made.normal ? abrupt(following, inner, made.next) : each(index + 1,
                    [...inner, ...sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))], following, made.next + sources.length)
            })
        }
        return bind(skeletonValueWith(stateTask)(statement[2], inner, context, recipes, count), test => {
            assert(test.normal, 'a generated optional guard contains a source recipe')
            return bind(skeletonBlockWith(stateTask)(statement[3], test.environment, context, recipes, test.next), branch =>
                bind(skeletonBlockWith(stateTask)(statement[4], test.environment, context, recipes, branch.next), otherwise => {
                    const current = test.environment
                    assert(otherwise.normal, 'a skipped optional region contains a source recipe')
                    const sources = changedSources(current, [...current, ...(branch.normal ? branch.environment.slice(current.length) : []), ...otherwise.environment.slice(current.length)], context)
                    const results = bindings(otherwise.next, sources.length)
                    const following = /** @type {readonly Statement[]} */ ([...statements, ...test.statements, ['if', [...statement[1], ...results], test.value, skeletonResults(branch, sources), skeletonResults(otherwise, sources)]])
                    return each(index + 1,
                        [...current, ...sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))], following, otherwise.next + sources.length)
                }))
        })
    })
    return each(0, environment, [], next)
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
            const inner = [...argumentsValue.environment, /** @type {const} */ ([id, reference(id)])]
            const invocation = /** @type {Operator<SourceValue>} */ ([source[0], source[1], [['...', ['ref', id]]], ...source.length === 4 ? [source[3]] : []])
            return bind(sequencedOperatorWith(stateTask)(invocation, inner, context, argumentsValue.next + 1), result => done({ ...result,
                statements: [...argumentsValue.statements, ['define', id, argumentsValue.value, 'required'], ...result.statements],
                environment: result.environment.filter(([source]) => source !== id),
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
    const join = { ...context, bindings: context.bindings.filter(fact => retained.includes(fact.id)) }
    const sources = changedSources(test.environment, [...test.environment,
        ...(branch.normal ? branch.environment.slice(test.environment.length) : []), ...(otherwise.normal ? otherwise.environment.slice(test.environment.length) : [])], join)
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
        environment: normal ? [...selected.environment, ...sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))] : selected.environment,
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
    /** @type {readonly Normalized[]} */
    let alternatives = []
    for (const region of [...source.cases.map(arm => arm.body), source.otherwise]) {
        const made = normalizedBlock(region, environment, inner, count, sources)
        alternatives = [...alternatives, made]
        count = made.next
    }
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
        environment: normal ? [...environment, ...sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))] : environment,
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
    const scope = /** @type {Environment} */ ([...environment, ...sources.map((source, index) => /** @type {const} */ ([source, reference(parameters[Number(index)])]))])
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
        environment: terminal ? environment : [...environment, ...sources.flatMap((source, index) => events.writes.includes(source) ? [/** @type {const} */ ([source, reference(resultIds[Number(index)])])] : [])],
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
    /** @type {Environment} */
    const scope = [...entry.environment,
        ...sources.map((source, index) => /** @type {const} */ ([source, reference(parameters[Number(index)])])),
        [loop.item, reference(item)],
    ]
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
        environment: [...entry.environment, ...sources.flatMap((source, index) => events.writes.includes(source) ? [/** @type {const} */ ([source, reference(results[Number(index)])])] : [])],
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
    /** @type {readonly Statement[]} */
    let statements = []
    let hasLoopExit = false
    let hasFunctionExit = false
    for (let index = 0; index < source.statements.length; index += 1) {
        const statement = source.statements[Number(index)]
        if (statement[0] === 'return' || statement[0] === 'throw') {
            const made = normalizedStateWith(stateTask)(inner, context, count)(statement[0] === 'return' ? statement[2] : statement[1])
            const exit = statement[0] === 'return' ? /** @type {const} */ (['return', statement[1], made.value]) : /** @type {const} */ (['throw', made.value])
            return { block: pruneAliases({ statements: [...statements, ...made.statements], exit }, []), environment: made.environment, normal: false, hasLoopExit: true, hasFunctionExit: true, next: made.next }
        }
        if (statement[0] === 'break' || statement[0] === 'continue') {
            const loop = assertNotNullish(statement[0] === 'break' && context.breakRegion?.target === statement[1] ? context.breakRegion : context.loop, 'a source transfer has no target')
            assert(loop.target === statement[1], 'a source loop exit targets another loop')
            const current = inner
            const values = loop.sources.map(source => lookup(current, source))
            return { block: pruneAliases({ statements, exit: [statement[0], loop.target, values] }, []), environment: inner, normal: false,
                hasLoopExit: hasLoopExit || loop === context.loop, hasFunctionExit, next: count }
        }
        if (statement[0] === 'initialize') {
            const members = context.groups.find(group => group[0] === statement[1].ids[0])
            if (members !== undefined) {
                const group = bindings(count, members.length)
                count = count + members.length
                inner = [...inner, ...members.map((id, i) => /** @type {const} */ ([id, reference(group[Number(i)])]))]
                for (let i = 0; i < group.length; i += 1) {
                    const member = source.statements[Number(index + i)]
                    assert(member[0] === 'initialize' && member[2] instanceof Array && member[2][0] === 'function')
                    const [fn, made] = functionValueWith(normalizedBlock, stateTask)(member[2][1], inner, context, count)
                    count = made
                    statements = [...statements, ['define', group[Number(i)], ['function', { ...fn, group }], 'required']]
                }
                index += group.length - 1
                continue
            }
            const value = normalizedStateWith(stateTask)(inner, context, count)(statement[2])
            statements = [...statements, ...value.statements]
            if (!value.normal) { return { block: pruneAliases({ statements, exit: ['yield', []] }, []), environment: value.environment, normal: false, hasLoopExit, hasFunctionExit, next: value.next } }
            const made = expandedWith(stateTask)(statement[1], value.value, value.environment, false, context, value.next)
            inner = made.environment
            statements = [...statements, ...made.statements]
            count = made.next
            continue
        }
        if (statement[0] === 'write') {
            assert(context.bindings.some(fact => fact.id === statement[1] && fact.isMutable), 'write without complete source analysis')
            const value = normalizedStateWith(stateTask)(inner, context, count)(statement[2])
            statements = [...statements, ...value.statements]
            if (!value.normal) { return { block: pruneAliases({ statements, exit: ['yield', []] }, []), environment: value.environment, normal: false, hasLoopExit, hasFunctionExit, next: value.next } }
            const made = establish(value.environment, statement[1], value.value, false, value.next)
            inner = made.environment
            statements = [...statements, ...made.statements]
            count = made.next
            continue
        }
        if (statement[0] === 'compound-write') {
            const [, id, tag, operand] = statement
            assert(context.bindings.some(fact => fact.id === id && fact.isMutable), 'compound write without complete source analysis')
            const current = lookup(inner, id)
            const right = normalizedStateWith(stateTask)(inner, context, count)(operand)
            const lazy = tag === '&&' || tag === '||' || tag === '??'
            if (!lazy || right.normal && right.statements.length === 0 && changedSources(inner, right.environment, context).length === 0) {
                statements = [...statements, ...right.statements]
                if (!right.normal) { return { block: pruneAliases({ statements, exit: ['yield', []] }, []), environment: right.environment, normal: false, hasLoopExit, hasFunctionExit, next: right.next } }
                const made = establish(right.environment, id, /** @type {Value} */ ([tag, current, right.value]), false, right.next)
                inner = made.environment
                statements = [...statements, ...made.statements]
                count = made.next
                continue
            }
            const made = right.normal ? establish(right.environment, id, right.value, false, right.next) : null
            const selected = made === null ? right : { ...right, statements: [...right.statements, ...made.statements],
                environment: made.environment, value: lookup(made.environment, id), next: made.next }
            const skipped = unchangedValue(current, inner, selected.next)
            const test = unchangedValue(tag === '??' ? nullishTest(current) : current, inner, selected.next)
            const joined = conditionalValue(test, tag === '||' ? skipped : selected, tag === '||' ? selected : skipped, context, selected.next)
            statements = [...statements, ...joined.statements]
            inner = joined.environment
            count = joined.next
            continue
        }
        if (statement[0] === 'if') {
            const test = normalizedStateWith(stateTask)(inner, context, count)(statement[1])
            statements = [...statements, ...test.statements]
            inner = test.environment
            if (!test.normal) { return { block: pruneAliases({ statements, exit: ['yield', []] }, []), environment: inner, normal: false, hasLoopExit, hasFunctionExit, next: test.next } }
            // Both arms' final versions must survive alias pruning before
            // the changed outer names become its explicit result signature.
            const current = inner
            const outer = context.bindings.filter(fact => current.some(([id]) => id === fact.id)).map(fact => fact.id)
            const branch = normalizedBlock(statement[2], inner, context, test.next, outer)
            const otherwise = normalizedBlock(statement[3], inner, context, branch.next, outer)
            hasLoopExit = hasLoopExit || branch.hasLoopExit || otherwise.hasLoopExit
            hasFunctionExit = hasFunctionExit || branch.hasFunctionExit || otherwise.hasFunctionExit
            const writes = [...(branch.normal ? branch.environment.slice(inner.length) : []), ...(otherwise.normal ? otherwise.environment.slice(inner.length) : [])].map(([id]) => id)
            const sources = outer.filter(id => writes.includes(id))
            const results = bindings(otherwise.next, sources.length)
            count = otherwise.next + sources.length
            statements = [...statements, ['if', results, test.value,
                branch.normal ? { ...branch.block, exit: ['yield', sources.map(source => lookup(branch.environment, source))] } : branch.block,
                otherwise.normal ? { ...otherwise.block, exit: ['yield', sources.map(source => lookup(otherwise.environment, source))] } : otherwise.block,
            ]]
            if (!branch.normal && !otherwise.normal) { return { block: pruneAliases({ statements, exit: ['yield', []] }, []), environment: inner, normal: false, hasLoopExit, hasFunctionExit, next: count } }
            inner = [...inner, ...sources.map((source, index) => /** @type {const} */ ([source, reference(results[Number(index)])]))]
            continue
        }
        if (statement[0] === 'switch') {
            const made = normalizedSwitchWith(normalizedBlock, stateTask)(statement[1], inner, context, count)
            statements = [...statements, ...made.block.statements]
            hasLoopExit = hasLoopExit || made.hasLoopExit
            hasFunctionExit = hasFunctionExit || made.hasFunctionExit
            if (!made.normal) { return { block: pruneAliases({ statements, exit: made.block.exit }, []), environment: inner, normal: false, hasLoopExit, hasFunctionExit, next: made.next } }
            inner = made.environment
            count = made.next
            continue
        }
        const made = statement[0] === 'for-of' ? normalizedForOfWith(normalizedBlock, stateTask)(statement[1], inner, context, count) : normalizedLoopWith(normalizedBlock, stateTask)(statement[1], inner, context, false, count)
        statements = [...statements, ...made.block.statements]
        hasLoopExit = hasLoopExit || made.hasLoopExit
        hasFunctionExit = hasFunctionExit || made.hasFunctionExit
        if (!made.normal) { return { block: pruneAliases({ statements, exit: made.block.exit }, []), environment: made.environment, normal: false, hasLoopExit, hasFunctionExit, next: made.next } }
        inner = made.environment
        count = made.next
    }
    if (source.exit[0] === 'terminal-loop') {
        const terminal = normalizedLoopWith(normalizedBlock, stateTask)(source.exit[1], inner, context, true, count)
        return {
            block: pruneAliases({ statements: [...statements, ...terminal.block.statements], exit: terminal.block.exit }, []),
            environment: inner,
            normal: false,
            hasLoopExit: hasLoopExit || terminal.hasLoopExit,
            hasFunctionExit: hasFunctionExit || terminal.hasFunctionExit,
            next: terminal.next,
        }
    }
    const terminal = normalizedExitWith(normalizedBlock, stateTask)(source.exit, inner, context, retained, count)
    return { block: pruneAliases({ statements: [...statements, ...terminal.block.statements], exit: terminal.block.exit }, retained.map(id => lookup(terminal.environment, id))),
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
    /** @type {Environment} */
    const environment = resolved.imports.flatMap((imported, i) => imported.binding === null ? [] : [[imported.binding, reference(established[Number(representatives[Number(i)])])]])
    const scopes = scopesOf(resolved.scope)
    /** @type {Context} */
    const context = { bindings: resolved.bindings, scopes, groups: resolved.groups ?? [], loop: null, breakRegion: null,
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
