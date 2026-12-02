/**
 * Write a host value out as evaluated EDAG, total over {@link Value}: a
 * primitive is itself, `undefined` is tagged, an array and an object are
 * their nodes over their own enumerable properties in the host's order, and
 * a function is the node its description names.
 *
 * Sharing is kept by reference. A host array, object, function or group
 * reached twice is written once, so what was one value is one node, and two
 * that are equal and distinct are two nodes. A reference map holding
 * entries is written as the write that made it, the fold over the empty
 * map, since the host's map cannot be enumerated.
 *
 * The answer is a value as the interpreters make one today: a function's
 * body is the code it was made from, shared with every function made from
 * that code, and what analyses or writes it takes it through
 * [`ownBodies`](../value/function/module.f.js) first.
 *
 * @module
 * @import { EdagValue, Function as EdagFunction, Group as EdagGroup, Property, Values as EdagValues } from '../value/types.ts'
 * @import { Value, Values, Description, Group } from './types.ts'
 * @import { _Walked } from './private.ts'
 * @import { RefMap } from '../../types/ref_map/types.ts'
 */

import { isArray } from '../../types/array/module.f.js'
import { empty } from '../../types/ref_map/module.f.js'

const { entries } = Object

/** @type {(seen: RefMap, values: Values) => _Walked<EdagValues>} */
const each = (seen, values) => {
    /** @type {EdagValues} */
    let items = []
    for (const value of values) {
        const [next, item] = walk(seen, value)
        seen = next
        items = [...items, item]
    }
    return [seen, items]
}

/** A group written once, so every member written out of it names the same group. @type {(seen: RefMap, group: Group) => _Walked<EdagGroup>} */
const walkGroup = (seen, group) => {
    const [known] = seen(group)
    if (known !== undefined) { return [seen, /** @type {EdagGroup} */ (known)] }
    const [next, frame] = each(seen, group[1])
    /** @type {EdagGroup} */
    const result = ['group', frame, group[2]]
    return [next(group, result)[1], result]
}

/** @type {(seen: RefMap, description: Description) => _Walked<EdagFunction>} */
const describe = (seen, description) => {
    switch (description[0]) {
        case '=>': {
            const [, length, frame, body] = description
            const [next, captures] = each(seen, frame)
            return [next, ['=>', length, captures, body]]
        }
        case 'fn': {
            const [next, group] = walkGroup(seen, description[1])
            return [next, ['fn', group, description[2]]]
        }
        case 'refMap': {
            const [, , from, key, value] = description
            if (from === undefined) { return [seen, ['refMap']] }
            const [next, [map, k, v]] = each(seen, [from, key, value])
            return [next, ['.', ['()', map, [k, v]], 1]]
        }
        // the node that names the function, as it is
        default: { return [seen, description] }
    }
}

/** @type {(seen: RefMap, value: Value) => _Walked<EdagValue>} */
const walk = (seen, value) => {
    if (value === undefined) { return [seen, ['undefined']] }
    if (value === null || (typeof value !== 'object' && typeof value !== 'function')) { return [seen, value] }
    const [known] = seen(value)
    if (known !== undefined) { return [seen, /** @type {EdagValue} */ (known)] }
    if (typeof value === 'function') {
        const [next, result] = describe(seen, value())
        return [next(value, result)[1], result]
    }
    if (isArray(value)) {
        const [next, items] = each(seen, value)
        /** @type {EdagValue} */
        const result = ['[]', items]
        return [next(value, result)[1], result]
    }
    const properties = entries(value)
    const [next, items] = each(seen, properties.map(([, item]) => item))
    /** @type {EdagValue} */
    const result = ['{}', properties.map(/** @type {(property: readonly [string, Value], i: number) => Property} */ (([key], i) => [':', key, items[Number(i)]]))]
    return [next(value, result)[1], result]
}

/** The evaluated EDAG of a host value, with sharing kept. @type {(value: Value) => EdagValue} */
export const toEdag = value => walk(empty, value)[1]
