/**
 * Calls split evaluated arguments into fixed and rest values, reject a
 * non-function, and preserve the invoked function and returned Result
 * identities.
 *
 * @import { EdagValue, Values } from '../types.ts'
 * @import { Body, Invoke } from './types.ts'
 */

import { assert, assertEq, assertOk, assertError, assertStructurallySame } from '../../../asserts/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { func } from '../function/module.f.js'
import { bind, call, invoker, prepare, settle } from './module.f.js'
import { generate } from '../../../types/array/module.f.js'

/** An argument or invocation that must never be demanded. @type {() => never} */
const skipped = () => { assert(false, 'a skipped call step was evaluated') }

const undefinedValue = /** @type {const} */ (['undefined'])
const data = /** @type {const} */ (['[]', [1]])
const record = /** @type {const} */ (['{}', [[':', 'value', data]]])
const functionValue = func(1, [record], ['frame', 0])

/** @type {(length: number, items: Values, expectedFixed: Values, expectedRest: Values) => void} */
const expectCall = (length, items, expectedFixed, expectedRest) => {
    const fn = /** @type {const} */ (['=>', length, [], 0])
    const selected = ok('invoked')
    assertEq(call(fn, items, (actual, fixed, rest) => {
        assertEq(actual, fn)
        assertStructurallySame(fixed, expectedFixed)
        assertStructurallySame(rest, ['[]', expectedRest])
        return selected
    }), selected)
}

