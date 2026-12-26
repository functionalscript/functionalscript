import { assert, assertEq, assertOk } from '../../../../asserts/module.f.js'
import { lower } from '../../module.f.js'
import { l1Runtime, l1Whole } from '../module.f.js'
import { l1 } from './module.f.js'

export const proof = {
    // The data lowers as L1's text does: every signature has its function.
    lowers: () => {
        assert(l1.errors.length > 0)
        const m = assertOk(lower(l1Whole, l1Runtime(l1.errors))(l1.fast, l1.imports))
        assertEq(m.exports.length, Object.keys(l1Whole).length)
    },
}
