/**
 * Ordered reductions over dense, immutable arrays.
 *
 * @module
 */

/** @type {(reverse: boolean) => (self: readonly unknown[], callback: unknown, ...initial: readonly unknown[]) => unknown} */
const reduction = reverse => (self, callback, ...initial) => {
    if (typeof callback !== 'function') { throw 'TypeError: unexpected type' }
    const seeded = initial.length !== 0
    if (!seeded && self.length === 0) { throw 'TypeError: Reduce of empty array with no initial value' }
    const step = reverse ? -1 : 1
    const end = reverse ? -1 : self.length
    const first = reverse ? self.length - 1 : 0
    let index = seeded ? first : first + step
    let value = seeded ? initial[0] : self[Number(first)]
    while (index !== end) {
        value = callback(value, self[Number(index)], index, self)
        index += step
    }
    return value
}

/** Reduce from the first element to the last. */
export const reduce = reduction(false)

/** Reduce from the last element to the first. */
export const reduceRight = reduction(true)
