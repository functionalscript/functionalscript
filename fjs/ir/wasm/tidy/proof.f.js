/**
 * Each rule on hand-written code: what it writes, and where it must leave
 * the code as it was. That tidied programs compute what they did is
 * [`../proof.mjs`](../proof.mjs)'s, which runs every emitted module.
 *
 * @import { Expr, Instruction } from '../../../media/wasm/types.ts'
 */

import { assertEq } from '../../../asserts/module.f.js'
import { bitsOf } from '../../../types/number/module.f.js'
import { appended, choice, constantOf, passed } from './module.f.js'

/** @type {(code: Expr) => string} */
const text = code => code.map(x => x.filter(y => y !== null).join(' ')).join(', ')

/** `appended` over `code` from its first instruction on. @type {(code: Expr, expected: string) => void} */
const folds = (code, expected) => assertEq(text(code.reduce(appended, [])), expected)

/** @type {(...code: Expr) => Expr} */
const c = (...code) => code

/** @type {Instruction} */
const x = ['local.get', 0]
/** @type {Instruction} */
const y = ['local.get', 1]
/** @type {Instruction} */
const zero = ['i32.const', 0]
/** @type {Instruction} */
const one = ['i32.const', 1]
/** A float's constant. @type {(v: number) => Instruction} */
const f = v => ['f64.const', bitsOf(v)]
const less = c(x, y, ['i32.lt_u'])
const big = c(y, ['i32.const', 9], ['i32.le_u'])

/** A choice of two booleans of an `i32`. @type {(test: Expr, yes: Expr, no: Expr, expected: string) => void} */
const bools = (test, yes, no, expected) => assertEq(text(choice(true, 'i32', test, yes, no)), expected)

/** The instructions of `code` that make a choice. @type {(code: Expr) => string} */
const ways = code => code.map(([name]) => name).filter(name => name === 'if' || name === 'i32.and' || name === 'select').join()

/** `code` of one parameter and two locals, {@link passed}. @type {(code: Expr) => string} */
const keptOf = code => text(passed(1, { code, locals: [['a', 'i32'], ['b', 'i32']] }).code)

