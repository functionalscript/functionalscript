/**
 * Proofs of the number rows' module: each row that `linkAny` redirects is
 * one of its functions, under its name in `fjs:l1-native`. Remainder and
 * bit rows type alone; `numberToString` needs Heap / Memory / Native that
 * Any's module holds, so containers' proofs type it
 * ([containers' proofs](../containers/proof.f.js)). Behavioral cases run
 * on the host's WebAssembly engine ([proof.mjs](./proof.mjs)).
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { check, checkPlain } from '../../check/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { f64, fn, lit } from '../../module.f.js'
import { native } from '../../native/module.f.js'
import { functions, imports, rows } from './module.f.js'

/** Rows that need no Heap: typed on this module alone. */
const aloneRows = ['numberRemainder', 'numberShiftRight', 'numberAnd']

/** A module that holds the heap-free number rows, for typing. */
const alone = {
    imports: [],
    functions: functions().filter(([k]) => !['numberToString', 'num_dec_digits', 'num_dec_put', 'num_dec_string', 'num_int_string'].includes(k)),
    exports: aloneRows,
}

export const proof = {
    // Every row is defined, and is a row of L1's natives.
    rows: () => {
        const names = functions().map(([k]) => k)
        assertEq(rows.filter(k => !names.includes(k)).join(), '')
        assertEq(rows.filter(k => native.functions.find(([j]) => j === k) === undefined).join(), '')
        assertEq(imports.length, 0)
        assertEq(rows.join(), 'numberRemainder,numberShiftRight,numberAnd,numberToString')
    },
    // Remainder and bit rows type alone; none may fail.
    typed: () => {
        const plain = assertOk(checkPlain(alone))
        const owned = assertOk(check(assertOk(lifetime(alone))))
        assertEq(owned.functions.map(([k]) => k).join(), plain.functions.map(([k]) => k).join())
        assertEq(plain.functions.flatMap(([k, { fails }]) => fails ? [k] : []).join(), '')
        for (const name of aloneRows) {
            const row = alone.functions.find(([k]) => k === name)
            assertEq(row !== undefined && row[1].params.length, 2)
            assertEq(row !== undefined && row[1].result[0], 'f64')
        }
        assertOk(checkPlain({
            imports: [],
            functions: [...alone.functions, ['id', fn([['x', f64]], f64, () => lit(f64, 1))]],
            exports: ['id'],
        }))
    },
}
