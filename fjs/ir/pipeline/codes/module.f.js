/**
 * The table of codes of a checked module, which the `ready` stage of the
 * [pass pipeline](../module.f.js) answers and every emitter reads, so that
 * a `code` term is the same slot in each.
 *
 * A function has a slot where a term takes its code as a value, `code(f)`,
 * in a function's body or in a constant's value. The slots stand in the
 * order of the module's functions, from 0, not in the order of the terms.
 * A module whose terms call a code value, `call_ref`, needs a table even
 * where it fills none.
 *
 * The collection is one walk of the terms and one ordered map.
 *
 * @module
 *
 * @import { List } from '../../../types/list/types.ts'
 * @import { Checked, Typed } from '../../types.ts'
 * @import { Codes } from './types.ts'
 */

import { concat } from '../../../types/list/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { at, fromEntries } from '../../../types/ordered_map/module.f.js'
import { inside } from '../../module.f.js'

/** The names of the functions that a typed term takes as `code` values, as a list. @type {(x: Typed) => List<string>} */
const taken = ([, t]) => t[0] === 'code'
    ? [t[1]]
    : inside(t).reduce((list, x) => concat(list)(taken(x)), /** @type {List<string>} */ (null))

/** Whether a typed term has a `call_ref`. @type {(x: Typed) => boolean} */
const callsRef = ([, t]) => t[0] === 'call_ref' || inside(t).some(callsRef)

/** The table of codes of a checked module. @type {(m: Checked) => Codes} */
export const codesIn = m => {
    /** @type {readonly Typed[]} */
    const terms = [...m.functions.map(([, f]) => f.body), ...m.constants.map(([, c]) => c.value)]
    const named = fromEntries(toArray(terms.reduce((list, x) => concat(list)(taken(x)), /** @type {List<string>} */ (null))).map(x => /** @type {const} */ ([x, true])))
    const names = m.functions.flatMap(([k]) => at(k)(named) === null ? [] : [k])
    return {
        names,
        slots: fromEntries(names.map((k, j) => /** @type {const} */ ([k, j]))),
        // The first of a name: a later entry of the reversed list replaces an earlier one.
        places: fromEntries(m.functions.map(([k], j) => /** @type {const} */ ([k, j])).toReversed()),
        callsRefs: terms.some(callsRef),
    }
}
