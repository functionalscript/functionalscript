/**
 * Proofs of the order of a module's constants, through the checker.
 *
 * @module
 */

import { assertEq, assertError, assertOk } from '../../../asserts/module.f.js'
import { add, call, call_ref, code, codeOf, constant, f64, f64c, fn, lit, signature } from '../../module.f.js'
import { l0 } from '../../l0/module.f.js'
import { check, guardLate, lateConstants } from '../module.f.js'
import { guarded, sealing, tagging } from '../../testlib.f.js'

/** @import { Module, Term } from '../../types.ts' */

const one_ = lit(f64c, 1)

/** A constant of the module's own. @type {(name: string) => Term} */
const self = name => constant('self', name)

/** Why the checker refuses a module. @type {(m: Module) => string} */
const why = m => assertError(check(m))

/** A module over L0 of constants and functions, which exports none. @type {(cs: NonNullable<Module['constants']>, fs?: Module['functions']) => Module} */
const withConstants = (cs, fs = []) => ({ imports: l0, constants: cs, functions: fs, exports: [] })

export const proof = {
    order: () => {
        // A `match` of a type that a module defines calls its kind where it tests a tag, so a function that has one runs that kind.
        for (const m of [sealing, tagging]) { assertOk(check(m)) }
        // `init` evaluates the constants in their order, so each reads only those before it, itself or through the functions that it calls.
        assertEq(why(withConstants([['j', { type: f64, value: self('k') }], ['k', { type: f64, value: one_ }]])), 'j: k is read before init evaluates it')
        assertEq(why(withConstants([['k', { type: f64, value: self('k') }]])), 'k: k is read before init evaluates it')
        assertEq(why(withConstants([['j', { type: f64, value: call('self', 'g', []) }], ['k', { type: f64, value: one_ }]], [['g', fn([], f64, self('k'))]])),
            'j: k is read before init evaluates it')
        assertEq(why(withConstants(
            [['j', { type: f64, value: call('self', 'g', []) }], ['k', { type: f64, value: one_ }]],
            [['g', fn([], f64, call('self', 'h', []))], ['h', fn([], f64, self('k'))]])),
            'j: k is read before init evaluates it')
        assertOk(check(withConstants([['j', { type: f64, value: one_ }], ['k', { type: f64, value: call('self', 'g', []) }]], [['g', fn([], f64, self('j'))]])))
        // `code(f)` only takes a table index; it does not run `f`, so a constant of `code(f)` may precede one that `f` reads.
        assertOk(check(withConstants(
            [['c', { type: code([], f64), value: codeOf('g') }], ['k', { type: f64, value: one_ }]],
            [['g', fn([], f64, self('k'))]],
        )))
        // A `call_ref` of a known `code(g)` runs `g`, so it may not precede a constant that `g` reads.
        assertEq(why(withConstants(
            [['j', { type: f64, value: call_ref(codeOf('g'), []) }], ['k', { type: f64, value: one_ }]],
            [['g', fn([], f64, self('k'))]],
        )), 'j: k is read before init evaluates it')
        // An unresolved code value may run any function; the same order is refused.
        assertEq(why(withConstants(
            [['c', { type: code([], f64), value: codeOf('g') }], ['j', { type: f64, value: call_ref(self('c'), []) }], ['k', { type: f64, value: one_ }]],
            [['g', fn([], f64, self('k'))]],
        )), 'j: k is read before init evaluates it')
        assertOk(check(withConstants(
            [['c', { type: code([], f64), value: codeOf('g') }], ['k', { type: f64, value: one_ }], ['j', { type: f64, value: call_ref(self('c'), []) }]],
            [['g', fn([], f64, self('k'))]],
        )))
        // Only a function whose code the module takes may run there: `h`, which reads `k` and whose code no term
        // takes, does not order `j` after `k`.
        assertOk(check(withConstants(
            [['c', { type: code([], f64), value: codeOf('g') }], ['j', { type: f64, value: call_ref(self('c'), []) }], ['k', { type: f64, value: one_ }]],
            [['g', fn([], f64, one_)], ['h', fn([], f64, self('k'))]],
        )))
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
        assertEq(assertError(guardLate({ ...unguarded, exports: ['none'] })), 'no function none to export')
        assertEq(assertOk(guardLate({ imports: l0, functions: [], exports: [] })).constants?.length, 0)
        assertEq(lateConstants(withConstants([['j', { type: f64, value: one_ }]])).join(), 'ok,')
        assertEq(lateConstants(withConstants([['j', { type: f64, value: one_ }], ['j', { type: f64, value: one_ }]])).join(), 'error,two constants are named j')
        // A guard covers only its own constant: `j` reads `k` directly, and `k` is not guarded.
        assertEq(why(withConstants([['i', { type: f64, value: one_, guarded: true }], ['j', { type: f64, value: self('k') }], ['k', { type: f64, value: one_ }]])), 'j: k is read before init evaluates it')
        assertOk(check(guarded))
        // An import that answers a code may answer any function's, so then `h` orders `j` after `k` too.
        const provider = /** @type {const} */ (['Provider', { abi: 'test:provider', types: [], constants: [], functions: [['get', signature([], code([], f64))]] }])
        assertEq(why({ ...withConstants(
            [['j', { type: f64, value: call_ref(call('Provider', 'get', []), []) }], ['k', { type: f64, value: one_ }]],
            [['h', fn([], f64, self('k'))]],
        ), imports: [provider] }), 'j: k is read before init evaluates it')
        // So may an imported constant of a code type.
        const shared = /** @type {const} */ (['P', { abi: 'test:shared', types: [], constants: [['c', code([], f64)]], functions: [] }])
        assertEq(why({ ...withConstants(
            [['j', { type: f64, value: call_ref(constant('P', 'c'), []) }], ['k', { type: f64, value: one_ }]],
            [['h', fn([], f64, self('k'))]],
        ), imports: [shared] }), 'j: k is read before init evaluates it')
        // A direct call beside an unresolved `call_ref` still runs its callee: `h` reads `k`, so `j` may not precede it.
        assertEq(why(withConstants(
            [['c', { type: code([], f64), value: codeOf('g') }], ['j', { type: f64, value: add(call('self', 'h', []), call_ref(self('c'), [])) }], ['k', { type: f64, value: one_ }]],
            [['g', fn([], f64, one_)], ['h', fn([], f64, self('k'))]],
        )), 'j: k is read before init evaluates it')
        // An unresolved `call_ref` inside a called helper is the same: readings take every function whose code is taken.
        assertEq(why(withConstants(
            [
                ['c', { type: code([], f64), value: codeOf('g') }],
                ['j', { type: f64, value: call('self', 'apply', [self('c')]) }],
                ['k', { type: f64, value: one_ }],
            ],
            [
                ['g', fn([], f64, self('k'))],
                ['apply', fn([['c', code([], f64)]], f64, c => call_ref(c, []))],
            ],
        )), 'j: k is read before init evaluates it')
        assertOk(check(withConstants(
            [
                ['c', { type: code([], f64), value: codeOf('g') }],
                ['k', { type: f64, value: one_ }],
                ['j', { type: f64, value: call('self', 'apply', [self('c')]) }],
            ],
            [
                ['g', fn([], f64, self('k'))],
                ['apply', fn([['c', code([], f64)]], f64, c => call_ref(c, []))],
            ],
        )))
    },
}
