/**
 * Array methods over host values keep element identities, convert their
 * arguments in language order and pass a callback's failure through.
 *
 * @import { Function as HostFunction, Group, Value, Values } from '../types.ts'
 * @import { Invoke } from '../call/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { arrayMethod } from './module.f.js'

/** A fixture function: its first capture names what {@link invoke} answers for it, its second is that answer's operand. @type {(length: number, tag: string, value?: Value) => HostFunction} */
const fn = (length, tag, value) => () => ['=>', length, [tag, value], 0]

/** @type {(value: Value) => number} */
const key = value => /** @type {{ readonly key: number }} */ (value).key

/** Makes the calls of {@link fn}'s functions. @type {Invoke} */
const invoke = (f, fixed) => {
    const description = f()
    assert(description[0] === '=>')
    const [tag, value] = description[2]
    const [a, b] = fixed
    switch (tag) {
        case 'identity': { return ok(a) }
        case 'positive': { return ok(/** @type {number} */ (a) > 0) }
        case 'difference': { return ok(/** @type {number} */ (a) - /** @type {number} */ (b)) }
        case 'byKey': { return ok(key(a) - key(b)) }
        case 'pair': { return ok([a, [a]]) }
        case 'answer': { return ok(value) }
        default: { return error('callback failed') }
    }
}

const identity = fn(1, 'identity')
const positive = fn(1, 'positive')
const difference = fn(2, 'difference')
const fail = fn(0, 'fail')
const badConversion = /** @type {const} */ ({ valueOf: fail, toString: fail })

/** @type {(values: Values, key: string, args?: Values) => Value} */
const run = (values, key, args = []) => assertOk(arrayMethod(values, key, args, invoke))

/** @type {(values: Values, key: string, args: Values, expected: unknown) => void} */
const data = (values, key, args, expected) => assertStructurallySame(run(values, key, args), expected)

