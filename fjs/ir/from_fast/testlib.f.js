/**
 * What the proofs of the lowering share: the normalized FAST of a module's
 * text, as the compiler makes it, with its imports, and the signatures of
 * [`sample.f.js`](./sample.f.js), of [`helpers.f.js`](./helpers.f.js), of
 * [`strings.f.js`](./strings.f.js), of [`constants.f.js`](./constants.f.js),
 * of [`literals.f.js`](./literals.f.js), of [`arrays.f.js`](./arrays.f.js)
 * and of the functions of L1 that the lowering reads, which FAST does not
 * have.
 *
 * @module
 *
 * @import { Result } from '../../types/result/types.ts'
 * @import { AstImport } from '../../compiler/ast/types.ts'
 * @import { Block } from '../../js/ast/types.ts'
 * @import { Signature } from '../types.ts'
 * @import { StringMap } from '../../types/object/types.ts'
 * @import { _Tables } from './types.ts'
 */

import { error, ok } from '../../types/result/module.f.js'
import { tryUnresolved } from '../../compiler/edag/module.f.js'
import { parse } from '../../compiler/transpiler/module.f.js'
import { toFast } from '../../edag/to_fast/module.f.js'
import { any, array, container } from '../l0/module.f.js'
import { bool, f64, i, int, only, signature, u } from '../module.f.js'
import { bundle } from './bundle/module.f.js'
import { caseIgnorable, cased, lowerRuns, lowerSpecialMaps, lowerSpecialPoints, upperRuns, upperSpecialMaps, upperSpecialPoints } from '../../wasm/runtime/l1/case/gen.module.f.js'

/**
 * The normalized FAST of a module's text and its imports: parsed, lowered
 * to the EDAG and converted back, which is what
 * [`definition.fast.mjs`](../../../doc/sasha-gil/ir/definition.fast.mjs)
 * prints. FAST reads import `i` from the arguments of the module, and
 * `imports[i]` says what it is.
 *
 * @type {(text: string) => Result<{ readonly fast: Block, readonly imports: readonly AstImport[] }, string>}
 */
export const sourceOf = text => {
    const ast = parse('')(text)
    if (ast[0] === 'error') { return error(`parse: ${ast[1].message}`) }
    const unresolved = tryUnresolved(ast[1])
    if (unresolved[0] === 'error') { return unresolved }
    const fast = toFast(unresolved[1].edag)
    return fast[0] === 'error' ? fast : ok({ fast: fast[1], imports: unresolved[1].imports })
}

/** The runtime that L1 is lowered over: the specifiers by which it imports the L0 view and its native rows. */
export const runtime = { l0: '../l0/module.f.js', native: './native/module.f.js' }

/** The specifier by which L1 imports its error table. */
const errorsSpecifier = /** @type {const} */ ('./error/module.f.js')

/** The specifier by which L1 imports its case tables. */
const tablesSpecifier = /** @type {const} */ ('./case/gen.module.f.js')

/**
 * The normalized FAST of [L1](../../wasm/runtime/l1/module.f.js) and its
 * imports, as {@link sourceOf} answers for one file: its submodules linked
 * into one module by [`bundle`](./bundle/module.f.js), over the L0 view,
 * the native rows, the error table and the case tables, which stay its
 * imports. `read` answers the text of a file by its path relative to L1's
 * directory, `null` where there is none.
 *
 * @type {(read: (path: string) => string | null) => Result<{ readonly fast: Block, readonly imports: readonly AstImport[] }, string>}
 */
export const l1Source = read => bundle(read, 'module.f.js', [runtime.l0, runtime.native, errorsSpecifier, tablesSpecifier])

/** The runtime that `strings.f.js` is lowered over: the specifiers by which a module of this directory imports the L0 view and L1's native rows. */
export const stringsRuntime = { l0: '../../wasm/runtime/l0/module.f.js', native: '../../wasm/runtime/l1/native/module.f.js' }

/**
 * L1's [case tables](../../wasm/runtime/l1/case/gen.module.f.js), each by its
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
 * case tables, the error table, which [`errorTable`](./link/module.f.js)
 * reads from the table's text, and the {@link caseTables}.
 *
 * @type {(table: readonly (readonly [string, string])[]) => { readonly l0: string, readonly native: string, readonly errors: { readonly specifier: string, readonly table: readonly (readonly [string, string])[] }, readonly tables: { readonly specifier: string, readonly table: _Tables } }}
 */
export const l1Runtime = table => ({ ...runtime, errors: { specifier: errorsSpecifier, table }, tables: { specifier: tablesSpecifier, table: caseTables } })

/**
 * The runtime that `throws.f.js` is lowered over: that of `strings.f.js`,
 * and L1's error table, by the specifier of a module of this directory.
 *
 * @type {(table: readonly (readonly [string, string])[]) => { readonly l0: string, readonly native: string, readonly errors: { readonly specifier: string, readonly table: readonly (readonly [string, string])[] } }}
 */
export const throwsRuntime = table => ({ ...stringsRuntime, errors: { specifier: '../../wasm/runtime/l1/error/module.f.js', table } })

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
 * `stringEquals` and `stringIndex` are among them so `get` can call them.
 *
 * @type {Readonly<Record<string, Signature>>}
 */
