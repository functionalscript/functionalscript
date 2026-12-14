/**
 * Primitive conversion: a primitive is itself, an object asks its own
 * methods in the hint's order, an array joins, and a function is its text.
 *
 * @import { Function as HostFunction, Group, Value } from '../types.ts'
 * @import { Invoke } from '../call/types.ts'
 */

import { assert, assertEq, assertOk, assertError } from '../../../asserts/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { empty } from '../../../types/ref_map/module.f.js'
import { functionString, functionText, toIntegerOrInfinity, toPrimitive, toString, toNumber } from './module.f.js'

/** @type {Invoke} */
const skipped = () => { assert(false, 'unexpected call') }

const data = /** @type {const} */ ([1])
const record = /** @type {const} */ ({ value: data })
const failure = error(/** @type {const} */ ({ failure: 1 }))

/** A method answering `value`, and the invoker that makes it. @type {(value: Value) => HostFunction} */
const answering = value => () => ['=>', 0, [value], ['frame', 0]]

/** Calls a method made by {@link answering}; a string capture `'throw'` throws. @type {Invoke} */
const invoke = fn => {
    const description = fn()
    assert(description[0] === '=>')
    const [value] = description[2]
    return value === 'throw' ? failure : ok(value)
}

export const proof = /** @type {const} */ ({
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
        for (const value of [undefined, null, false, 0, -0, NaN, 4n, 'text']) {
            assert(Object.is(assertOk(toPrimitive(value, 'number', skipped)), value))
        }
        assertEq(assertOk(toString(undefined, skipped)), 'undefined')
        assertEq(assertOk(toString(null, skipped)), 'null')
        assertEq(assertOk(toString(4n, skipped)), '4')
        assertEq(assertOk(toNumber(' 4 ', skipped)), 4)
        assert(Object.is(assertOk(toNumber(undefined, skipped)), NaN))
        assertEq(assertError(toNumber(4n, skipped)), undefined)
    },
    arrays: () => {
        assertEq(assertOk(toString([], skipped)), '')
        assertEq(assertOk(toString([1, null, 'a', undefined, [2, [3]]], skipped)), '1,,a,,2,3')
        assertEq(assertOk(toNumber([7], skipped)), 7)
        assertEq(assertOk(toPrimitive([1, 2], 'number', skipped)), '1,2')
        // an element's failure is the join's, and stops it
        assertEq(toString([1, { toString: answering('throw') }, { toString: answering('unreached') }], invoke), failure)
    },
    objects: () => {
        assertEq(assertOk(toString({}, skipped)), '[object Object]')
        assertEq(assertOk(toPrimitive({}, 'number', skipped)), '[object Object]')
        const both = /** @type {const} */ ({ valueOf: answering(7), toString: answering('text') })
        assertEq(assertOk(toPrimitive(both, 'number', invoke)), 7)
        assertEq(assertOk(toPrimitive(both, 'string', invoke)), 'text')
        assertEq(assertOk(toNumber(both, invoke)), 7)
        assertEq(assertOk(toString(both, invoke)), 'text')
        // a method answering no primitive is passed over, and so is a
        // property that is no function
        assertEq(assertOk(toPrimitive({ valueOf: answering(data), toString: answering(undefined) }, 'number', invoke)), undefined)
        assertEq(assertOk(toPrimitive({ valueOf: 1, toString: answering('s') }, 'number', invoke)), 's')
        assertEq(assertOk(toPrimitive({ toString: answering({}), valueOf: answering(null) }, 'string', invoke)), null)
        // an own `toString` holding `undefined` is no method, and is not
        // the missing one that reads as the default text
        assertEq(assertError(toPrimitive({ toString: undefined }, 'string', skipped)), undefined)
        assertEq(assertError(toPrimitive({ valueOf: answering(data), toString: answering(answering(1)) }, 'number', invoke)), undefined)
        // a throw is the conversion's
        assertEq(toPrimitive({ valueOf: answering('throw') }, 'number', invoke), failure)
        assertEq(toNumber({ valueOf: answering('throw') }, invoke), failure)
        assertEq(toString({ toString: answering('throw') }, invoke), failure)
    },
    // the text is the renderer's, of the function with nothing in its
    // frame: a capture is named by its slot, so its value is never read
    functions: () => {
        /** @type {HostFunction} */
        const closure = () => ['=>', 1, [data, record], ['[]', [['frame', 0], ['frame', 1], ['arg', 0]]]]
        assertEq(functionText(closure), functionString(['=>', 1, [null, null], ['[]', [['frame', 0], ['frame', 1], ['arg', 0]]]]))
        assertEq(assertOk(toString(closure, skipped)), functionText(closure))
        assertEq(assertOk(toPrimitive(closure, 'number', skipped)), functionText(closure))
        // a parameter the `option` counts is written, and one the
        // `length` does not count has `undefined` for its default
        assertEq(functionText(() => ['=>', 1, [], ['[]', [['arg', 1], ['rest']]], 1]), '($0,$1=undefined,...$2)=>[$1,$2]')
        assertEq(functionText(() => ['=>', 1, [data], ['[]', [['arg', 1], ['rest']]], 1]), functionString(['=>', 1, [null], ['[]', [['arg', 1], ['rest']]], 1]))
        /** @type {Group} */
        const group = ['group', [data], [[0, ['self', 1]], [1, ['frame', 0]]]]
        assertEq(functionText(() => ['fn', group, 1]), functionString(['fn', ['group', [null], group[2]], 1]))
        assertEq(functionText(() => ['entry']), functionString(['entry']))
        assertEq(functionText(() => ['Object.is']), 'function is() { [native code] }')
        assertEq(functionText(() => ['refMap', empty]), functionString(['refMap']))
        assertEq(functionText(() => ['refMap', empty(data, 1)[1], () => ['refMap', empty], data, 1]), functionString(['refMap']))
    },
})
