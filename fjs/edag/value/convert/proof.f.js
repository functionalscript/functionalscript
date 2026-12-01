/**
 * Primitive conversion keeps graph values represented and uses one function
 * spelling for explicit string conversion and nested array conversion.
 *
 * @import { Function as ValueFunction } from '../types.ts'
 * @import { Invoke } from '../call/types.ts'
 */

import { conditional } from '../../testlib.f.js'
import { assert, assertEq, assertOk, assertError, assertStructurallySame } from '../../../asserts/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { toPrimitive, toString, toNumber, toIntegerOrInfinity } from './module.f.js'
import { tryFunctionText } from '../../../compiler/serializer/module.f.js'

/** @type {Invoke} */
const skipped = () => { assert(false, 'unexpected represented call') }
const undefinedValue = /** @type {const} */ (['undefined'])
const fn = /** @type {const} */ (['=>', 0, [], 5])
const failed = error(/** @type {const} */ (['{}', [[':', 'failure', 1]]]))

export const proof = {
    // Truncation toward zero; `NaN` and `-0` become `+0`, and the
    // infinities stay.
    toIntegerOrInfinity: () => {
        assertEq(toIntegerOrInfinity(2.7), 2)
        assertEq(toIntegerOrInfinity(-2.7), -2)
        assert(Object.is(toIntegerOrInfinity(NaN), 0))
        assert(Object.is(toIntegerOrInfinity(-0), 0))
        assert(Object.is(toIntegerOrInfinity(-0.5), 0))
        assertEq(toIntegerOrInfinity(Infinity), Infinity)
        assertEq(toIntegerOrInfinity(-Infinity), -Infinity)
    },
    primitives: () => {
        for (const value of [undefinedValue, null, false, 0, -0, NaN, 4n, 'text']) {
            assertEq(Object.is(assertOk(toPrimitive(value, 'number', skipped)), value), true)
        }
        assertEq(assertOk(toString(undefinedValue, skipped)), 'undefined')
        assertEq(assertOk(toString(4n, skipped)), '4')
        assertEq(assertOk(toNumber(' 4 ', skipped)), 4)
        assertStructurallySame(assertError(toNumber(4n, skipped)), undefinedValue)
    },
    // A function's captures may hold two functions made from one arrow,
    // which share their body code; its text is the function's own.
    sharedBody: () => {
        const body = /** @type {const} */ (['arg', 0])
        const holder = /** @type {const} */ (['=>', 0, [['=>', 1, [], body], ['=>', 1, [], body]], ['frame', 0]])
        assertEq(assertOk(toString(holder, skipped)), '()=>$0')
    },
    // A reference map holding entries has the text of the empty one: the
    // built-in's, whatever it holds.
    referenceMap: () => {
        const map = /** @type {const} */ (['.', ['()', ['refMap'], [['[]', []], 1]], 1])
        const text = assertOk(toString(['refMap'], skipped))
        assert(text.includes('new WeakMap()'), text)
        assertEq(assertOk(toString(map, skipped)), text)
    },
    arrays: () => {
        const value = /** @type {const} */ (['[]', [null, undefinedValue, ['[]', [1, 2]], fn]])
        assertEq(assertOk(toString(value, skipped)), ',,1,2,()=>5')
        assertEq(assertOk(toPrimitive(value, 'number', skipped)), ',,1,2,()=>5')
        assertEq(assertOk(toNumber(['[]', [7]], skipped)), 7)
        assertEq(assertOk(toString(['[]', []], skipped)), '')
    },
    // A static function is the built-in, not its body: it answers the
    // text ECMAScript requires of one, its name's, which no conversion
    // reads as a number.
    statics: () => {
        assertEq(assertOk(toString(['Object.entries'], skipped)), 'function entries() { [native code] }')
        assertEq(assertOk(toString(['Object.is'], skipped)), 'function is() { [native code] }')
        assertEq(assertOk(toString(['Number.isNaN'], skipped)), 'function isNaN() { [native code] }')
        assertEq(Object.is(assertOk(toNumber(['Object.entries'], skipped)), NaN), true)
    },
    objects: () => {
        const own = /** @type {const} */ (['{}', [[':', 'toString', fn], [':', 'valueOf', fn]]])
        assertEq(assertOk(toString(['{}', []], skipped)), '[object Object]')
        assertEq(assertOk(toString(own, () => ok(8))), '8')
        assertEq(assertOk(toNumber(own, () => ok('9'))), 9)
        assertEq(toPrimitive(own, 'number', () => failed), failed)
        assertEq(toString(own, () => failed), failed)
        assertEq(toNumber(own, () => failed), failed)
        assertEq(toString(['[]', [own, own]], () => failed), failed)
    },
    functions: () => {
        /** @type {ValueFunction} */
        const closure = ['=>', 1, [7, 7, ['{}', []]], ['+', ['arg', 0], ['frame', 1]]]
        assertEq(assertOk(toString(closure, skipped)), '($3)=>$3+$1')
        assertEq(assertOk(toString(fn, skipped)), '()=>5')
        assertEq(Number.isNaN(assertOk(toNumber(fn, skipped))), true)
    },
    completeFunctionText: () => {
        /** @type {ValueFunction} */
        const optional = ['=>', 0, [], ['.', ['rest'], 'x', ['|?.()', []]]]
        const text = assertOk(tryFunctionText(optional))
        assertEq(assertOk(toString(optional, skipped)), text)
        assertEq(assertOk(toString(['[]', [optional]], skipped)), text)
        assertEq(Number.isNaN(assertOk(toNumber(optional, skipped))), true)
        const shared = /** @type {const} */ (['[]', []])
        /** @type {ValueFunction} */
        const lazy = ['=>', 0, [], ['[]', [conditional("&&", true, shared), conditional("||", false, shared)]]]
        assertEq(assertOk(toString(lazy, skipped)), assertOk(tryFunctionText(lazy)))
    },
}
