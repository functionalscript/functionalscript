/**
 * Proofs of [the rounds by numbers](./module.f.js): the order of what they
 * reach, the constants that they keep, and where they give up. That the
 * lowering makes one module with them and without is a proof of
 * [the lowering as tasks](../parts.proof.f.js).
 *
 * @import { _Numbered } from './types.ts'
 */

import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../../../asserts/module.f.js'
import { reachedBy } from './module.f.js'

/** @type {(uses: readonly number[], reads?: readonly number[]) => _Numbered} */
const fact = (uses, reads = []) => ({ uses, reads })

// One export, 0; two functions that are called once used, 1 and 2; three closures, 3 to 5; two constants, 6 and 7; a name, 8.
/** @type {readonly (_Numbered | null)[]} */
const facts = [fact([3, 1, 6], [6]), fact([4, 8]), null, fact([5], [7]), fact([]), fact([3])]

/** @type {readonly _Numbered[]} */
const constants = [fact([4]), fact([], [6])]

/** @type {(facts: readonly (_Numbered | null)[], constants: readonly _Numbered[], staying?: readonly number[]) => ReturnType<typeof reachedBy>} */
const reach = (facts, constants, staying = []) => reachedBy(facts, constants, staying, [1, 3, 6])

/** `xs` with `x` at `k`. @type {<T>(xs: readonly T[], k: number, x: T) => readonly T[]} */
const withAt = (xs, k, x) => xs.map((y, j) => j === k ? x : y)

export const proof = {
    // a function is called in the round after the one that reached its caller, and a closure is made in the round that reaches it
    order: () => {
        const r = assertNotNullish(reach(facts, constants))
        assertStructurallySame(r.called, [1])
        assertStructurallySame(r.made, [3, 4, 5])
        // the closures are in the order of the uses, not of their numbers
        assertStructurallySame(assertNotNullish(reach(withAt(facts, 0, fact([4, 3, 1, 6], [6])), constants)).made, [4, 3, 5])
    },
    // what is reached uses a name where one of its functions or a constant that they read does
    uses: () => {
        const r = assertNotNullish(reach(facts, constants))
        assert(r.uses(8))
        assert(r.uses(4))
        assert(!r.uses(2))
        assert(!r.uses(9))
    },
    // a constant is kept where a function reads it, or a kept constant after it does
    kept: () => {
        assertStructurallySame(assertNotNullish(reach(facts, constants)).kept([]), [0, 1])
        const unread = assertNotNullish(reach(withAt(facts, 3, fact([5])), constants))
        assertStructurallySame(unread.kept([]), [0])
        assertStructurallySame(unread.kept([7]), [0, 1])
        // a constant that only a constant before it reads is not kept
        assertStructurallySame(assertNotNullish(reach([fact([], [6])], [fact([], [7]), fact([])])).kept([]), [0])
    },
    // one that stays is kept with no reader, and the closure whose code it uses is made
    staying: () => {
        const alone = [fact([]), null, null, fact([]), null, null]
        const r = assertNotNullish(reach(alone, [fact([3]), fact([])], [6]))
        assertStructurallySame(r.kept([]), [0])
        assertStructurallySame(r.made, [3])
        assertStructurallySame(assertNotNullish(reach(alone, [fact([3]), fact([])])).made, [])
    },
    // a function that the rounds reach and no task answered ends them
    lost: () => {
        assertEq(reach(withAt(facts, 0, null), constants), null)
        assertEq(reach(withAt(facts, 1, null), constants), null)
        assertEq(reach(withAt(facts, 5, null), constants), null)
        // one that they do not reach is not asked for
        assert(reach(withAt(facts, 2, null), constants) !== null)
    },
    // nothing but exports
    alone: () => {
        const r = assertNotNullish(reachedBy([fact([]), fact([])], [], [], [2, 2, 2]))
        assertStructurallySame([r.called, r.made, r.kept([])], [[], [], []])
    },
}
