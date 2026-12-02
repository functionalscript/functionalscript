/**
 * Object construction normalizes ordered properties, decodes spreads and
 * preserves field values.
 *
 * @import { EdagValue, Property } from '../types.ts'
 */

import { assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { object, objectOf } from './module.f.js'

/** @type {(key: string, value: EdagValue) => Property} */
const field = (key, value) => [':', key, value]

const undefinedValue = /** @type {const} */ (['undefined'])
const data = /** @type {const} */ (['[]', ['+', 1, 2]])
const record = /** @type {const} */ (['{}', [[':', 'value', data]]])
const func = /** @type {const} */ (['=>', 0, [data], ['throw', 'body remains code']])

/** Checks enumeration order and exact field values, including NaN and signed zero. @type {(items: Parameters<typeof object>[0], expected: readonly Property[]) => void} */
const expectProperties = (items, expected) => {
    const [tag, actual] = object(items)
    assertEq(tag, '{}')
    assertEq(actual.length, expected.length)
    for (let i = 0; i < expected.length; i += 1) {
        const [propertyTag, key, value] = actual[Number(i)]
        const [, expectedKey, expectedValue] = expected[Number(i)]
        assertEq(propertyTag, ':')
        assertEq(key, expectedKey)
        assertEq(Object.is(value, expectedValue), true)
    }
}

export const proof = {
    // Evaluated properties as they were written: a key written again keeps
    // its first place and takes the later value, and integer keys come
    // first in ascending order.
    objectOf: () => {
        assertStructurallySame(objectOf([]), ['{}', []])
        assertStructurallySame(objectOf([[':', 'b', 1], [':', 'a', 2], [':', 'b', 3]]), ['{}', [[':', 'b', 3], [':', 'a', 2]]])
        assertStructurallySame(objectOf([[':', 'x', 1], [':', '10', 2], [':', '2', 3]]), ['{}', [[':', '2', 3], [':', '10', 2], [':', 'x', 1]]])
        const held = /** @type {const} */ (['[]', [1]])
        assertEq(objectOf([[':', 'a', held]])[1][0][2], held)
    },
    empty: () => {
        expectProperties([], [])
        expectProperties([
            ['...', ['{}', []]],
            ['...', ['[]', []]],
            ['...', ''],
        ], [])
    },
    ordinaryFields: () => {
        /** @type {readonly EdagValue[]} */
        const values = [
            null, undefinedValue, false, true, 0, -0, NaN, Infinity, -Infinity,
            '', 'undefined', '=>', '[]', '{}', '...', 0n, 1n, -1n,
            ['[]', []], ['{}', []], ['=>', 0, [], 0], data, record, func,
        ]
        expectProperties(
            values.map((value, i) => field(`key${i}`, value)),
            values.map((value, i) => /** @type {const} */ ([':', `key${i}`, value])),
        )
    },
    decodedSpreads: () => {
        expectProperties([['...', record]], record[1])
        const source = /** @type {const} */ (['[]', [data, record, func, undefinedValue]])
        expectProperties([['...', source]], [
            [':', '0', data], [':', '1', record], [':', '2', func], [':', '3', undefinedValue],
        ])
    },
    ignoredSpreads: () => {
        /** @type {readonly EdagValue[]} */
        const values = [
            null, undefinedValue, false, true, 0, -0, NaN, Infinity, -Infinity,
            0n, 1n, -1n, ['=>', 0, [], 0], func,
        ]
        for (const value of values) {
            expectProperties([['...', value]], [])
        }
        expectProperties([field('kept', data), ['...', func]], [[':', 'kept', data]])
    },
    stringCodeUnits: () => {
        expectProperties([['...', 'a😀b']], [
            [':', '0', 'a'], [':', '1', '\ud83d'], [':', '2', '\ude00'], [':', '3', 'b'],
        ])
        expectProperties([['...', '\ud800x\udc00']], [
            [':', '0', '\ud800'], [':', '1', 'x'], [':', '2', '\udc00'],
        ])
        expectProperties([['...', '=>']], [[':', '0', '='], [':', '1', '>']])
    },
    normalization: () => {
        expectProperties([
            field('b', data), field('10', 10), field('a', 1), field('2', 2), field('b', record),
        ], [[':', '2', 2], [':', '10', 10], [':', 'b', record], [':', 'a', 1]])
        expectProperties([
            field('4294967295', data), field('01', 1), field('-0', -0),
            field('4294967294', record), field('0', 0),
        ], [
            [':', '0', 0], [':', '4294967294', record],
            [':', '4294967295', data], [':', '01', 1], [':', '-0', -0],
        ])
    },
    mixedSpreads: () => {
        const source = /** @type {const} */ (['{}', [[':', 'x', data], [':', 'b', func]]])
        expectProperties([
            field('x', 0), field('a', 1), ['...', source], field('b', record),
            ['...', ['[]', ['array', data]]],
            ['...', 'ab'], field('0', func), field('z', undefinedValue),
        ], [
            [':', '0', func], [':', '1', 'b'], [':', 'x', data],
            [':', 'a', 1], [':', 'b', record], [':', 'z', undefinedValue],
        ])
    },
    specialKeys: () => {
        expectProperties([
            field('__proto__', data), field('constructor', func), field('toString', 'data'),
            field('', undefinedValue), field('__proto__', record),
        ], [
            [':', '__proto__', record], [':', 'constructor', func],
            [':', 'toString', 'data'], [':', '', undefinedValue],
        ])
    },
    freshIdentity: () => {
        assertEq(Object.is(object([]), object([])), false)
        const source = /** @type {const} */ (['{}', [[':', 'data', data], [':', 'func', func]]])
        /** @type {Parameters<typeof object>[0]} */
        const items = [['...', source]]
        const first = object(items)
        const second = object(items)
        assertEq(Object.is(first, source), false)
        assertEq(Object.is(second, source), false)
        assertEq(Object.is(first, second), false)
        const [, firstProperties] = first
        const [, secondProperties] = second
        for (let i = 0; i < source[1].length; i += 1) {
            const [, , value] = source[1][Number(i)]
            assertEq(firstProperties[Number(i)][2], value)
            assertEq(secondProperties[Number(i)][2], value)
        }
    },
}
