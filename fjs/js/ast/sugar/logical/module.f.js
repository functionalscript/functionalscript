/**
 * Source logical syntax as one established left value and conditional regions.
 * The whole result stays at the original expression occurrence; no generated
 * function or physical slot is involved.
 *
 * @module
 *
 * @import { BindingId, Block, Value } from '../../types.ts'
 * @import { LogicalTag } from '../source.ts'
 */

/** @type {(value: Value) => Block} */
const yielded = value => ({ statements: [], exit: ['yield', [value]] })

/** Shared logical selection predicate; a nullish test uses primitive undefined. @type {(tag: LogicalTag, read: Value) => Value} */
export const logicalCondition = (tag, read) =>
    tag === '??' ? ['if', ['===', read, null], yielded(true), yielded(['===', read, undefined])] : read

/** @type {(tag: LogicalTag, read: Value, right: Value) => Value} */
const choice = (tag, read, right) => {
    const condition = logicalCondition(tag, read)
    return ['if', condition, yielded(tag === '||' ? read : right), yielded(tag === '||' ? right : read)]
}

/**
 * An established left reference can be reused. Every other left operand is
 * named `id`, required within this expression's own region. The caller
 * gives the binding: it has the tree, and so a number no other binding of
 * it has. Without one, as a proof of one expression calls it, the name is
 * binding `0`. Conditional selection returns the operand itself, including
 * its identity.
 *
 * @type {(tag: LogicalTag, left: Value, right: Value, id?: BindingId) => Value}
 */
export const logicalValue = (tag, left, right, id = { index: 0 }) => {
    if (left instanceof Array && left[0] === 'ref') { return choice(tag, left, right) }
    return ['block', { statements: [['define', id, left, 'required']], exit: ['yield', [choice(tag, ['ref', id], right)]] }]
}
