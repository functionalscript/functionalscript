/**
 * The runtime that [L1](../../../wasm/runtime/l1/module.f.js) is lowered
 * over, and the signatures of its exports, which FAST does not have. Its
 * text is read by [`source`](./source/module.f.js).
 *
 * @module
 *
 * @import { Interface, Signature } from '../../types.ts'
 * @import { StringMap } from '../../../types/object/types.ts'
 * @import { _Tables } from '../types.ts'
 */

import { any, array, container } from '../../l0/module.f.js'
import { bool, f64, signature } from '../../module.f.js'
import { directBodies } from './direct/module.f.js'
import { errorsSpecifier, runtime, tablesSpecifier } from './source/module.f.js'
import { caseIgnorable, cased, lowerRuns, lowerSpecialMaps, lowerSpecialPoints, upperRuns, upperSpecialMaps, upperSpecialPoints } from '../../../wasm/runtime/l1/case/gen.module.f.js'

/**
 * L1's [case tables](../../../wasm/runtime/l1/case/gen.module.f.js), each by its
 * name as the FAST of its array literal of rows, as the runtime gives them
 * to the lowering.
 *
 * @type {_Tables}
 */
export const caseTables = /** @type {const} */ ([
    ['upperRuns', upperRuns], ['upperSpecialPoints', upperSpecialPoints], ['upperSpecialMaps', upperSpecialMaps],
    ['lowerRuns', lowerRuns], ['lowerSpecialPoints', lowerSpecialPoints], ['lowerSpecialMaps', lowerSpecialMaps],
    ['cased', cased], ['caseIgnorable', caseIgnorable],
]).map(([k, rows]) => [k, ['array', rows.map(row => /** @type {const} */ (['array', row]))]])

/**
 * The runtime that L1 is lowered over where it throws its errors: the
 * specifiers of the L0 view, its native rows, its error table and its
 * case tables, the error table, which [`errorTable`](../link/module.f.js)
 * reads from the table's text, and the {@link caseTables}.
 *
 * @type {(table: readonly (readonly [string, string])[]) => { readonly l0: string, readonly native: string, readonly arrays: Interface, readonly errors: { readonly specifier: string, readonly table: readonly (readonly [string, string])[] }, readonly tables: { readonly specifier: string, readonly table: _Tables } }}
 */
export const l1Runtime = table => ({ ...runtime, errors: { specifier: errorsSpecifier, table }, tables: { specifier: tablesSpecifier, table: caseTables } })

const any2 = /** @type {const} */ ([['a', any], ['b', any]])

/**
 * The signatures of the functions of L1 that the slices lower so far: the
 * third slice's `toBoolean`, the fourth's string comparisons, the
 * fifth's `strictEquals` and `stringIndex`, and 6f's `typeOf`. An index is a number in
 * JavaScript, so a float here.
 *
 * @type {Readonly<Record<string, Signature>>}
 */
export const l1 = {
    toBoolean: signature([['v', any]], bool),
    stringEquals: signature(any2, bool),
    stringLess: signature(any2, bool),
    strictEquals: signature(any2, bool),
    stringIndex: signature([['s', any]], f64),
    typeOf: signature([['v', any]], any),
}

/** The signatures of the functions of L1 that throw its errors, which slice 7b lowers over `l1Runtime`. @type {Readonly<Record<string, Signature>>} */
export const l1Throws = {
    functionText: signature([['t', any]], any),
}

/**
 * The signatures of L1's one-pass builders, which slice 8 lowers over
 * `l1Runtime`: `toIterable` answers an array, `objectSpread` an object.
 *
 * @type {Readonly<Record<string, Signature>>}
 */
export const l1Builders = {
    toIterable: signature([['v', any]], container),
    objectSpread: signature([['v', any]], container),
}

/**
 * The signatures of L1's coercions and `call`, which slice 9b3 lowers over
 * `l1Runtime`. `functionText` is among them so `toString` can call it.
 *
 * @type {Readonly<Record<string, Signature>>}
 */