export const proof = /** @type {const} */ ({
    copies: () => {
        const child = /** @type {const} */ ({})
        const receiver = /** @type {const} */ ([child, 2, 3])
        const reversed = assertOk(arrayMethod(receiver, 'toReversed', [], invoke))
        assert(reversed instanceof Array)
        assert(reversed !== receiver)
        assertEq(reversed[2], child)
        const sliced = run(receiver, 'slice', [])
        assert(sliced !== receiver)
        data(receiver, 'slice', [], [{},2,3])
        data([1,2,3], 'slice', [-2, -1], [2])
        data([1,2,3], 'with', [-1, child], [1,2,{}])
        data([1,2], 'with', [], [undefined,2])
        data([1,2], 'with', [0.9, 3], [3,2])
        assertEq(run([child], 'at', []), child)
        assertEq(run([], 'at', [Infinity]), undefined)
        data([1,2,3], 'toSpliced', [], [1,2,3])
        data([1,2,3], 'toSpliced', [1], [1])
        data([1,2,3], 'toSpliced', [-2, 1, child, 4], [1,{},4,3])
        data([1,2], 'toSpliced', [Infinity, 5, 3], [1,2,3])
        data([1,2], 'toSpliced', [-Infinity, -1, 3], [3,1,2])
        data([1,2], 'toSpliced', [1, undefined, 3], [1,3,2])
    },
    numericFailures: () => {
        for (const key of ['at', 'slice', 'with', 'toSpliced', 'flat']) {
            assertEq(assertError(arrayMethod([], key, [1n], invoke)), undefined)
            assertEq(assertError(arrayMethod([], key, [badConversion], invoke)), 'callback failed')
        }
        for (const key of ['slice', 'toSpliced']) {
            assertEq(assertError(arrayMethod([], key, [0, 1n], invoke)), undefined)
        }
        for (const index of [-3, 2, Infinity, -Infinity]) {
            assertEq(assertError(arrayMethod([1,2], 'with', [index, 0], invoke)), undefined)
        }
        // Only original undefined defaults an end; conversion to undefined
        // takes the ordinary numeric path and produces zero.
        const convertedUndefined = /** @type {const} */ ({ valueOf: fn(0, 'answer', undefined) })
        data([1,2], 'slice', [0, convertedUndefined], [])
        data([1,2], 'slice', [0, undefined], [1,2])
    },
    flattened: () => {
        const nested = /** @type {const} */ ([2, [3]])
        data([1,nested], 'flat', [], [1,2,[3]])
        data([1,nested], 'flat', [Infinity], [1,2,3])
        data([1,nested], 'flat', [0], [1,[2,[3]]])
        data([1,nested], 'flat', [NaN], [1,[2,[3]]])
        data([1,nested], 'flat', [-1], [1,[2,[3]]])
        const pair = fn(1, 'pair')
        data([1,2], 'flatMap', [pair], [1,[1],2,[2]])
        data([1,2], 'flatMap', [identity], [1,2])
    },
    joined: () => {
        data([1,null,undefined,[2,3]], 'join', [], '1,,,2,3')
        data([1,2], 'join', ['-'], '1-2')
        data([1,2], 'toString', [badConversion], '1,2')
        data([], 'join', [null], '')
        assertEq(assertError(arrayMethod([], 'join', [badConversion], invoke)), 'callback failed')
        assertEq(assertError(arrayMethod([badConversion], 'join', [], invoke)), 'callback failed')
    },
    searching: () => {
        const child = /** @type {const} */ ({})
        assertEq(run([child], 'indexOf', [child]), 0)
        assertEq(run([child], 'indexOf', [{}]), -1)
        assertEq(run([NaN, -0, undefined], 'includes', [NaN]), true)
        assertEq(run([NaN, -0, undefined], 'includes', [0]), true)
        assertEq(run([NaN, -0, undefined], 'includes', []), true)
        assertEq(run([NaN], 'indexOf', [NaN]), -1)
        assertEq(run([1,2,1], 'indexOf', [1, 1]), 2)
        assertEq(run([1,2,1], 'indexOf', [1, -1]), 2)
        assertEq(run([1,2,1], 'indexOf', [1, Infinity]), -1)
        assertEq(run([1,2,1], 'lastIndexOf', [1]), 2)
        assertEq(run([1,2,1], 'lastIndexOf', [1, undefined]), 0)
        assertEq(run([1,2,1], 'lastIndexOf', [1, -2]), 0)
        assertEq(run([1,2,1], 'lastIndexOf', [1, -4]), -1)
        assertEq(run([1,2,1], 'lastIndexOf', [1, Infinity]), 2)
        assertEq(run([1,2,1], 'lastIndexOf', [3, Infinity]), -1)
        for (const key of ['includes', 'indexOf', 'lastIndexOf']) {
            assertEq(run([], key, [0, 1n]), key === 'includes' ? false : -1)
            assertEq(assertError(arrayMethod([0], key, [0, 1n], invoke)), undefined)
        }
        assertEq(run([1], 'includes', [2]), false)
        // a group member is found by its group and index, whichever host
        // function stands for it
        /** @type {Group} */
        const group = ['group', [], [[0, 0], [0, 1]]]
        /** @type {(index: number) => HostFunction} */
        const member = index => () => ['fn', group, index]
        for (const key of ['indexOf', 'lastIndexOf']) {
            assertEq(run([member(0), member(1)], key, [member(1)]), 1)
            assertEq(run([member(0)], key, [member(1)]), -1)
        }
        assertEq(run([member(0)], 'includes', [member(0)]), true)
        assertEq(run([member(0)], 'includes', [member(1)]), false)
    },
    predicates: () => {
        data([-1,2,0,3], 'filter', [positive], [2,3])
        assertEq(run([-1,2], 'every', [positive]), false)
        assertEq(run([1,2], 'every', [positive]), true)
        assertEq(run([], 'every', [positive]), true)
        assertEq(run([-1,2], 'some', [positive]), true)
        assertEq(run([-1,0], 'some', [positive]), false)
        assertEq(run([-1,2,3], 'find', [positive]), 2)
        assertEq(run([-1,2,3], 'findIndex', [positive]), 1)
        assertEq(run([-1,2,3], 'findLast', [positive]), 3)
        assertEq(run([1,2,0], 'findLastIndex', [positive]), 1)
        for (const key of ['find', 'findLast']) { assertEq(run([0], key, [positive]), undefined) }
        for (const key of ['findIndex', 'findLastIndex']) { assertEq(run([0], key, [positive]), -1) }
    },
    callbackFailures: () => {
        for (const key of /** @type {const} */ (['every','filter','find','findIndex','findLast','findLastIndex','flatMap','some'])) {
            assertEq(assertError(arrayMethod([], key, [null], invoke)), undefined)
            assertEq(assertError(arrayMethod([], key, [{}], invoke)), undefined)
            assertEq(assertError(arrayMethod([1,2], key, [fail], invoke)), 'callback failed')
        }
        const failure = error({})
        assertEq(arrayMethod([1], 'flatMap', [identity], () => failure), failure)
        assertEq(arrayMethod([2,1], 'toSorted', [difference], () => failure), failure)
        assertEq(assertError(arrayMethod([], 'missing', [], invoke)), undefined)
        for (const key of /** @type {const} */ (['map', 'concat', 'reduce', 'reduceRight'])) {
            assertEq(assertError(arrayMethod([1], key, [identity], invoke)), undefined)
        }
    },
    sorted: () => {
        data([2,10,1], 'toSorted', [], [1,10,2])
        data([2,10,1], 'toSorted', [difference], [1,2,10])
        data([2,undefined,1,undefined], 'toSorted', [], [1,2,undefined,undefined])
        data([undefined,2,1], 'toSorted', [difference], [1,2,undefined])
        data([1,1,2], 'toSorted', [], [1,1,2])
        data([2,1], 'toSorted', [fn(0, 'answer', NaN)], [2,1])
        data([], 'toSorted', [difference], [])
        data([1], 'toSorted', [fail], [1])
        const first = /** @type {const} */ ({ key: 1, name: 'a' })
        const second = /** @type {const} */ ({ key: 1, name: 'b' })
        const ordered = run([first,second], 'toSorted', [fn(2, 'byKey')])
        assert(ordered instanceof Array)
        assertEq(ordered[0], first)
        assertEq(ordered[1], second)
        for (const comparator of [null, 1, {}]) {
            assertEq(assertError(arrayMethod([], 'toSorted', [comparator], invoke)), undefined)
        }
        assertEq(assertError(arrayMethod([1,2], 'toSorted', [fail], invoke)), 'callback failed')
        assertEq(assertError(arrayMethod([1,2], 'toSorted', [fn(0, 'answer', 1n)], invoke)), undefined)
        assertEq(assertError(arrayMethod([0,badConversion], 'toSorted', [], invoke)), 'callback failed')
        assertEq(assertError(arrayMethod([badConversion,0], 'toSorted', [], invoke)), 'callback failed')
    },
})
