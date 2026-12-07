/**
 * Proofs of the number rows' module: each row that `linkAny` redirects is
 * one of its functions, under its name in `fjs:l1-native`, and both stages
 * type the bodies. Behavioral cases run on the host's WebAssembly engine
 * ([proof.mjs](./proof.mjs)).
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { check, checkPlain } from '../../check/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { f64, fn, lit } from '../../module.f.js'
import { native } from '../../native/module.f.js'
import { functions, imports, rows } from './module.f.js'

/** A module that holds only the number rows, for typing. */
const alone = {
    imports: [],
    functions: functions(),
    exports: rows,
}

export const proof = {
    // Every row is defined, and is a row of L1's natives.
    rows: () => {
        const names = functions().map(([k]) => k)
        assertEq(rows.filter(k => !names.includes(k)).join(), '')
        assertEq(rows.filter(k => native.functions.find(([j]) => j === k) === undefined).join(), '')
        assertEq(imports.length, 0)
    },
    // Both stages type every function; none may fail.
    typed: () => {
        const plain = assertOk(checkPlain(alone))
        const owned = assertOk(check(assertOk(lifetime(alone))))
        assertEq(owned.functions.map(([k]) => k).join(), plain.functions.map(([k]) => k).join())
        assertEq(plain.functions.flatMap(([k, { fails }]) => fails ? [k] : []).join(), '')
        // numberRemainder's signature matches the native row's.
        const row = alone.functions.find(([k]) => k === 'numberRemainder')
        assertEq(row !== undefined && row[1].params.length, 2)
        assertEq(row !== undefined && row[1].result[0], 'f64')
        // A literal body still type-checks beside the helpers.
        assertOk(checkPlain({
            imports: [],
            functions: [...functions(), ['id', fn([['x', f64]], f64, () => lit(f64, 1))]],
            exports: ['id'],
        }))
    },
}
