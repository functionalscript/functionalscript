import { assertEq, assertStructurallySame } from '../../../../asserts/module.f.js'
import {
    find, findIndex, flatMap, includes, indexOf, map, reduceFrom, reduceRightFrom, slice, sliceFrom, some,
    concatMethod, findIndexMethod, findLastIndexMethod, findLastMethod, findMethod, flatMapMethod, flatMethod, includesMethod,
    indexOfMethod, joinMethod, lastIndexOfMethod, mapMethod, reduceMethod, reduceRightMethod, sliceMethod, someMethod, toReversedMethod,
    toSortedMethod, toSplicedMethod, withMethod,
} from './module.f.js'
import { all, f, ownReads, readArgLists, readStrings, throwingString } from '../testlib.f.js'

/** Arrays that the read members run over. @type {readonly unknown[]} */
const readArrays = [[], [1, NaN, 'a', -0, null, undefined, [2, [3, [4]]], 'a', 0], [[], [[]], 'b']]

/** @typedef {(o: unknown, args: readonly unknown[]) => unknown} Method */

/** @typedef {(o: any, args: readonly unknown[]) => unknown} Twin */

/** The read members of arrays: each with its twin in JavaScript and its receivers. @type {readonly (readonly [Method, Twin, readonly unknown[]])[]} */
const arrayReads = [
    [includesMethod, (o, xs) => o.includes(...xs), [...readArrays, ...readStrings]],
    [indexOfMethod, (o, xs) => o.indexOf(...xs), [...readArrays, ...readStrings]],
    [lastIndexOfMethod, (o, xs) => o.lastIndexOf(...xs), [...readArrays, ...readStrings]],
    [sliceMethod, (o, xs) => o.slice(...xs), [...readArrays, ...readStrings]],
    [concatMethod, (o, xs) => o.concat(...xs), [...readArrays, ...readStrings]],
    [joinMethod, (o, xs) => o.join(...xs), readArrays],
    [flatMethod, (o, xs) => o.flat(...xs), readArrays],
    [toReversedMethod, (o, xs) => o.toReversed(...xs), readArrays],
    [toSplicedMethod, (o, xs) => o.toSpliced(...xs), readArrays],
]

/** Items of every kind that `toSorted` orders. @type {readonly unknown[]} */
const sortMixed = [3, undefined, 1, 'b', 'a', [2], 10, 2, undefined, -0, 0, null, 'B', '\u{1F600}', '\uffff', true]

/** Numbers that `toSorted` orders. @type {readonly number[]} */
const sortNumbers = [5, 4, 3, 2, 1, 0, -1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1.5, -Infinity, Infinity]

/** Comparisons of any items, and none. @type {readonly (((x: any, y: any) => unknown) | undefined)[]} */
const anyComparisons = [undefined, () => 0, () => NaN, (x, y) => String(x).length - String(y).length]

/** Comparisons of numbers. @type {readonly ((x: any, y: any) => unknown)[]} */
const numericComparisons = [(x, y) => x - y, (x, y) => y - x, (x, y) => x < y ? -1 : x > y ? 1 : 0, (x, y) => String(y - x)]

/** Pairs whose sort shows stability: equal by the first item. @type {readonly unknown[]} */
const sortPairs = [[2, 'a'], [1, 'b'], [2, 'c'], [1, 'd'], [0, 'e'], [2, 'f'], [1, 'g']]

/** Compares two pairs by their first items. @type {(x: any, y: any) => number} */
const byFirst = (x, y) => x[0] - y[0]

/** An object whose own members have the names of the callbacks' and answer their arguments. */
const ownCalls = /** @type {const} */ ({ map: all, flatMap: all, some: all, find: all, findIndex: all, findLast: all, findLastIndex: all, reduce: all, reduceRight: all })

