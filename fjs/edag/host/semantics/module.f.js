/**
 * Classification and comparison of host values, and the operator tables
 * over them. Truthiness and `typeof` are the host's. So is identity, with
 * one exception: a member of a function group is its group and its index,
 * since two host functions may stand for one member
 * ([`../types.ts`](../types.ts)), and every comparison of two values in
 * this stack goes through {@link same}, {@link is} or {@link structEq}.
 *
 * The tables return Result successes; callers own operand evaluation and
 * failure propagation.
 *
 * @module
 * @import { Value, Description } from '../types.ts'
 * @import { ConstructorId } from '../../types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { RequiredMap } from '../../../types/object/types.ts'
 */

import { isArray } from '../../../types/array/module.f.js'
import { ok } from '../../../types/result/module.f.js'
import { makeStructEq } from '../../../js/runtime/gen.struct_eq.f.js'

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

/** @type {(a: Description, b: Description) => boolean} */
const sameMember = (a, b) => {
    if (a[0] !== 'fn' || b[0] !== 'fn') { return false }
    const [, group, index] = a
    const [, otherGroup, otherIndex] = b
    return group === otherGroup && index === otherIndex
}

/** Whether two values the host tells apart are one member of one group. @type {(a: Value, b: Value) => boolean} */
const oneMember = (a, b) => typeof a === 'function' && typeof b === 'function' && sameMember(a(), b())

/** Strict equality: the host's, and a group member by its group and index. @type {(a: Value, b: Value) => boolean} */
export const same = (a, b) => a === b || oneMember(a, b)

/** SameValue: `NaN` is itself and the signed zeroes differ; a group member by its group and index. @type {(a: Value, b: Value) => boolean} */
export const is = (a, b) => Object.is(a, b) || oneMember(a, b)

/**
 * Ordered content comparison, the `structEq` helper's answer: arrays and
 * objects by their entries in order, every other value by {@link is}.
 *
 * @type {(a: Value, b: Value) => boolean}
 */
export const structEq = makeStructEq(/** @type {(a: unknown, b: unknown) => boolean} */ (is), Object.entries)

/** @type {RequiredMap<'===' | '!==', (a: Value, b: Value) => Result<boolean, Value>>} */
export const binary = {
    '===': (a, b) => ok(same(a, b)),
    '!==': (a, b) => ok(!same(a, b)),
}
