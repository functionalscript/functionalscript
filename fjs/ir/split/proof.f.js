/**
 * @import { Result } from '../../types/result/types.ts'
 * @import { Split } from './types.ts'
 */

import { assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { generate } from '../../types/array/generate/module.f.js'
import { error, ok } from '../../types/result/module.f.js'
import { done, settleSplit, splitMap, splitOk, splitThen } from './module.f.js'

/** The numbers below `n`. @type {(n: number) => readonly number[]} */
const below = n => generate(n, k => k)

/** Each item with its place added. @type {(n: number) => Split<readonly number[]>} */
const placed = n => splitMap((x, k) => x + k, below(n), done)

/** @type {(n: number) => () => void} */
const inOrder = n => () => assertStructurallySame(settleSplit(placed(n)), below(n).map(x => 2 * x))

export const proof = {
    done: () => assertEq(settleSplit(done(3)), 3),
    // none, one part, a part that is full, and one item past it
    none: inOrder(0),
    one: inOrder(1),
    full: inOrder(32),
    past: inOrder(33),
    // the parts answered in another order make the same whole
    anyOrder: () => {
        const split = placed(100)
        if (split[0] === 'done') { throw 'parts' }
        const { count, part, next } = split[1]
        assertEq(count, 4)
        const answers = below(count).toReversed().map(part).toReversed()
        assertStructurallySame(settleSplit(next(answers)), below(100).map(x => 2 * x))
    },
    then: () => assertEq(settleSplit(splitThen(xs => splitMap(x => x + 1, xs, ys => done(ys.length + ys[0])), placed(40))), 41),
    ok: () => {
        /** @type {(r: Result<number, string>) => Result<number, string>} */
        const next = r => settleSplit(splitOk(x => done(ok(x + 1)), done(r)))
        assertStructurallySame(next(ok(1)), ['ok', 2])
        assertStructurallySame(next(error('no')), ['error', 'no'])
    },
}
