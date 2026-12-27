import { assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { each, reached } from './module.f.js'

/** The tasks that each task leads to: 0 to 1 and 2, which join at 3, and 3 back to 0; 4 to 5. @type {readonly (readonly number[])[]} */
const graph = [[1, 2], [3, 3], [3], [0], [5], []]

/** @type {(k: number) => readonly [string, readonly number[]]} */
const task = k => [`t${k}`, graph[Number(k)]]

export const proof = {
    each: () => {
        assertStructurallySame(each(k => k * k, 0), [])
        assertStructurallySame(each(k => k * k, 4), [0, 1, 4, 9])
    },
    // a task that no root reaches has no answer
    reached: () => {
        assertStructurallySame(reached(task, [0], 6), ['t0', 't1', 't2', 't3', undefined, undefined])
        assertStructurallySame(reached(task, [4, 4], 6), [undefined, undefined, undefined, undefined, 't4', 't5'])
        assertStructurallySame(reached(task, [], 2), [undefined, undefined])
        assertStructurallySame(reached(task, [], 0), [])
    },
    // an answer may itself be `undefined` or `null`
    empty: () => assertStructurallySame(reached(k => [k === 0 ? null : undefined, [1]], [0], 2), [null, undefined]),
    // a chain as long as this takes one step for each task
    chain: () => assertEq(reached(k => [k, k === 0 ? [] : [k - 1]], [9_999], 10_000).length, 10_000),
}
