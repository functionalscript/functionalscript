/**
 * Primitive conversion of host values. A primitive is itself. An object
 * invokes its own `valueOf` and `toString`, in the order the hint gives;
 * an array joins its elements, a nullish one as empty text; a function has
 * the text of the shared source renderer, or of the built-in it is.
 *
 * @module
 * @import { Description, Function as HostFunction, Object as HostObject, Primitive, Value, Values } from '../types.ts'
 * @import { Function as EdagFunction } from '../../value/types.ts'
 * @import { Invoke } from '../call/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 */

import { ok, error } from '../../../types/result/module.f.js'
import { entry, hasEntry } from '../../../types/object/entry/module.f.js'
import { functionString } from '../../value/convert/module.f.js'
import { call } from '../call/module.f.js'

/**
 * The function as the renderer reads one, with nothing in its frame: the
 * text names a capture by its slot and holds none of its value, so the
 * captures are not written out to render it.
 *
 * @type {(description: Description) => EdagFunction}
 */
const shape = description => {
    switch (description[0]) {
        case '=>': { return ['=>', description[1], description[2].map(() => null), description[3]] }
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
    let text = ''
    let prefix = ''
    for (const element of values) {
        const result = element === null || element === undefined ? ok('') : toString(element, invoke)
        if (result[0] === 'error') { return result }
        text += prefix + result[1]
        prefix = separator
    }
    return ok(text)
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
