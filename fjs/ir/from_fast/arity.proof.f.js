/**
 * Proofs of missing, exact and extra arguments of L1's built-in methods:
 * the originals of [`arity.f.js`](./arity.f.js), the IR a missing or extra
 * argument lowers to, and the refusal of a spread.
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { print } from '../print/module.f.js'
import { programRuntime } from './stand_in.f.js'
import { over } from './program.proof.f.js'
import {
    atExact, atExtra, atExtraThrow, atMissing, charExact, charExtra, charMissing, concatExact, concatMissing,
    everyExact, everyExtra, everyMissing, filterExact, filterExtra, filterMissing, mapExact, mapExtra, mapMissing,
    sliceArrayMissingEnd, sliceExact, sliceExtra, sliceExtraThrow, sliceMissing, sliceMissingEnd,
} from './arity.f.js'

export const proof = {
    originals: () => {
        assertEq(atMissing(), 1)
        assertEq(atExact(), 1)
        assertEq(atExtra(), 1)
        assertEq(charMissing(), 0x61)
        assertEq(charExact(), 0x61)
        assertEq(charExtra(), 0x61)
        assertStructurallySame(filterExact(), [1])
        assertStructurallySame(filterExtra(), [1, 2])
        assertEq(everyExact(), true)
        assertEq(everyExtra(), true)
        assertEq(sliceMissingEnd(), 'bcd')
        assertEq(sliceMissing(), 'abcd')
        assertEq(sliceExact(), 'bc')
        assertEq(sliceExtra(), 'bc')
        assertStructurallySame(sliceArrayMissingEnd(), [2, 3])
        assertStructurallySame(mapExact(), [1, 2])
        assertStructurallySame(mapExtra(), [1, 2])
        assertStructurallySame(concatMissing(), [1, 2])
        assertStructurallySame(concatExact(), [1, 2, 3])
    },
    throw: {
        originals: () => {
            atExtraThrow()
            sliceExtraThrow()
            filterMissing()
            everyMissing()
            mapMissing()
        },
    },
    lowered: () => {
        const missing = print(assertOk(over({}, 'export const f = () => [1, 2].at()', programRuntime)))
        assert(missing.includes('l1.at('))
        assert(missing.includes('any.undefined'))
        const extra = print(assertOk(over({}, 'export const f = (s, i) => s.at(0, i >> 3)', programRuntime)))
        assert(extra.includes('l1.at('))
        assert(extra.includes('l1.shiftRight('))
        const sliced = print(assertOk(over({}, "export const f = () => 'abcd'.slice(1)", programRuntime)))
        assert(sliced.includes('l1.sliceMethod('))
        assert(extra.includes('l1.requireObjectCoercible'))
        assertEq(assertError(over({}, 'export const f = s => s.at(...s)', programRuntime)), 'f: a call of the method at with a spread is not in this slice')
        assertEq(assertError(over({}, 'export const f = () => [1, 2].map?.(x => x)', programRuntime)), 'f: the guarded call of map is not in this slice')
    },
}
