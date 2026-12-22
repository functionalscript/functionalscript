/**
 * The modules that the C emitter's proofs read: those of
 * [`../testlib.f.js`](../testlib.f.js) that slice c1 takes, the scalar
 * functions of `loops` and `records` among them, and `extras`, the forms
 * that they leave out. [`proof.f.js`](./proof.f.js) holds the C text of
 * each, and [`proof.mjs`](./proof.mjs) runs it.
 *
 * Data only, so no proof of its own: what each module is, is checked
 * wherever it is read.
 *
 * @import { Module } from '../types.ts'
 */

import {
    add, as, bool, call, code_unit_of, extractsCodeUnits, f64, fn, i, if_, int, let_, lit, loop, lt,
    make, n, next, rem, return_, sub, trap, u, unit,
} from '../module.f.js'
import { at, fromEntries } from '../../types/ordered_map/module.f.js'
import { bits, corners, loops, narrowing, records, samples } from '../testlib.f.js'

/** The functions of a module by their names, which import nothing. @type {(m: Module, names: readonly string[]) => Module} */
const pick = (m, names) => {
    const picked = fromEntries(names.map(x => /** @type {const} */ ([x, true])))
    return {
        imports: [],
        functions: m.functions.filter(([name]) => at(name)(picked) !== null),
        exports: m.exports.filter(name => at(name)(picked) !== null),
    }
}

/**
 * The forms that the test modules leave out: a call whose result is `unit`,
 * a `return` of `unit`, `rem`, a `let` of a literal, a function
 * of the module that it exports not, a loop parameter whose next value is
 * itself, a negative literal in an unsigned word, the floats that a decimal
 * spells not, the ends of signed words, and a trap whose text C escapes,
 * and a closed brand.
 *
 * @type {Module}
 */
export const extras = {
    imports: [],
    functions: [
        ['nothing', fn([['x', f64]], unit, () => make([]))],
        ['quit', fn([['x', bool]], unit, x => if_(x, return_(make([])), make([])))],
        ['rest', fn([['x', u(8)]], int(0n, 4n), x => let_('d', n(5n), d => rem(x, d)))],
        ['after', fn([['x', f64]], f64, x => let_('u', call('self', 'nothing', [x]), () => x))],
        ['count', fn([['x', f64], ['k', u(8)]], f64, (x, k) => loop('L', [['y', f64, x], ['j', u(8), k]], (y, j) =>
            if_(lt(n(0n), j), next('L', [['y', y], ['j', sub(j, n(1n))]]), y)))],
        ['less', fn([['x', u(8)]], int(-1n, 254n), x => add(x, n(-1n)))],
        ['floats', fn([['x', bool], ['y', bool]], f64, (x, y) => if_(x, lit(f64, NaN), if_(y, lit(f64, -Infinity), lit(f64, -0))))],
        ['big', fn([['x', bool]], f64, x => if_(x, lit(f64, 1e21), lit(f64, -2.5)))],
        ['ends', fn([['x', bool]], i(32), x => if_(x, lit(i(32), -(1n << 31n)), lit(i(32), -7n)))],
        ['ends64', fn([['x', bool]], i(64), x => if_(x, lit(i(64), -(1n << 63n)), lit(i(64), -(1n << 40n))))],
        ['refused', fn([['x', bool]], f64, x => if_(x, trap('a "quoted" \\ café'), lit(f64, 1)))],
        ['unit', extractsCodeUnits(fn([['x', u(16)]], u(64), x => as(u(64), code_unit_of(x))))],
    ],
    exports: ['quit', 'rest', 'after', 'count', 'less', 'floats', 'big', 'ends', 'ends64', 'refused', 'unit'],
}

/** Each module that slice c1 takes, by its name. */
export const modules = /** @type {const} */ ({
    samples,
    corners,
    bits,
    narrowing,
    loops: pick(loops, ['factorial', 'triangle', 'index', 'indexOfSum', 'three', 'toU31', 'toI32', 'toU32', 'toSmall', 'toU64', 'toI64', 'toWide', 'toNegative']),
    records: pick(records, ['midpoint', 'fib', 'choose', 'middle', 'widened', 'nested', 'steps']),
    extras,
})
