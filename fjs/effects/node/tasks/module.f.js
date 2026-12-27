/**
 * What `parallel` and `reach` of [`fjs/effects/node`](../module.f.js)
 * answer, computed one task after another: what a host does that has no
 * second thread or process to share the program's values with, and what any
 * other host has to agree with.
 *
 * @module
 *
 * @import { List } from '../../../types/list/types.ts'
 * @import { IndexMap } from '../../../types/index_map/types.ts'
 * @import { _Task } from '../types.ts'
 */

import { generate } from '../../../types/array/generate/module.f.js'
import { at, empty, set } from '../../../types/index_map/module.f.js'

/** The answers of `f` to each number below `n`. @type {<T>(f: (k: number) => T, n: number) => readonly T[]} */
export const each = (f, n) => generate(n, f)

/** `tasks` before those of `rest`. @type {(tasks: readonly number[], rest: List<number>) => List<number>} */
const before = (tasks, rest) => tasks.reduceRight((/** @type {List<number>} */ tail, first) => ({ first, tail }), rest)

/**
 * The answers of the tasks below `n` that `roots` reach, each in its place,
 * and `undefined` in the place of any other. A root, or a task that another
 * leads to, that is not a whole number below `n` is refused by a throw: the
 * map of the answers would take it for another task.
 *
 * @type {<T>(f: (k: number) => _Task<T>, roots: readonly number[], n: number) => readonly (T | undefined)[]}
 */
export const reached = (f, roots, n) => {
    /** @typedef {ReturnType<typeof f>} Task */
    /** @type {IndexMap<Task>} */
    let done = empty
    let left = before(roots, null)
    while (left !== null) {
        const { first, tail } = /** @type {{ readonly first: number, readonly tail: List<number> }} */ (left)
        if (!Number.isInteger(first) || first < 0 || first >= n) { throw 'not a task' }
        if (at(first, done) !== null) {
            left = tail
            continue
        }
        const task = f(first)
        const [, next] = task
        done = set(first, task, done)
        left = before(next, tail)
    }
    const answers = done
    return generate(n, k => at(k, answers)?.[0])
}
