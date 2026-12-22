/**
 * Primitive conversion of host values. A primitive is itself. An object
 * invokes its own `valueOf` and `toString`, in the order the hint gives;
 * an array joins its elements, a nullish one as empty text; a function has
 * the text of the shared source renderer, or of the built-in it is.
 *
 * @module
 * @import { Description, Function as HostFunction, Object as HostObject, Primitive, Value, Values } from '../types.ts'
 * @import { FilledRefMap, Function as EdagFunction } from '../../value/types.ts'
 * @import { Invoke } from '../call/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 */

import { assertOk } from '../../../asserts/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { entry, hasEntry } from '../../../types/object/entry/module.f.js'
import { functionText as rendered } from '../../../compiler/serializer/module.f.js'
import { identityAnalysis } from '../../analysis/module.f.js'
import { arrow, isStatic, staticText } from '../../module.f.js'
import { ownBodies } from '../../value/function/module.f.js'
import { call } from '../call/module.f.js'

/**
 * The text of a function written out as EDAG, a reference map as the
 * built-in alone: a static function's is the text ECMAScript requires of a
 * built-in, its name's, and any other's is the shared renderer's.
 *
 * The writer's table is by node identity, so that a node the body shares
 * is one `const` and two equal nodes are two. Captures are represented by
 * slot names and do not enter the rendered text. The function's captures
 * may hold two functions made from one arrow, which share their body until
 * given their own.
 *
 * @type {(value: Exclude<EdagFunction, FilledRefMap>) => string}
 */
export const functionString = value => {
    if (isStatic(value)) { return staticText(value[0]) }
    const table = assertOk(identityAnalysis(ownBodies(value)))
    return rendered(table, /** @type {readonly ['#', number]} */ (table.root)[1])
}

/**
 * The function as the renderer reads one, with nothing in its frame: the
 * text names a capture by its slot and holds none of its value, so the
 * captures are not written out to render it.
 *
 * @type {(description: Description) => Exclude<EdagFunction, FilledRefMap>}
 */
const shape = description => {
    switch (description[0]) {
        case '=>': { return arrow(description[1], description[2].map(() => null), description[3], description[4]) }
        case 'fn': {
            const [, [, frame, members], index] = description
            return ['fn', ['group', frame.map(() => null), members], index]
        }
        case 'refMap': { return ['refMap'] }
        default: { return description }
    }
}

/** The text of a function. @type {(fn: HostFunction) => string} */
export const functionText = fn => functionString(shape(fn()))

/** Whether a value is a primitive. @type {(value: Value) => value is Primitive} */
const isPrimitive = value => value === null || (typeof value !== 'object' && typeof value !== 'function')

/** OrdinaryToPrimitive. @type {(value: HostObject, hint: 'number' | 'string', invoke: Invoke) => Result<Primitive, Value>} */
const objectToPrimitive = (value, hint, invoke) => {
    const order = hint === 'string' ? ['toString', 'valueOf'] : ['valueOf', 'toString']
    for (const name of order) {
        if (!hasEntry(value, name)) {
            if (name === 'toString') { return ok('[object Object]') }
            continue
        }
        const method = entry(value, name)
        if (typeof method !== 'function') { continue }
        const result = call(method, [], invoke)
        if (result[0] === 'error') { return result }
        const primitive = result[1]
        if (isPrimitive(primitive)) { return ok(primitive) }
    }
    return error(undefined)
}

/** Array join: a nullish element is empty text, and a conversion failure stops the join. @type {(values: Values, separator: string, invoke: Invoke) => Result<string, Value>} */
export const join = (values, separator, invoke) => {
    // the parts, newest first, joined once at the end: adding each to the
    // text so far would copy that text again at every element
    /** @type {List<string>} */
    let parts = null
    for (const element of values) {
        const result = element === null || element === undefined ? ok('') : toString(element, invoke)
        if (result[0] === 'error') { return result }
        parts = { first: result[1], tail: parts }
    }
    return ok(toArray(parts).toReversed().join(separator))
}

/** @type {(value: Value, hint: 'number' | 'string', invoke: Invoke) => Result<Primitive, Value>} */
export const toPrimitive = (value, hint, invoke) => {
    if (isPrimitive(value)) { return ok(value) }
    if (typeof value === 'function') { return ok(functionText(value)) }
    return value instanceof Array ? join(value, ',', invoke) : objectToPrimitive(value, hint, invoke)
}

/** @type {(value: Value, invoke: Invoke) => Result<string, Value>} */
export const toString = (value, invoke) => {
    const result = toPrimitive(value, 'string', invoke)
    return result[0] === 'error' ? result : ok(String(result[1]))
}

/** Abstract ToNumber rejects bigint after ordinary conversion. @type {(value: Value, invoke: Invoke) => Result<number, Value>} */
export const toNumber = (value, invoke) => {
    const result = toPrimitive(value, 'number', invoke)
    if (result[0] === 'error') { return result }
    const primitive = result[1]
    return typeof primitive === 'bigint' ? error(undefined) : ok(Number(primitive))
}

/** ToIntegerOrInfinity of a number ToNumber has answered: truncated, with `NaN` and `-0` as `0`. @type {(value: number) => number} */
export const toIntegerOrInfinity = value => Math.trunc(value) || 0
