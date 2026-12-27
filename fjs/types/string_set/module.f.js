/**
 * A set of strings implemented as a B-Tree. See `./types.ts` for the
 * `StringSet` type.
 *
 * @module
 *
 * @example
 *
 * ```js
 * import { set, contains, remove, fromValues, values, empty } from './module.f.js';
 *
 * let mySet = fromValues(['apple', 'banana', 'cherry']);
 * if (!contains('banana')(mySet)) { throw '1' }
 * if (contains('date')(mySet)) { throw '2' }
 *
 * mySet = set('date')(mySet);
 * if (!contains('date')(mySet)) { throw '3' }
 *
 * mySet = remove('banana')(mySet);
 * if (contains('banana')(mySet)) { throw '4' }
 * ```
 *
 * @import { List } from '../list/types.ts'
 * @import { StringSet } from './types.ts'
 */

import { empty as btEmpty, values as btValues } from '../btree/module.f.js'
import { remove as btreeRemove } from '../btree/remove/module.f.js'
import { insert } from '../btree/set/module.f.js'
import { cmp } from "../string/module.f.js"
import { fold } from '../list/module.f.js'
import { compose } from '../function/module.f.js'

/** @type {(s: StringSet) => List<string>} */
export const values = btValues
/** @type {null} */
export const empty = btEmpty

/**
 * Whether `node` holds `value`: {@link contains} with both at once. It is the
 * lookup of the ordered map for a set, which makes no function.
 *
 * @type {(value: string, node: StringSet) => boolean}
 */
const has = (value, node) => {
    if (node === null) { return false }
    switch (node.length) {
        case 1: {
            const [x] = node
            return x === value
        }
        case 2: {
            const [x, y] = node
            return x === value || y === value
        }
        case 3: {
            const [left, x, right] = node
            return x === value || has(value, value < x ? left : right)
        }
        case 5: {
            const [left, x, middle, y, right] = node
            return x === value || (value < x ? has(value, left)
                : y === value || has(value, value < y ? middle : right))
        }
        default: { throw ['not a B-tree node', node] }
    }
}

/** @type {(value: string) => (set: StringSet) => boolean} */
export const contains = value => set => has(value, set)

/** @type {(value: string) => (s: StringSet) => StringSet} */
export const set = value => s => insert(cmp(value), () => value, s)

/** @type {(input: List<string>) => StringSet} */
export const fromValues = fold(set)(null)

/** @type {(value: string) => (s: StringSet) => StringSet} */
export const remove = compose(cmp)(btreeRemove)
