/**
 * Shared operations over host values. Each VM supplies operand evaluation
 * and its invocation model; this dispatcher threads that model's immutable
 * state in evaluation order.
 *
 * A node is dispatched in tail position: a call whose value would be the
 * node's — a bare `()` or `?.()`, or the last call step of a chain, where the
 * callee is a function of the program — is prepared and left for the executor
 * to make in the invocation's place, and the arms of `?:`, the last operand
 * of `,` and the right operand of `&&`, `||` and `??` are demanded through
 * the executor's `tail`, so the call they leave is the node's outcome. Every
 * other operand is demanded through `operand`, a value.
 *
 * @module
 * @import { ExpOp, StepOver, ItemsOver, Over, StaticId, IntrinsicId } from '../../types.ts'
 * @import { Exp } from '../../types.ts'
 * @import { Value, Values, Object as HostObject, Closure, Description, EmptyRefMap, FilledRefMap, Function as HostFunction, Group, GroupFunction } from '../types.ts'
 * @import { Body, Invoke, Outcome, ValueResult } from '../call/types.ts'
 * @import { Context, Evaluation, Evaluator, Tail } from './types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Entry } from '../../../types/object/types.ts'
 * @import { _ResolvedMember } from './private.ts'
 */

import { isArray } from '../../../types/array/module.f.js'
import { error, ok, okThen } from '../../../types/result/module.f.js'
import { empty } from '../../../types/ref_map/module.f.js'
import { entry, hasEntry } from '../../../types/object/entry/module.f.js'
import { assertNotNullish } from '../../../asserts/module.f.js'
import { arrow, isIntrinsic, member, noStatic, staticIds } from '../../module.f.js'
import { bind, boundLength, call, invoker, prepare, settle } from '../call/module.f.js'
import { functionAt, ownEntries, read, staticBody } from '../property/module.f.js'
import { isNullish, structEq, instanceOf, unary as semanticUnary, binary as semanticBinary } from '../semantics/module.f.js'
import { unary as numericUnary, binary as numericBinary, relational } from '../primitive/module.f.js'
import { elements, properties as spreadProperties } from '../spread/module.f.js'
import { toPrimitive, toString, toNumber } from '../convert/module.f.js'
import { admits, callee, hasMethod, method } from '../method/module.f.js'

/**
 * The failure of an `in` node under an executor whose runtime has no
 * `in` function, or no runtime at all: as `noStatic` for a static,
 * the operator refused by name, never answered with a plausible value.
 */
/** @type {string} */
export const noIn = 'no binding for the in operator'

/** @type {string} */
export const noTryFold = 'no binding for the tryFold operator'

/** The named failure for a missing Boolean conversion body. @type {string} */
export const noBoolean = 'no binding for the Boolean operator'

/** The failure of setting a reference map's entry under a primitive. @type {string} */
export const noKey = 'a reference map key is an object or a function'

/** The function that answers `description`, the description made once. @type {(description: Description) => HostFunction} */
export const described = description => () => description

/** One function for each static, by its id: reads of one name are one function. */
const statics = Object.fromEntries(staticIds.map(id => [id, described([id])]))

/** The static function an id names: the same one however often it is read. @type {(id: StaticId) => HostFunction} */
export const staticFunction = id => assertNotNullish(entry(statics, id))

/**
 * Whether a value is an object that is no array: what owns properties under its own names.
 * @param {Value} value
 * @returns {value is HostObject}
 */
const isRecord = value => typeof value === 'object' && value !== null && !isArray(value)

/** Propagate failures without running the continuation.
 * @template S
 * @template {Tail<S>} R
 * @param {Evaluation<S>} evaluation
 * @param {(v: Value, state: S) => R} next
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
export const entryCall = ([receiver, key], invoke) => isNullish(receiver) ? error(undefined)
    : okThen((/** @type {string} */ name) => ok(/** @type {Value} */ (entry(receiver, name))))(toString(key, invoke))

/**
 * The `hasEntry` helper called, `['hasEntry']`'s body: whether the entry
 * is there, `true` for one holding `undefined`, which `entryCall` reads
 * as none, the receiver and the key treated as `entryCall` treats them.
 *
 * @type {(fixed: Values, invoke: Invoke) => ValueResult}
 */
