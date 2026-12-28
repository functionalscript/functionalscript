/**
 * The host proof of every export of [L1](../../../wasm/runtime/l1/module.f.js),
 * lowered from its text as one module over the runtime and the table of
 * its errors, as [the lowering's own](../proof.mjs) runs a few of them:
 * each runs on the host's WebAssembly engine against L1's own function, on
 * the values of the parity table, answers what it answers, and throws what
 * it throws.
 *
 * @import { StringMap } from '../../../types/object/types.ts'
 * @import { Module } from '../../types.ts'
 * @import { _Twin, _Value } from '../../wasm/types.ts'
 */

import { readFileSync } from 'node:fs'
import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import {
    find as l1Find, findIndex as l1FindIndex, flatMap as l1FlatMap, includes as l1Includes, indexOf as l1IndexOf, map as l1Map, reduceFrom, reduceRightFrom,
    slice as l1Slice, sliceFrom, some as l1Some, startsWith as l1StartsWith,
    add, at as l1At, bigInt, bitwiseAnd, bitwiseNot, bitwiseOr, bitwiseXor, shiftLeft, unsignedShiftRight, call as l1Call, charCodeAt, entry as l1Entry, every, filter,
    hasEntry as l1HasEntry, mapMethod, flatMapMethod, someMethod, findMethod, findIndexMethod, findLastMethod, findLastIndexMethod, reduceMethod, reduceRightMethod,
    includesMethod, indexOfMethod, lastIndexOfMethod, sliceMethod, concatMethod, joinMethod, flatMethod, withMethod, toReversedMethod, toSplicedMethod, charAtMethod,
    codePointAtMethod, substringMethod, startsWithMethod, endsWithMethod, toSortedMethod, replaceMethod, replaceAllMethod, splitMethod, repeatMethod, padStartMethod,
    padEndMethod, trimMethod, trimStartMethod, trimEndMethod, isWellFormedMethod, toWellFormedMethod, toUpperCaseMethod, toLowerCaseMethod, toFixedMethod,
    toExponentialMethod, toPrecisionMethod, toStringMethod, inOperator, refMapRead, refMapWrite, requireObjectCoercible, structEq as l1StructEq, objectKeys, objectValues,
    objectEntries, objectFromEntries, objectIs, numberIsFinite, numberIsNaN, numberIsInteger, numberIsSafeInteger, mathAbs, mathClz32, mathImul, mathLog2, mathSqrt,
    mathTrunc, mathFloor, mathCeil, mathRound, mathFround, mathMax, mathMin, encodeUriComponent, fromCharCode, tryFold, toIntegerOrInfinity, divide, functionText, get as
    l1GetFn, getOther, greaterThan, greaterThanOrEqual, lessThan, lessThanOrEqual, exponentiate, multiply, negate, number, objectSpread, remainder, shiftRight, strictEquals,
    stringEquals, stringIndex, stringLess, subtract, toBoolean, toIterable, toNumber, toNumeric, toPrimitive, toPropertyKey, toString as l1ToString, typeOf,
} from '../../../wasm/runtime/l1/module.f.js'
import { keySources, value, withFunction } from '../../../wasm/runtime/l1/parity/testlib.mjs'
import { lifetime } from '../../lifetime/module.f.js'
import { print } from '../../print/module.f.js'
import { held, run } from '../../wasm/testlib.mjs'
import { readL1 } from '../bundle/module.mjs'
import { errorTable } from '../link/module.f.js'
import { linkAlone, lower } from '../module.f.js'
import { l1Runtime, l1Whole } from './module.f.js'
import { sourceOf } from './source/module.f.js'

/** L1's error table, read from its text. */
const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(new URL('../../../wasm/runtime/l1/error/module.f.js', import.meta.url), 'utf8'))).fast))

/** The owned stage of every export of L1, over the runtime and the table; with `alone`, linked first to run on its own. @type {(alone?: boolean) => Module} */
const fromL1Whole = (alone = false) => {
    const { fast, imports } = assertOk(readL1())
    const m = assertOk(lower(l1Whole, l1Runtime(errors))(fast, imports))
    return assertOk(lifetime(alone ? assertOk(linkAlone()(m)) : m))
}

