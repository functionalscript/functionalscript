/**
 * Work in parts that depend on nothing of each other, as data: a pass over a
 * module's functions says what it does for each and how the answers make a
 * whole, and its caller picks who computes them. {@link settleSplit} computes
 * them one after the other; a driver of effects hands them to `parallel` of
 * [`fjs/effects/node`](../../effects/node/module.f.js). The answer is the
 * same, since each part is a function of its number.
 *
 * @module
 *
 * @import { List } from '../../types/list/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Split } from './types.ts'
 */

import { toArray } from '../../types/list/alt/module.f.js'
import { error } from '../../types/result/module.f.js'

/** An answer with nothing left to compute. @type {<T>(value: T) => Split<T>} */
export const done = value => ['done', value]

/** The most items of one part: few enough that no part is long beside the others, and enough that the call of a part is nothing beside its work. */
const partSize = /** @type {const} */ (32)

/**
 * `f` of each item, with its place, in parts, then `next` of the answers in
 * the items' order.
 *
 * @type {<A, B, T>(f: (item: A, k: number) => B, items: readonly A[], next: (answers: readonly B[]) => Split<T>) => Split<T>}
 */
export const splitMap = (f, items, next) => ['parts', {
    count: Math.ceil(items.length / partSize),
    part: k => items.slice(k * partSize, (k + 1) * partSize).map((x, j) => f(x, k * partSize + j)),
    next: answers => next(answers.flatMap(x => x)),
}]

/** `split`, then `f` of its answer. @type {<A, B>(f: (a: A) => Split<B>, split: Split<A>) => Split<B>} */
export const splitThen = (f, split) => split[0] === 'done' ? f(split[1])
    : ['parts', { ...split[1], next: answers => splitThen(f, split[1].next(answers)) }]

/** `split`, then `f` of what it answers, where it is no error. @type {<A, B>(f: (a: A) => Split<Result<B, string>>, split: Split<Result<A, string>>) => Split<Result<B, string>>} */
export const splitOk = (f, split) => splitThen(r => r[0] === 'error' ? done(error(r[1])) : f(r[1]), split)

/** The answer, one part computed after another. @type {<T>(split: Split<T>) => T} */
export const settleSplit = split => {
    if (split[0] === 'done') { return split[1] }
    const { count, part, next } = split[1]
    /** @type {List<unknown>} */
    let answers = null
    for (let k = count; k > 0; k -= 1) { answers = { first: part(k - 1), tail: answers } }
    return settleSplit(next(toArray(answers)))
}