export const proof = {
    groupBindings: () => {
        const fn = /** @type {const} */ (['fn', ['group', [], [[1, ['self', 1]], [0, ['self', 0]]]], 0])
        assertOk(call(fn, [7, 8], (actual, fixed, rest) => {
            assertEq(fn, actual)
            assertStructurallySame(fixed, [7])
            assertStructurallySame(rest, ['[]', [8]])
            return ok(1)
        }))
    },
    fixedSlots: () => {
        expectCall(0, [], [], [])
        expectCall(0, [null, undefinedValue], [], [null, undefinedValue])
        expectCall(1, [], [undefinedValue], [])
        expectCall(1, [null], [null], [])
        expectCall(1, [undefinedValue, data], [undefinedValue], [data])
        const full = generate(16, i => i)
        expectCall(16, full, full, [])
        expectCall(16, [...full, data, record], full, [data, record])
        expectCall(16, [null, undefinedValue], [
            null, undefinedValue, ...generate(14, () => undefinedValue),
        ], [])
    },
    invocationResults: () => {
        const captures = functionValue[2]
        const body = functionValue[3]
        for (const selected of [ok(data), ok(functionValue), error(record), error(functionValue), error(undefinedValue)]) {
            assertEq(call(functionValue, [data, data, functionValue], (fn, fixed, rest) => {
                assertEq(fn, functionValue)
                assert(fn[0] === '=>')
                assertEq(fn[2], captures)
                assertEq(fn[3], body)
                assertEq(fn[2][0], record)
                assertEq(fixed[0], data)
                const firstRead = rest[1][0]
                assertEq(firstRead, data)
                assertEq(rest[1][1], functionValue)
                assertEq(firstRead, fixed[0])
                assertEq(rest[1][0], firstRead)
                return selected
            }), selected)
        }
        assertEq(functionValue[2], captures)
        assertEq(functionValue[3], body)
    },
    freshRest: () => {
        const zero = /** @type {const} */ (['=>', 0, [], 0])
        const source = /** @type {const} */ (['[]', [data, data]])
        const items = source[1]
        /** @type {Invoke} */
        const returnRest = (fn, fixed, rest) => {
            assertEq(fn, zero)
            assertEq(fixed.length, 0)
            return ok(rest)
        }
        const first = assertOk(call(zero, items, returnRest))
        const second = assertOk(call(zero, items, returnRest))
        assertStructurallySame(first, source)
        assertStructurallySame(second, source)
        assertEq(Object.is(first, source), false)
        assertEq(Object.is(second, source), false)
        assertEq(Object.is(first, second), false)
        const emptyFirst = assertOk(call(zero, [], returnRest))
        const emptySecond = assertOk(call(zero, [], returnRest))
        assertStructurallySame(emptyFirst, ['[]', []])
        assertStructurallySame(emptySecond, ['[]', []])
        assertEq(Object.is(emptyFirst, emptySecond), false)
    },
    nonFunctions: () => {
        /** @type {readonly EdagValue[]} */
        const values = [
            null, undefinedValue, false, true, 0, -0, NaN, Infinity, -Infinity,
            '', 'undefined', '=>', 0n, 1n, -1n, ['[]', []], ['{}', []], data, record,
        ]
        for (const value of values) {
            assertStructurallySame(assertError(call(value, [data], skipped)), ['undefined'])
        }
    },
    // `bind` answers the values themselves where there are as many as the
    // function takes, a prefix and a fresh rest where there are more, and
    // pads with `undefined` where fewer.
    bound: () => {
        /** @type {readonly [typeof data, typeof record]} */
        const two = [data, record]
        const [exact, none] = bind(2, two)
        assertEq(exact, two)
        assertStructurallySame(none, ['[]', []])
        const [prefix, more] = bind(1, two)
        assertStructurallySame(prefix, [data])
        assertEq(prefix[0], data)
        assertStructurallySame(more, ['[]', [record]])
        assertStructurallySame(bind(4, two), [[data, record, ['undefined'], ['undefined']], ['[]', []]])
        assertStructurallySame(bind(0, []), [[], ['[]', []]])
        // each call's rest is an array of its own, an empty one too
        for (const [length, values] of /** @type {const} */ ([[0, []], [2, two], [4, two], [1, two]])) {
            assert(bind(length, values)[1] !== bind(length, values)[1])
        }
    },
    // `prepare` is the binding alone, the call left to make: the function
    // and its bindings, as the invoker receives them; a failure is the
    // call's, as before any invoker
    prepared: () => {
        const prepared = prepare(functionValue, [data, record])
        assert(prepared[0] === 'call')
        assertEq(prepared[1], functionValue)
        assertEq(prepared[2][0], data)
        assertStructurallySame(prepared[3], ['[]', [record]])
        assertStructurallySame(prepare(data, []), ['error', ['undefined']])
        // a reference map binds its two, the key and the value, holding
        // entries or none
        const filled = /** @type {const} */ (['.', ['()', ['refMap'], [data, 1]], 1])
        for (const map of [/** @type {const} */ (['refMap']), filled]) {
            const bound = prepare(map, [data])
            assert(bound[0] === 'call')
            assertStructurallySame(bound[2], [data, ['undefined']])
            assertStructurallySame(bound[3], ['[]', []])
        }
        // the `entry` helper binds its two; a static function binds none
        // here, its arguments all rest for the invoker to bind to the body
        // it finds
        assertStructurallySame(prepare(['entry'], [data]), ['call', ['entry'], [data, ['undefined']], ['[]', []]])
        assertStructurallySame(prepare(['hasEntry'], [data]), ['call', ['hasEntry'], [data, ['undefined']], ['[]', []]])
        // an intrinsic takes its helper's `length`, three for `slice`
        assertStructurallySame(prepare(['slice'], [data]), ['call', ['slice'], [data, ['undefined'], ['undefined']], ['[]', []]])
        assertStructurallySame(prepare(['charCodeAt'], [data]), ['call', ['charCodeAt'], [data, ['undefined']], ['[]', []]])
        assertStructurallySame(prepare(['Object.entries'], [data, record]), ['call', ['Object.entries'], [], ['[]', [data, record]]])
        assertStructurallySame(prepare(['Object.is'], [data]), ['call', ['Object.is'], [], ['[]', [data]]])
    },
    // `settle` makes the one call an outcome leaves and passes a value or a
    // throw through; `invoker` makes every call a body leaves, one after
    // the other, as many as the chain is long — far more than the host
    // stack holds frames, since none is made inside another
    tailCalls: () => {
        /** A body counting its function's `length` down through a call each, to the array of its fixed values. @type {Body} */
        const body = (fn, fixed, rest) => {
            assert(fn[0] === '=>')
            return fn[1] === 0 ? ok(['[]', fixed]) : ['call', ['=>', fn[1] - 1, [], 0], fixed, rest]
        }
        const invoke = invoker(body)
        const value = ok(data)
        assertEq(settle(invoke)(value), value)
        const failure = error(record)
        assertEq(settle(invoke)(failure), failure)
        assertStructurallySame(settle(invoke)(['call', ['=>', 2, [], 0], [data], ['[]', []]]), ['ok', ['[]', [data]]])
        assertStructurallySame(invoke(['=>', 100_000, [], 0], [record], ['[]', []]), ['ok', ['[]', [record]]])
        assertStructurallySame(invoke(['=>', 0, [], 0], [], ['[]', []]), ['ok', ['[]', []]])
        // `call` is the two composed, through a prepared call of `length` 2
        assertStructurallySame(call(['=>', 2, [], 0], [data], invoke), ['ok', ['[]', [data, undefinedValue]]])
    },
}