export const l1Coerce = {
    functionText: signature([['t', any]], any),
    toPrimitive: signature([['v', any], ['preferString', bool]], any),
    toNumber: signature([['v', any]], f64),
    toNumeric: signature([['v', any]], any),
    toString: signature([['v', any]], any),
    call: signature([['f', any], ['args', any]], any),
}

/**
 * The signatures of L1's `get`, which slice 10a lowers over `l1Runtime`.
 * `stringEquals` and `stringIndex` are among them so `getOther` can call them, and it so `get` can.
 *
 * @type {Readonly<Record<string, Signature>>}
 */
export const l1Get = {
    stringEquals: signature(any2, bool),
    stringIndex: signature([['s', any]], f64),
    getOther: signature([['a', any], ['k', any]], any),
    get: signature([['a', any], ['k', any]], any),
}

/**
 * The signatures of L1's arithmetic and relational operators, which slice
 * 10b lowers over `l1Runtime`. Coercions and `stringLess` are among them so
 * the operators can call them; `functionText` so `toString` can.
 *
 * @type {Readonly<Record<string, Signature>>}
 */
export const l1Arith = {
    functionText: signature([['t', any]], any),
    toPrimitive: signature([['v', any], ['preferString', bool]], any),
    toNumber: signature([['v', any]], f64),
    toNumeric: signature([['v', any]], any),
    toString: signature([['v', any]], any),
    stringLess: signature(any2, bool),
    add: signature(any2, any),
    subtract: signature(any2, any),
    multiply: signature(any2, any),
    divide: signature(any2, any),
    remainder: signature(any2, any),
    number: signature([['v', any]], f64),
    bigInt: signature([['v', any]], any),
    shiftRight: signature(any2, any),
    bitwiseAnd: signature(any2, any),
    bitwiseOr: signature(any2, any),
    bitwiseXor: signature(any2, any),
    shiftLeft: signature(any2, any),
    unsignedShiftRight: signature(any2, any),
    exponentiate: signature(any2, any),
    bitwiseNot: signature([['a', any]], any),
    negate: signature([['a', any]], any),
    lessThan: signature(any2, bool),
    greaterThan: signature(any2, bool),
    lessThanOrEqual: signature(any2, bool),
    greaterThanOrEqual: signature(any2, bool),
}

/**
 * The signature of L1's `toIterable`, which slice 8b lowers over its error
 * table: an array's own value, or one of a string's code points.
 *
 * @type {Readonly<Record<string, Signature>>}
 */
export const l1Iterable = {
    toIterable: signature([['v', any]], array),
}

/**
 * The signatures of L1's method calls, which a program lowers `o.name(x)`
 * to where `name` is one of them, and of what they read: each takes and
 * answers values of `any`, since a receiver of another kind calls its own
 * member.
 *
 * @type {Readonly<Record<string, Signature>>}
 */
export const l1Methods = {
    toIntegerOrInfinity: signature([['x', f64]], f64),
    requireObjectCoercible: signature([['v', any]], any),
    charCodeAt: signature([['o', any], ['pos', any]], any),
    at: signature([['o', any], ['i', any]], any),
    every: signature([['o', any], ['f', any]], any),
    filter: signature([['o', any], ['f', any]], any),
}

/**
 * The signatures of L1's bodies of the member functions that the FJS
 * specification admits ([spec/built-ins/member-functions](../../../../spec/built-ins/member-functions/README.md)),
 * which a program lowers `o.name(...)` to: the receiver and the array of
 * the arguments as the call passed them, each a value of `any`.
 *
 * @type {StringMap<Signature>}
 */
export const l1Members = Object.fromEntries([
    'map', 'flatMap', 'some', 'find', 'findIndex', 'findLast', 'findLastIndex', 'reduce', 'reduceRight',
    'includes', 'indexOf', 'lastIndexOf', 'slice', 'concat', 'join', 'flat', 'with', 'toReversed', 'toSpliced',
    'charAt', 'codePointAt', 'substring', 'startsWith', 'endsWith', 'toSorted',
    'replace', 'replaceAll', 'split', 'repeat', 'padStart', 'padEnd', 'trim', 'trimStart', 'trimEnd', 'isWellFormed', 'toWellFormed',
    'toUpperCase', 'toLowerCase', 'toFixed', 'toExponential', 'toPrecision', 'toString',
]
    .map(name => [`${name}Method`, signature([['o', any], ['args', any]], any)]))

