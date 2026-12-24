/**
 * Proofs of the checker's `lateConstants` and `guardLate`: the constants
 * that a module reads before `init` evaluates them, and the guard of each.
 *
 * @import { Module, Term } from '../types.ts'
 */

import { assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { call_ref, code, codeOf, constant, f64, f64c, fn, lit } from '../module.f.js'
import { l0 } from '../l0/module.f.js'
import { check, checkKnown, checkPlain, guardKnown, guardLate, lateConstants } from './module.f.js'

const one_ = lit(f64c, 1)

/** A constant of the module's own. @type {(name: string) => Term} */
const self = name => constant('self', name)

/** A module over L0 of constants and functions, which exports none. @type {(cs: NonNullable<Module['constants']>, fs?: Module['functions']) => Module} */
const withConstants = (cs, fs = []) => ({ imports: l0, constants: cs, functions: fs, exports: [] })

export const proof = /** @type {const} */ ({
    guarded: () => {
        // A guarded constant may be read before `init` evaluates it, since the read traps: the order that an
        // unresolved code value refuses passes once `k` is guarded, and `lateConstants` names `k` as the one to guard.
        const unguarded = withConstants(
            [['c', { type: code([], f64), value: codeOf('g') }], ['j', { type: f64, value: call_ref(self('c'), []) }], ['k', { type: f64, value: one_ }]],
            [['g', fn([], f64, self('k'))]],
        )
        assertEq(lateConstants(unguarded).join(), 'ok,k')
        assertOk(check({ ...unguarded, constants: [...(unguarded.constants ?? []).slice(0, 2), ['k', { type: f64, value: one_, guarded: true }]] }))
        // `guardLate` guards just those; a module that does not check otherwise keeps its error.
        const fixed = assertOk(guardLate(unguarded))
        assertEq((fixed.constants ?? []).map(([k, c]) => `${k}${c.guarded === true ? '!' : ''}`).join(), 'c,j,k!')
        assertOk(check(fixed))
        assertEq(lateConstants(fixed).join(), 'ok,')
        // What the check of `guardLate` typed stands for the next one, the guards beside it.
        assertStructurallySame(assertOk(checkKnown(assertOk(guardKnown(unguarded))))[0], assertOk(checkPlain(fixed)))
        assertEq(assertError(guardLate({ ...unguarded, exports: ['none'] })), 'no function none to export')
        assertEq(assertOk(guardLate({ imports: l0, functions: [], exports: [] })).constants?.length, 0)
        assertEq(lateConstants(withConstants([['j', { type: f64, value: one_ }]])).join(), 'ok,')
        assertEq(lateConstants(withConstants([['j', { type: f64, value: one_ }], ['j', { type: f64, value: one_ }]])).join(), 'error,two constants are named j')
    },
})
