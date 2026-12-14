/**
 * Function construction retains evaluated captures and the body code it was
 * given; `ownBodies` gives each function of a value a copy of its own,
 * preserving sharing without merging distinct nodes.
 *
 * @import { EdagValue, Closure, GroupFunction, Object as ValueObject } from '../types.ts'
 */

import { assert, assertEq, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { isArray } from '../../../types/array/module.f.js'
import { validateClosure } from '../closure/module.f.js'
import { codeLength, func, ownBodies } from './module.f.js'

/** Collect code-array references for comparisons between scopes. @type {(part: unknown) => readonly (readonly unknown[])[]} */
const arrays = part => isArray(part) ? [part, ...part.flatMap(arrays)] : []

const undefinedValue = /** @type {const} */ (['undefined'])
const data = /** @type {const} */ (['[]', ['+', 1, 2]])
const record = /** @type {const} */ (['{}', [[':', 'value', data]]])
const capturedFunction = /** @type {const} */ (['=>', 0, [data], ['throw', 'capture stays code']])

export const proof = {
    primitiveBodies: () => {
        for (const body of [null, false, true, 0, -0, NaN, Infinity, -Infinity, '', 'undefined', '=>', '[]', 0n, 1n, -1n]) {
            const [tag, length, captures, actual] = func(0, [], body)
            assertEq(tag, '=>')
            assertEq(length, 0)
            assertEq(captures.length, 0)
            assertEq(Object.is(actual, body), true)
        }
    },
    emptyBody: () => {
        const template = /** @type {const} */ (['[]', []])
        const value = func(0, [], template)
        assertStructurallySame(value, ['=>', 0, [], ['[]', []]])
        assertEq(value[3], template)
        const undefinedBody = func(0, [], undefinedValue)
        assertEq(undefinedBody[3], undefinedValue)
    },
    parameterLength: () => {
        assertStructurallySame(func(16, [], ['arg', 15]), ['=>', 16, [], ['arg', 15]])
    },
    captures: () => {
        /** @type {readonly EdagValue[]} */
        const expected = [
            null, undefinedValue, false, true, 0, -0, NaN, Infinity, -Infinity,
            '', 'undefined', 0n, 1n, -1n, data, record, capturedFunction, data, capturedFunction,
        ]
        const [, , actual] = func(0, expected, 0)
        assertEq(actual.length, expected.length)
        for (let i = 0; i < expected.length; i += 1) {
            assertEq(Object.is(actual[Number(i)], expected[Number(i)]), true)
        }
        assertEq(capturedFunction[3][0], 'throw')
        assertEq(capturedFunction[2][0], data)
    },
    // Two functions made from one arrow are two functions over one body.
    sharedBody: () => {
        const template = /** @type {const} */ (['[]', [['+', ['arg', 0], 1]]])
        const first = func(1, [], template)
        const second = func(1, [], template)
        assertEq(Object.is(first, second), false)
        assertEq(first[3], template)
        assertEq(second[3], template)
    },
    unevaluatedBody: () => {
        const template = /** @type {const} */ (['throw', 'body remains code'])
        assertEq(func(0, [], template)[3], template)
    },
    groupMembers: () => {
        const group = /** @type {const} */ (['group', [data], [[0, ['self', 1]], [1, ['frame', 0]]]])
        const pair = /** @type {const} */ (['[]', [['fn', group, 0], ['fn', group, 1]]])
        const copy = ownBodies(pair)
        assertOk(validateClosure(copy))
        const [, items] = /** @type {import('../types.ts').Array} */ (copy)
        const [a, b] = /** @type {readonly GroupFunction[]} */ (items)
        assertEq(a[1], b[1])
        assertEq(a[1] === group, false)
        assertEq(a[1][2][0][1] === group[2][0][1], false)
        assertEq(codeLength(['=>', 2, [], 0]), 2)
        assertEq(codeLength(a), 0)
        assertEq(codeLength(b), 1)
    },
    // An entry of an `option` is a scope of its own: a node an entry and
    // the body both reach is a node of each, so each gets its own copy.
    optionalParameters: () => {
        const shared = /** @type {const} */ (['[]', [['arg', 0]]])
        const fn = /** @type {const} */ (['=>', 1, [data], ['[]', [shared, ['arg', 1]]], [shared, 2]])
        const copy = /** @type {Closure} */ (ownBodies(fn))
        assertOk(validateClosure(copy))
        assertStructurallySame(copy, fn)
        const [, , , body, option] = copy
        assert(body instanceof Array && body[0] === '[]' && option !== undefined)
        assert(body !== fn[3] && option[0] !== shared && body[1][0] !== shared)
        assert(body[1][0] !== option[0])
        assertEq(option[1], 2)
        // a group member's are copied with its body
        const group = /** @type {const} */ (['group', [], [[0, ['self', 1]], [1, ['arg', 1], [shared]]]])
        const member = /** @type {GroupFunction} */ (ownBodies(['fn', group, 1]))
        assertOk(validateClosure(member))
        assertStructurallySame(member, ['fn', group, 1])
        assert(member[1][2][1][2]?.[0] !== shared)
        assertEq(member[1][2][0].length, 2)
    },
    ownBodies: {
        // A reference map holding entries is copied as the calls it is:
        // its key is the array it was, where the value holds it again.
        referenceMap: () => {
            const key = /** @type {const} */ (['[]', [1]])
            const map = /** @type {const} */ (['.', ['()', ['refMap'], [key, ['=>', 0, [], 7]]], 1])
            const copy = ownBodies(['[]', [map, key, map]])
            assertStructurallySame(copy, ['[]', [map, key, map]])
            assert(copy instanceof Array && copy[0] === '[]')
            const [first, held, second] = copy[1]
            assert(first !== map && first === second)
            assert(first instanceof Array && first[0] === '.')
            assertEq(first[1][2][0], held)
        },
        // What has no items and no body is the value itself.
        leaves: () => {
            for (const value of [null, false, 0, -0, '', '=>', 1n]) {
                assertEq(Object.is(ownBodies(value), value), true)
            }
            const entry = /** @type {const} */ (['entry'])
            const builtIn = /** @type {const} */ (['Object.is'])
            assertEq(ownBodies(undefinedValue), undefinedValue)
            assertEq(ownBodies(entry), entry)
            assertEq(ownBodies(builtIn), builtIn)
        },
        // Sharing within a body is kept, distinct nodes stay distinct, and
        // no node is the template's or another function's.
        bodyScopesAndSharing: () => {
            const operation = /** @type {const} */ (['+', ['arg', 0], 1])
            const left = /** @type {const} */ (['[]', []])
            const right = /** @type {const} */ (['[]', []])
            const template = /** @type {const} */ (['[]', [operation, operation, left, right]])
            const expected = /** @type {const} */ (['[]', [
                ['+', ['arg', 0], 1], ['+', ['arg', 0], 1], ['[]', []], ['[]', []],
            ]])
            const made = /** @type {const} */ (['[]', [func(1, [], template), func(1, [], template)]])
            const [, [first, second]] = /** @type {readonly ['[]', readonly [Closure, Closure]]} */ (ownBodies(made))
            assertEq(Object.is(first, second), false)
            assertStructurallySame(first[3], expected)
            assertStructurallySame(second[3], expected)
            assertStructurallySame(template, expected)
            const originalArrays = arrays(template)
            const firstArrays = arrays(first[3])
            const secondArrays = arrays(second[3])
            for (const node of firstArrays) { assertEq(originalArrays.includes(node), false) }
            for (const node of secondArrays) {
                assertEq(originalArrays.includes(node), false)
                assertEq(firstArrays.includes(node), false)
            }
            // Structural assertions establish this shape; the type Exp does
            // not retain the template's particular tuple type.
            const copied = /** @type {typeof template} */ (first[3])
            assertEq(copied[1][0], copied[1][1])
            assertEq(Object.is(copied[1][2], copied[1][3]), false)
            // the value given is left as it was
            assertEq(made[1][0][3], template)
            assertEq(template[1][0], operation)
            assertEq(template[1][2], left)
        },
        // A function made by a body shares that body's code, which the
        // analysis reads in each; with bodies of their own, the maker and
        // what it made share no node.
        nestedFunctions: () => {
            const inner = /** @type {const} */ (['[]', [['frame', 0], ['arg', 0]]])
            const template = /** @type {const} */ (['=>', 1, [['arg', 0]], inner])
            const maker = func(1, [], template)
            const made = func(1, [data], inner)
            const again = func(1, [data], inner)
            const graph = /** @type {const} */ (['[]', [data, maker, made, again]])
            assertEq(assertOk(validateClosure(graph)), graph)
            const [, [captured, ownMaker, ownMade, ownAgain]] = /** @type {readonly ['[]', readonly [EdagValue, Closure, Closure, Closure]]} */ (ownBodies(graph))
            assertStructurallySame(ownMaker[3], template)
            assertStructurallySame(ownMade[3], inner)
            for (const node of arrays(ownMade[3])) {
                assertEq(arrays(ownMaker[3]).includes(node), false)
                assertEq(arrays(ownAgain[3]).includes(node), false)
            }
            // evaluated captures are values: answered once, and shared
            assertStructurallySame(captured, data)
            assertEq(ownMade[2][0], captured)
            assertEq(ownAgain[2][0], captured)
            const owned = ownBodies(graph)
            assertEq(assertOk(validateClosure(owned)), owned)
        },
        // One value reached twice is one value; two equal values are two.
        identity: () => {
            const fn = func(0, [data], ['frame', 0])
            const twin = /** @type {const} */ (['[]', ['+', 1, 2]])
            const value = /** @type {const} */ (['{}', [[':', 'a', fn], [':', 'b', fn], [':', 'c', data], [':', 'd', twin], [':', 'e', ['[]', [record, record]]]]])
            const [, properties] = /** @type {ValueObject} */ (ownBodies(value))
            assertStructurallySame(properties.map(([, key]) => key), ['a', 'b', 'c', 'd', 'e'])
            const [a, b, c, d, e] = properties.map(([, , item]) => item)
            assertEq(a, b)
            assertEq(Object.is(a, fn), false)
            assertEq(/** @type {Closure} */ (a)[2][0], c)
            assertStructurallySame(c, data)
            assertStructurallySame(d, twin)
            assertEq(Object.is(c, d), false)
            const [, [first, second]] = /** @type {readonly ['[]', readonly [ValueObject, ValueObject]]} */ (e)
            assertEq(first, second)
            assertEq(first[1][0][2], c)
        },
    },
}
