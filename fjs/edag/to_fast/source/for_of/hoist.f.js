/**
 * A fold that is not the first work of its value, named before that value,
 * for a backend that lowers FAST loops itself, such as the IR. The values
 * the value makes before the fold, each operand on the way to the fold that
 * is not established, are named first, in the order the value makes them,
 * then the fold. So the work happens in the same order, and the fold is
 * the first work of a definition, where its loop can be recovered.
 *
 * Only operands the value always makes are on the way: never an arm of a
 * conditional or a logical operator, an optional step, a function or a
 * region. A step that can fail between two operands keeps the fold where
 * it is: an array or argument spread or a computed key before it, and the
 * member read of a method call whose arguments hold it. A spread into an
 * object cannot fail.
 *
 * @module
 * @import { BindingId, Operator, Statement, Value, _TryFold } from '../../../../js/ast/types.ts'
 * @import { List } from '../../../../types/list/types.ts'
 */

import { isSpread, keyOperands, mapOperator, operatorOperands, unskipped } from '../../../../js/ast/module.f.js'
import { concat, reverse } from '../../../../types/list/module.f.js'
import { toArray } from '../../../../types/list/alt/module.f.js'

/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]

/** Whether a value is read without evaluating anything. @type {(value: Value) => boolean} */
const established = value => !(value instanceof Array) || value[0] === 'ref'

/** The operands a value always makes, in order. @type {(value: Value) => readonly Value[]} */
const always = value => {
    if (!(value instanceof Array) || value[0] === 'ref' || value[0] === 'function' || value[0] === 'block') { return [] }
    if (value[0] === 'if') { return [value[1]] }
    return operatorOperands(value).slice(0, unskipped(value))
}

/**
 * Whether nothing between the operands of `value` before its operand `at`
 * can fail once they are made: such a step would move after the fold.
 *
 * @type {(value: Value, at: number) => boolean}
 */
const steady = (value, at) => {
    if (!(value instanceof Array) || value[0] === 'if') { return true }
    switch (value[0]) {
        case 'array': { return !value[1].slice(0, at).some(isSpread) }
        case 'object': {
            /** Each operand as what it is to its entry. @type {readonly ('spread' | 'key' | 'value')[]} */
            const roles = value[1].flatMap(entry => entry[0] === '...' ? /** @type {const} */ (['spread']) : /** @type {const} */ (['key', 'value']))
            const operands = operatorOperands(value)
            // A spread of any value into an object cannot fail; a computed key is made a key after it is made.
            return roles.slice(0, at).every((role, k) => role !== 'key' || typeof operands[Number(k)] === 'string' || typeof operands[Number(k)] === 'number')
        }
        case '()': { return !value[2].slice(0, at - 1).some(isSpread) }
        case '.':
        case '?.': { return value.length === 3 || at <= keyOperands(value[2]).length }
        default: { return true }
    }
}

/** @typedef {readonly [Value, number]} Step a value and the place of its operand on the way to the fold */

/** @typedef {{ readonly first: readonly [Value, List<Step>], readonly tail: Pending }} Frame an operand still to visit, with the steps to it */
/** @typedef {Frame | null} Pending */

/**
 * The operands of `node` on top of `pending`, its first on top, each with
 * the steps to it: `path`, then `node` and the operand's place.
 *
 * @type {(pending: Pending, node: Value, path: List<Step>) => Pending}
 */
const pushed = (pending, node, path) => always(node).reduceRight(
    /** @type {(pending: Pending, operand: Value, at: number) => Pending} */
    ((pending, operand, at) => ({ first: [operand, { first: [node, at], tail: path }], tail: pending })), pending)

/**
 * The first private fold that a value makes and that is not the value
 * itself, with each step on the way to it.
 *
 * @type {(isPrivate: (fold: _TryFold<Value>) => boolean, value: Value) => { readonly fold: _TryFold<Value>, readonly steps: readonly Step[] } | null}
 */
const foldOf = (isPrivate, value) => {
    let pending = pushed(null, value, null)
    while (pending !== null) {
        const [node, path] = pending.first
        if (node instanceof Array && node[0] === 'tryFold' && isPrivate(node)) { return { fold: node, steps: toArray(reverse(path)) } }
        pending = pushed(pending.tail, node, path)
    }
    return null
}

/**
 * `value` with its first private fold that is not the value itself
 * named, after each operand on the way to it that is not established, or
 * null where there is no such fold or a step on the way can fail between
 * operands. The definitions come first, the fold's last, in the order the
 * value makes them, numbered from `first`.
 *
 * @type {(isPrivate: (fold: _TryFold<Value>) => boolean, value: Value, first: BindingId) => { readonly statements: readonly Statement[], readonly value: Value, readonly fold: _TryFold<Value>, readonly next: BindingId } | null}
 */
export const hoisted = (isPrivate, value, first) => {
    const found = foldOf(isPrivate, value)
    if (found === null || !found.steps.every(([node, at]) => steady(node, at))) { return null }
    /** @type {List<Statement>} */
    let statements = null
    let next = first
    /** Each step's operands before the fold's, as what the value reads in their place. @type {List<readonly Value[]>} */
    let replaced = null
    for (const [node, at] of found.steps) {
        const before = always(node).slice(0, at)
        const base = next
        const named = before.map((operand, k) => established(operand) ? operand : ref(base + k))
        statements = concat(statements)(before.flatMap((operand, k) => established(operand) ? [] : [/** @type {Statement} */ (['define', base + k, operand, 'required'])]))
        next += before.length
        replaced = { first: named, tail: replaced }
    }
    statements = concat(statements)([/** @type {Statement} */ (['define', next, found.fold, 'required'])])
    /** @type {Value} */
    let current = ref(next)
    // The steps from the fold out, each with what its value reads in place of its operands before the fold's.
    const names = toArray(replaced)
    for (let k = 0; k < names.length; k += 1) {
        const [node, at] = /** @type {Step} */ (found.steps[Number(names.length - 1 - k)])
        const named = /** @type {readonly Value[]} */ (names[Number(k)])
        const inner = current
        current = node instanceof Array && node[0] === 'if' ? ['if', inner, node[2], node[3]]
            : mapOperator(/** @type {(operand: Value, index: number) => Value} */ ((operand, index) => index < at ? /** @type {Value} */ (named[Number(index)]) : index === at ? inner : operand))(/** @type {Operator<Value>} */ (node))
    }
    return { statements: toArray(statements), value: current, fold: found.fold, next: next + 1 }
}