export const l1Get = {
    stringEquals: signature(any2, bool),
    stringIndex: signature([['s', any]], f64),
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

const f2 = /** @type {const} */ ([['a', f64], ['b', f64]])
const b2 = /** @type {const} */ ([['a', bool], ['b', bool]])

/** The signatures of `sample.f.js`, each `bigint` with its range. @type {Readonly<Record<string, Signature>>} */
export const signatures = {
    max: signature(f2, f64),
    negate: signature([['x', f64]], f64),
    magnitude: signature([['x', f64]], f64),
    hypot: signature(f2, f64),
    distance: signature([['x', f64], ['y', f64], ['p', f64], ['q', f64]], f64),
    safeDiv: signature(f2, f64),
    pow: signature([['x', f64], ['k', f64]], f64),
    square: signature(f2, f64),
    early: signature(f2, f64),
    greater: signature(f2, bool),
    atLeast: signature(f2, bool),
    sum: signature([['a', u(32)], ['b', u(32)]], u(33)),
    delta: signature([['a', u(16)], ['b', u(16)]], i(17)),
    product: signature([['a', u(32)], ['b', u(32)]], u(64)),
    opposite: signature([['x', i(32)]], int(-(1n << 31n) + 1n, 1n << 31n)),
    sign: signature([['x', i(32)]], int(-1n, 1n)),
    clamp: signature([['x', i(32)], ['lo', i(32)], ['hi', i(32)]], i(32)),
    same: signature([['a', i(32)], ['b', u(32)]], bool),
    notEqual: signature([['a', i(64)], ['b', i(64)]], bool),
    lessU64: signature([['a', u(64)], ['b', u(64)]], bool),
    average: signature([['a', u(32)], ['b', u(32)]], f64),
    xor: signature(b2, bool),
    both: signature(b2, bool),
    either: signature(b2, bool),
    sameBool: signature(b2, bool),
    differ: signature(b2, bool),
}

/** The signatures of `helpers.f.js`, which the lowering reads over the runtime. @type {Readonly<Record<string, Signature>>} */
export const helpers = {
    index: signature([['n', f64]], f64),
    remainder: signature(f2, f64),
    mod3: signature([['a', f64]], f64),
    sumOfTwice: signature(f2, f64),
    doubleBoth: signature([['a', u(8)], ['b', u(16)]], i(18)),
    quadruple: signature([['x', f64]], f64),
    meanOfSquare: signature(f2, f64),
    middle: signature([['a', f64], ['b', f64], ['c', f64], ['d', f64]], f64),
    gcd: signature(f2, f64),
    steps: signature([['a', f64]], f64),
}

const string = only(any, 'string')

/** The signatures of `constants.f.js`, which the lowering reads over the runtime. @type {Readonly<Record<string, Signature>>} */
export const constants = {
    scale: signature([['x', f64]], f64),
    twice: signature([['x', f64]], f64),
    shift: signature([['x', f64]], f64),
    narrow: signature([['x', f64]], f64),
    dashed: signature([['v', any]], any),
    numberOrUndefined: signature([['v', any]], any),
}

/** The signatures of `literals.f.js`, which the lowering reads over the runtime. @type {Readonly<Record<string, Signature>>} */
export const literals = {
    greet: signature([['v', any]], any),
    empty: signature([], string),
    units: signature([], f64),
    surrogate: signature([['i', f64]], f64),
    hello: signature([['s', any]], string),
}

/** The signatures of `arrays.f.js`, which the lowering reads over the runtime: an array is `any.only(array)`. @type {Readonly<Record<string, Signature>>} */
export const arrays = {
    none: signature([], container),
    pair: signature(any2, container),
    nested: signature([['v', any]], any),
    counted: signature([['s', any]], f64),
    second: signature(any2, any),
    both: signature([], any),
}

/** The signatures of `reads.f.js`, which the lowering reads over the runtime: an index is a number in JavaScript, so a float here. @type {Readonly<Record<string, Signature>>} */
export const reads = {
    pick: signature([['a', any], ['b', any], ['k', f64]], any),
    only: signature([['a', any]], any),
    letter: signature([['k', f64]], any),
    inner: signature([['a', any], ['k', f64]], any),
}

/** The signatures of `strings.f.js`, which the lowering reads over the runtime: a string is `any.only(string)`. @type {Readonly<Record<string, Signature>>} */
export const strings = {
    pair: signature(f2, string),
    twice: signature([['s', any]], string),
    inner: signature([['s', any]], string),
    trimStart: signature([['s', any]], string),
    lastOfTwice: signature([['s', any]], f64),
    first: signature([['v', any]], any),
}

/** The signatures of `throws.f.js`, which the lowering reads over the runtime and L1's error table. @type {Readonly<Record<string, Signature>>} */
export const throws = {
    textLength: signature([['v', any]], f64),
    rethrow: signature([['v', any]], any),
    bigints: signature(any2, bool),
    sign: signature([['x', f64]], f64),
}

/** The signatures of `builds.f.js`, which the lowering reads over the runtime: what `buildArray` makes is `any.only(array)`. @type {Readonly<Record<string, Signature>>} */
export const builds = {
    units: signature([['s', any]], array),
    repeated: signature([['v', any], ['n', f64]], array),
    rows: signature([['v', any]], array),
    backwards: signature([['s', any]], array),
    step: signature([['s', f64]], f64),
    at: signature([['v', any], ['s', f64]], any),
    ordered: signature([['v', any]], array),
    stepped: signature([['v', any]], array),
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

/** The signatures of `objects.f.js`, which the lowering reads over the runtime. @type {Readonly<Record<string, Signature>>} */
export const objects = {
    area: signature(f2, f64),
    empty: signature([], container),
    pair: signature(any2, container),
    nested: signature([['v', any]], any),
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
 * specification admits ([spec/built-ins/member-functions](../../../spec/built-ins/member-functions/README.md)),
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
    ...l1Helpers,
    ...l1Statics,
    toPropertyKey: signature([['v', any]], any),
}
