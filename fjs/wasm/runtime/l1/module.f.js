/**
 * The L1 operations of the WASM runtime interface with a FunctionalScript
 * body ([`l1-design.md`](../../../../doc/sasha-gil/wasm/l1-design.md)), written
 * over the [L0 view](../l0/module.f.js) and the [native rows](./native/module.f.js).
 * Only the WASM backend will compile this module. On a JavaScript host the
 * bodies run over the views' JavaScript bodies, and each is proved against
 * JavaScript's own operator.
 *
 * This module names every operation; the bodies live in submodules, in
 * the order they depend on each other:
 * the [core](./core/module.f.js) (the abstract operations, the operators,
 * the statics and what the member functions share), the member functions
 * of [arrays](./array/module.f.js), [strings](./string/module.f.js) and
 * [numbers](./number/module.f.js), and the [library hooks](./hooks/module.f.js). The lowering reads them as one
 * module, which [`bundle`](../../../ir/from_fast/bundle/module.f.js) links
 * over the L0 view, the native rows, the [errors](./error/module.f.js) and
 * the [case tables](./case/gen.module.f.js).
 *
 * A body keeps the closure rule
 * ([`l1-design.md` §2](../../../../doc/sasha-gil/wasm/l1-design.md#2-the-closure-rule)):
 * every operator has typed operands, known from a cast or an L0 function,
 * so the compiler lowers it to a WASM instruction or an L0 import and never
 * back to L1. In particular `===` and `<` on two strings lower to
 * `stringEquals` and `stringLess`, so those two compare units, not strings.
 *
 * A thrown value is one of [`error`](./error/module.f.js), each the text
 * NaNVM throws for the same case, so a native substitution and its body
 * throw the same value.
 *
 * @module
 */

