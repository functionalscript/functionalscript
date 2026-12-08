/**
 * `Array.prototype.map` over FunctionalScript's dense, immutable arrays.
 * The callback receives the element, its index and the original array; the
 * first throw ends the iteration. Arrow functions do not read `this`, so a
 * caller's optional `thisArg` has no effect.
 *
 * @module
 * @import { Stack } from '../../../../common/monoid/types.ts'
 */

/**
 * Map every element in order, checking the callback even for an empty array.
 * Merge equal-sized chunks as they arrive. The stack holds at most one
 * chunk of each power-of-two length, with the newest chunk on top.
 *
 * @type {(self: readonly unknown[], callback: unknown) => readonly unknown[]}
 */
export const map = (self, callback) => {
    if (typeof callback !== 'function') { throw 'Array.prototype.map: not a function' }
    /** @type {Stack<readonly unknown[]>} */
    let stack = null
    let i = 0
    while (i < self.length) {
        let chunk = [callback(self[Number(i)], i, self)]
        while (stack !== null && stack.value.length === chunk.length) {
            chunk = [...stack.value, ...chunk]
            stack = stack.rest
        }
        stack = { value: chunk, rest: stack }
        i += 1
    }
    if (stack === null) { return [] }
    let result = stack.value
    stack = stack.rest
    while (stack !== null) {
        result = [...stack.value, ...result]
        stack = stack.rest
    }
    return result
}