export const hasEntryCall = ([receiver, key], invoke) => isNullish(receiver) ? error(undefined)
    : okThen((/** @type {string} */ name) => ok(hasEntry(receiver, name)))(toString(key, invoke))

/**
 * What the host's map is keyed by for `key`: the reference itself, and for
 * a member of a group the member's own `[length, body]` tuple in its
 * group, since two host functions may stand for one member. The group
 * node makes that tuple once for each member, and it is no value of the
 * program, so it is one key for the member and collides with no other.
 *
 * @type {(key: object | HostFunction) => object}
 */
const refKey = key => {
    if (typeof key !== 'function') { return key }
    const description = key()
    if (description[0] !== 'fn') { return key }
    const [, [, , members], index] = description
    return members[Number(index)]
}

/**
 * Whether a value is a reference, what a reference map is keyed by.
 * @param {Value} key
 * @returns {key is HostObject | Values | HostFunction}
 */
const isReference = key => typeof key === 'function' || typeof key === 'object' && key !== null

/**
 * A reference map called, `['refMap']`'s body and that of every map made
 * from it ([reference map](../../../../spec/built-ins/reference-map/README.md)):
 * the value held for `key` and, with a `value`, a new map with it set,
 * whose description keeps the write that made it. A key is an object or a
 * function.
 *
 * @type {(fn: HostFunction, description: EmptyRefMap | FilledRefMap, key: Value, value: Value) => ValueResult}
 */
const refMapCall = (fn, [, map], key, value) => {
    if (!isReference(key)) { return value === undefined ? ok([undefined, fn]) : error(noKey) }
    const [old, next] = map(refKey(key), value)
    return ok([/** @type {Value} */ (old), value === undefined ? fn : described(['refMap', next, fn, key, value])])
}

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
 * @type {(name: IntrinsicId, fixed: Values, invoke: Invoke) => ValueResult}
 */
export const intrinsicCall = (name, [receiver, ...args], invoke) =>
    isRecord(receiver) && hasEntry(receiver, name) ? call(entry(receiver, name), args, invoke)
        : method(receiver, name, args, invoke, undefined)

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
 * @type {(runtime: HostObject | undefined, fn: HostFunction, id: StaticId, values: Values, run: (body: HostFunction, fixed: Values, rest: Values, self: HostFunction) => Outcome, invoke: Invoke) => Outcome}
 */
export const staticCall = (runtime, fn, id, values, run, invoke) => {
    if (id === 'Object.entries') { return ownEntries(values[0]) }
    if (id === 'String.fromCharCode') {
        let text = ''
        for (const value of values) {
            const converted = toNumber(value, invoke)
            if (converted[0] === 'error') { return converted }
            text += String.fromCharCode(converted[1])
        }
        return ok(text)
    }
    if (id === 'Math.trunc' || id === 'Math.floor' || id === 'Math.abs' || id === 'Math.sqrt' || id === 'Math.ceil' || id === 'Math.clz32') {
        const converted = toNumber(values[0], invoke)
        if (converted[0] === 'error') { return converted }
        if (id === 'Math.trunc') { return ok(Math.trunc(converted[1])) }
        if (id === 'Math.floor') { return ok(Math.floor(converted[1])) }
        if (id === 'Math.abs') { return ok(Math.abs(converted[1])) }
        if (id === 'Math.clz32') { return ok(Math.clz32(converted[1])) }
        return ok(id === 'Math.sqrt' ? Math.sqrt(converted[1]) : Math.ceil(converted[1]))
    }
    if (id === 'Math.max' || id === 'Math.min') {
        const maximum = id === 'Math.max'
        const select = maximum ? Math.max : Math.min
        let result = maximum ? -Infinity : Infinity
        for (const value of values) {
            const converted = toNumber(value, invoke)
            if (converted[0] === 'error') { return converted }
            result = select(result, converted[1])
        }
        return ok(result)
    }
    if (id === 'Math.imul') {
        const left = toNumber(values[0], invoke)
        if (left[0] === 'error') { return left }
        const right = toNumber(values[1], invoke)
        if (right[0] === 'error') { return right }
        return ok(Math.imul(left[1], right[1]))
    }
    const body = staticBody(runtime, id, invoke)
    if (body[0] === 'error') { return body }
    if (body[1] === undefined) { return error(noStatic(id)) }
    const [fixed, rest] = bind(boundLength(body[1]()), values)
    return run(body[1], fixed, rest, fn)
}

