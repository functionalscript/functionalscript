/**
 * Equality and classification of host values. Truthiness and `typeof` are
 * the host's own, a function value being a host function. Containers and
 * closures are compared by reference, which is the host's `===`.
 *
 * Two kinds of function are one function under two references and are
 * compared by what they answer: a static function, one by its name however
 * it is read, and a member of a group, one by its group and index.
 *
 * The tables return Result successes; callers own operand evaluation and
 * failure propagation.
 *
 * @module
 * @import { Value } from '../types.ts'
 * @import { ConstructorId } from '../../types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 */

import { isArray } from '../../../types/array/module.f.js'
import { ok } from '../../../types/result/module.f.js'
import { isStatic } from '../../module.f.js'

/** Whether a value is `null` or `undefined`: what `??` and `?.` step past. @type {(value: Value) => value is null | undefined} */
export const isNullish = value => value === null || value === undefined

/** Whether two values name one static function or one group member. @type {(a: Value, b: Value) => boolean} */
const sameFunction = (a, b) => {
    if (typeof a !== 'function' || typeof b !== 'function') { return false }
    const x = a()
    const y = b()
    return isStatic(x) ? isStatic(y) && x[0] === y[0]
        : x[0] === 'fn' && y[0] === 'fn' && x[1] === y[1] && x[2] === y[2]
}

/** Strict equality. @type {(a: Value, b: Value) => boolean} */
export const strictEqual = (a, b) => a === b || sameFunction(a, b)

/** SameValue: NaN equals itself and signed zeroes differ. @type {(a: Value, b: Value) => boolean} */
export const is = (a, b) => Object.is(a, b) || sameFunction(a, b)

/** @type {Readonly<Record<'!' | 'typeof', (value: Value) => Result<boolean | string, Value>>>} */
export const unary = {
    '!': value => ok(!value),
    typeof: value => ok(typeof value),
}

/** `x instanceof c` for each constructor the EDAG names. Never throws. @type {Readonly<Record<ConstructorId, (value: Value) => boolean>>} */
export const instanceOf = {
    Array: isArray,
}

/** @type {Readonly<Record<'===' | '!==', (a: Value, b: Value) => Result<boolean, Value>>>} */
export const binary = {
    '===': (a, b) => ok(strictEqual(a, b)),
    '!==': (a, b) => ok(!strictEqual(a, b)),
}