/** A fold step that adds the item to the state. @type {(x: unknown, s: unknown) => readonly unknown[]} */
const foldSum = (x, s) => [false, /** @type {number} */ (s) + /** @type {number} */ (x)]

/** A fold step that stops at the first item above 2, else counts. @type {(x: unknown, s: unknown) => readonly unknown[]} */
const foldStop = (x, s) => /** @type {number} */ (x) > 2 ? [true, ['found', x, s]] : [false, /** @type {number} */ (s) + 1]

/** A fold's completion that tags its last state. @type {(s: unknown) => unknown} */
const foldDone = s => ['done', s]
export const proof = {
    // Every export of L1, lowered from its text as one module: each answers
    // what L1's own answers on the values of the parity table.
    l1Whole: () => {
        const m = fromL1Whole()
        assertEq([...m.exports].toSorted().join(' '), Object.keys(l1Whole).toSorted().join(' '))
        const text = print({ ...m, imports: [] })
        assert(text.includes('fn toPropertyKey('))
    },
    l1WholeRun: () => {
        /** @type {(f: (...xs: readonly unknown[]) => unknown) => _Twin} */
        const boxed = f => xs => ({ any: f(...xs.map(held)) })
        /** @type {(f: (...xs: readonly unknown[]) => _Value) => _Twin} */
        const plain = f => xs => f(...xs.map(held))
        /** @type {StringMap<_Twin>} */
        const twins = {
            typeOf: boxed(typeOf),
            toBoolean: plain(toBoolean),
            stringEquals: plain(stringEquals),
            stringLess: plain(stringLess),
            strictEquals: plain(strictEquals),
            stringIndex: plain(stringIndex),
            functionText: boxed(functionText),
            toPrimitive: ([v, preferString]) => ({ any: toPrimitive(held(v), preferString === true) }),
            toNumber: plain(toNumber),
            toNumeric: boxed(toNumeric),
            number: plain(number),
            toString: boxed(l1ToString),
            toPropertyKey: boxed(toPropertyKey),
            add: boxed(add),
            subtract: boxed(subtract),
            multiply: boxed(multiply),
            divide: boxed(divide),
            remainder: boxed(remainder),
            shiftRight: boxed(shiftRight),
            bitwiseAnd: boxed(bitwiseAnd),
            bitwiseOr: boxed(bitwiseOr),
            bitwiseXor: boxed(bitwiseXor),
            shiftLeft: boxed(shiftLeft),
            unsignedShiftRight: boxed(unsignedShiftRight),
            exponentiate: boxed(exponentiate),
            bitwiseNot: boxed(bitwiseNot),
            bigInt: boxed(bigInt),
            negate: boxed(negate),
            lessThan: plain(lessThan),
            greaterThan: plain(greaterThan),
            lessThanOrEqual: plain(lessThanOrEqual),
            greaterThanOrEqual: plain(greaterThanOrEqual),
            get: boxed(l1GetFn),
            getOther: boxed(getOther),
            call: boxed(l1Call),
            toIterable: boxed(toIterable),
            objectSpread: boxed(objectSpread),
            toIntegerOrInfinity: ([x]) => toIntegerOrInfinity(/** @type {number} */ (x)),
            requireObjectCoercible: boxed(requireObjectCoercible),
            charCodeAt: boxed(charCodeAt),
            at: boxed(l1At),
            every: boxed(every),
            filter: boxed(filter),
            find: boxed(l1Find),
            findIndex: boxed(l1FindIndex),
            flatMap: boxed(l1FlatMap),
            includes: boxed(l1Includes),
            indexOf: boxed(l1IndexOf),
            map: boxed(l1Map),
            reduceFrom: boxed(reduceFrom),
            reduceRightFrom: boxed(reduceRightFrom),
            slice: boxed(l1Slice),
            sliceFrom: boxed(sliceFrom),
            some: boxed(l1Some),
            startsWith: boxed(l1StartsWith),
            ...Object.fromEntries(/** @type {const} */ ([mapMethod, flatMapMethod, someMethod, findMethod, findIndexMethod, findLastMethod, findLastIndexMethod, reduceMethod, reduceRightMethod,
                includesMethod, indexOfMethod, lastIndexOfMethod, sliceMethod, concatMethod, joinMethod, flatMethod, withMethod, toReversedMethod, toSplicedMethod, charAtMethod, codePointAtMethod, substringMethod, startsWithMethod, endsWithMethod, toSortedMethod,
                replaceMethod, replaceAllMethod, splitMethod, repeatMethod, padStartMethod, padEndMethod, trimMethod, trimStartMethod, trimEndMethod, isWellFormedMethod, toWellFormedMethod, toUpperCaseMethod, toLowerCaseMethod, toFixedMethod, toExponentialMethod, toPrecisionMethod, toStringMethod]).map(m => [m.name, boxed(m)])),
            entry: boxed(l1Entry),
            hasEntry: plain(l1HasEntry),
            structEq: plain(l1StructEq),
            refMapRead: boxed(refMapRead),
            refMapWrite: boxed(refMapWrite),
            objectKeys: boxed(objectKeys),
            objectValues: boxed(objectValues),
            objectEntries: boxed(objectEntries),
            objectFromEntries: boxed(objectFromEntries),
            objectIs: plain(objectIs),
            numberIsFinite: plain(numberIsFinite),
            numberIsNaN: plain(numberIsNaN),
            numberIsInteger: plain(numberIsInteger),
            numberIsSafeInteger: plain(numberIsSafeInteger),
            mathAbs: plain(mathAbs),
            mathTrunc: plain(mathTrunc),
            mathSqrt: plain(mathSqrt),
            inOperator: plain(inOperator),
            mathClz32: plain(mathClz32),
            mathImul: plain(mathImul),
            mathLog2: plain(mathLog2),
            mathFloor: plain(mathFloor),
            mathCeil: plain(mathCeil),
            mathRound: plain(mathRound),
            mathFround: plain(mathFround),
            encodeUriComponent: boxed(encodeUriComponent),
            mathMax: plain(mathMax),
            mathMin: plain(mathMin),
            fromCharCode: boxed(fromCharCode),
            tryFold: boxed(tryFold),
        }
        // The values and keys of the parity table, which
        // `../../../wasm/runtime/l1/parity/proof.mjs` runs against the
        // interpreter. The twin is L1's own on the same host, so a function's
        // text agrees and joins every table.
        const values = withFunction.map(value)
        const keys = keySources.map(value)
        const f = values[values.length - 1]
        const strings = values.filter(v => typeof v === 'string')
        // Long strings, which the runtime compares eight bytes of their blocks at a time: of every length about
        // one and two such steps, alike but for a late unit, one a prefix of another, and units whose bytes order
        // them the other way than their values do.
        const blocks = /** @type {const} */ (['ab', 'abc', 'abd', 'abcd', 'abcde', 'abcdef', 'abcdeg', 'abcdefg', 'abcdefgh', 'abcdefgi', 'abcdefghi', 'abcdefghij', 'abcdefghijk', 'abcdefghijl', 'abc\u0100', 'abc\u00ff', 'abcdef\u0201g', 'abcdef\u01ffg'])
        /** @type {(vs: readonly unknown[]) => readonly (readonly _Value[])[]} */
        const one = vs => vs.map(any => [{ any }])
        /** @type {(as: readonly unknown[], bs: readonly unknown[]) => readonly (readonly _Value[])[]} */
        const two = (as, bs) => as.flatMap(a => bs.map(b => [{ any: a }, { any: b }]))
        const pairs = two(values, values)
        // The receivers of `every` and `filter`: arrays, and values of each
        // other kind; and callbacks, the last of them no function.
        /** @type {readonly unknown[]} */
        const lists = [[], [1, 'a', 0, null], [[], ''], ...values]
        /** @type {readonly unknown[]} */
        const callbacks = [f, (/** @type {unknown} */ x) => x, () => 0, (/** @type {unknown} */ _, /** @type {number} */ i) => i % 2, 1]
        /** The receivers of a search and a slice, and what is looked for or where from. @type {readonly unknown[]} */
        const searched = [...lists, 'abcab', 'a\u{1F600}b']
        /** @type {readonly unknown[]} */
        const positions = [undefined, 'a', 1, -2, NaN, Infinity, [2]]
        // `divide` may abandon what it holds when `Native.bigintDivide` throws
        // for a zero divisor, as in `l1ArithRun` of `../proof.mjs`.
        return run(fromL1Whole(true), twins, {
            typeOf: one(values),
            toBoolean: one(values),
            stringEquals: [...two(strings, strings), ...two(blocks, blocks)],
            stringLess: [...two(strings, strings), ...two(blocks, blocks)],
            strictEquals: pairs,
            stringIndex: one(strings),
            functionText: one(strings),
            toPrimitive: [false, true].flatMap(p => values.map(any => [{ any }, p])),
            toNumber: one(values),
            toNumeric: one(values),
            number: one(values),
            toString: one(values),
            toPropertyKey: one(values),
            add: pairs,
            subtract: pairs,
            multiply: pairs,
            divide: pairs,
            remainder: pairs,
            shiftRight: pairs,
            bitwiseAnd: pairs,
            bitwiseOr: pairs,
            bitwiseXor: pairs,
            shiftLeft: pairs,
            unsignedShiftRight: pairs,
            exponentiate: pairs,
            bitwiseNot: one(values),
            bigInt: one(values),
            negate: one(values),
            lessThan: pairs,
            greaterThan: pairs,
            lessThanOrEqual: pairs,
            greaterThanOrEqual: pairs,
            get: two(values, keys),
            getOther: two(values, keys),
            call: [
                [{ any: f }, { any: [1] }],
                [{ any: (/** @type {unknown} */ a, /** @type {unknown} */ b) => /** @type {number} */ (a) + /** @type {number} */ (b) }, { any: [2, 3] }],
                [{ any: 1 }, { any: [] }],
            ],
            toIterable: one(values),
            objectSpread: one(values),
            toIntegerOrInfinity: [NaN, 1.9, -1.9, Infinity, -Infinity, -0, 0].map(x => [x]),
            requireObjectCoercible: one(values),
            charCodeAt: two(values, keys),
            at: two(values, keys),
            every: two(lists, callbacks),
            filter: two(lists, callbacks),
            // The bodies that take the arguments one by one.
            ...Object.fromEntries(['map', 'flatMap', 'some', 'find', 'findIndex'].map(k => [k, two(lists, callbacks)])),
            ...Object.fromEntries(['reduceFrom', 'reduceRightFrom'].map(k => [k, two(lists, callbacks).flatMap(row => [[...row, { any: 0 }], [...row, { any: undefined }]])])),
            ...Object.fromEntries(['includes', 'indexOf', 'sliceFrom', 'startsWith'].map(k => [k, two(searched, positions)])),
            slice: two(searched, positions).flatMap(row => positions.map(any => [...row, { any }])),
            // The member functions take the array of the arguments: none, a callback, and a callback with an initial value.
            ...Object.fromEntries(['map', 'flatMap', 'some', 'find', 'findIndex', 'findLast', 'findLastIndex', 'reduce', 'reduceRight'].map(k => [
                `${k}Method`, two(lists, [[], ...callbacks.map(c => [c]), ...callbacks.map(c => [c, 0])]),
            ])),
            // The member functions without a callback: arrays, strings and the other kinds, with positions and searches.
            ...Object.fromEntries(['includes', 'indexOf', 'lastIndexOf', 'slice', 'concat', 'join', 'flat', 'with', 'toReversed', 'toSpliced', 'charAt', 'codePointAt', 'substring', 'startsWith', 'endsWith'].map(k => [
                `${k}Method`, two([...lists, 'abcab', 'a\u{1F600}b'], [[], [undefined], ['a'], ['b', 1], [1, -1], [-2, undefined], [0, 1, 'x'], [NaN, Infinity], [[2]]]),
            ])),
            // The string members that build a string: strings and the other kinds, with patterns, replacements, limits and fillers.
            ...Object.fromEntries(['replace', 'replaceAll', 'split', 'repeat', 'padStart', 'padEnd', 'trim', 'trimStart', 'trimEnd', 'isWellFormed', 'toWellFormed', 'toUpperCase', 'toLowerCase'].map(k => [
                `${k}Method`, two([...lists, 'abcab', ' a\u{1F600}b\t', '\uD800x'], [[], [undefined], ['a'], ['b', 1], ['', '$&-'], ['a', f], [2, 'xy'], [NaN, Infinity], [-1]]),
            ])),
            // The number texts: numbers and the other kinds, with digits in and out of range.
            toStringMethod: two([...lists, 0.1, -7.25, 2 ** 53 + 2, 1e300, 5e-324, NaN, -255n, f], [[], [undefined], [2], [3], [16], [36], [1], [37], ['8']]),
            ...Object.fromEntries(['toFixed', 'toExponential', 'toPrecision'].map(k => [
                `${k}Method`, two([...lists, 0, -0, 2.5, -1e-10, 1e21, 5e-324, 123.456, NaN, Infinity], [[], [undefined], [0], [2], [5], [100], [-1], [101], ['3']]),
            ])),
            toSortedMethod: two([...lists, [3, undefined, 1, 'b', 'a', [2], 10, 2, undefined]], [[], [undefined], [f], [(/** @type {number} */ a, /** @type {number} */ b) => b - a], [() => NaN], [1]]),
            entry: two(values, keys),
            hasEntry: two(values, keys),
            structEq: pairs,
            // A trie's path is the key's address, 0 here and the block's there, so the rows read the empty trie and
            // set it, and set again the key of a trie of one node, whose path neither takes (refMapsRun takes the rest).
            refMapRead: two([undefined], values),
            refMapWrite: [
                ...values.map(k => [{ any: undefined }, { any: k }, { any: 1 }]),
                ...values.filter(k => typeof k === 'object' && k !== null).map(k => [{ any: [k, 1, undefined, undefined] }, { any: k }, { any: 'b' }]),
            ],
            objectKeys: one(values),
            objectValues: one(values),
            objectEntries: one(values),
            objectFromEntries: one([...values, [['a', 1], ['b', [2]], ['a', 3]], [[1, 'x'], { 0: 'k', 1: 'v' }], [[true, 1], [null, 2]], [1], [f], [[[1], 2]]]),
            objectIs: pairs,
            numberIsFinite: one(values),
            numberIsNaN: one(values),
            numberIsInteger: one(values),
            numberIsSafeInteger: one(values),
            mathAbs: one(values),
            mathTrunc: one(values),
            mathSqrt: one(values),
            inOperator: two(keys, values),
            mathClz32: one(values),
            mathImul: pairs,
            mathLog2: [...one(values), ...[2 ** -1074, 2 ** -1022 * 1.5, 1 + 2 ** -52, 1 - 2 ** -53, Math.SQRT2, 1 + 0x6A09C / 0x10_0000, 3, 10, 1e300, 1.7976931348623157e308].map(x => [{ any: x }])],
            mathFloor: one(values),
            mathCeil: one(values),
            mathRound: one([...values, 0.5, -0.5, 2.5, -2.5, 0.49999999999999994, -0.49999999999999994, 4503599627370495.5, 1e300]),
            mathFround: one([...values, 2 ** -149, 2 ** -150, -(2 ** -150), 1 + 2 ** -24, 1 + 3 * 2 ** -24, 2 ** 128 - 2 ** 104, 2 ** 128 - 2 ** 103, 0.1, 1e-40]),
            // a lone surrogate throws, as the common runtime's body does
            encodeUriComponent: one([...values, "AZaz09-_.!~*'()", ' ?&=/#%', '\u0080\u07ff\u0800\uffff', 'a\u{10FFFF}b', '\ud800', 'x\ud83d', 'a\udc00', '\udc00\ud800']),
            mathMax: one([[], [1, NaN], [0, -0], [-0, 0], ...values.map(v => [v, 1])]),
            mathMin: one([[], [1, NaN], [0, -0], [-0, 0], ...values.map(v => [v, 1])]),
            fromCharCode: one([[], [0x1_0041, -1, 65.9, 'x'], ...values.map(v => [v])]),
            tryFold: [[foldSum, foldDone, [1, 2, 3], 0], [foldStop, foldDone, [1, 5, 7], 0], [foldStop, foldDone, 'ab', 0], [foldSum, foldDone, 1, 0], [1, foldDone, [1], 0], [foldSum, 1, [], 0]]
                .map(row => row.map(any => ({ any }))),
        // `tryFold` holds the arguments of a step's call when its `call` throws for a step that is no function
        }, ['divide', 'remainder', 'tryFold'])
    },
}
