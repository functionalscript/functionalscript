/**
 * Evaluate deferred work with an explicit continuation stack. Recursive
 * constructors suspend through `call`; `bind` sequences their results without
 * putting syntax depth on the host stack.
 *
 * @module
 * @import { Task } from './types.ts'
 * @import { _Frame } from './private.ts'
 */

/** Complete a task with its result. @type {<T>(value: T) => Task<T>} */
export const done = value => ({ kind: 'done', value })

/** Suspend construction until the evaluator reaches this task. @type {<T>(run: () => Task<T>) => Task<T>} */
export const call = run => ({ kind: 'call', run })

/**
 * Continue with a completed task's result.
 * @template T, U
 * @param {Task<T>} first
 * @param {(value: T) => Task<U>} next
 * @returns {Task<U>}
 */
export const bind = (first, next) => ({ kind: 'bind', first, next: /** @type {(value: unknown) => Task<U>} */ (next) })

/**
 * Take the next `count` numbers of the run's supply: the result is the
 * first of them, and no other task of the run is given any of them. A pass
 * that makes bindings numbers them from it, so each is its own without the
 * pass counting through its results.
 *
 * @type {(count?: number) => Task<number>}
 */
export const fresh = (count = 1) => ({ kind: 'fresh', count })

/**
 * Evaluate suspended calls and continuations in order, the supply
 * {@link fresh} takes from starting at `start`: the result, and the first
 * number not taken.
 * @template T
 * @param {Task<T>} input
 * @param {number} start
 * @returns {readonly [T, number]}
 */
export const runFrom = (input, start) => {
    /** @type {Task<unknown>} */
    let task = input
    /** @type {_Frame | null} */
    let frames = null
    let next = start
    while (true) {
        if (task.kind === 'call') { task = task.run(); continue }
        if (task.kind === 'bind') { frames = { next: task.next, tail: frames }; task = task.first; continue }
        if (task.kind === 'fresh') {
            const first = next
            next = next + task.count
            task = done(first)
            continue
        }
        if (frames === null) { return [/** @type {T} */ (task.value), next] }
        const frame = /** @type {_Frame} */ (frames)
        frames = frame.tail
        task = frame.next(task.value)
    }
}

/**
 * Evaluate suspended calls and continuations in order.
 * @template T
 * @param {Task<T>} input
 * @returns {T}
 */
export const run = input => runFrom(input, 0)[0]
