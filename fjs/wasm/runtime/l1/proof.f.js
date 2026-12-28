import { assertEq } from '../../../asserts/module.f.js'
import {
    find, findIndex, flatMap, includes, indexOf, map, reduceFrom, reduceRightFrom, slice, sliceFrom, some, startsWith,
    add, at, bigInt, bitwiseAnd, bitwiseNot, bitwiseOr, bitwiseXor, call, charAtMethod, charCodeAt, codePointAtMethod, concatMethod, divide,
    encodeUriComponent, endsWithMethod, entry, every, exponentiate, filter, findIndexMethod, findLastIndexMethod, findLastMethod, findMethod, flatMapMethod,
    flatMethod, fromCharCode, functionText, get, greaterThan, greaterThanOrEqual, hasEntry, inOperator, includesMethod, indexOfMethod,
    isWellFormedMethod, joinMethod, lastIndexOfMethod, lessThan, lessThanOrEqual, mapMethod, mathAbs, mathCeil, mathClz32, mathFloor,
    mathFround, mathImul, mathLog2, mathMax, mathMin, mathRound, mathSqrt, mathTrunc, multiply, negate, number, numberIsFinite, numberIsInteger, numberIsNaN,
    numberIsSafeInteger, objectEntries, objectFromEntries, objectIs, objectKeys, objectSpread, objectValues, padEndMethod, padStartMethod,
    reduceMethod, reduceRightMethod, refMapRead, refMapWrite, remainder, repeatMethod, replaceAllMethod, replaceMethod,
    requireObjectCoercible, shiftLeft, shiftRight, sliceMethod, someMethod, splitMethod, startsWithMethod, strictEquals, stringEquals,
    stringIndex, stringLess, structEq, substringMethod, subtract, toBoolean, toExponentialMethod, toFixedMethod, toIntegerOrInfinity, toIterable,
    toLowerCaseMethod, toNumber, toNumeric, toPrecisionMethod, toPrimitive, toPropertyKey, toReversedMethod, toSortedMethod,
    toSplicedMethod, toString, toStringMethod, toUpperCaseMethod, toWellFormedMethod, trimEndMethod, trimMethod, trimStartMethod, tryFold,
    typeOf, unsignedShiftRight, withMethod,
} from './module.f.js'

// Each submodule's proofs are in its own directory: `core`, `array`, `string`, `number` and `hooks`.
export const proof = {
    // The module re-exports each operation of its submodules.
    exports: () => {
        for (const x of [
            find, findIndex, flatMap, includes, indexOf, map, reduceFrom, reduceRightFrom, slice, sliceFrom, some, startsWith,
            add, at, bigInt, bitwiseAnd, bitwiseNot, bitwiseOr, bitwiseXor, call, charAtMethod, charCodeAt, codePointAtMethod, concatMethod,
            divide, encodeUriComponent, endsWithMethod, entry, every, exponentiate, filter, findIndexMethod, findLastIndexMethod, findLastMethod, findMethod,
            flatMapMethod, flatMethod, fromCharCode, functionText, get, greaterThan, greaterThanOrEqual, hasEntry, inOperator,
            includesMethod, indexOfMethod, isWellFormedMethod, joinMethod, lastIndexOfMethod, lessThan, lessThanOrEqual, mapMethod, mathAbs,
            mathCeil, mathClz32, mathFloor, mathFround, mathImul, mathLog2, mathMax, mathMin, mathRound, mathSqrt, mathTrunc, multiply, negate, number,
            numberIsFinite, numberIsInteger, numberIsNaN, numberIsSafeInteger, objectEntries, objectFromEntries, objectIs, objectKeys,
            objectSpread, objectValues, padEndMethod, padStartMethod, reduceMethod, reduceRightMethod, refMapRead, refMapWrite, remainder,
            repeatMethod, replaceAllMethod, replaceMethod, requireObjectCoercible, shiftLeft, shiftRight, sliceMethod, someMethod,
            splitMethod, startsWithMethod, strictEquals, stringEquals, stringIndex, stringLess, structEq, substringMethod, subtract, toBoolean,
            toExponentialMethod, toFixedMethod, toIntegerOrInfinity, toIterable, toLowerCaseMethod, toNumber, toNumeric, toPrecisionMethod,
            toPrimitive, toPropertyKey, toReversedMethod, toSortedMethod, toSplicedMethod, toString, toStringMethod, toUpperCaseMethod,
            toWellFormedMethod, trimEndMethod, trimMethod, trimStartMethod, tryFold, typeOf, unsignedShiftRight, withMethod,
        ]) {
            assertEq(typeof x, 'function')
        }
    },
}
