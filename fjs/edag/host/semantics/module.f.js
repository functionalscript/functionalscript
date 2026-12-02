/**
 * Classification of host values, and the operator tables whose answer is
 * the host's own. Truthiness, `typeof`, strict equality and SameValue need
 * nothing here: a container is its reference, and so is a function, one
 * host function for each function of the program
 * ([`../types.ts`](../types.ts)).
 *
 * The tables return Result successes; callers own operand evaluation and
 * failure propagation.
 *
 * @module
 * @import { Value } from '../types.ts'
 * @import { ConstructorId } from '../../types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { RequiredMap } from '../../../types/object/types.ts'
 */

import { isArray } from '../../../types/array/module.f.js'
import { ok } from '../../../types/result/module.f.js'

/** Whether a value is `null` or `undefined`: what `??` and `?.` step past. @type {(value: Value) => value is null | undefined} */
export const isNullish = value => value === null || value === undefined

/** @type {RequiredMap<'!' | 'typeof', (value: Value) => Result<boolean | string, Value>>} */
export const unary = {
    '!': value => ok(!value),
    typeof: value => ok(typeof value),
}

/** `x instanceof c` for each constructor the EDAG names. Never throws. @type {RequiredMap<ConstructorId, (value: Value) => boolean>} */
export const instanceOf = {
    Array: isArray,
}

/** @type {RequiredMap<'===' | '!==', (a: Value, b: Value) => Result<boolean, Value>>} */
export const binary = {
    '===': (a, b) => ok(a === b),
    '!==': (a, b) => ok(a !== b),
}
