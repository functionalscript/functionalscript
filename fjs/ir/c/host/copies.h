/*
 * Work of a program in copies of its process, for the effect runner
 * (effects.c): `parallel(f, n)` and `reach(f, roots, n)` of
 * fjs/effects/node, whose `f` is pure, so that which copy computes a task,
 * and when, changes nothing.
 *
 * - A copy is a `fork`. It sees the heap as it was then, by copy on write,
 *   takes tasks from a queue that all of them share, this process too, and
 *   writes what it answered to a buffer that this process reads: the blocks
 *   that its answers reach and that it made, each after the ones that it
 *   names. This process places them in its own heap by `heap.copy_place`.
 * - A copy that fails, or that something ends, answers nothing: its tasks
 *   are computed again here, where one that fails, fails the run. One that
 *   finds this process gone ends.
 * - A copy whose answers reach a reference map that it made fails so: a
 *   map finds a key by the key's address, which the key's block has not
 *   after it is placed here. A map that was there before the copy is
 *   named, not written, and one that a task made and dropped is not met.
 * - `FJS_JOBS` is how many processes work at once, this one among them: 1
 *   makes no copy. Unset, it is the count of processors, 8 at most, since
 *   each copy takes memory of its own for what it makes and for the counts
 *   that it changes. Where no copy can be made, this process does the work.
 *
 * It reads the heap's blocks as fjs/ir/runtime/heap's `paged` lays them
 * out, by the functions that its `copied` adds.
 */
#ifndef FJS_COPIES_H
#define FJS_COPIES_H
#include "effects.h"

/* What the runner gives: the item `k` of an array, a new owner, or `undefined`; and what the function `f` answers to `args`, which the call borrows. */
uint64_t fjshost_item(uint64_t a, uint32_t k);
uint64_t fjshost_call(uint64_t f, uint64_t args);

/*
 * The array of what the tasks below `n` answer, each in its place. Where
 * `roots` is no array, every task is done, and `f(k)` is the answer of `k`;
 * else those that the ones in `roots` lead to: `f(k)` is a pair, the answer
 * and the tasks that `k` leads to, and a task that none leads to is
 * `undefined`. It borrows both.
 */
uint64_t fjshost_tasks(uint64_t f, uint32_t n, uint64_t roots);

#endif
