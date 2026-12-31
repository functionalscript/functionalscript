/**
 * The proofs of the inline hints are the checker's own, which reach this
 * module through `check` ([proof.f.js](../proof.f.js)); a chain of hinted
 * functions that is long and one that joins are proved here.
 */

import { assertEq } from '../../../asserts/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'
import { call, fn, hint, n, u } from '../../module.f.js'
import { proof as checker } from '../proof.f.js'
import { misinlined } from './module.f.js'

/** A function hinted `always` that calls each of `others`. @type {(name: string, others: readonly string[]) => readonly [string, ReturnType<typeof fn>]} */
const always = (name, others) => [name, hint({ inline: 'always' }, fn([], u(8), () => others.reduce((x, g) => call('self', g, []), n(0n))))]

export const proof = {
    inline: checker.inline,
    // a chain of hinted functions is walked once, and only a chain that comes back is refused
    chains: () => {
        const chain = generate(200, k => always(`f${k}`, k === 199 ? [] : [`f${k + 1}`]))
        assertEq(misinlined({ imports: [], functions: chain, exports: [] }), null)
        const back = [...chain.slice(0, 199), always('f199', ['f7'])]
        assertEq(misinlined({ imports: [], functions: back, exports: [] }), 'f7 is inline always and calls itself through functions inline always, so its copies would never end')
        // two calls of one function join, and neither comes back
        assertEq(misinlined({ imports: [], functions: [always('a', ['b', 'c']), always('b', ['c']), always('c', [])], exports: [] }), null)
    },
}
