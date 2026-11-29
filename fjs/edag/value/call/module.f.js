/**
 * Prepare and delegate bare calls of represented functions.
 * A failed callee skips arguments. Otherwise arguments and spreads resolve
 * left to right, stopping at the first failure. Arguments resolve before
 * rejecting a non-function, matching JavaScript's call evaluation order.
 *
 * Missing fixed arguments bind to tagged undefined; supplied values retain
 * their identities. Each successful call receives a fresh rest array after
 * the fixed prefix. The invoker receives the original function, including
 * its captures and body — or the `entry` helper or a static function,
 * whose body is the invoker's own to find or perform, so a static's
 * arguments reach it unbound, all of them rest, and the invoker binds
 * them to the body it finds, `bind` — and its result returns unchanged.
 *
 * A call in tail position is prepared and left for the executor, which
 * makes it in the invocation's place: `invoker` turns a body evaluator into
 * an `Invoke` that makes each call a body leaves, one after the other, so a
 * chain of tail calls however long holds one set of host frames. `settle`
 * makes the one call an outcome leaves where its value is needed at once.
 *
 * The executor callback owns body evaluation and each new invocation's
 * state. This helper is stateless call preparation. Function metadata and
 * bindings satisfy the compiler/admission contract and are not revalidated.
 *
 * @module
 * @import { ItemsOver } from '../../types.ts'
 * @import { EdagValue, Values, Array as ValueArray } from '../types.ts'
 * @import { ValueResult, ValueThunk } from '../control/types.ts'
 * @import { Body, Invoke, Outcome } from './types.ts'
 */

import { error } from '../../../types/result/module.f.js'
import { array } from '../array/module.f.js'
import { codeLength } from '../function/module.f.js'
import { isFunction } from '../semantics/module.f.js'
import { helperLength, isHelper } from '../../module.f.js'

/**
 * The bindings of a call of a function of `length` to `values`: the fixed
 * arguments, the first `length`, padded with tagged undefined, and the
 * rest after them in a fresh array.
 *
 * @type {(length: number, values: Values) => readonly [Values, ValueArray]}
 */
export const bind = (length, values) => {
    // The rest is made from the values in every case, an empty one too. An
    // array written here as a literal is the same for every call to what
    // may evaluate it once, a compiler included, and a rest array is a
    // value of the program: two calls would then answer one array where
    // they answered two, and what is written from them would differ.
    /** @type {ValueArray} */
    const rest = ['[]', values.slice(length)]
    // as many as the function takes, the usual call: the values are the
    // fixed arguments as they are
    if (values.length === length) { return [values, rest] }
    if (values.length > length) { return [values.slice(0, length), rest] }
    /** @type {Values} */
    let fixed = values
    for (let i = values.length; i < length; i += 1) { fixed = [...fixed, ['undefined']] }
    return [fixed, rest]
}

/**
 * Bind evaluated arguments to a bare call without making it: {@link prepare}
 * for a caller that holds the callee and the values already.
 *
 * @type {(fn: EdagValue, values: Values) => Outcome}
 */
export const prepareValues = (fn, values) => {
    if (!isFunction(fn)) { return error(['undefined']) }
    // a helper takes as many as its `length` says; a static function's are
    // bound where its body is found, so none is here
    const length = fn[0] === '=>' || fn[0] === 'fn' ? codeLength(fn)
        : isHelper(fn) ? helperLength(fn[0])
        : fn[0] === '.' ? helperLength('refMap')
        : 0
    const [fixed, rest] = bind(length, values)
    return ['call', fn, fixed, rest]
}

/** Bind arguments to a bare call without making it. @type {(callee: ValueResult, args: ItemsOver<ValueThunk>) => Outcome} */
export const prepare = (callee, args) => {
    const [kind, fn] = callee
    if (kind === 'error') { return callee }
    const argumentsResult = array(args)
    const [argumentKind, argumentsArray] = argumentsResult
    if (argumentKind === 'error') { return argumentsResult }
    return prepareValues(fn, argumentsArray[1])
}

/** Make the call an outcome leaves, if one, where its value is needed now. @type {(invoke: Invoke) => (outcome: Outcome) => ValueResult} */
export const settle = invoke => outcome => outcome[0] === 'call' ? invoke(outcome[1], outcome[2], outcome[3]) : outcome

/** An invoker over a body evaluator: each call a body leaves in its place is made in the invocation's place. @type {(body: Body) => Invoke} */
export const invoker = body => (fn, fixed, rest) => {
    let outcome = body(fn, fixed, rest)
    while (outcome[0] === 'call') { outcome = body(outcome[1], outcome[2], outcome[3]) }
    return outcome
}

/** Bind arguments and make an ordinary bare call. @type {(callee: ValueResult, args: ItemsOver<ValueThunk>, invoke: Invoke) => ValueResult} */
export const call = (callee, args, invoke) => settle(invoke)(prepare(callee, args))
