/**
 * Proofs of missing, exact and extra arguments of L1's built-in methods:
 * the originals of [`arity.f.js`](./arity.f.js), the IR a missing or extra
 * argument lowers to, a spread of those arguments, and the refusal of a
 * guarded call that step A still keeps.
 *
 * @import { _Scope } from './types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { ok } from '../../types/result/module.f.js'
import { f64c, lit } from '../module.f.js'
import { print } from '../print/module.f.js'
import { methodCall } from './calls/module.f.js'
import { programRuntime } from './stand_in.f.js'
import { over, program } from './program.proof.f.js'
import { withoutType } from './scope/module.f.js'
import {
    atExact, atExtra, atExtraThrow, atMissing, atSpreadExact, atSpreadExtra, atSpreadExtraThrow, atSpreadMissing,
    charExact, charExtra, charMissing, concatExact, concatMissing,
    everyExact, everyExtra, everyMissing, filterExact, filterExtra, filterMissing, filterSpreadMissing, mapExact, mapExtra, mapMissing,
    ownAtExact, ownAtExtra, ownAtMissing, ownAtSpreadExtra, ownFilterMissing, ownMapExtra, ownMapMissing,
    sliceArrayMissingEnd, sliceExact, sliceExtra, sliceExtraThrow, sliceMissing, sliceMissingEnd, sliceSpreadMissingEnd,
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
        assertEq(atSpreadMissing(), 1)
        assertEq(atSpreadExact(), 1)
        assertEq(atSpreadExtra(), 1)
        assertEq(sliceSpreadMissingEnd(), 'bcd')
        assertEq(ownAtExtra(), 2)
        assertEq(ownAtMissing(), 0)
        assertEq(ownAtExact(), 1)
        assertEq(ownAtSpreadExtra(), 2)
        assertEq(ownFilterMissing(), 0)
        assertEq(ownMapExtra(), 2)
        assertEq(ownMapMissing(), 0)
    },
    throw: {
        originals: () => {
            atExtraThrow()
            sliceExtraThrow()
            filterMissing()
            everyMissing()
            mapMissing()
            atSpreadExtraThrow()
            filterSpreadMissing()
        },
    },
    lowered: () => {
        const arrayMissing = print(assertOk(over({}, 'export const f = () => [1, 2].at()', programRuntime)))
        assert(arrayMissing.includes('l1.at('))
        assert(arrayMissing.includes('any.undefined'))
        const extra = print(assertOk(over({}, 'export const f = (s, i) => s.at(0, i >> 3)', programRuntime)))
        assert(extra.includes('l1.at('))
        assert(extra.includes('l1.shiftRight('))
        const sliced = print(assertOk(over({}, "export const f = () => 'abcd'.slice(1)", programRuntime)))
        assert(sliced.includes('l1.sliceFrom('))
        assert(extra.includes('l1.requireObjectCoercible'))
        const spread = print(assertOk(over({}, 'export const f = s => s.at(...s)', programRuntime)))
        assert(spread.includes('l1.at('))
        assert(spread.includes('Containers.item(') || spread.includes('item('))
        const own = print(assertOk(over({}, 'export const f = () => ({ at: (a, b) => b }).at(1, 2)', programRuntime)))
        assert(own.includes('l1.call('))
        assert(own.includes('l1.get('))
        const mixed = print(assertOk(over({}, 'export const f = o => o.at(1, 2)', programRuntime)))
        assert(mixed.includes('l1.at('))
        assert(mixed.includes('l1.call('))
        const missing = print(assertOk(over({}, 'export const f = o => o.at()', programRuntime)))
        assert(missing.includes('l1.at('))
        assert(missing.includes('l1.call('))
        // A number has no `at`. The compiler accepts `(1.5).at()`; `tsc` does not, so the witness is this text.
        const numberMissing = program('export const f = () => (1.5).at()')
        assert(numberMissing.includes('l1.call(l1.get('))
        assert(!numberMissing.includes('l1.at('))
        const numberExtra = program('export const f = () => (1.5).at(0, 9)')
        assert(numberExtra.includes('l1.call(l1.get('))
        assert(!numberExtra.includes('l1.at('))
        // A boxed receiver the checker refuses is the lowering's error. A program imports Any, so this scope does not.
        /** @type {_Scope} */
        const bare = {
            ir: { name: 'f', locals: [], functions: [], imports: [] },
            bindings: [],
            outer: () => null,
            imported: () => null,
            depth: 0,
            loops: [],
            inlining: [],
            building: [],
            module: () => ['error', 'no module'],
            closureOf: () => null,
        }
        assertEq(assertError(withoutType(methodCall(() => ok(lit(f64c, 1.5)), bare, 1.5, 'at', []))), 'f: no interface Any')
        assertEq(assertError(over({}, 'export const f = () => [1, 2].map?.(x => x)', programRuntime)), 'f: the guarded call of map is not in this slice')
    },
}
