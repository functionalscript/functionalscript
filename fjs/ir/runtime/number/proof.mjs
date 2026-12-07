/**
 * Host proof of `%` through the IR's `numberRemainder` row on the host's
 * WebAssembly engine. The module has no heap imports: compile it alone,
 * export `numberRemainder` as `(f64, f64) -> f64`, and check written
 * expected values (JavaScript's `%` on the same inputs). The effect is the
 * run on the host's WebAssembly engine.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { check } from '../../check/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { emit } from '../../wasm/module.f.js'
import { functions, rows } from './module.f.js'

/** A module that holds only the number rows. */
const alone = {
    imports: [],
    functions: functions(),
    exports: rows,
}

/** A module's WebAssembly module, after the lifetime pass, compiled once. @type {(m: import('../../types.ts').Module) => WebAssembly.Module} */
const compile = m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(m))))))))

const compiled = compile(alone)

/**
 * Written cases: each expected value is JavaScript's `%` of the same
 * inputs, fixed in the proof (including signed zeros and NaN).
 *
 * @type {readonly (readonly [number, number, number])[]}
 */
const cases = [
    [4, 3, 1],
    [10, 3, 1],
    [5.5, 2, 1.5],
    [-7, 2, -1],
    [7, -2, 1],
    [-7, -2, -1],
    [1, 0, NaN],
    [-1, 0, NaN],
    [1, -0, NaN],
    [0, 1, 0],
    [-0, 1, -0],
    [-0, -1, -0],
    [Infinity, 1, NaN],
    [-Infinity, 2, NaN],
    [1, Infinity, 1],
    [-3, -Infinity, -3],
    [NaN, 1, NaN],
    [1, NaN, NaN],
    [NaN, NaN, NaN],
    [1e-320, 1e-320, 0],
    [1e-320, 1.1e-320, 1e-320],
    [Number.MAX_VALUE, 1.5, 0.5],
    [Number.MAX_VALUE, Number.MAX_VALUE, 0],
    [Math.PI, Math.E, 0.423310825130748],
    [0.3, 0.1, 0.09999999999999998],
    [-0.3, 0.1, -0.09999999999999998],
    [0.3, -0.1, 0.09999999999999998],
    [2 ** 60, 3, 1],
    [2 ** 100, Math.PI, 1.951681027687492],
    [-(2 ** 100), Math.PI, -1.951681027687492],
    [1e-310, 1e-312, 1.53e-322],
    [1e308, 1e-308, 3.498445546245627e-309],
]

export const proof = {
    // The IR remainder matches the written JavaScript expectations.
    cases: () => {
        const { exports } = new WebAssembly.Instance(compiled, {})
        const rem = /** @type {(a: number, b: number) => number} */ (exports.numberRemainder)
        assert(typeof rem === 'function')
        for (const [a, b, want] of cases) {
            assertEq(Object.is(rem(a, b), want), true)
        }
    },
}
