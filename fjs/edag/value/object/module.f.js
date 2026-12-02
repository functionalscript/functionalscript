/**
 * Construct evaluated EDAG objects from evaluated properties and spreads.
 * A property's key is a string already; key conversion, evaluation order
 * and stopping at a failure belong to the caller.
 *
 * Spreads copy own enumerable properties from represented objects, arrays
 * and strings. String properties contain UTF-16 code units. Other values
 * contribute no properties. Property values retain their identities.
 *
 * Construction creates a fresh object with unique keys in JavaScript
 * enumeration order. Later definitions replace values without moving an
 * ordinary key's first insertion position; '__proto__' is a data key.
 * Operands supply valid EdagValue forms.
 *
 * @module
 * @import { EdagValue, Property, Object as ValueObject } from '../types.ts'
 * @import { Entry } from '../../../types/object/types.ts'
 */

import { isArray } from '../../../types/array/module.f.js'

const { entries, fromEntries } = Object

/** Represent decoded string-key entries as properties. @type {(items: readonly Entry<EdagValue>[]) => readonly Property[]} */
const propertiesFromEntries = items => items.map(([key, value]) => [':', key, value])

/** Decode the own enumerable properties contributed by a spread. @type {(value: EdagValue) => readonly Property[]} */
const spreadProperties = value => {
    if (typeof value === 'string') { return propertiesFromEntries(entries(value)) }
    if (isArray(value)) {
        const [tag, items] = value
        if (tag === '{}') { return items }
        if (tag === '[]') { return propertiesFromEntries(entries(items)) }
    }
    return []
}

/**
 * The object of evaluated properties in the order they were written: a key
 * written again keeps its first place and takes the later value, and
 * integer keys come first in ascending order, as an object's own do.
 *
 * @type {(properties: readonly Property[]) => ValueObject}
 */
export const objectOf = properties =>
    ['{}', propertiesFromEntries(entries(fromEntries(properties.map(([, key, value]) => [key, value]))))]

/** Build an object from evaluated string-key properties and spreads. @type {(items: readonly (Property | readonly ['...', EdagValue])[]) => ValueObject} */
export const object = items =>
    objectOf(items.flatMap(item => item[0] === '...' ? spreadProperties(item[1]) : [item]))