const threeAny = /** @type {const} */ ([['o', any], ['a', any], ['b', any]])

/**
 * The signatures of the bodies of those that take the arguments one by one
 * ([`direct`](./direct/module.f.js)): the receiver and each argument, all
 * of `any`.
 *
 * @type {StringMap<Signature>}
 */
const l1Direct = Object.fromEntries(directBodies.map(([, count, body]) => [body, signature(threeAny.slice(0, count + 1), any)]))

/**
 * The signatures of the language's helpers that L1 has a body for, which a
 * program binds the helper to, called or read as a value: `entry` answers
 * a value of `any`, `hasEntry` and `structEq` a boolean; and those that `refMap`'s calls
 * read and set a map's trie with, each a value of `any`.
 *
 * @type {Readonly<Record<string, Signature>>}
 */
export const l1Helpers = {
    entry: signature([['o', any], ['k', any]], any),
    hasEntry: signature([['o', any], ['k', any]], bool),
    inOperator: signature([['k', any], ['o', any]], bool),
    refMapRead: signature([['root', any], ['key', any]], any),
    refMapWrite: signature([['root', any], ['key', any], ['value', any]], any),
    structEq: signature([['a', any], ['b', any]], bool),
}

/**
 * The signatures of the statics that L1 has a body for, which a program
 * binds the static to, called or read as a value: each takes and answers
 * values of `any`, but the number tests, which answer booleans, and the
 * `Math` rows, which answer floats; `Math.max`, `Math.min` and
 * `String.fromCharCode` take their arguments as an array; and the common
 * runtime's `tryFold`, the node of a fold.
 *
 * @satisfies {StringMap<Signature>}
 */
export const l1Statics = {
    objectKeys: signature([['o', any]], any),
    objectValues: signature([['o', any]], any),
    objectEntries: signature([['o', any]], any),
    objectFromEntries: signature([['v', any]], any),
    objectIs: signature(any2, bool),
    numberIsFinite: signature([['v', any]], bool),
    numberIsNaN: signature([['v', any]], bool),
    numberIsInteger: signature([['v', any]], bool),
    numberIsSafeInteger: signature([['v', any]], bool),
    mathAbs: signature([['v', any]], f64),
    mathTrunc: signature([['v', any]], f64),
    mathSqrt: signature([['v', any]], f64),
    mathClz32: signature([['v', any]], f64),
    mathImul: signature([['a', any], ['b', any]], f64),
    mathLog2: signature([['v', any]], f64),
    mathFloor: signature([['v', any]], f64),
    mathCeil: signature([['v', any]], f64),
    mathRound: signature([['v', any]], f64),
    mathFround: signature([['v', any]], f64),
    encodeUriComponent: signature([['v', any]], any),
    mathMax: signature([['args', any]], f64),
    mathMin: signature([['args', any]], f64),
    fromCharCode: signature([['args', any]], any),
    tryFold: signature([['step', any], ['complete', any], ['source', any], ['initial', any]], any),
}

/**
 * The signatures of every export of L1, which slice 10c lowers as one
 * module over its error table: the subjects of the slices before it, with
 * `toIterable` answering an array as 8b has it, and `toPropertyKey`, the
 * last export to be lowered.
 *
 * @type {Readonly<Record<string, Signature>>}
 */
export const l1Whole = {
    ...l1,
    ...l1Builders,
    ...l1Iterable,
    ...l1Coerce,
    ...l1Get,
    ...l1Arith,
    ...l1Methods,
    ...l1Members,
    ...l1Direct,
    ...l1Helpers,
    ...l1Statics,
    toPropertyKey: signature([['v', any]], any),
}
