/**
 * A host value is written out as the evaluated EDAG it is: data by its own
 * enumerable properties, functions by their descriptions, and sharing by
 * reference.
 *
 * @import { EdagValue, Array as EdagArray, Closure as EdagClosure, GroupFunction as EdagGroupFunction } from '../value/types.ts'
 * @import { Value, Function as HostFunction, Group } from './types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { isArray } from '../../types/array/module.f.js'
import { empty } from '../../types/ref_map/module.f.js'
import { validateClosure } from '../value/closure/module.f.js'
import { toData, toEdag } from './module.f.js'

/** The items of a value written as an array. @type {(value: Value) => readonly EdagValue[]} */
const items = value => /** @type {EdagArray} */ (toEdag(value))[1]

export const proof = /** @type {const} */ ({
    primitives: () => {
        for (const value of [null, false, true, 0, -0, NaN, Infinity, '', 'undefined', '[]', 0n, -1n]) {
            assert(Object.is(toEdag(value), value))
        }
        assertStructurallySame(toEdag(undefined), ['undefined'])
    },
    data: () => {
        assertStructurallySame(toEdag([]), ['[]', []])
        assertStructurallySame(toEdag({}), ['{}', []])
        assertStructurallySame(toEdag([1, undefined, [null], { a: 'x' }]),
            ['[]', [1, ['undefined'], ['[]', [null]], ['{}', [[':', 'a', 'x']]]]])
    },
    // an object's own enumerable properties in the host's order: integer
    // keys first and ascending, and `__proto__` a data key like another
    properties: () => {
        const value = Object.fromEntries([['b', 1], ['__proto__', 2], ['1', 3], ['a', undefined], ['0', 4]])
        assertStructurallySame(toEdag(value),
            ['{}', [[':', '0', 4], [':', '1', 3], [':', 'b', 1], [':', '__proto__', 2], [':', 'a', ['undefined']]]])
    },
    // what the walk writes is what `toData` reads back, and a function is refused
    dataRoundTrip: () => {
        const shared = /** @type {const} */ ([1, { a: [undefined, 2n] }])
        const value = /** @type {const} */ ({ x: shared, y: [shared, 'text', null], 0: -0 })
        const back = assertOk(toData(value))
        assertStructurallySame(back, value)
        const { x, y } = /** @type {{ readonly x: unknown, readonly y: readonly unknown[] }} */ (back)
        assertEq(x, y[0])
        assertError(toData([() => ['=>', 0, [], 1]]))
    },
    // one host value is one node; two equal ones are two
    sharing: () => {
        const one = /** @type {const} */ ([1])
        const twin = /** @type {const} */ ([1])
        const record = /** @type {const} */ ({ one })
        const [a, b, c, d, e] = items([one, one, twin, record, record])
        assertEq(a, b)
        assert(a !== c)
        assertStructurallySame(a, c)
        assertEq(d, e)
        assertStructurallySame(d, ['{}', [[':', 'one', ['[]', [1]]]]])
        assertEq(/** @type {readonly ['{}', readonly (readonly [':', string, EdagValue])[]]} */ (d)[1][0][2], a)
        // nothing is kept between two walks
        assert(toEdag(one) !== toEdag(one))
    },
    closures: () => {
        const captured = /** @type {const} */ ([1])
        const body = /** @type {const} */ (['[]', [['frame', 0], ['arg', 0]]])
        /** @type {HostFunction} */
        const fn = () => ['=>', 1, [captured, undefined], body]
        /** @type {HostFunction} */
        const twin = () => ['=>', 1, [captured, undefined], body]
        const [a, b, c, data] = /** @type {readonly [EdagClosure, EdagClosure, EdagClosure, EdagValue]} */ (items([fn, fn, twin, captured]))
        assertStructurallySame(a, ['=>', 1, [['[]', [1]], ['undefined']], body])
        // a function is its reference: one written once, two written twice
        assertEq(a, b)
        assert(a !== c)
        // the body is the code it was made from, and a capture is a value
        assertEq(a[3], body)
        assertEq(c[3], body)
        assertEq(a[2][0], data)
        assertEq(c[2][0], data)
        assertOk(validateClosure(a))
    },
    // every member written out of one group names one group
    groups: () => {
        const captured = /** @type {const} */ ({ a: 1 })
        /** @type {Group} */
        const group = ['group', [captured], [[0, ['self', 1]], [1, ['frame', 0]]]]
        /** @type {HostFunction} */
        const first = () => ['fn', group, 0]
        /** @type {HostFunction} */
        const second = () => ['fn', group, 1]
        const [a, b, data] = /** @type {readonly [EdagGroupFunction, EdagGroupFunction, EdagValue]} */ (items([first, second, captured]))
        assertStructurallySame(a, ['fn', ['group', [['{}', [[':', 'a', 1]]]], group[2]], 0])
        assertEq(b[2], 1)
        assertEq(a[1], b[1])
        assertEq(a[1][1][0], data)
        assertEq(a[1][2], group[2])
        assertOk(validateClosure(toEdag([first, second])))
        // the group's own array reached as data is data, whichever comes
        // first: a group is no value, and is kept apart from the values
        for (const order of [[group, first], [first, group]]) {
            const written = items(order)
            const [fn] = /** @type {readonly EdagGroupFunction[]} */ (written.filter(item => isArray(item) && item[0] === 'fn'))
            const [data] = written.filter(item => item !== fn)
            assertStructurallySame(fn[1], ['group', [['{}', [[':', 'a', 1]]]], group[2]])
            assertStructurallySame(data, ['[]', ['group', ['[]', [['{}', [[':', 'a', 1]]]]], ['[]', [['[]', [0, ['[]', ['self', 1]]]], ['[]', [1, ['[]', ['frame', 0]]]]]]]])
        }
    },
    // a closure with optional parameters keeps their defaults, as its body
    optional: () => {
        const body = /** @type {const} */ (['[]', [['frame', 0], ['arg', 1]]])
        const option = /** @type {const} */ ([['frame', 0]])
        const written = /** @type {EdagClosure} */ (toEdag(() => ['=>', 1, [[1]], body, option]))
        assertStructurallySame(written, ['=>', 1, [['[]', [1]]], body, option])
        assert(written[3] === body && written[4] === option)
        assertOk(validateClosure(written))
    },
    // a function with no captures and no body is the node that names it
    named: () => {
        for (const node of /** @type {const} */ ([['entry'], ['hasEntry'], ['structEq'], ['slice'], ['charCodeAt'], ['Object.is']])) {
            assertStructurallySame(toEdag(() => node), node)
        }
        // two functions of one name are two nodes, and one is one
        const node = /** @type {const} */ (['entry'])
        /** @type {HostFunction} */
        const one = () => node
        /** @type {HostFunction} */
        const other = () => node
        const [a, b, c] = items([one, one, other])
        assertEq(a, b)
        assert(a !== c)
    },
    // the empty map is the built-in; a map holding entries is the write
    // that made it, over the map it was made from
    referenceMaps: () => {
        const key = /** @type {const} */ ([1])
        /** @type {HostFunction} */
        const none = () => ['refMap', empty]
        const [, one] = empty(key, 'a')
        /** @type {HostFunction} */
        const first = () => ['refMap', one, none, key, 'a']
        const [, two] = one(none, undefined)
        /** @type {HostFunction} */
        const second = () => ['refMap', two, first, key, [key]]
        assertStructurallySame(toEdag(none), ['refMap'])
        const [k, a, b] = items([key, first, second])
        assertStructurallySame(a, ['.', ['()', ['refMap'], [['[]', [1]], 'a']], 1])
        assertStructurallySame(b, ['.', ['()', a, [k, ['[]', [k]]]], 1])
        // the map it was made from and its key are the nodes already written
        const [, [, from, [written]]] = /** @type {readonly ['.', readonly ['()', EdagValue, readonly [EdagValue, EdagValue]], 1]} */ (b)
        assertEq(from, a)
        assertEq(written, k)
    },
})
