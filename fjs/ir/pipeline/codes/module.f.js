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
 * The table reads [the facts](../../facts/module.f.js) of the terms, not the
 * terms.
 *
 * @module
 *
 * @import { Fact } from '../../facts/types.ts'
 * @import { Checked } from '../../types.ts'
 * @import { Codes } from './types.ts'
 */

import { fromEntries } from '../../../types/ordered_map/module.f.js'
import { contains, fromValues } from '../../../types/string_set/module.f.js'

/** The table of codes of a checked module, by the facts of its terms. @type {(m: Checked, facts: readonly Fact[]) => Codes} */
export const codesIn = (m, facts) => {
    const taken = fromValues(facts.flatMap(f => f[0] === 'code' ? [f[1]] : []))
    const names = m.functions.flatMap(([k]) => contains(k)(taken) ? [k] : [])
    return {
        names,
        slots: fromEntries(names.map((k, j) => /** @type {const} */ ([k, j]))),
        // The first of a name: a later entry of the reversed list replaces an earlier one.
        places: fromEntries(m.functions.map(([k], j) => /** @type {const} */ ([k, j])).toReversed()),
        callsRefs: facts.some(([k]) => k === 'run' || k === 'unknown'),
    }
}