export const proof = {
    // Each member function of the specification with a body in L1 is JavaScript's for an array, given the arguments as an array,
    // and the call of the receiver's own member for an object.
    memberFunctions: () => {
        /** @type {readonly unknown[]} */
        const none = []
        /** @type {readonly unknown[]} */
        const list = [10, 'b', null, [30, [40]], [], 'b']
        /** Callbacks of every kind of answer, and one that reads the array it is given. @type {readonly ((x: unknown, i: number, a: unknown) => unknown)[]} */
        const callbacks = [() => true, () => 0, x => x, (_, i) => i % 2, (_, i, a) => a === list && i < 2, x => x === 'b']
        for (const xs of [list, none]) {
            for (const g of callbacks) {
                assertStructurallySame(mapMethod(xs, [g]), xs.map(g))
                assertStructurallySame(flatMapMethod(xs, [g]), xs.flatMap(g))
                assertEq(someMethod(xs, [g]), xs.some(g))
                assertEq(findMethod(xs, [g]), xs.find(g))
                assertEq(findIndexMethod(xs, [g]), xs.findIndex(g))
                assertEq(findLastMethod(xs, [g]), xs.findLast(g))
                assertEq(findLastIndexMethod(xs, [g]), xs.findLastIndex(g))
            }
        }
        /** Folds of every kind of answer. @type {readonly ((s: unknown, x: unknown, i: number, a: unknown) => unknown)[]} */
        const folds = [(s, x) => [s, x], (s, _, i, a) => [s, i, a === list], s => s]
        for (const g of folds) {
            assertStructurallySame(reduceMethod(list, [g]), list.reduce(g))
            assertStructurallySame(reduceRightMethod(list, [g]), list.reduceRight(g))
            for (const xs of [list, none]) {
                for (const initial of [undefined, 0, 'i']) {
                    assertStructurallySame(reduceMethod(xs, [g, initial]), xs.reduce(g, initial))
                    assertStructurallySame(reduceRightMethod(xs, [g, initial]), xs.reduceRight(g, initial))
                }
            }
        }
        // an object's own member is called, with the arguments as passed
        for (const [method, name] of /** @type {const} */ ([
            [mapMethod, 'map'], [flatMapMethod, 'flatMap'], [someMethod, 'some'], [findMethod, 'find'], [findIndexMethod, 'findIndex'],
            [findLastMethod, 'findLast'], [findLastIndexMethod, 'findLastIndex'], [reduceMethod, 'reduce'], [reduceRightMethod, 'reduceRight'],
        ])) {
            assertStructurallySame(method(ownCalls, [1, undefined]), [1, undefined], name)
            assertStructurallySame(method(ownCalls, []), [], name)
        }
    },
    // The member functions without a callback: arrays and strings, each argument list against JavaScript's.
    readFunctions: () => {
        for (const [method, twin, receivers] of arrayReads) {
            for (const r of receivers) {
                for (const xs of readArgLists) {
                    assertStructurallySame(method(r, xs), twin(r, xs), `${String(r)} ${String(xs)}`)
                }
            }
        }
        // `with` inside the array, from either end
        for (const xs of [[0, 'x'], [-1], [8, 1], [-9], ['1', 2], [-0.5, 3], [NaN, 4]]) {
            const r = /** @type {readonly unknown[]} */ (readArrays[1])
            assertStructurallySame(withMethod(r, xs), r.with(Number(xs[0]), xs[1]))
        }
        // an object's own member is called, with the arguments as passed
        for (const [method] of arrayReads) {
            assertStructurallySame(method(ownReads, [1, undefined]), [1, undefined])
        }
        assertStructurallySame(withMethod(ownReads, []), [])
        assertStructurallySame(toSortedMethod(ownReads, [1, undefined]), [1, undefined])
    },
    // The bodies that take the arguments one by one answer as JavaScript's do, and call an object's own member with exactly those.
    oneByOne: () => {
        const list = /** @type {readonly unknown[]} */ ([10, 'b', null, [30, [40]], [], 'b'])
        /** The answers of one callback. @type {readonly (readonly [string, (o: unknown, f: unknown) => unknown, (o: readonly unknown[], g: (x: unknown, i: number, a: unknown) => unknown) => unknown])[]} */
        const callbacks = [
            ['map', map, (o, g) => o.map(g)], ['flatMap', flatMap, (o, g) => o.flatMap(g)], ['some', some, (o, g) => o.some(g)],
            ['find', find, (o, g) => o.find(g)], ['findIndex', findIndex, (o, g) => o.findIndex(g)],
        ]
        for (const [name, method, twin] of callbacks) {
            for (const g of /** @type {readonly ((x: unknown, i: number, a: unknown) => unknown)[]} */ ([() => true, () => 0, x => x, (_, i) => i % 2, (_, i, a) => a === list && i > 2])) {
                for (const xs of [list, []]) { assertStructurallySame(method(xs, g), twin(xs, g), name) }
            }
            assertStructurallySame(method(ownCalls, undefined), [undefined], name)
        }
        /** @type {(s: unknown, x: unknown, i: number, a: unknown) => unknown} */
        const g = (s, x, i, a) => [s, x, i, a === list]
        for (const initial of [undefined, 0]) {
            assertStructurallySame(reduceFrom(list, g, initial), list.reduce(g, initial))
            assertStructurallySame(reduceRightFrom(list, g, initial), list.reduceRight(g, initial))
            assertStructurallySame(reduceFrom([], g, initial), initial)
        }
        assertStructurallySame(reduceFrom(ownCalls, 1, undefined), [1, undefined])
        assertStructurallySame(reduceRightFrom(ownCalls, 1, undefined), [1, undefined])
        for (const o of /** @type {readonly any[]} */ ([...readArrays, ...readStrings])) {
            for (const x of [undefined, 'a', 1, -2, NaN, null, 'b']) {
                assertEq(includes(o, x), o.includes(x))
                assertEq(indexOf(o, x), o.indexOf(x))
                assertStructurallySame(sliceFrom(o, x), o.slice(x))
                assertStructurallySame(slice(o, x, undefined), o.slice(x, undefined))
                assertStructurallySame(slice(o, 1, x), o.slice(1, x))
            }
        }
        assertStructurallySame(includes(ownReads, undefined), [undefined])
        assertStructurallySame(indexOf(ownReads, 1), [1])
        assertStructurallySame(sliceFrom(ownReads, 1), [1])
        assertStructurallySame(slice(ownReads, 1, undefined), [1, undefined])
    },
    // `toSorted`: by strings, by consistent comparisons (an inconsistent one sorts as the engine likes), stable, `undefined` last, against JavaScript's.
    toSorted: () => {
        for (const [a, cs] of /** @type {const} */ ([[[], anyComparisons], [[1], anyComparisons], [[undefined], anyComparisons], [sortMixed, anyComparisons], [sortNumbers, [...anyComparisons, ...numericComparisons]]])) {
            for (const c of cs) {
                assertStructurallySame(toSortedMethod(a, c === undefined ? [] : [c]), a.toSorted(/** @type {any} */ (c)))
                assertStructurallySame(toSortedMethod(a, [c]), a.toSorted(/** @type {any} */ (c)))
            }
        }
        assertStructurallySame(toSortedMethod(sortPairs, [byFirst]), sortPairs.toSorted(byFirst))
        // A lone item is not made a string, as nothing compares it (NaNVM's `a_lone_element_is_not_converted`).
        assertStructurallySame(toSortedMethod([throwingString], []), [throwingString])
        assertStructurallySame(toSortedMethod([undefined, throwingString], []), [throwingString, undefined])
    },
    // Each throw is JavaScript's, with NaNVM's text.
    throw: {
        // a callback that is no function, even for an empty array, an empty fold with no initial value, and a receiver with no such member
        mapNoFunction: () => { mapMethod([], [1]) },
        mapOneNoFunction: () => { map([], 1) },
        mapOneString: () => { map('ab', f) },
        reduceFromNoFunction: () => { reduceFrom([], 1, 0) },
        mapNoArgument: () => { mapMethod([1], []) },
        flatMapNoFunction: () => { flatMapMethod([], [null]) },
        someNoFunction: () => { someMethod([], [{}]) },
        findLastNoFunction: () => { findLastMethod([1], ['f']) },
        reduceEmpty: () => { reduceMethod([], [f]) },
        reduceRightEmpty: () => { reduceRightMethod([], [f]) },
        reduceNoFunction: () => { reduceMethod([1], [1, 0]) },
        mapString: () => { mapMethod('ab', [f]) },
        findNumber: () => { findMethod(1, [f]) },
        // `with` outside the array, a string's member of an array, an array's member of a string, and a receiver with no such member
        withPast: () => { withMethod([1], [1, 0]) },
        withBefore: () => { withMethod([1], [-2, 0]) },
        withEmpty: () => { withMethod([], []) },
        joinString: () => { joinMethod('ab', []) },
        includesNumber: () => { includesMethod(1, [1]) },
        sliceNull: () => { sliceMethod(null, []) },
        sliceBigint: () => { sliceMethod([1], [0n]) },
        toSortedComparison: () => { toSortedMethod([], [1]) },
        toSortedThrows: () => { toSortedMethod([1, 2], [() => { throw 'c' }]) },
        toSortedStrings: () => { toSortedMethod([throwingString, throwingString], []) },
    },
}
