/**
 * Calls split evaluated arguments into fixed and rest values, reject a
 * non-function, and preserve the invoked function and returned Result
 * identities.
 *
 * @import { Function as HostFunction, Group, Value, Values } from '../types.ts'
 * @import { Body, Invoke } from './types.ts'
 */

import { assert, assertEq, assertOk, assertError, assertStructurallySame } from '../../../asserts/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { empty } from '../../../types/ref_map/module.f.js'
import { generate } from '../../../types/array/module.f.js'
import { bind, boundLength, call, fixedLength, invoker, prepare, settle } from './module.f.js'

/** An invocation that must never be made. @type {() => never} */
const skipped = () => { assert(false, 'a skipped call was made') }

const data = /** @type {const} */ ([1])
const record = /** @type {const} */ ({ value: data })

/** @type {(length: number) => HostFunction} */
const closure = length => () => ['=>', length, [], 0]

/** @type {(length: number, items: Values, expectedFixed: Values, expectedRest: Values) => void} */
const expectCall = (length, items, expectedFixed, expectedRest) => {
    const fn = closure(length)
    const selected = ok('invoked')
    assertEq(call(fn, items, (actual, fixed, rest) => {
        assertEq(actual, fn)
        assertStructurallySame(fixed, expectedFixed)
        assertStructurallySame(rest, expectedRest)
        return selected
    }), selected)
}

