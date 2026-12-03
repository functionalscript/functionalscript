/**
 * What a spread contributes, over host values. An array literal and an
 * argument list take the elements of an array, as they are, and of a
 * string, by Unicode code point; anything else is not iterable and fails
 * with `undefined`. An object literal takes the own enumerable properties
 * of an object, an array and a string, a string's by UTF-16 code unit, and
 * nothing from any other value.
 *
 * Construction itself is the host's: an array of the elements, and
 * `Object.fromEntries` of the properties, which keeps a key's first place,
 * takes its last value and makes `__proto__` a data key.
 *
 * @module
 * @import { Value, Values } from '../types.ts'
 * @import { Entry } from '../../../types/object/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 */

import { isArray } from '../../../types/array/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'

const { entries } = Object

/** The elements an iterable value spreads. @type {(value: Value) => Result<Values, Value>} */
export const elements = value => typeof value === 'string' ? ok([...value])
    : isArray(value) ? ok(value)
    : error(undefined)

/** The properties a value spreads into an object. @type {(value: Value) => readonly Entry<Value>[]} */
export const properties = value => typeof value === 'string' || (typeof value === 'object' && value !== null) ? entries(value) : []
