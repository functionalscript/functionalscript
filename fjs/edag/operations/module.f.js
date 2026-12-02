/**
 * Shared represented operations. Each VM supplies operand evaluation and its
 * invocation model; this dispatcher threads that model's immutable state in
 * evaluation order and never materializes host values.
 *
 * A node is dispatched in tail position: a call whose value would be the
 * node's — a bare `()` or `?.()`, or the last call step of a chain, where the
 * callee is a represented function — is prepared and left for the executor
 * to make in the invocation's place, and the arms of `?:`, the last operand
 * of `,` and the right operand of `&&`, `||` and `??` are demanded through
 * the executor's `tail`, so the call they leave is the node's outcome. Every
 * other operand is demanded through `operand`, a value.
 *
 * @module
 * @import { ExpOp, StepOver, ItemsOver, Over } from '../types.ts'
 * @import { EdagValue, Values, Property, Array as ValueArray, Closure, CodeFunction, FilledRefMap, Function as ValueFunction, Intrinsic, RefMapValue, Runtime, Static } from '../value/types.ts'
 * @import { ValueResult } from '../value/control/types.ts'
 * @import { Body, Invoke, Outcome } from '../value/call/types.ts'
 * @import { Context, Evaluation, Evaluator, Tail } from './types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { _ResolvedMember } from './private.ts'
 */

import { isArray } from '../../types/array/module.f.js'
import { error, ok, okThen } from '../../types/result/module.f.js'
import { array } from '../value/array/module.f.js'
import { object, objectOf } from '../value/object/module.f.js'
import { codeLength, func } from '../value/function/module.f.js'
import { bind, call, invoker, prepareValues, settle } from '../value/call/module.f.js'
import { entry, findProperty, functionAt, hasEntry, read } from '../value/property/module.f.js'
import { throwValue } from '../value/control/module.f.js'
import { isFunction, isNullish, isUndefined, strictEqual, truthy, structEq, instanceOf, unary as semanticUnary, binary as semanticBinary } from '../value/semantics/module.f.js'
import { unary as numericUnary, binary as numericBinary } from '../value/numeric/module.f.js'
import { binary as relational } from '../value/relational/module.f.js'
import { toPrimitive, toString, toNumber } from '../value/convert/module.f.js'
import { admits, callee, hasMethod, method } from '../value/method/module.f.js'
import { staticBody } from '../value/property/module.f.js'
import { ownEntries } from '../value/entries/module.f.js'
import { isIntrinsic, isStatic, noStatic } from '../module.f.js'
import { entry as objectEntry } from '../../types/object/entry/module.f.js'
import { assertNotNullish } from '../../asserts/module.f.js'

/**
 * The failure of an `in` node under an executor whose runtime has no
 * `in` function, or no runtime at all: as {@link noStatic} for a static,
 * the operator refused by name, never answered with a plausible value.
 */
/** @type {string} */
export const noIn = 'no binding for the in operator'

/** @type {string} */
export const noTryFold = 'no binding for the tryFold operator'

/** The named failure for a missing Boolean conversion body. @type {string} */
export const noBoolean = 'no binding for the Boolean operator'

/** Propagate failures without running the continuation.
 * @template S
 * @template {Tail<S>} R
 * @param {Evaluation<S>} evaluation
 * @param {(v: EdagValue, state: S) => R} next
 * @returns {R | Evaluation<S>}
 */
const then = (evaluation, next) => {
    const [state, result] = evaluation
    const [kind, value] = result
    return kind === 'error' ? evaluation : next(value, state)
}

/**
 * The `entry` helper called, `['entry']`'s body for the executors that
 * invoke it: the value of the entry its second argument names among the
 * first's enumerable own properties, or `undefined`, the key converted as
 * `Object.getOwnPropertyDescriptor` converts one — through its own
 * `toString`, under `invoke`, where it is an object — after a nullish
 * receiver has failed, as `ToObject` fails before the key is read. The
 * two fixed arguments are the helper's `length`, padded with `undefined`
 * by the call.
 *
 * @type {(fixed: Values, invoke: Invoke) => ValueResult}
 */
