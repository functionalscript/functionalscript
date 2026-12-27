/**
 * Proofs of the bigint rows' module: each row that `linkAny` redirects is
 * one of its functions, under its name in `fjs:l1-native`, and it imports
 * L0's BigInt and Words and the native rows that it falls back to. Any's
 * module that holds containers checks and runs them
 * ([containers' proofs](../containers/proof.f.js),
 * [the host proof](../../from_fast/link/bigints.proof.mjs)).
 */

import { assertEq } from '../../../asserts/module.f.js'
import { native } from '../../native/module.f.js'
import { throw_ } from '../../module.f.js'
import { rep } from '../string/rep.f.js'
import { functionsOf, imports, rows } from './module.f.js'

export const proof = /** @type {const} */ ({
    // Every row is defined, and is a row of L1's natives.
    rows: () => {
        const names = functionsOf(rep)(b => b, throw_).map(([k]) => k)
        assertEq(rows.filter(k => !names.includes(k)).join(), '')
        assertEq(rows.filter(k => native.functions.find(([j]) => j === k) === undefined).join(), '')
    },
    imports: () => assertEq(imports.map(([k]) => k).join(), 'Functions'),
})
