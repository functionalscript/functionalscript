/**
 * Proofs of the checker's rules for `code_bits` and `code_at`, beside
 * [proof.f.js](./proof.f.js), which holds the rest of the checker's.
 *
 * @import { Module } from '../types.ts'
 */

import { assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { add, bool, call, call_ref, code, code_at, code_bits, codeOf, f64, f64c, fn, let_, signature, u } from '../module.f.js'
import { show } from '../print/module.f.js'
import { check } from './module.f.js'

/** The reason that the checker gives for refusing `m`. @type {(m: Module) => string} */
const why = m => assertError(check(m))

export const proof = /** @type {const} */ ({
    codeIndex: () => {
        const bin = code([['borrow', f64], ['borrow', f64]], f64)
        /** A module of `functions` beside `sum`, which defines a type where `defining` says so. @type {(defining: boolean, functions: Module['functions']) => Module} */
        const of = (defining, functions) => ({
            imports: [],
            ...(defining ? { defines: { name: 'T', types: [['small', { variants: ['a'], carrier: 'i32' }]] } } : {}),
            functions: [['sum', fn([['a', f64], ['b', f64]], f64, (a, b) => add(a, b))], ...functions],
            exports: [],
        })
        const kept = assertOk(check(of(true, [
            ['index', fn([], u(31), code_bits(codeOf('sum')))],
            ['back', fn([['k', u(31)], ['x', f64]], f64, (k, x) => call_ref(code_at(bin, k), [x, x]))],
        ])))
        assertEq(kept.functions.map(([k, f]) => `${k}: ${show(f.body[0])}`).join(', '), 'sum: f64, index: u(31), back: f64')
        // code_at makes only a type whose code the module keeps as its index: call_indirect tells no f64c from an f64
        const canonical = code([['borrow', f64c], ['borrow', f64c]], f64)
        assertEq(why(of(true, [['index', fn([], u(31), code_bits(codeOf('sum')))], ['back', fn([['k', u(31)]], canonical, k => code_at(canonical, k))]])),
            'code_at of code([f64c, f64c], f64): the module keeps no code value of that type as its index with code_bits, and code_at makes only such a type')
        assertEq(why(of(true, [['back', fn([['k', u(31)]], bin, k => code_at(bin, k))]])),
            'code_at of code([f64, f64], f64): the module keeps no code value of that type as its index with code_bits, and code_at makes only such a type')
        // a code that code_at makes is only called or given to an import: kept again with code_bits, it would keep its own type
        /** @type {string} */
        const placed = 'code_at: a code that code_at makes is only called with call_ref or given to an import while no import answers a code, so that no code_bits keeps its type'
        assertEq(why(of(true, [['index', fn([['k', u(31)]], u(31), k => code_bits(code_at(bin, k)))]])), placed)
        assertEq(why(of(true, [['index', fn([], u(31), code_bits(codeOf('sum')))], ['back', fn([['k', u(31)]], bin, k => let_('c', code_at(bin, k), c => c))]])), placed)
        assertEq(why(of(true, [['index', fn([], u(31), code_bits(codeOf('sum')))], ['keep', fn([['c', bin]], u(31), c => code_bits(c))], ['back', fn([['k', u(31)]], u(31), k => call('self', 'keep', [code_at(bin, k)]))]])), placed)
        assertEq(why(of(true, [['index', fn([], u(31), code_bits(codeOf('sum')))], ['back', fn([['k', u(31)]], bin, k => code_at(bin, k))]])), placed)
        // an import may keep what it takes and answer it later, so code_at's code is no argument of one while an import answers a code
        const echo = /** @type {const} */ (['Echo', { abi: 'test:echo', types: [], constants: [], functions: [['echo', signature([['borrow', bin]], bin)]] }])
        assertEq(why({ ...of(true, [['index', fn([['k', u(31)]], u(31), k => code_bits(call('Echo', 'echo', [code_at(bin, k)])))]]), imports: [echo] }), placed)
        const store = /** @type {const} */ (['Store', { abi: 'test:store', types: [], constants: [], functions: [['save', signature([['borrow', bin]], bool)], ['load', signature([], bin)]] }])
        assertEq(why({ ...of(true, [['index', fn([], u(31), code_bits(codeOf('sum')))], ['back', fn([['k', u(31)]], bool, k => call('Store', 'save', [code_at(bin, k)]))]]), imports: [store] }), placed)
        // while no import answers a code, one may take code_at's code
        const save = /** @type {const} */ (['Save', { abi: 'test:save', types: [], constants: [], functions: [['save', signature([['borrow', bin]], bool)]] }])
        assertOk(check({ ...of(true, [['index', fn([], u(31), code_bits(codeOf('sum')))], ['back', fn([['k', u(31)]], bool, k => call('Save', 'save', [code_at(bin, k)]))]]), imports: [save] }))
        assertEq(why(of(false, [['index', fn([], u(31), code_bits(codeOf('sum')))]])), 'index: code_bits: only a module that defines a sealed type keeps a code value as its index')
        assertEq(why(of(false, [['back', fn([['k', u(31)]], bin, k => code_at(bin, k))]])), 'back: code_at: only a module that defines a sealed type keeps a code value as its index')
        // a `defines` with no type defines none, so it is refused too
        assertEq(why({ ...of(false, [['index', fn([], u(31), code_bits(codeOf('sum')))]]), defines: { name: 'T', types: [] } }),
            'index: code_bits: only a module that defines a sealed type keeps a code value as its index')
        assertEq(why(of(true, [['index', fn([['x', f64]], u(31), x => code_bits(x))]])), 'index: code_bits of f64: code_bits takes a code value')
        assertEq(why(of(true, [['index', fn([], u(31), ['op', 'code_bits', [codeOf('sum'), codeOf('sum')]])]])), 'index: code_bits takes one operand, not 2')
        // a target on code_bits is refused, not dropped
        assertEq(why(of(true, [['index', fn([], u(31), ['op', 'code_bits', [codeOf('sum')], u(8)])]])), 'index: code_bits takes no range')
        assertEq(why(of(true, [['back', fn([['k', u(32)]], bin, k => code_at(bin, k))]])), 'back: code_at of u(32): code_at takes an index of the table, u(31)')
        assertEq(why(of(true, [['back', fn([['x', f64]], bin, x => code_at(bin, x))]])), 'back: code_at of f64: code_at takes an index of the table, u(31)')
        assertEq(why(of(true, [['back', fn([['k', u(31)]], bin, k => ['op', 'code_at', [k]])]])), 'back: code_at makes a code type')
        assertEq(why(of(true, [['back', fn([['k', u(31)]], bin, k => ['op', 'code_at', [k, k], bin])]])), 'back: code_at takes one operand, not 2')
        assertEq(why(of(true, [['back', fn([['k', u(31)]], bin, k => ['op', 'add', [k, k], bin])]])), 'back: add takes no range')
    },
})