export const entryCall = ([receiver, key], invoke) =>
    isNullish(receiver) ? error(['undefined']) : okThen(name => entry(receiver, name))(toString(key, invoke))

/** What a reference map holds for `key`, the newest entry first, or `undefined`. @type {(map: EdagValue, key: EdagValue) => EdagValue} */
const refMapFind = (map, key) => {
    let rest = map
    while (isArray(rest) && rest[0] === '.') {
        const [, [, older, [held, value]]] = /** @type {FilledRefMap} */ (rest)
        if (strictEqual(held, key)) { return value }
        rest = older
    }
    return ['undefined']
}

/**
 * A reference map called, `['refMap']`'s body and that of every map made
 * from it ([reference map](../../../spec/built-ins/reference-map/README.md)):
 * the value held for `key` and, with a `value`, the map with it set, which
 * is the expression that sets it, so that a map written out is the
 * built-in and its calls. A key is an object or a function.
 *
 * @type {(map: RefMapValue, key: EdagValue, value: EdagValue) => ValueResult}
 */
const refMapCall = (map, key, value) => {
    const old = refMapFind(map, key)
    if (isUndefined(value)) { return ok(['[]', [old, map]]) }
    return isFunction(key) || isArray(key) && (key[0] === '[]' || key[0] === '{}')
        ? ok(['[]', [old, ['.', ['()', map, [key, value]], 1]]])
        : error('a reference map key is an object or a function')
}

/**
 * The `hasEntry` helper called, `['hasEntry']`'s body: whether the entry
 * is there, `true` for one holding `undefined`, which `entryCall` reads
 * as none, the receiver and the key treated as `entryCall` treats them.
 *
 * @type {(fixed: Values, invoke: Invoke) => ValueResult}
 */
export const hasEntryCall = ([receiver, key], invoke) =>
    isNullish(receiver) ? error(['undefined']) : okThen(name => hasEntry(receiver, name))(toString(key, invoke))

/**
 * An intrinsic called, `['slice']`'s body: the member call of the name on
 * the receiver, `s.slice(a, b)`, as an executor answers it with no
 * runtime — the receiver's own property, else the native, else the
 * `TypeError` of calling `undefined` — so the runtime's bodies reach a
 * native through it without naming what the runtime defines
 * (`fjs/js/runtime/README.md`, "Two invariants"). The receiver is the helper's first
 * fixed argument and the native's arguments the rest, as its `length`
 * binds them, `undefined` where the call passed none, as the helper
 * itself passes them on.
 *
 * @type {(fn: Intrinsic, fixed: Values, invoke: Invoke) => ValueResult}
 */
export const intrinsicCall = ([name], [receiver, ...args], invoke) => {
    const own = isArray(receiver) && receiver[0] === '{}' ? findProperty(receiver, name) : undefined
    return own === undefined ? method(receiver, name, args, invoke, undefined) : call(ok(own[2]), args.map(v => () => ok(v)), invoke)
}

/**
 * A static function called, for the executors that invoke one, its
 * arguments all in `args`, since the call binds none for a static:
 * `Object.entries`, which no body defines, on its first argument,
 * `ownEntries`; every other the body the runtime's `static` answers for
 * the id, asked through `invoke`, its arguments bound to the body's
 * `length` as a call binds a closure's, and `run` with the static as its
 * `self`, since the function the body is called as is the built-in; and,
 * with no runtime or no body for the id, the failure naming the static.
 *
 * @type {(runtime: Runtime | undefined, fn: Static, args: ValueArray, run: (body: CodeFunction, fixed: Values, rest: ValueArray, self: Static) => Outcome, invoke: Invoke) => Outcome}
 */
