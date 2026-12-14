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
 * In the answer a function's
 * body is the code it was made from, shared with every function made from
 * that code, and what analyses or writes it takes it through
 * [`ownBodies`](../value/function/module.f.js) first.
 *
 * @module
 * @import { EdagValue, Function as EdagFunction, Group as EdagGroup, Property, Values as EdagValues } from '../value/types.ts'
 * @import { Value, Values, Description, Group } from './types.ts'
 * @import { _Seen, _Walked } from './private.ts'
 * @import { RefMapKey } from '../../types/ref_map/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Unknown } from '../../media/datajs/types.ts'
 */

import { arrow } from '../module.f.js'
import { toData as edagToData } from '../value/to_unknown/module.f.js'
import { isArray } from '../../types/array/module.f.js'
import { empty } from '../../types/ref_map/module.f.js'

const { entries } = Object

/** Keep what a host reference was written as. @type {(seen: _Seen, key: RefMapKey, result: EdagValue) => _Walked<EdagValue>} */
const written = ([values, groups], key, result) => [[values(key, result)[1], groups], result]

/** @type {(seen: _Seen, values: Values) => _Walked<EdagValues>} */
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

/** A group written once, so every member written out of it names the same group. @type {(seen: _Seen, group: Group) => _Walked<EdagGroup>} */
const walkGroup = (seen, group) => {
    const [known] = seen[1](group)
    if (known !== undefined) { return [seen, /** @type {EdagGroup} */ (known)] }
    const [[values, groups], frame] = each(seen, group[1])
    /** @type {EdagGroup} */
    const result = ['group', frame, group[2]]
    return [[values, groups(group, result)[1]], result]
}

/** @type {(seen: _Seen, description: Description) => _Walked<EdagFunction>} */
const describe = (seen, description) => {
    switch (description[0]) {
        case '=>': {
            const [, length, frame, body, option] = description
            const [next, captures] = each(seen, frame)
            return [next, arrow(length, captures, body, option)]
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
        // the node that names the function, a node of its own for each
        // function: two functions of one name are two
        default: { return [seen, /** @type {EdagFunction} */ ([description[0]])] }
    }
}

/** @type {(seen: _Seen, value: Value) => _Walked<EdagValue>} */
const walk = (seen, value) => {
    if (value === undefined) { return [seen, ['undefined']] }
    if (value === null || (typeof value !== 'object' && typeof value !== 'function')) { return [seen, value] }
    const [known] = seen[0](value)
    if (known !== undefined) { return [seen, /** @type {EdagValue} */ (known)] }
    if (typeof value === 'function') {
        const [next, result] = describe(seen, value())
        return written(next, value, result)
    }
    if (isArray(value)) {
        const [next, items] = each(seen, value)
        return written(next, value, ['[]', items])
    }
    const properties = entries(value)
    const [next, items] = each(seen, properties.map(([, item]) => item))
    return written(next, value, ['{}', properties.map(/** @type {(property: readonly [string, Value], i: number) => Property} */ (([key], i) => [':', key, items[Number(i)]]))])
}

/** The evaluated EDAG of a host value, with sharing kept. @type {(value: Value) => EdagValue} */
export const toEdag = value => walk([empty, empty], value)[1]

/**
 * A host value as the data an output takes, copied, with sharing kept, or
 * the refusal of a value that holds a function:
 * [`toData`](../value/to_unknown/module.f.js) of what {@link toEdag}
 * writes, so a function is refused as it is there.
 *
 * @type {(value: Value) => Result<Unknown, string>}
 */
export const toData = value => edagToData(toEdag(value))
