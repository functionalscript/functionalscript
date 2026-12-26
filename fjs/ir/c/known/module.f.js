/**
 * What the C emitter knows of a module's constants before the program
 * runs: the value of each constant whose term is only a literal, boxed or
 * not. The [emitter](../module.f.js) writes such a constant as a
 * `static const` in each unit, so that a C compiler folds what reads it: a
 * `drop` of a number constant goes away.
 *
 * A term's value is known where it is a literal number, a `let`, a `block`
 * that no `br` leaves, since a `br` has no value, a constant known before
 * it, or `seal`, `unseal`, `release`, `canon` or `to_bits` of a known one,
 * which is how a lowered program boxes a literal. A guarded constant is not known: a read before
 * `init` traps. Nor is a float that no C decimal spells.
 *
 * @module
 *
 * @import { Checked, Typed } from '../../types.ts'
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 * @import { Known } from './types.ts'
 */

import { bitsOf } from '../../../types/number/module.f.js'
import { isNegativeZero } from '../../../types/number/is_negative_zero/module.f.js'
import { at, empty, setReplace } from '../../../types/ordered_map/module.f.js'

/** @type {(constants: OrderedMap<Known>, locals: OrderedMap<Known>, x: Typed) => Known | null} */
const valueIn = (constants, locals, [, t]) => {
    switch (t[0]) {
        case 'lit': {
            const v = t[2]
            return typeof v === 'string' ? null : v
        }
        case 'get': { return at(t[1])(locals) }
        case 'constant': { return t[1] === 'self' ? at(t[2])(constants) : null }
        case 'let': {
            const v = valueIn(constants, locals, t[2])
            return v === null ? null : valueIn(constants, setReplace(t[1])(v)(locals), t[3])
        }
        case 'block': { return valueIn(constants, locals, t[3]) }
        case 'op': {
            const name = t[1]
            if (name !== 'seal' && name !== 'unseal' && name !== 'release' && name !== 'canon' && name !== 'to_bits') { return null }
            const v = valueIn(constants, locals, t[2][0])
            return name === 'to_bits' && typeof v === 'number' ? bitsOf(v) : v
        }
        default: { return null }
    }
}

/** Whether C spells a value as a constant expression: a float, only a finite one that is not -0. @type {(v: Known) => boolean} */
const spelled = v => typeof v === 'bigint' || (Number.isFinite(v) && !isNegativeZero(v))

/**
 * The value of each constant of a module that is known, by its name: a
 * float's number, and any other's integer.
 *
 * @type {(m: Checked) => OrderedMap<Known>}
 */
export const knownOf = m => m.constants.reduce((known, [name, c]) => {
    const v = c.guarded === true ? null : valueIn(known, empty, c.value)
    return v === null || !spelled(v) ? known : setReplace(name)(v)(known)
}, /** @type {OrderedMap<Known>} */ (empty))