export const staticCall = (runtime, fn, args, run, invoke) => {
    const [, values] = args
    if (fn[0] === 'Object.entries') { return ownEntries(values.length === 0 ? ['undefined'] : values[0]) }
    if (fn[0] === 'String.fromCharCode') {
        let text = ''
        for (const value of values) {
            const converted = toNumber(value, invoke)
            if (converted[0] === 'error') { return converted }
            text += String.fromCharCode(converted[1])
        }
        return ok(text)
    }
    if (fn[0] === 'Math.trunc' || fn[0] === 'Math.floor' || fn[0] === 'Math.abs' || fn[0] === 'Math.sqrt' || fn[0] === 'Math.ceil' || fn[0] === 'Math.clz32') {
        const converted = toNumber(values.length === 0 ? ['undefined'] : values[0], invoke)
        if (converted[0] === 'error') { return converted }
        if (fn[0] === 'Math.trunc') { return ok(Math.trunc(converted[1])) }
        if (fn[0] === 'Math.floor') { return ok(Math.floor(converted[1])) }
        if (fn[0] === 'Math.abs') { return ok(Math.abs(converted[1])) }
        if (fn[0] === 'Math.clz32') { return ok(Math.clz32(converted[1])) }
        return ok(fn[0] === 'Math.sqrt' ? Math.sqrt(converted[1]) : Math.ceil(converted[1]))
    }
    if (fn[0] === 'Math.max' || fn[0] === 'Math.min') {
        const maximum = fn[0] === 'Math.max'
        const select = maximum ? Math.max : Math.min
        let result = maximum ? -Infinity : Infinity
        for (const value of values) {
            const converted = toNumber(value, invoke)
            if (converted[0] === 'error') { return converted }
            result = select(result, converted[1])
        }
        return ok(result)
    }
    if (fn[0] === 'Math.imul') {
        const left = toNumber(values.length === 0 ? ['undefined'] : values[0], invoke)
        if (left[0] === 'error') { return left }
        const right = toNumber(values.length < 2 ? ['undefined'] : values[1], invoke)
        if (right[0] === 'error') { return right }
        return ok(Math.imul(left[1], right[1]))
    }
    const body = staticBody(runtime, fn, invoke)
    if (body[0] === 'error') { return body }
    if (body[1] === undefined) { return error(noStatic(fn[0])) }
    const [fixed, rest] = bind(codeLength(body[1]), values)
    return run(body[1], fixed, rest, fn)
}

/**
 * The invoker of an executor given `runtime`, the executor naming only
 * `run`, how it walks a closure's body under the context of an
 * invocation: a represented function run with itself as its `self`; a
 * static function's body found in the runtime by `staticCall` and run
 * with the static as its `self`; the `entry` and `hasEntry` helpers and
 * an intrinsic, which have no body, answered in place — and every call a
 * body leaves in tail position, made in its place by `invoker`. The
 * context carries the closure's frame, its bindings and the runtime, so
 * every invocation under this one sees the same runtime.
 *
 * @type {(run: (fn: Closure, context: Context) => Outcome) => (runtime: Runtime | undefined) => Invoke}
 */
export const invokerWith = run => runtime => {
    /** @type {(fn: CodeFunction, fixed: Values, rest: ValueArray, self: ValueFunction) => Outcome} */
    const closure = (fn, fixed, rest, self) => {
        if (fn[0] === '=>') { return run(fn, { frame: fn[2], args: [], fixed, rest, self, runtime }) }
        const [, group, index] = fn
        const [, frame, members] = group
        const [length, body] = members[Number(index)]
        return run(['=>', length, frame, body], { frame, args: [], fixed, rest, self: fn, runtime })
    }
    /** @type {Invoke} */
    const invoke = (fn, fixed, rest) => {
        /** @type {Body} */
        const body = (callee, bound, remaining) => callee[0] === 'entry' ? entryCall(bound, invoke)
            : callee[0] === 'hasEntry' ? hasEntryCall(bound, invoke)
            : callee[0] === 'structEq' ? ok(structEq(bound[0], bound[1]))
            : callee[0] === 'refMap' || callee[0] === '.' ? refMapCall(callee, bound[0], bound[1])
            : isIntrinsic(callee) ? intrinsicCall(callee, bound, invoke)
            : isStatic(callee) ? staticCall(runtime, callee, remaining, closure, invoke)
            : closure(callee, bound, remaining, callee)
        return invoker(body)(fn, fixed, rest)
    }
    return invoke
}

/**
 * The array `['args']` reads under `context`. An executor makes it once per
 * invocation and hands it to every evaluator it builds
 * ({@link Evaluator}), since a represented array is the same array only by
 * identity.
 *
 * @type {(context: Context) => ValueArray}
 */
export const moduleArgs = ({ args }) => ['[]', args]