export const proof = /** @type {const} */ ({
    lengths: () => {
        /** @type {Group} */
        const group = ['group', [], [[1, ['self', 1]], [3, ['self', 0]]]]
        assertEq(fixedLength(['=>', 4, [], 0]), 4)
        assertEq(fixedLength(['fn', group, 0]), 1)
        assertEq(fixedLength(['fn', group, 1]), 3)
        assertEq(fixedLength(['entry']), 2)
        assertEq(fixedLength(['hasEntry']), 2)
        assertEq(fixedLength(['structEq']), 2)
        assertEq(fixedLength(['slice']), 3)
        assertEq(fixedLength(['charCodeAt']), 2)
        assertEq(fixedLength(['refMap', empty]), 2)
        assertEq(fixedLength(['refMap', empty(data, 1)[1], () => ['refMap', empty], data, 1]), 2)
        // a static function binds none: its arguments are all rest
        assertEq(fixedLength(['Object.is']), 0)
        assertEq(fixedLength(['Object.entries']), 0)
    },
    // A call binds every parameter a function has before its rest: the
    // ones its `length` counts and the optional ones after them.
    boundLengths: () => {
        /** @type {Group} */
        const group = ['group', [], [[1, ['self', 1], [7, 8]], [3, ['self', 0]]]]
        assertEq(boundLength(['=>', 4, [], 0]), 4)
        assertEq(boundLength(['=>', 1, [], 0, [5, 6]]), 3)
        assertEq(fixedLength(['=>', 1, [], 0, [5, 6]]), 1)
        assertEq(boundLength(['fn', group, 0]), 3)
        assertEq(fixedLength(['fn', group, 0]), 1)
        assertEq(boundLength(['fn', group, 1]), 3)
        assertEq(boundLength(['entry']), 2)
        assertEq(boundLength(['Object.is']), 0)
        // the optional ones are bound as given, `undefined` where the
        // call leaves them out: their defaults are the invoker's to take
        const optional = () => /** @type {const} */ (['=>', 1, [], 0, [5, 6]])
        assertStructurallySame(prepare(optional, [1]), ['call', optional, [1, undefined, undefined], []])
        assertStructurallySame(prepare(optional, [1, 2, 3, 4]), ['call', optional, [1, 2, 3], [4]])
    },
    fixedSlots: () => {
        expectCall(0, [], [], [])
        expectCall(0, [null, undefined], [], [null, undefined])
        expectCall(1, [], [undefined], [])
        expectCall(1, [null], [null], [])
        expectCall(1, [undefined, data], [undefined], [data])
        const full = generate(16, i => i)
        expectCall(16, full, full, [])
        expectCall(16, [...full, data, record], full, [data, record])
        expectCall(16, [null, undefined], [null, undefined, ...generate(14, () => undefined)], [])
    },
    invocationResults: () => {
        const fn = closure(1)
        for (const selected of [ok(data), ok(fn), error(record), error(fn), error(undefined)]) {
            assertEq(call(fn, [data, data, fn], (actual, fixed, rest) => {
                assertEq(actual, fn)
                assertEq(fixed[0], data)
                assertEq(rest[0], data)
                assertEq(rest[1], fn)
                return selected
            }), selected)
        }
    },
    // `bind` answers the values themselves where there are as many as the
    // function takes, a prefix and a rest where there are more, and pads
    // with `undefined` where fewer; each call's rest is an array of its own
    bound: () => {
        /** @type {readonly [typeof data, typeof record]} */
        const two = [data, record]
        const [exact, none] = bind(2, two)
        assertEq(exact, two)
        assertStructurallySame(none, [])
        const [prefix, more] = bind(1, two)
        assertStructurallySame(prefix, [data])
        assertEq(prefix[0], data)
        assertStructurallySame(more, [record])
        assertStructurallySame(bind(4, two), [[data, record, undefined, undefined], []])
        assertStructurallySame(bind(0, []), [[], []])
        for (const [length, values] of /** @type {const} */ ([[0, []], [2, two], [4, two], [1, two]])) {
            assert(bind(length, values)[1] !== bind(length, values)[1])
        }
    },
    nonFunctions: () => {
        /** @type {readonly Value[]} */
        const values = [null, undefined, false, 0, NaN, '', '=>', 0n, [], {}, data, record, ['=>', 0, [], 0]]
        for (const value of values) {
            assertEq(assertError(call(value, [data], skipped)), undefined)
            assertStructurallySame(prepare(value, []), ['error', undefined])
        }
    },
    // `prepare` is the binding alone, the call left to make: the function
    // and its bindings, as the invoker receives them
    prepared: () => {
        const fn = closure(1)
        const prepared = prepare(fn, [data, record])
        assert(prepared[0] === 'call')
        assertEq(prepared[1], fn)
        assertEq(prepared[2][0], data)
        assertStructurallySame(prepared[3], [record])
        /** @type {HostFunction} */
        const helper = () => ['entry']
        assertStructurallySame(prepare(helper, [data]), ['call', helper, [data, undefined], []])
        /** @type {HostFunction} */
        const builtin = () => ['Object.is']
        assertStructurallySame(prepare(builtin, [data, record]), ['call', builtin, [], [data, record]])
    },
    // `settle` makes the one call an outcome leaves and passes a value or a
    // throw through; `invoker` makes every call a body leaves, one after
    // the other, as many as the chain is long — far more than the host
    // stack holds frames, since none is made inside another
    tailCalls: () => {
        /** A body counting its function's `length` down through a call each, to its fixed values. @type {Body} */
        const body = (fn, fixed, rest) => {
            const length = fixedLength(fn())
            return length === 0 ? ok(fixed) : ['call', closure(length - 1), fixed, rest]
        }
        /** @type {Invoke} */
        const invoke = invoker(body)
        const value = ok(data)
        assertEq(settle(invoke)(value), value)
        const failure = error(record)
        assertEq(settle(invoke)(failure), failure)
        assertStructurallySame(settle(invoke)(['call', closure(2), [data], []]), ['ok', [data]])
        assertStructurallySame(invoke(closure(100_000), [record], []), ['ok', [record]])
        assertStructurallySame(invoke(closure(0), [], []), ['ok', []])
        // `call` is the two composed, through a prepared call of `length` 2
        assertStructurallySame(call(closure(2), [data], invoke), ['ok', [data, undefined]])
        assertOk(call(closure(0), [], invoke))
    },
})
