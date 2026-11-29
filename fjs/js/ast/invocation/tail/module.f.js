/**
 * Expose one returned value's terminal evaluation regions. This records no
 * function or loop transfer: each consumer supplies its own completion owner.
 * Prefix operands remain required, and ordinary function values stay opaque.
 *
 * @module
 * @import { Statement, Value } from '../../types.ts'
 * @import { _TailRegion } from './types.ts'
 */

/**
 * How many bindings {@link _tailRegion} makes for a value: one for each
 * operand of a comma before its last, and none for anything else.
 *
 * @type {(value: Value) => number}
 */
export const _tailPrefix = value => value instanceof Array && value[0] === ',' && value[1].length !== 0 ? value[1].length - 1 : 0

/**
 * The region, the bindings it makes numbered from `first`: a pass takes
 * {@link _tailPrefix} numbers of its supply for them, so each is its own.
 *
 * @type {(value: Value, first?: number) => _TailRegion}
 */
export const _tailRegion = (value, first = 0) => {
    if (!(value instanceof Array)) { return { kind: 'value', value } }
    if (value[0] === 'block') { return { kind: 'block', block: value[1] } }
    if (value[0] === 'if') { return { kind: 'if', test: value[1], then: value[2], otherwise: value[3] } }
    if (value[0] === '?:') {
        return { kind: 'if', test: value[1], then: { statements: [], exit: ['yield', [value[2]]] }, otherwise: { statements: [], exit: ['yield', [value[3]]] } }
    }
    if (value[0] === ',' && value[1].length !== 0) {
        return { kind: 'block', block: {
            statements: value[1].slice(0, -1).map(/** @returns {Statement} */ (initializer, i) => ['define', { index: first + i }, initializer, 'required']),
            exit: ['yield', [value[1].at(-1)]],
        } }
    }
    return { kind: 'value', value }
}
