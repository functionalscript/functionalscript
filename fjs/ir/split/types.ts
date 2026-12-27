/**
 * The types of [work in parts](./module.f.js).
 *
 * @module
 */

/** The parts of a computation: how many, what part `k` answers, and what follows from all the answers in their order. */
export type Parts<T> = {
    readonly count: number
    // What a part answers is between `part` and `next`, which one maker writes together.
    readonly part: (k: number) => any
    readonly next: (answers: readonly any[]) => Split<T>
}

/** A computation that is done, with its answer, or one whose next work is in parts that depend on nothing of each other. */
export type Split<T> = readonly ['done', T] | readonly ['parts', Parts<T>]
