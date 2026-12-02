/**
 * Primitive conversion of evaluated values. Objects invoke their represented
 * coercion methods; arrays join recursively; functions use the shared source
 * renderer, but a static function, which is the built-in and not its body,
 * and answers the text ECMAScript requires of one, its name's. Values stay
 * represented throughout conversion.
 *
 * @module
 * @import { EdagValue, Primitive, Function as ValueFunction } from '../types.ts'
 * @import { Invoke } from '../call/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 */

import { assertOk } from '../../../asserts/module.f.js'
import { isArray } from '../../../types/array/module.f.js'
import { ok } from '../../../types/result/module.f.js'
import { identityAnalysis } from '../../analysis/module.f.js'
import { functionText } from '../../../compiler/serializer/module.f.js'
import { isStatic, staticText } from '../../module.f.js'
import { join } from '../array/module.f.js'
import { ownBodies } from '../function/module.f.js'
import { objectToPrimitive, primitiveToString, primitiveToNumber } from '../coercion/module.f.js'

/** @type {(result: Result<Primitive, EdagValue>) => Result<string, EdagValue>} */
const stringResult = result => result[0] === 'error' ? result : ok(primitiveToString(result[1]))

/**
 * The text of a function: a static function's is the text ECMAScript
 * requires of a built-in, its name's, and any other's is the shared
 * renderer's.
 *
 * The writer's table is by node identity, so that a node the body shares
 * is one `const` and two equal nodes are two. Captures are represented by
 * slot names and do not enter the rendered text. The function's captures
 * may hold two functions made from one arrow, which share their body until
 * given their own. A reference map holding entries has the text of the
 * built-in it is: its entries are values, not code.
 *
 * @type {(value: ValueFunction) => string}
 */
export const functionString = value => {
    if (isStatic(value)) { return staticText(value[0]) }
    const table = assertOk(identityAnalysis(value[0] === '.' ? ['refMap'] : ownBodies(value)))
    return functionText(table, /** @type {readonly ['#', number]} */ (table.root)[1])
}

/** @type {(value: EdagValue, hint: 'number' | 'string', invoke: Invoke) => Result<Primitive, EdagValue>} */
export const toPrimitive = (value, hint, invoke) => {
    if (!isArray(value) || value[0] === 'undefined') { return ok(value) }
    switch (value[0]) {
        case '{}': { return objectToPrimitive(value, hint, invoke) }
        case '[]': { return join(value, ',', element => stringResult(toPrimitive(element, 'string', invoke))) }
        default: { return ok(functionString(value)) }
    }
}

/** @type {(value: EdagValue, invoke: Invoke) => Result<string, EdagValue>} */
export const toString = (value, invoke) => stringResult(toPrimitive(value, 'string', invoke))

/** Abstract ToNumber rejects bigint after ordinary conversion. @type {(value: EdagValue, invoke: Invoke) => Result<number, EdagValue>} */
export const toNumber = (value, invoke) => {
    const result = toPrimitive(value, 'number', invoke)
    const [kind, primitive] = result
    return kind === 'error' ? result : primitiveToNumber(primitive)
}

/** ToIntegerOrInfinity of a number ToNumber has answered: truncated, with `NaN` and `-0` as `0`. @type {(value: number) => number} */
export const toIntegerOrInfinity = value => Math.trunc(value) || 0
