/**
 * Stateless control flow over evaluated EDAG values: `throw`. A failure
 * passes through unchanged, preserving value identity. Executors provide
 * operand evaluation, sequencing and the choice of a conditional's arm.
 *
 * @module
 * @import { EdagValue } from '../types.ts'
 * @import { Error } from '../../../types/result/types.ts'
 * @import { ValueResult } from './types.ts'
 */

import { error } from '../../../types/result/module.f.js'

/** Throws a successful operand's value; propagates an operand failure. @type {(result: ValueResult) => Error<EdagValue>} */
export const throwValue = result => {
    const [kind, value] = result
    return kind === 'error' ? result : error(value)
}
