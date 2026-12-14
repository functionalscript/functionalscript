/**
 * Prepare and delegate bare calls of host function values. The callee and
 * the arguments are evaluated already, spreads resolved.
 *
 * Missing fixed arguments bind to `undefined`; supplied values are passed
 * as they are. Each call receives a rest array of its own after the fixed
 * prefix, which is every parameter the function has before its rest: the
 * ones its `length` counts and the optional ones after them, whose
 * defaults the invoker takes. The invoker receives the function itself — a closure, a group
 * member, a helper, a reference map or a static function, whose arguments
 * reach it unbound, all of them rest, for the invoker to bind to the body
 * it finds — and its result returns unchanged.
 *
 * A call in tail position is prepared and left for the executor, which
 * makes it in the invocation's place: `invoker` turns a body evaluator into
 * an `Invoke` that makes each call a body leaves, one after the other, so a
 * chain of tail calls however long holds one set of host frames. `settle`
 * makes the one call an outcome leaves where its value is needed at once.
 *
 * @module
 * @import { Description, Value, Values } from '../types.ts'
 * @import { Body, Invoke, Outcome, ValueResult } from './types.ts'
 */

import { error } from '../../../types/result/module.f.js'
import { helperLength, width } from '../../module.f.js'

/**
 * A function's `length`: a closure's and a group
 * member's own, a helper's and a reference map's by its name, and none for
 * a static function, whose arguments are bound where its body is found.
 *
 * @type {(description: Description) => number}
 */
export const fixedLength = description => {
    switch (description[0]) {
        case '=>': { return description[1] }
        case 'fn': { return description[1][2][Number(description[2])][0] }
        case 'refMap': case 'entry': case 'hasEntry': case 'structEq': case 'slice': case 'charCodeAt': { return helperLength(description[0]) }
        default: { return 0 }
    }
}

/**
 * The number of parameters a call of a function binds before its rest: a
 * closure's and a group member's `length` and its optional parameters, and
 * every other function's {@link fixedLength}.
 *
 * @type {(description: Description) => number}
 */
export const boundLength = description => {
    switch (description[0]) {
        case '=>': { return width(description[1], description[4]) }
        case 'fn': {
            const [length, , option] = description[1][2][Number(description[2])]
            return width(length, option)
        }
        default: { return fixedLength(description) }
    }
}

/**
 * The bindings of a call of a function of `length` to `values`: the fixed
 * arguments, the first `length`, padded with `undefined`, and the rest
 * after them in an array of its own.
 *
 * @type {(length: number, values: Values) => readonly [Values, Values]}
 */
export const bind = (length, values) => {
    // The rest is made from the values in every case, an empty one too. An
    // array written here as a literal is the same for every call to what
    // may evaluate it once, a compiler included, and a rest array is a
    // value of the program: two calls would then answer one array where
    // they answered two.
    const rest = values.slice(length)
    // as many as the function takes, the usual call: the values are the
    // fixed arguments as they are
    if (values.length === length) { return [values, rest] }
    if (values.length > length) { return [values.slice(0, length), rest] }
    /** @type {Values} */
    let fixed = values
    for (let i = values.length; i < length; i += 1) { fixed = [...fixed, undefined] }
    return [fixed, rest]
}

/** Bind arguments to a bare call without making it. @type {(fn: Value, values: Values) => Outcome} */
export const prepare = (fn, values) => {
    if (typeof fn !== 'function') { return error(undefined) }
    const [fixed, rest] = bind(boundLength(fn()), values)
    return ['call', fn, fixed, rest]
}

/** Make the call an outcome leaves, if one, where its value is needed now. @type {(invoke: Invoke) => (outcome: Outcome) => ValueResult} */
export const settle = invoke => outcome => outcome[0] === 'call' ? invoke(outcome[1], outcome[2], outcome[3]) : outcome

/** An invoker over a body evaluator: each call a body leaves in its place is made in the invocation's place. @type {(body: Body) => Invoke} */
export const invoker = body => (fn, fixed, rest) => {
    let outcome = body(fn, fixed, rest)
    while (outcome[0] === 'call') { outcome = body(outcome[1], outcome[2], outcome[3]) }
    return outcome
}

/** Bind arguments and make an ordinary bare call. @type {(fn: Value, args: Values, invoke: Invoke) => ValueResult} */
export const call = (fn, args, invoke) => settle(invoke)(prepare(fn, args))