import {
    add as addBody, at as atBody, bigInt as bigIntBody, bitwiseAnd as bitwiseAndBody, bitwiseNot as bitwiseNotBody,
    bitwiseOr as bitwiseOrBody, bitwiseXor as bitwiseXorBody, call as callBody, charCodeAt as charCodeAtBody,
    divide as divideBody, encodeUriComponent as encodeUriComponentBody, every as everyBody,
    exponentiate as exponentiateBody, filter as filterBody, fromCharCode as fromCharCodeBody,
    functionText as functionTextBody, get as getBody, getOther as getOtherBody, greaterThan as greaterThanBody,
    greaterThanOrEqual as greaterThanOrEqualBody, lessThan as lessThanBody, lessThanOrEqual as lessThanOrEqualBody,
    mathAbs as mathAbsBody, mathCeil as mathCeilBody, mathClz32 as mathClz32Body, mathFloor as mathFloorBody,
    mathFround as mathFroundBody, mathImul as mathImulBody, mathLog2 as mathLog2Body, mathMax as mathMaxBody,
    mathMin as mathMinBody, mathRound as mathRoundBody, mathSqrt as mathSqrtBody, mathTrunc as mathTruncBody,
    multiply as multiplyBody, negate as negateBody, number as numberBody, numberIsFinite as numberIsFiniteBody,
    numberIsInteger as numberIsIntegerBody, numberIsNaN as numberIsNaNBody,
    numberIsSafeInteger as numberIsSafeIntegerBody, objectEntries as objectEntriesBody,
    objectFromEntries as objectFromEntriesBody, objectIs as objectIsBody, objectKeys as objectKeysBody,
    objectSpread as objectSpreadBody, objectValues as objectValuesBody, remainder as remainderBody,
    requireObjectCoercible as requireObjectCoercibleBody, shiftLeft as shiftLeftBody, shiftRight as shiftRightBody,
    strictEquals as strictEqualsBody, stringEquals as stringEqualsBody, stringIndex as stringIndexBody,
    stringLess as stringLessBody, subtract as subtractBody, toBoolean as toBooleanBody,
    toIntegerOrInfinity as toIntegerOrInfinityBody, toIterable as toIterableBody, toNumber as toNumberBody,
    toNumeric as toNumericBody, toPrimitive as toPrimitiveBody, toPropertyKey as toPropertyKeyBody,
    toString as toStringBody, typeOf as typeOfBody, unsignedShiftRight as unsignedShiftRightBody,
} from './core/module.f.js'
import {
    find as findBody, findIndex as findIndexBody, flatMap as flatMapBody, includes as includesBody, indexOf as indexOfBody,
    map as mapBody, reduceFrom as reduceFromBody, reduceRightFrom as reduceRightFromBody, slice as sliceBody,
    sliceFrom as sliceFromBody, some as someBody,
    concatMethod as concatMethodBody, findIndexMethod as findIndexMethodBody,
    findLastIndexMethod as findLastIndexMethodBody, findLastMethod as findLastMethodBody, findMethod as findMethodBody,
    flatMapMethod as flatMapMethodBody, flatMethod as flatMethodBody, includesMethod as includesMethodBody,
    indexOfMethod as indexOfMethodBody, joinMethod as joinMethodBody, lastIndexOfMethod as lastIndexOfMethodBody,
    mapMethod as mapMethodBody, reduceMethod as reduceMethodBody, reduceRightMethod as reduceRightMethodBody,
    sliceMethod as sliceMethodBody, someMethod as someMethodBody, toReversedMethod as toReversedMethodBody,
    toSortedMethod as toSortedMethodBody, toSplicedMethod as toSplicedMethodBody, withMethod as withMethodBody,
} from './array/module.f.js'
import {
    startsWith as startsWithBody,
    charAtMethod as charAtMethodBody, codePointAtMethod as codePointAtMethodBody, endsWithMethod as endsWithMethodBody,
    isWellFormedMethod as isWellFormedMethodBody, padEndMethod as padEndMethodBody,
    padStartMethod as padStartMethodBody, repeatMethod as repeatMethodBody, replaceAllMethod as replaceAllMethodBody,
    replaceMethod as replaceMethodBody, splitMethod as splitMethodBody, startsWithMethod as startsWithMethodBody,
    substringMethod as substringMethodBody, toLowerCaseMethod as toLowerCaseMethodBody,
    toUpperCaseMethod as toUpperCaseMethodBody, toWellFormedMethod as toWellFormedMethodBody,
    trimEndMethod as trimEndMethodBody, trimMethod as trimMethodBody, trimStartMethod as trimStartMethodBody,
} from './string/module.f.js'
import {
    toExponentialMethod as toExponentialMethodBody, toFixedMethod as toFixedMethodBody,
    toPrecisionMethod as toPrecisionMethodBody, toStringMethod as toStringMethodBody,
} from './number/module.f.js'
import {
    entry as entryBody, hasEntry as hasEntryBody, inOperator as inOperatorBody, refMapRead as refMapReadBody,
    refMapWrite as refMapWriteBody, structEq as structEqBody, tryFold as tryFoldBody,
} from './hooks/module.f.js'

