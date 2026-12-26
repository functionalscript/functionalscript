/**
 * Proofs of the order of a module's constants, through the checker.
 *
 * @import { Module, Term } from '../../types.ts'
 */

import { assertEq, assertError, assertOk } from '../../../asserts/module.f.js'
import { add, call, call_ref, code, codeOf, constant, f64, f64c, fn, lit, signature } from '../../module.f.js'
import { l0 } from '../../l0/module.f.js'
import { check, lateConstants } from '../module.f.js'
import { inOrder } from './module.f.js'
import { guarded, sealing, tagging } from '../../testlib.f.js'

const one_ = lit(f64c, 1)

/** A constant of the module's own. @type {(name: string) => Term} */
const self = name => constant('self', name)

/** Why the checker refuses a module. @type {(m: Module) => string} */
const why = m => assertError(check(m))

/** The constants of a module that are read too early. @type {(m: Module) => string} */
const late = m => assertOk(lateConstants(m)).join()

/** A module over L0 of constants and functions, which exports none. @type {(cs: NonNullable<Module['constants']>, fs?: Module['functions']) => Module} */
const withConstants = (cs, fs = []) => ({ imports: l0, constants: cs, functions: fs, exports: [] })

export const proof = {
    // Names are some of the others in their order, each once.
    inOrder: () => {
        const variants = /** @type {const} */ (['a', 'b', 'c'])
        assertEq([[], ['a', 'c'], variants].every(only => inOrder(only, variants)), true)
        assertEq([['c', 'a'], ['a', 'a'], ['d']].some(only => inOrder(only, variants)), false)
    },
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
    // Each constant read too early is found once, by its first reader; `lateConstants` answers for a whole module in one walk.
    first: () => {
        // `i` reads `k` through `g`, which is then not walked again for `j`: only `l`, which `h` reads, is new there.
        assertEq(late(withConstants(
            [
                ['i', { type: f64, value: call('self', 'g', []) }],
                ['j', { type: f64, value: add(call('self', 'g', []), call('self', 'h', [])) }],
                ['k', { type: f64, value: one_ }],
                ['l', { type: f64, value: one_ }],
            ],
            [['g', fn([], f64, add(self('k'), self('k')))], ['h', fn([], f64, add(call('self', 'g', []), self('l')))]],
        )), 'k,l')
        // `k` is first read after `init` evaluates it, so no later read of it is early.
        assertEq(late(withConstants([
            ['k', { type: f64, value: one_ }],
            ['j', { type: f64, value: self('k') }],
            ['l', { type: f64, value: add(self('k'), self('j')) }],
        ])), '')
        // Two terms call an unresolved code value: the first runs the function whose code is taken.
        assertEq(late(withConstants(
            [
                ['c', { type: code([], f64), value: codeOf('g') }],
                ['i', { type: f64, value: call_ref(self('c'), []) }],
                ['j', { type: f64, value: call_ref(self('c'), []) }],
                ['k', { type: f64, value: one_ }],
            ],
            [['g', fn([], f64, self('k'))]],
        )), 'k')
    },
}
