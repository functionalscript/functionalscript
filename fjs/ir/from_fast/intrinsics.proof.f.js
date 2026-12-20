/**
 * Proofs of the helpers `charCodeAt` and `slice` in a program: the IR
 * that a call and a value lower to, and the refusal where L1 has no body.
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { print } from '../print/module.f.js'
import { programRuntime, standIn } from './stand_in.f.js'
import { over } from './program.proof.f.js'
import { arity, asValue, code, codes, cut, cutFrom, own, passed, slices } from './intrinsics.f.js'

/** The text of a program that spells the two helpers as the compiler recognizes them. @type {(body: string) => string} */
const spelled = body => `const charCodeAt = (s, at) => s.charCodeAt(at)\nconst slice = (s, start, end) => s.slice(start, end)\nexport const f = ${body}\n`

export const proof = {
    originals: () => {
        assertEq(code('ab', 0), 0x61)
        assertEq(cut('abcd', 1, 3), 'bc')
        assertStructurallySame(cutFrom([1, 2, 3], 1), [2, 3])
        assertStructurallySame(codes(), [0x61, 0x62, NaN, NaN, 0x61, 0x61, NaN])
        const rows = slices()
        assertEq(rows[0], 'bc')
        assertEq(rows[1], 'bcd')
        assertStructurallySame(rows[4], [2, 3])
        assertEq(own()[0], 7)
        assertEq(own()[1], 'own')
        assertEq(own()[2], 'own')
        const values = asValue('ab')
        assertEq(values[0], true)
        assertEq(values[1], true)
        assertEq(values[2], 2)
        assertEq(values[3], 3)
        assertEq(values[4], 0x61)
        assertEq(passed('ab')[0], 0x61)
        assertEq(passed('ab')[1], 'b')
        assertStructurallySame(arity(), [2, 2, 2, 2, 1])
    },
    lowered: () => {
        const called = print(assertOk(over({}, spelled('(s, i) => charCodeAt(s, i)'), programRuntime)))
        assert(called.includes('fn #helper.charCodeAt('))
        assert(called.includes('l1.charCodeAt('))
        const sliced = print(assertOk(over({}, spelled('(s, a, b) => slice(s, a, b)'), programRuntime)))
        assert(sliced.includes('fn #helper.slice('))
        assert(sliced.includes('l1.sliceMethod('))
        const value = print(assertOk(over({}, spelled('() => [charCodeAt, slice]'), programRuntime)))
        assert(value.includes('self.#helper.charCodeAt.value'))
        assert(value.includes('self.#helper.slice.value'))
        const without = { ...programRuntime, l1: { ...standIn, functions: standIn.functions.filter(([k]) => k !== 'charCodeAt' && k !== 'sliceMethod') } }
        assertEq(assertError(over({}, spelled('(s, i) => charCodeAt(s, i)'), without)), 'f: #c1: charCodeAt is not in this slice')
        assertEq(assertError(over({}, spelled('(s, a) => slice(s, a)'), without)), 'f: #c1: slice is not in this slice')
    },
}