export const add = addBody
export const at = atBody
export const bigInt = bigIntBody
export const bitwiseAnd = bitwiseAndBody
export const bitwiseNot = bitwiseNotBody
export const bitwiseOr = bitwiseOrBody
export const bitwiseXor = bitwiseXorBody
export const call = callBody
export const charAtMethod = charAtMethodBody
export const charCodeAt = charCodeAtBody
export const codePointAtMethod = codePointAtMethodBody
export const concatMethod = concatMethodBody
export const divide = divideBody
export const encodeUriComponent = encodeUriComponentBody
export const endsWithMethod = endsWithMethodBody
export const entry = entryBody
export const every = everyBody
export const exponentiate = exponentiateBody
export const filter = filterBody
export const find = findBody
export const findIndex = findIndexBody
export const findIndexMethod = findIndexMethodBody
export const findLastIndexMethod = findLastIndexMethodBody
export const findLastMethod = findLastMethodBody
export const findMethod = findMethodBody
export const flatMap = flatMapBody
export const flatMapMethod = flatMapMethodBody
export const flatMethod = flatMethodBody
export const fromCharCode = fromCharCodeBody
export const functionText = functionTextBody
export const get = getBody
export const getOther = getOtherBody
export const greaterThan = greaterThanBody
export const greaterThanOrEqual = greaterThanOrEqualBody
export const hasEntry = hasEntryBody
export const inOperator = inOperatorBody
export const includes = includesBody
export const includesMethod = includesMethodBody
export const indexOf = indexOfBody
export const indexOfMethod = indexOfMethodBody
export const isWellFormedMethod = isWellFormedMethodBody
export const joinMethod = joinMethodBody
export const lastIndexOfMethod = lastIndexOfMethodBody
export const lessThan = lessThanBody
export const lessThanOrEqual = lessThanOrEqualBody
export const map = mapBody
export const mapMethod = mapMethodBody
export const mathAbs = mathAbsBody
export const mathCeil = mathCeilBody
export const mathClz32 = mathClz32Body
export const mathFloor = mathFloorBody
export const mathFround = mathFroundBody
export const mathImul = mathImulBody
export const mathLog2 = mathLog2Body
export const mathMax = mathMaxBody
export const mathMin = mathMinBody
export const mathRound = mathRoundBody
export const mathSqrt = mathSqrtBody
export const mathTrunc = mathTruncBody
export const multiply = multiplyBody
export const negate = negateBody
export const number = numberBody
export const numberIsFinite = numberIsFiniteBody
export const numberIsInteger = numberIsIntegerBody
export const numberIsNaN = numberIsNaNBody
export const numberIsSafeInteger = numberIsSafeIntegerBody
export const objectEntries = objectEntriesBody
export const objectFromEntries = objectFromEntriesBody
export const objectIs = objectIsBody
export const objectKeys = objectKeysBody
export const objectSpread = objectSpreadBody
export const objectValues = objectValuesBody
export const padEndMethod = padEndMethodBody
export const padStartMethod = padStartMethodBody
export const reduceFrom = reduceFromBody
export const reduceMethod = reduceMethodBody
export const reduceRightFrom = reduceRightFromBody
export const reduceRightMethod = reduceRightMethodBody
export const refMapRead = refMapReadBody
export const refMapWrite = refMapWriteBody
export const remainder = remainderBody
export const repeatMethod = repeatMethodBody
export const replaceAllMethod = replaceAllMethodBody
export const replaceMethod = replaceMethodBody
export const requireObjectCoercible = requireObjectCoercibleBody
export const shiftLeft = shiftLeftBody
export const shiftRight = shiftRightBody
export const slice = sliceBody
export const sliceFrom = sliceFromBody
export const sliceMethod = sliceMethodBody
export const some = someBody
export const someMethod = someMethodBody
export const splitMethod = splitMethodBody
export const startsWith = startsWithBody
export const startsWithMethod = startsWithMethodBody
export const strictEquals = strictEqualsBody
export const stringEquals = stringEqualsBody
export const stringIndex = stringIndexBody
export const stringLess = stringLessBody
export const structEq = structEqBody
export const substringMethod = substringMethodBody
export const subtract = subtractBody
export const toBoolean = toBooleanBody
export const toExponentialMethod = toExponentialMethodBody
export const toFixedMethod = toFixedMethodBody
export const toIntegerOrInfinity = toIntegerOrInfinityBody
export const toIterable = toIterableBody
export const toLowerCaseMethod = toLowerCaseMethodBody
export const toNumber = toNumberBody
export const toNumeric = toNumericBody
export const toPrecisionMethod = toPrecisionMethodBody
export const toPrimitive = toPrimitiveBody
export const toPropertyKey = toPropertyKeyBody
export const toReversedMethod = toReversedMethodBody
export const toSortedMethod = toSortedMethodBody
export const toSplicedMethod = toSplicedMethodBody
export const toString = toStringBody
export const toStringMethod = toStringMethodBody
export const toUpperCaseMethod = toUpperCaseMethodBody
export const toWellFormedMethod = toWellFormedMethodBody
export const trimEndMethod = trimEndMethodBody
export const trimMethod = trimMethodBody
export const trimStartMethod = trimStartMethodBody
export const tryFold = tryFoldBody
export const typeOf = typeOfBody
export const unsignedShiftRight = unsignedShiftRightBody
export const withMethod = withMethodBody