/**
 * The code of a closure or of a group member: its `length`, the frame it
 * reads, its body and its `option`.
 *
 * @type {(description: Closure | GroupFunction) => readonly [length: number, frame: Values, body: Exp, option: readonly Exp[] | undefined]}
 */
const code = description => {
    if (description[0] === '=>') {
        const [, length, frame, body, option] = description
        return [length, frame, body, option]
    }
    const [, [, frame, members], index] = description
    const [length, body, option] = members[Number(index)]
    return [length, frame, body, option]
}

/**
 * The fixed arguments of a call with the defaults taken: each optional
 * parameter, in order, is its argument, or the value of its entry of
 * `option` where the argument is `undefined`, missing or given — the
 * entry evaluated then by `run`, an invocation of its own over the
 * parameters before it, and its failure the call's.
 *
 * @type {(run: (root: Exp, context: Context) => ValueResult) => (length: number, option: readonly Exp[], context: Context, fixed: Values) => Result<Values, Value>}
 */
const defaulted = run => (length, option, context, fixed) => {
    for (let k = 0; k < option.length; k += 1) {
        const at = length + k
        if (fixed[Number(at)] !== undefined) { continue }
        const taken = run(option[Number(k)], { ...context, fixed })
        if (taken[0] === 'error') { return taken }
        const [, value] = taken
        fixed = fixed.map((given, i) => i === at ? value : given)
    }
    return ok(fixed)
}

/**
 * The invoker of an executor given `runtime`, the executor naming only
 * `run`, how it walks a body under the context of an
 * invocation: a function of the program run with itself as its `self`,
 * the defaults of its optional parameters taken first (`defaulted`); a
 * static function's body found in the runtime by `staticCall` and run
 * with the static as its `self`; the `entry`, `hasEntry` and `structEq`
 * helpers, a reference map and an intrinsic, which have no body, answered
 * in place — and every call a body leaves in tail position, made in its
 * place by `invoker`. The context carries the closure's frame, its
 * bindings and the runtime, so every invocation under this one sees the
 * same runtime.
 *
 * @type {(run: (root: Exp, context: Context) => Outcome) => (runtime: HostObject | undefined) => Invoke}
 */
export const invokerWith = run => runtime => {
    /** @type {(invoke: Invoke) => (fn: HostFunction, fixed: Values, rest: Values, self: HostFunction) => Outcome} */
    const closure = invoke => {
        const made = settle(invoke)
        const taken = defaulted((root, context) => made(run(root, context)))
        return (fn, fixed, rest, self) => {
            // `staticBody` and the dispatch below admit a closure or a group member only
            const [length, frame, body, option] = code(/** @type {Closure | GroupFunction} */ (fn()))
            /** @type {Context} */
            const context = { frame, args: [], fixed, rest, self, runtime }
            if (option === undefined) { return run(body, context) }
            const bound = taken(length, option, context, fixed)
            return bound[0] === 'error' ? bound : run(body, { ...context, fixed: bound[1] })
        }
    }
    /** @type {Invoke} */
    const invoke = (fn, fixed, rest) => {
        /** @type {Body} */
        const body = (callee, bound, remaining) => {
            const description = callee()
            switch (description[0]) {
                case '=>': case 'fn': { return closure(invoke)(callee, bound, remaining, callee) }
                case 'entry': { return entryCall(bound, invoke) }
                case 'hasEntry': { return hasEntryCall(bound, invoke) }
                case 'structEq': { return ok(structEq(bound[0], bound[1])) }
                case 'refMap': { return refMapCall(callee, description, bound[0], bound[1]) }
                default: { return isIntrinsic(description) ? intrinsicCall(description[0], bound, invoke)
                    : staticCall(runtime, callee, /** @type {StaticId} */ (description[0]), remaining, closure(invoke), invoke) }
            }
        }
        return invoker(body)(fn, fixed, rest)
    }
    return invoke
}

