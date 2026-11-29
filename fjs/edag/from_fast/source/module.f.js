/**
 * Source operator conveniences for canonical graph producers. Their semantic
 * lowering belongs to source FAST sugar; graph values enter as external refs.
 *
 * @module
 * @import { Exp } from '../../types.ts'
 * @import { LogicalTag } from '../../../js/ast/sugar/source.ts'
 */

import { logicalValue } from '../../../js/ast/sugar/logical/module.f.js'
import { fromFast } from '../module.f.js'

/** Source logical selection as canonical conditionals, retaining operand identities. @type {(tag: LogicalTag, left: Exp, right: Exp) => Exp} */
export const logicalExp = (tag, left, right) => {
    // the operands and the operator's own binding: three numbers, each once
    const lhs = { index: 0 }
    const rhs = { index: 1 }
    return fromFast({ statements: [], exit: ['yield', [logicalValue(tag, ['ref', lhs], ['ref', rhs], { index: 2 })]] }, [[lhs, left], [rhs, right]])
}