/** A node in tail position: its value, or the call it leaves for the executor.
 * @template E, S
 * @param {Evaluator<E, S>} evaluator
 * @returns {(node: Over<ExpOp, E>, state: S) => Tail<S>}
 */
export const operation = evaluator => {
    const { context, moduleArgs, operand, tail, expression, invoke } = evaluator
    const { frame, rest, self, runtime } = context
    const fixed = objectEntry(context, 'fixed')
    const made = settle(invoke)

    /** Make the call a tail evaluation left, where its value is needed now. @type {(evaluation: Tail<S>) => Evaluation<S>} */
    const settled = ([state, outcome]) => [state, made(outcome)]

    /** Resolve spreads before demanding the next item. @type {(items: ItemsOver<E>, state: S) => Evaluation<S>} */
    const items = (items, state) => {
        /** @type {Values} */
        let values = []
        for (const item of items) {
            const spread = isArray(item) && item[0] === '...'
            const [next, result] = operand(/** @type {E} */ (spread ? item[1] : item), state)
            state = next
            const [tag, single] = result
            if (tag === 'error') { return [state, result] }
            if (spread) {
                const resolved = array([['...', () => result]])
                const [kind, value] = resolved
                if (kind === 'error') { return [state, resolved] }
                values = [...values, ...value[1]]
            } else {
                values = [...values, single]
            }
        }
        return [state, ok(['[]', values])]
    }

    /** The call prepared and left, after its arguments. @type {(callee: EdagValue, args: ItemsOver<E>, state: S) => Tail<S>} */
    const callValue = (callee, args, state) => then(items(args, state), (value, next) =>
        [next, prepareValues(callee, /** @type {ValueArray} */ (value)[1])])

    /** Continue past a call step, or leave its call where no step follows. @type {(after: Tail<S>, continuation: StepOver<E> | undefined, nextStep: (value: EdagValue, step: StepOver<E>, state: S) => Tail<S>) => Tail<S>} */
    const continued = (after, continuation, nextStep) => continuation === undefined ? after
        : then(settled(after), (value, next) => nextStep(value, continuation, next))

    /** @type {(step: StepOver<E> | undefined, state: S) => Tail<S>} */
    const skip = (step, state) => {
        if (step === undefined) { return [state, ok(['undefined'])] }
        const [tag, args, continuation] = step
        return tag === '|!()' ? callValue(['undefined'], args, state) : skip(continuation, state)
    }

    /** Read first, retaining own-field shadowing and built-in dispatch. @type {(receiver: EdagValue, key: EdagValue) => Result<_ResolvedMember, EdagValue>} */
    const resolveMember = (receiver, key) => {
        // EDAG indices are string/number literals or an explicit Number
        // operand. Its evaluation has already performed any conversion.
        const name = String(/** @type {string | number} */ (key))
        const result = read(ok(receiver), name, runtime, invoke)
        if (result[0] === 'error') { return result }
        const own = isArray(receiver) && receiver[0] === '{}' && findProperty(receiver, name) !== undefined
        return ok({ name, value: result[1], builtin: !own && admits(receiver, name) })
    }

    /** Presence is checked before arguments; callable validation belongs to the call. @type {(receiver: EdagValue, member: _ResolvedMember) => Result<boolean, EdagValue>} */
    const memberPresent = (receiver, member) => {
        const { value, builtin } = member
        const name = assertNotNullish(objectEntry(member, 'name'))
        return builtin ? hasMethod(receiver, name, runtime, invoke) : ok(!isNullish(value))
    }

    /** Resolve a receiver and key before any call arguments. @type {(receiver: EdagValue, key: EdagValue, step: StepOver<E> | undefined, state: S, nextStep: (value: EdagValue, step: StepOver<E>, state: S) => Tail<S>) => Tail<S>} */
    const property = (receiver, key, step, state, nextStep) => {
        const resolved = resolveMember(receiver, key)
        if (resolved[0] === 'error') { return [state, resolved] }
        const member = resolved[1]
        const { value, builtin } = member
        const name = assertNotNullish(objectEntry(member, 'name'))
        if (step === undefined) { return [state, ok(value)] }
        const [tag, arg, continuation] = step
        if (tag === '|.') { return nextStep(value, step, state) }
        /** The call, after its arguments. @type {(callee: EdagValue, state: S) => Tail<S>} */
        const proceed = (callee, next) => then(items(arg, next), (args, afterArgs) => {
            const values = /** @type {ValueArray} */ (args)[1]
            // a built-in method is answered as a value; a represented
            // function's call is left for the executor
            const result = builtin ? method(receiver, name, values, invoke, runtime)
                : prepareValues(callee, values)
            return continued([afterArgs, result], continuation, nextStep)
        })
        if (tag !== '|?.()') {
            // the callee is read before the arguments, as `a.f` is
            // before `x` in `a.f(x)`: a built-in's is what the runtime's
            // `dot` answers, which may throw, and is asked again by the
            // call, a body being pure
            const resolved = builtin ? okThen(() => ok(value))(callee(runtime, name, receiver, invoke)) : ok(value)
            return then([state, resolved], (_, after) => proceed(value, after))
        }
        // the guard, before the arguments: an own property that is
        // nullish skips, and so does a built-in no implementation is
        // bound for, which the runtime's body decides for its receiver
        // and may throw deciding
        return then([state, memberPresent(receiver, member)], (has, after) => has ? proceed(value, after) : skip(continuation, after))
    }

    /** @type {(value: EdagValue, step: StepOver<E>, state: S) => Tail<S>} */
    const continueValue = (value, step, state) => {
        const [tag, arg, continuation] = step
        return tag === '|.'
            ? then(operand(arg, state), (key, next) => property(value, key, continuation, next, continueValue))
            : continued(callValue(value, arg, state), continuation, continueValue)
    }

    /** @type {(entries: Over<import('../types.ts').Object, E>[1], state: S) => Evaluation<S>} */
    const properties = (entries, state) => {
        /** @type {readonly Property[]} */
        let properties = []
        for (const item of entries) {
            const [next, first] = operand(item[1], state)
            state = next
            const [kind, value] = first
            if (kind === 'error') { return [state, first] }
            if (item[0] === '...') {
                const [, spread] = /** @type {readonly ['ok', import('../value/types.ts').Object]} */ (object([['...', () => first]]))
                properties = [...properties, ...spread[1]]
            } else {
                const keyResult = toString(value, invoke)
                const [keyKind, key] = keyResult
                if (keyKind === 'error') { return [state, keyResult] }
                const [afterValue, result] = operand(item[2], state)
                state = afterValue
                const [valueKind, v] = result
                if (valueKind === 'error') { return [state, result] }
                properties = [...properties, [':', key, v]]
            }
    }
    return [state, ok(objectOf(properties))]
    }

    /** @type {(node: readonly [import('../types.ts').Op2Id | import('../types.ts').Op12Id, E, E], state: S) => Evaluation<S>} */
    const binary = (node, state) => then(operand(node[1], state), (left, next) =>
        then(operand(node[2], next), (right, after) => {
            const [tag] = node
            switch (tag) {
                case '===': case '!==': { return [after, assertNotNullish(objectEntry(semanticBinary, tag))(left, right)] }
                default: {
                    const a = toPrimitive(left, 'number', invoke)
                    const [kind, x] = a
                    if (kind === 'error') { return [after, a] }
                    const b = toPrimitive(right, 'number', invoke)
                    const [other, y] = b
                    if (other === 'error') { return [after, b] }
                    switch (tag) {
                        case '<': case '<=': case '>': case '>=': { return [after, assertNotNullish(objectEntry(relational, tag))(x, y)] }
                        default: { return [after, assertNotNullish(objectEntry(numericBinary, /** @type {keyof typeof numericBinary} */ (tag)))(x, y)] }
                    }
                }
            }
        }))

    /** @type {(node: Over<ExpOp, E>, state: S) => Tail<S>} */
    const operation = (node, state) => {
        switch (node[0]) {
            case 'undefined': { return [state, ok(['undefined'])] }
            case 'args': { return [state, ok(moduleArgs)] }
            case 'arg': { return [state, ok(/** @type {Values} */ (fixed)[Number(node[1])])] }
            case 'rest': { return [state, ok(/** @type {ValueArray} */ (rest))] }
            case 'frame': { return [state, ok(frame[Number(node[1])])] }
            // the function itself, the value the call was made on: the
            // analysis refuses a `self` outside a function, so none is a
            // precondition this evaluator restates as a thrown `undefined`
            case 'self': {
                if (node.length === 1) { return [state, self === undefined ? error(['undefined']) : ok(self)] }
                return [state, self?.[0] === 'fn' ? ok(['fn', self[1], node[1]]) : error(['undefined'])]
            }
            // the helper as a value: a fresh function each time, as `=>` makes one
            case 'entry': { return [state, ok(['entry'])] }
            case 'hasEntry': { return [state, ok(['hasEntry'])] }
            case 'structEq': { return [state, ok(['structEq'])] }
            // the empty reference map as a value: the built-in itself,
            // as `entry` is, so that what writes the value writes the
            // built-in, and what reads that text reads a reference map
            case 'refMap': { return [state, ok(['refMap'])] }
            // an intrinsic as a value: the node, fresh as `entry` is, its
            // call `intrinsicCall`'s; named here as the statics are below
            case 'slice': case 'charCodeAt': { return [state, ok(/** @type {Intrinsic} */ ([node[0]]))] }
            // a static function as a value: the node, the built-in by its
            // name, one function however often it is read, whose call and
            // `length` the body the runtime's `static` answers for its id
            // — `Object.entries`, which no body defines, is answered
            // natively — and with none — no runtime, or no body for the id
            // — the executor fails naming it at the read, never `undefined`
            // and never a plausible value; a throw of `static` is the
            // read's. Named here,
            // unlike everywhere else a node is read, since `Op0` is one
            // tuple whatever its tag: a static `isStatic` turned away would
            // still reach `binary` below as far as `tsc` can tell, and a
            // tag missing here is a type error for the same reason
            case 'encodeURIComponent': case 'String.fromCharCode': case 'Object.is': case 'Object.entries': case 'Object.keys': case 'Object.values': case 'Object.fromEntries': case 'Number.isInteger': case 'Number.isSafeInteger': case 'Number.isNaN': case 'Number.isFinite': case 'Math.log2': case 'Math.trunc': case 'Math.floor': case 'Math.abs': case 'Math.sqrt': case 'Math.ceil': case 'Math.imul': case 'Math.max': case 'Math.min': case 'Math.fround': case 'Math.clz32': case 'Math.round': {
                if (node[0] === 'Object.entries' || node[0] === 'String.fromCharCode' || node[0] === 'Math.trunc' || node[0] === 'Math.floor' || node[0] === 'Math.abs' || node[0] === 'Math.sqrt' || node[0] === 'Math.ceil' || node[0] === 'Math.imul' || node[0] === 'Math.max' || node[0] === 'Math.min' || node[0] === 'Math.clz32') { return [state, ok(/** @type {Static} */ ([node[0]]))] }
                const body = staticBody(runtime, [node[0]], invoke)
                return [state, body[0] === 'error' ? body : body[1] === undefined ? error(noStatic(node[0])) : ok(/** @type {Static} */ ([node[0]]))]
            }
            case '[]': { return items(node[1], state) }
            case '{}': { return properties(node[1], state) }
            case 'group': {
                const [, captures, members] = node
                // Only fn can consume this internal result. Member zero carries the
                // evaluated group through the same value cache as every other node.
                return then(items(captures, state), (value, next) => [next, ok(['fn',
                    ['group', /** @type {ValueArray} */ (value)[1], members.map(([length, body]) => [length, expression(body)])], 0])])
            }
            case 'fn': {
                return then(operand(node[1], state), (owner, next) =>
                    [next, ok(['fn', /** @type {import('../value/types.ts').GroupFunction} */ (owner)[1], node[2]])])
            }
            case '=>': {
                const [, length, captures, body] = node
                return then(items(captures, state), (value, next) => [next,
                    func(length, /** @type {ValueArray} */ (value)[1].map(v => () => ok(v)), expression(body))])
            }
            case '()': { return then(operand(node[1], state), (callee, next) => callValue(callee, node[2], next)) }
            case '?.()': { return then(operand(node[1], state), (callee, next) => isNullish(callee)
                ? skip(node[3], next)
                : continued(callValue(callee, node[2], next), node[3], continueValue)) }
            case '.': case '?.': { return then(operand(node[1], state), (receiver, next) =>
                node[0] === '?.' && isNullish(receiver) ? skip(node[3], next)
                    : then(operand(node[2], next), (key, after) => property(receiver, key, node[3], after, continueValue))) }
            case 'memberPresent': { return then(operand(node[1], state), (receiver, next) =>
                then(operand(node[2], next), (key, after) =>
                    [after, okThen(member => memberPresent(receiver, member))(resolveMember(receiver, key))])) }
            case ',': {
                const [, parts] = node
                const last = parts.at(-1)
                if (last === undefined) { return [state, ok(['undefined'])] }
                /** @type {Evaluation<S>} */
                let result = [state, ok(['undefined'])]
                for (const part of parts.slice(0, -1)) {
                    result = operand(part, result[0])
                    if (result[1][0] === 'error') { return result }
                }
                return tail(last, result[0])
            }
            case 'throw': {
                const [next, result] = operand(node[1], state)
                return [next, throwValue(result)]
            }
            case '?:': { return then(operand(node[1], state), (value, next) => tail(truthy(value) ? node[2] : node[3], next)) }
            case '&&': case '||': case '??': { return then(operand(node[1], state), (value, next) => {
                const decided = node[0] === '&&' ? !truthy(value) : node[0] === '||' ? truthy(value) : !isNullish(value)
                return decided ? [next, ok(value)] : tail(node[2], next)
            }) }
            case '!': case 'typeof': {
                const apply = assertNotNullish(objectEntry(semanticUnary, node[0]))
                return then(operand(node[1], state), (value, next) => [next, apply(value)])
            }
            // the constructor is a name, read from the node, never evaluated
            case 'instanceof': {
                const test = assertNotNullish(objectEntry(instanceOf, node[2]))
                return then(operand(node[1], state), (value, next) => [next, ok(test(value))])
            }
            // the key is a spelling, read from the node, never evaluated;
            // the answer is the runtime's body, `runtime.in(key, value)`,
            // called as any function is, so its throw is the node's — and
            // with no runtime or no body, the failure naming the operator
            case 'in': {
                const body = functionAt(runtime, ['in'])
                return then(operand(node[2], state), (value, next) =>
                    [next, body === undefined ? error(noIn) : call(ok(body), [() => ok(node[1]), () => ok(value)], invoke)])
            }
            case 'tryFold': {
                const [, step, complete, source, initial] = node
                const body = functionAt(runtime, ['tryFold'])
                /** @type {Values} */
                let values = []
                /** @type {readonly E[]} */
                const inputs = [step, complete, source, initial]
                for (let index = 0; index < inputs.length; index += 1) {
                    const [next, result] = operand(inputs[Number(index)], state)
                    state = next
                    if (result[0] === 'error') { return [state, result] }
                    values = [...values, result[1]]
                }
                return [state, body === undefined ? error(noTryFold) : call(ok(body), values.map(value => () => ok(value)), invoke)]
            }
            // Conversion is the common runtime's !! body, invoked on the
            // evaluated operand; it has no independent native implementation.
            case 'Boolean': {
                return then(operand(node[1], state), (value, next) => {
                    const body = functionAt(runtime, ['Boolean'])
                    return [next, body === undefined ? error(noBoolean) : call(ok(body), [() => ok(value)], invoke)]
                })
            }
            case 'String': { return then(operand(node[1], state), (value, next) => [next, toString(value, invoke)]) }
            case '~': case 'Number': case 'BigInt': {
                const apply = assertNotNullish(objectEntry(numericUnary, node[0]))
                return then(operand(node[1], state), (value, next) =>
                    [next, okThen(apply)(toPrimitive(value, 'number', invoke))])
            }
            case '+': case '-': {
                if (node.length === 2) { return then(operand(node[1], state), (value, next) =>
                    [next, okThen(assertNotNullish(objectEntry(numericUnary, node[0])))(toPrimitive(value, 'number', invoke))]) }
                return binary(node, state)
            }
            default: { return binary(node, state) }
        }
    }
    return operation
}