/** A node in tail position: its value, or the call it leaves for the executor.
 * @template E, S
 * @param {Evaluator<E, S>} evaluator
 * @returns {(node: Over<ExpOp, E>, state: S) => Tail<S>}
 */
export const operation = evaluator => {
    const { context, operand, tail, expression, invoke } = evaluator
    const { frame, args: moduleArgs, rest, self, runtime } = context
    const fixed = entry(context, 'fixed')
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
                const resolved = elements(single)
                const [kind, value] = resolved
                if (kind === 'error') { return [state, resolved] }
                values = [...values, ...value]
            } else {
                values = [...values, single]
            }
        }
        // A copy, so that a literal of no items is an array of its own:
        // the one written above is one array wherever this is evaluated
        // once, and two empty literals of a program are two values.
        return [state, ok([...values])]
    }

    /** The call prepared and left, after its arguments. @type {(callee: Value, args: ItemsOver<E>, state: S) => Tail<S>} */
    const callValue = (callee, args, state) => then(items(args, state), (value, next) =>
        [next, prepare(callee, /** @type {Values} */ (value))])

    /** Continue past a call step, or leave its call where no step follows. @type {(after: Tail<S>, continuation: StepOver<E> | undefined, nextStep: (value: Value, step: StepOver<E>, state: S) => Tail<S>) => Tail<S>} */
    const continued = (after, continuation, nextStep) => continuation === undefined ? after
        : then(settled(after), (value, next) => nextStep(value, continuation, next))

    /** @type {(step: StepOver<E> | undefined, state: S) => Tail<S>} */
    const skip = (step, state) => {
        if (step === undefined) { return [state, ok(undefined)] }
        const [tag, args, continuation] = step
        return tag === '|!()' ? callValue(undefined, args, state) : skip(continuation, state)
    }

    /** Read first, retaining own-field shadowing and built-in dispatch. @type {(receiver: Value, key: Value) => Result<_ResolvedMember, Value>} */
    const resolveMember = (receiver, key) => {
        // EDAG indices are string/number literals or an explicit Number
        // operand. Its evaluation has already performed any conversion.
        const name = String(/** @type {string | number} */ (key))
        const result = read(ok(receiver), name, runtime, invoke)
        if (result[0] === 'error') { return result }
        const own = isRecord(receiver) && hasEntry(receiver, name)
        return ok({ name, value: result[1], builtin: !own && admits(receiver, name) })
    }

    /** Presence is checked before arguments; callable validation belongs to the call. @type {(receiver: Value, member: _ResolvedMember) => Result<boolean, Value>} */
    const memberPresent = (receiver, member) => {
        const { value, builtin } = member
        const name = assertNotNullish(entry(member, 'name'))
        return builtin ? hasMethod(receiver, name, runtime, invoke) : ok(!isNullish(value))
    }

    /** Resolve a receiver and key before any call arguments. @type {(receiver: Value, key: Value, step: StepOver<E> | undefined, state: S, nextStep: (value: Value, step: StepOver<E>, state: S) => Tail<S>) => Tail<S>} */
    const property = (receiver, key, step, state, nextStep) => {
        const resolved = resolveMember(receiver, key)
        if (resolved[0] === 'error') { return [state, resolved] }
        const member = resolved[1]
        const { value, builtin } = member
        const name = assertNotNullish(entry(member, 'name'))
        if (step === undefined) { return [state, ok(value)] }
        const [tag, arg, continuation] = step
        if (tag === '|.') { return nextStep(value, step, state) }
        /** The call, after its arguments. @type {(callee: Value, state: S) => Tail<S>} */
        const proceed = (callee, next) => then(items(arg, next), (args, afterArgs) => {
            const values = /** @type {Values} */ (args)
            // a built-in method is answered as a value; a call of a
            // function of the program is left for the executor
            const result = builtin ? method(receiver, name, values, invoke, runtime)
                : prepare(callee, values)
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

    /** @type {(value: Value, step: StepOver<E>, state: S) => Tail<S>} */
    const continueValue = (value, step, state) => {
        const [tag, arg, continuation] = step
        return tag === '|.'
            ? then(operand(arg, state), (key, next) => property(value, key, continuation, next, continueValue))
            : continued(callValue(value, arg, state), continuation, continueValue)
    }

    /** @type {(entries: Over<import('../../types.ts').Object, E>[1], state: S) => Evaluation<S>} */
    const properties = (entries, state) => {
        /** @type {readonly Entry<Value>[]} */
        let properties = []
        for (const item of entries) {
            const [next, first] = operand(item[1], state)
            state = next
            const [kind, value] = first
            if (kind === 'error') { return [state, first] }
            if (item[0] === '...') {
                properties = [...properties, ...spreadProperties(value)]
            } else {
                const keyResult = toString(value, invoke)
                const [keyKind, key] = keyResult
                if (keyKind === 'error') { return [state, keyResult] }
                const [afterValue, result] = operand(item[2], state)
                state = afterValue
                const [valueKind, v] = result
                if (valueKind === 'error') { return [state, result] }
                properties = [...properties, [key, v]]
            }
        }
        return [state, ok(Object.fromEntries(properties))]
    }

    /** @type {(node: readonly [import('../../types.ts').Op2Id | import('../../types.ts').Op12Id, E, E], state: S) => Evaluation<S>} */
    const binary = (node, state) => then(operand(node[1], state), (left, next) =>
        then(operand(node[2], next), (right, after) => {
            const [tag] = node
            switch (tag) {
                case '===': case '!==': { return [after, assertNotNullish(entry(semanticBinary, tag))(left, right)] }
                default: {
                    const a = toPrimitive(left, 'number', invoke)
                    const [kind, x] = a
                    if (kind === 'error') { return [after, a] }
                    const b = toPrimitive(right, 'number', invoke)
                    const [other, y] = b
                    if (other === 'error') { return [after, b] }
                    switch (tag) {
                        case '<': case '<=': case '>': case '>=': { return [after, assertNotNullish(entry(relational, tag))(x, y)] }
                        default: { return [after, assertNotNullish(entry(numericBinary, /** @type {keyof typeof numericBinary} */ (tag)))(x, y)] }
                    }
                }
            }
        }))

    /** @type {(node: Over<ExpOp, E>, state: S) => Tail<S>} */
    const operation = (node, state) => {
        switch (node[0]) {
            case 'undefined': { return [state, ok(undefined)] }
            case 'args': { return [state, ok(moduleArgs)] }
            // the fixed arguments are the function's parameters before
            // its rest exactly, the defaults of the optional ones taken,
            // and an argument past them is in the rest array the call made
            case 'arg': {
                const [bound, after] = /** @type {readonly [Values, Values]} */ ([fixed, rest])
                return [state, ok(node[1] < bound.length ? bound[Number(node[1])] : after[Number(node[1] - bound.length)])]
            }
            case 'rest': { return [state, ok(/** @type {Values} */ (rest))] }
            case 'frame': { return [state, ok(frame[Number(node[1])])] }
            // the function itself, the value the call was made on: the
            // analysis refuses a `self` outside a function, so none is a
            // precondition this evaluator restates as a thrown `undefined`
            case 'self': {
                if (node.length === 1) { return [state, self === undefined ? error(undefined) : ok(self)] }
                // a sibling: another host function for the member, which
                // `same` knows by its group and index
                const description = self?.()
                return [state, description?.[0] === 'fn' ? ok(described(['fn', description[1], node[1]])) : error(undefined)]
            }
            // the helper as a value: a fresh function each time, as `=>` makes one
            case 'entry': { return [state, ok(described(['entry']))] }
            case 'hasEntry': { return [state, ok(described(['hasEntry']))] }
            case 'structEq': { return [state, ok(described(['structEq']))] }
            // the empty reference map as a value: a function over the
            // host's empty map, fresh as `entry` is
            case 'refMap': { return [state, ok(described(['refMap', empty]))] }
            // an intrinsic as a value: the node, fresh as `entry` is, its
            // call `intrinsicCall`'s; named here as the statics are below
            case 'slice': case 'charCodeAt': { return [state, ok(described([node[0]]))] }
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
                if (node[0] === 'Object.entries' || node[0] === 'String.fromCharCode' || node[0] === 'Math.trunc' || node[0] === 'Math.floor' || node[0] === 'Math.abs' || node[0] === 'Math.sqrt' || node[0] === 'Math.ceil' || node[0] === 'Math.imul' || node[0] === 'Math.max' || node[0] === 'Math.min' || node[0] === 'Math.clz32') { return [state, ok(staticFunction(node[0]))] }
                const body = staticBody(runtime, node[0], invoke)
                return [state, body[0] === 'error' ? body : body[1] === undefined ? error(noStatic(node[0])) : ok(staticFunction(node[0]))]
            }
            case '[]': { return items(node[1], state) }
            case '{}': { return properties(node[1], state) }
            case 'group': {
                const [, captures, members] = node
                // Only fn can consume this internal result: the members,
                // one function each, over one group.
                return then(items(captures, state), (value, next) => {
                    /** @type {Group} */
                    const group = ['group', /** @type {Values} */ (value), members.map(([length, body, option]) => member(length, expression(body), option?.map(expression)))]
                    return [next, ok(members.map((_, index) => described(['fn', group, index])))]
                })
            }
            case 'fn': {
                return then(operand(node[1], state), (owner, next) =>
                    [next, ok(/** @type {Values} */ (owner)[Number(node[2])])])
            }
            case '=>': {
                const [, length, captures, body, option] = node
                return then(items(captures, state), (value, next) => [next,
                    ok(described(arrow(length, /** @type {Values} */ (value), expression(body), option?.map(expression))))])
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
                if (last === undefined) { return [state, ok(undefined)] }
                /** @type {Evaluation<S>} */
                let result = [state, ok(undefined)]
                for (const part of parts.slice(0, -1)) {
                    result = operand(part, result[0])
                    if (result[1][0] === 'error') { return result }
                }
                return tail(last, result[0])
            }
            case 'throw': {
                const [next, result] = operand(node[1], state)
                return [next, result[0] === 'error' ? result : error(result[1])]
            }
            case '?:': { return then(operand(node[1], state), (value, next) => tail(value ? node[2] : node[3], next)) }
            case '&&': case '||': case '??': { return then(operand(node[1], state), (value, next) => {
                const decided = node[0] === '&&' ? !value : node[0] === '||' ? !!value : !isNullish(value)
                return decided ? [next, ok(value)] : tail(node[2], next)
            }) }
            case '!': case 'typeof': {
                const apply = assertNotNullish(entry(semanticUnary, node[0]))
                return then(operand(node[1], state), (value, next) => [next, apply(value)])
            }
            // the constructor is a name, read from the node, never evaluated
            case 'instanceof': {
                const test = assertNotNullish(entry(instanceOf, node[2]))
                return then(operand(node[1], state), (value, next) => [next, ok(test(value))])
            }
            // the key is a spelling, read from the node, never evaluated;
            // the answer is the runtime's body, `runtime.in(key, value)`,
            // called as any function is, so its throw is the node's — and
            // with no runtime or no body, the failure naming the operator
            case 'in': {
                const body = functionAt(runtime, ['in'])
                return then(operand(node[2], state), (value, next) =>
                    [next, body === undefined ? error(noIn) : call(body, [node[1], value], invoke)])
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
                return [state, body === undefined ? error(noTryFold) : call(body, values, invoke)]
            }
            // Conversion is the common runtime's !! body, invoked on the
            // evaluated operand; it has no independent native implementation.
            case 'Boolean': {
                return then(operand(node[1], state), (value, next) => {
                    const body = functionAt(runtime, ['Boolean'])
                    return [next, body === undefined ? error(noBoolean) : call(body, [value], invoke)]
                })
            }
            case 'String': { return then(operand(node[1], state), (value, next) => [next, toString(value, invoke)]) }
            case '~': case 'Number': case 'BigInt': {
                const apply = assertNotNullish(entry(numericUnary, node[0]))
                return then(operand(node[1], state), (value, next) =>
                    [next, okThen(apply)(toPrimitive(value, 'number', invoke))])
            }
            case '+': case '-': {
                if (node.length === 2) { return then(operand(node[1], state), (value, next) =>
                    [next, okThen(assertNotNullish(entry(numericUnary, node[0])))(toPrimitive(value, 'number', invoke))]) }
                return binary(node, state)
            }
            default: { return binary(node, state) }
        }
    }
    return operation
}
