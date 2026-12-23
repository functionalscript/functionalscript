/**
 * The modules that the C emitter's proofs read: those of
 * [`../testlib.f.js`](../testlib.f.js) that the emitter takes, the scalar
 * functions of `loops` and `records` among them, and `extras` and `kinds`,
 * the forms that they leave out, then `hosted`, whose host gives its
 * functions, so its proof is its text alone. [`proof.f.js`](./proof.f.js) holds the C text of
 * each, and [`proof.mjs`](./proof.mjs) runs it.
 *
 * Data only, so no proof of its own: what each module is, is checked
 * wherever it is read.
 *
 * @import { Module } from '../types.ts'
 */

import {
    add, as, bool, call, code_unit_of, extractsCodeUnits, f64, fn, get, i, if_, int, let_, lit, loop, lt,
    make, match, n, next, own, rem, return_, seal, sealed, signature, sub, trap, u, unit, unseal,
} from '../module.f.js'
import { at, fromEntries } from '../../types/ordered_map/module.f.js'
import { bits, corners, counting, loops, narrowing, records, samples, sealing, tagging } from '../testlib.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { assertOk } from '../../asserts/module.f.js'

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

/** A value of `kinds`, which its module defines. */
const k = sealed('K', 'k')

/**
 * The forms of a `match` of a sealed type that the test modules leave out:
 * an arm between the first and the `else`, an arm that tests two variants,
 * an arm's name read, an operand that is no `get`, one arm alone, and arms
 * that all trap; over a type of an `i32` carrier, whose `kind` is the rest
 * of its bits by 3.
 *
 * @type {Module}
 */
export const kinds = {
    imports: [],
    defines: { name: 'K', types: [['k', { variants: ['a', 'b', 'c', 'd'], kind: 'kindOf', carrier: 'i32' }]] },
    functions: [
        ['kindOf', fn([['v', k]], int(0n, 3n), v => rem(unseal(v), n(4n)))],
        ['made', fn([['x', u(32)]], k, x => seal(k, x))],
        ['pick', fn([['v', k]], u(32), v => match(let_('u', v, u => u), [
            [['a'], null, n(1n)],
            [['b', 'd'], 'w', unseal(get('w'))],
            [null, null, n(3n)],
        ]))],
        ['one', fn([['v', k]], u(32), v => match(v, [[null, 'w', unseal(get('w'))]]))],
        ['fails', fn([['v', k]], f64, v => match(let_('u', v, u => u), [[['a'], null, trap('an a')], [null, null, trap('no a')]]))],
    ],
    exports: ['made', 'pick', 'one', 'fails'],
}

/** A value of `Host`, which a host gives. */
const h = sealed('Host', 'h')

/**
 * A module that imports an interface of a sealed type, whose `kind` the
 * host answers: its functions are C functions that the host defines,
 * declared after the prelude. `grow` gives back its owned argument, so it
 * answers nothing and the call's value is that argument's. Its proof is its
 * text, since no host gives them yet.
 *
 * @type {Module}
 */
export const hosted = {
    imports: [['Host', {
        abi: 'test:host',
        types: [['h', { variants: ['x', 'y'], kind: 'kind', carrier: 'i64' }]],
        functions: [
            ['kind', signature([['v', h]], int(0n, 1n))],
            ['make', signature([], h)],
            ['read', signature([['v', h], ['k', u(8)]], f64)],
            ['close', signature([own('v', h)], unit)],
            ['grow', signature([['k', u(8)], own('v', h)], h, 'v')],
        ],
    }]],
    functions: [
        ['first', fn([['k', u(8)]], f64, k => let_('v', call('Host', 'make', []), v =>
            let_('a', match(v, [[['x'], 'w', call('Host', 'read', [get('w'), k])], [null, null, lit(f64, 0)]]), a =>
                let_('g', call('Host', 'grow', [k, v]), g =>
                    let_('d', call('Host', 'close', [g]), () => a)))))],
    ],
    exports: ['first'],
}

/** Each module that the C emitter takes and its proofs run, by its name. */
export const modules = /** @type {const} */ ({
    samples,
    corners,
    bits,
    narrowing,
    loops: pick(loops, ['factorial', 'triangle', 'index', 'indexOfSum', 'three', 'toU31', 'toI32', 'toU32', 'toSmall', 'toU64', 'toI64', 'toWide', 'toNegative']),
    records: pick(records, ['midpoint', 'fib', 'choose', 'middle', 'widened', 'nested', 'steps']),
    extras,
    sealing,
    tagging,
    // The lifetime pass adds the copies and drops of its counted cells, as a program's pipeline does.
    counting: assertOk(lifetime(counting)),
    kinds,
})