export const proof = {
    // A comparison with zero is `eqz`, in the wide word too, and one of two constants is a constant.
    zero: () => {
        folds([x, zero, ['i32.eq']], 'local.get 0, i32.eqz')
        folds([x, ['i64.const', 0n], ['i64.eq']], 'local.get 0, i64.eqz')
        folds([x, ['i32.wrap_i64'], zero, ['i32.eq']], 'local.get 0, i64.eqz')
        folds([x, ['i32.const', 2], ['i32.eq']], 'local.get 0, i32.const 2, i32.eq')
        folds([x, one, one, ['i32.eq']], 'local.get 0, i32.const 1')
        folds([one, zero, ['i32.eq']], 'i32.const 0')
        folds([['i64.const', 5n], ['i64.const', 6n], ['i64.eq']], 'i32.const 0')
        folds([['i64.const', 6n], ['i64.eq']], 'i64.const 6, i64.eq')
        folds([x, y, ['i64.eq']], 'local.get 0, local.get 1, i64.eq')
        folds([zero, ['i32.eqz']], 'i32.const 1')
    },
    // `eqz` turns an equality round, of floats too, where NaN differs from all; an order it leaves, as NaN has none.
    opposite: () => {
        folds([x, y, ['i32.eq'], ['i32.eqz'], ['i32.eqz']], 'local.get 0, local.get 1, i32.eq')
        folds([x, y, ['i64.eq'], ['i32.eqz'], ['i32.eqz']], 'local.get 0, local.get 1, i64.eq')
        folds([x, y, ['f64.eq'], ['i32.eqz'], ['i32.eqz']], 'local.get 0, local.get 1, f64.eq')
        folds([x, y, ['f64.lt'], ['i32.eqz']], 'local.get 0, local.get 1, f64.lt, i32.eqz')
        // Of a word, the second makes a truth; a third is the first again.
        folds([x, ['i32.eqz'], ['i32.eqz']], 'local.get 0, i32.eqz, i32.eqz')
        folds([x, ['i32.eqz'], ['i32.eqz'], ['i32.eqz'], ['i32.eqz'], ['i32.eqz']], 'local.get 0, i32.eqz')
        folds([x, ['i64.eqz'], ['i32.eqz'], ['i32.eqz']], 'local.get 0, i64.eqz')
    },
    // The float of a constant word is read as the conversion reads it. Two floats that are not the same bits stay, and so does NaN.
    floats: () => {
        assertEq(text(appended([['i32.const', -1]], ['f64.convert_i32_u'])), text([f(4294967295)]))
        assertEq(text(appended([['i32.const', 7]], ['f64.convert_i32_u'])), text([f(7)]))
        assertEq(text(appended([['i32.const', -1]], ['f64.convert_i32_s'])), text([f(-1)]))
        assertEq(text(appended([x], ['f64.convert_i32_u'])), 'local.get 0, f64.convert_i32_u')
        assertEq(text(appended([x], ['f64.convert_i32_s'])), 'local.get 0, f64.convert_i32_s')
        assertEq(text(appended([f(3), f(3)], ['f64.eq'])), 'i32.const 1')
        assertEq(appended([f(0), f(-0)], ['f64.eq']).length, 3)
        assertEq(appended([f(NaN), f(NaN)], ['f64.eq']).length, 3)
    },
    constant: () => {
        assertEq(constantOf([one]), one)
        assertEq(constantOf([x]), null)
        assertEq(constantOf([zero, one]), null)
    },
    // A choice between two truths is the test, its opposite, an `and` or an `or`.
    truths: () => {
        const test = text(less)
        const other = text(big)
        bools(less, [one], [zero], test)
        bools(less, [zero], [one], `${test}, i32.eqz`)
        bools(less, big, [zero], `${test}, ${other}, i32.and`)
        bools(less, [one], big, `${test}, ${other}, i32.or`)
        bools(less, [zero], big, `${test}, i32.eqz, ${other}, i32.and`)
        bools(less, big, [one], `${test}, i32.eqz, ${other}, i32.or`)
    },
    // A side that may trap, has an effect or is long runs only where the test asks for it.
    guarded: () => {
        /** @type {Expr} */
        const load = [y, ['i32.load', { align: 2, offset: 0 }]]
        /** @type {Expr} */
        const called = [y, ['call', 3]]
        /** @type {Expr} */
        const long = [...big, ...big, ['i32.or'], ...big, ['i32.or']]
        assertEq(ways(choice(true, 'i32', less, load, [zero])), 'if')
        assertEq(ways(choice(true, 'i32', less, called, [zero])), 'if')
        assertEq(ways(choice(true, 'i32', less, long, [zero])), 'if')
        assertEq(ways(choice(true, 'i32', less, [one], called)), 'if')
        assertEq(ways(choice(true, 'i32', less, [zero], called)), 'if')
        assertEq(ways(choice(true, 'i32', less, called, [one])), 'if')
    },
    // Integers that are not truths are no `and`: `x ? 5 : 0` is a `select`, and one of more than a leaf an `if`.
    integers: () => {
        assertEq(text(choice(false, 'i32', less, [one], [zero])), `i32.const 1, i32.const 0, ${text(less)}, select`)
        assertEq(text(choice(false, 'i32', less, big, [zero])), `${text(less)}, if i32, ${text(big)}, else, i32.const 0, end`)
    },
    // A test of zero goes with its sides exchanged, and a side of nothing is not written.
    sides: () => {
        assertEq(text(choice(false, null, [x, ['i32.eqz']], [['call', 1]], [['call', 2]])), 'local.get 0, if, call 2, else, call 1, end')
        assertEq(text(choice(false, null, [x, ['i32.eqz']], [['call', 1]], [])), 'local.get 0, i32.eqz, if, call 1, end')
        assertEq(text(choice(false, 'i32', [x, ['i32.eqz']], [one], [y])), 'local.get 1, i32.const 1, local.get 0, select')
    },
    // A value kept and read at once stays on the stack; it is kept only where it is read again. Parameters stay.
    passed: () => {
        assertEq(keptOf([one, ['local.set', 1], ['local.get', 1], ['drop']]), 'i32.const 1, drop')
        assertEq(keptOf([one, ['local.set', 1], ['local.get', 1], ['local.get', 1], ['i32.add'], ['drop']]), 'i32.const 1, local.tee 1, local.get 1, i32.add, drop')
        assertEq(keptOf([one, ['local.set', 1], ['local.get', 0], ['drop']]), 'i32.const 1, drop, local.get 0, drop')
        assertEq(keptOf([one, ['local.set', 0]]), 'i32.const 1, local.set 0')
        assertEq(keptOf([one, ['local.set', 1], ['loop', null], ['local.get', 1], ['br_if', 0], ['end']]), 'i32.const 1, local.set 1, loop, local.get 1, br_if 0, end')
    },
}
