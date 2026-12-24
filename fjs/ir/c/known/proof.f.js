import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { entries } from '../../../types/ordered_map/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { check } from '../../check/module.f.js'
import { add, constant, f64, let_, lit, sealed, u } from '../../module.f.js'
import { modules } from '../testlib.f.js'
import { knownOf } from './module.f.js'

/** @import { Module } from '../../types.ts' */

/** The constants of a module that are known, each as `name value`. @type {(m: Module) => string} */
const shown = m => toArray(entries(knownOf(assertOk(check(m))))).map(([k, v]) => `${k} ${v}`).join()

/** A string of `packed`. */
const txt = sealed('Txt', 't')

export const proof = {
    // By name: not `later`, which is guarded, nor `left`, `minus` and `sum`.
    hinted: () => assertEq(shown(modules.hinted), 'again 9222246136947933186,bits 4607182418800017408,boxed 4607182418800017408,half 0.5,word 9222246136947933186'),
    // A code value is no number, and a constant that a call or a loop gives is not known.
    pointers: () => assertEq(shown(modules.pointers), ''),
    // C spells no infinity and no NaN; nor is a string, a constant of the host or a `let` of a computed value known.
    others: () => assertEq(shown({
        imports: [...modules.packed.imports, ['Host', { abi: 'test:host', types: [], functions: [], constants: [['origin', u(64)]] }]],
        constants: [
            ['most', { type: f64, value: lit(f64, Infinity) }],
            ['none', { type: f64, value: lit(f64, NaN) }],
            ['text', { type: txt, value: lit(txt, 'ab') }],
            ['origin', { type: u(64), value: constant('Host', 'origin') }],
            ['six', { type: f64, value: let_('x', add(lit(f64, 3), lit(f64, 3)), x => x) }],
            ['three', { type: f64, value: lit(f64, 3) }],
        ],
        functions: [],
        exports: [],
    }), 'three 3'),
}
