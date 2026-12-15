/**
 * A fixture is the host value it stands for, and `toEdag` writes it back.
 *
 * @import { Fixture } from './types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { staticFunction } from '../operations/module.f.js'
import { toEdag } from '../module.f.js'
import { fromEdag } from './module.f.js'

export const proof = /** @type {const} */ ({
    data: () => {
        for (const value of [null, true, 0, NaN, 'text', 1n]) { assert(Object.is(fromEdag(value), value)) }
        assertEq(fromEdag(['undefined']), undefined)
        assertStructurallySame(fromEdag(['[]', [1, ['[]', []], ['undefined']]]), [1, [], undefined])
        assertStructurallySame(fromEdag(['{}', [[':', 'b', 1], [':', 'a', ['{}', []]]]]), { b: 1, a: {} })
    },
    functions: () => {
        const closure = fromEdag(['=>', 2, [['[]', [1]]], ['frame', 0]])
        assert(typeof closure === 'function')
        assertStructurallySame(closure(), ['=>', 2, [[1]], ['frame', 0]])
        const optional = fromEdag(['=>', 2, [['[]', [1]]], ['rest'], 1])
        assert(typeof optional === 'function')
        assertStructurallySame(optional(), ['=>', 2, [[1]], ['rest'], 1])
        assertEq(fromEdag(['Object.is']), staticFunction('Object.is'))
        const helper = fromEdag(['entry'])
        assert(typeof helper === 'function')
        assertStructurallySame(helper(), ['entry'])
        assert(helper !== fromEdag(['entry']))
    },
    roundTrip: () => {
        /** @type {readonly Fixture[]} */
        const fixtures = [
            null, 1, 'x', ['undefined'], ['[]', [1, ['{}', [[':', 'a', ['undefined']]]]]],
            ['=>', 1, [['[]', []], 2], ['arg', 0]], ['=>', 1, [2], ['rest'], 3], ['entry'], ['hasEntry'], ['structEq'], ['slice'], ['Math.max'],
        ]
        for (const fixture of fixtures) { assertStructurallySame(toEdag(fromEdag(fixture)), fixture) }
    },
})
