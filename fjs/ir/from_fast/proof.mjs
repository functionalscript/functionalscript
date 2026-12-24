/**
 * The host proof of the lowering: [`sample.f.js`](./sample.f.js), read as
 * text, lowered from its normalized FAST, checked and emitted, runs on the
 * host's WebAssembly engine against the functions of that module
 * themselves, on the edges of their parameters' types, as
 * [`testlib.mjs`](../wasm/testlib.mjs) runs a module, and so does
 * [`helpers.f.js`](./helpers.f.js), lowered over the runtime. So do the
 * functions of [L1](../../wasm/runtime/l1/module.f.js) that the slices
 * lower so far, lowered from L1's text over the runtime, against L1's own:
 * `toBoolean` on values of every kind, `stringEquals` and `stringLess`,
 * whose loops read strings unit by unit, on pairs of strings and of other
 * values, `strictEquals` on pairs of values of every kind, and
 * `stringIndex`, whose loop keeps a record, on spellings of indices and on
 * values of other kinds. The IR that the lowering makes of each is written
 * out below, to read beside the original. So do the string helpers of
 * [`strings.f.js`](./strings.f.js), whose owned stage, which the
 * [lifetime pass](../lifetime/module.f.js) writes, is written out too: each
 * leaves every cell of the host as it found it. So do the functions of
 * [`constants.f.js`](./constants.f.js), which read the module's other
 * definitions: each call comes after `init`, which evaluates them, and
 * leaves every cell as `init` left it. So do the functions of
 * [`literals.f.js`](./literals.f.js), which read string literals that the
 * module's start function makes. So do the functions of
 * [`arrays.f.js`](./arrays.f.js), which make arrays of values that the
 * twins' arrays are, item by item: each call seals every builder that it
 * begins. So do the functions of [`reads.f.js`](./reads.f.js), which read
 * an array at a number key, on the edges of floats, and so does L1's
 * `typeOf`, on values of every kind. So do the functions of
 * [`throws.f.js`](./throws.f.js), which throw, over L1's error table, which
 * the lowering reads from the table's text, and so does L1's
 * `functionText`: each throws what its original throws, and leaves every
 * cell as it found it. So do the functions of [`builds.f.js`](./builds.f.js),
 * which build arrays by the L0 view's `buildArray`, and so does L1's
 * `toIterable`, on values of every kind and strings of code points: each
 * builds what its original builds, and throws what it throws, in the
 * view's order. A throw of a function that a callback calls abandons the
 * builder, as a trap does, which the host recovers. So do the functions of
 * [`objects.f.js`](./objects.f.js), which make records and Containers
 * objects, and L1's `objectSpread`, lowered from L1's text over the
 * runtime and the table: each builds what L1's own builds. So does L1's
 * `get`, on receivers and keys of every kind: each answers what L1's own
 * answers, and throws what it throws. So do L1's arithmetic and relational
 * operators, on numbers, bigints and strings: each answers what L1's own
 * answers, and throws what it throws. So do the untyped programs of
 * [`programs.f.js`](./programs.f.js), lowered with no table and linked with
 * the bodies of L1 that they reach into one module, on values of every
 * kind: each answers what JavaScript answers, and where JavaScript throws a
 * `TypeError`, throws L1's value of that error.
 *
 * @import { StringMap } from '../../types/object/types.ts'
 * @import { Module } from '../types.ts'
 * @import { _Twin, _Value } from '../wasm/types.ts'
 */

import { readFileSync } from 'node:fs'
import { write } from '../../media/wasm/binary/write/module.f.js'
import { check } from '../check/module.f.js'
import { jsTestHost } from '../host/js/test/module.mjs'
import { loadAdmitting } from '../l0/host/load.mjs'
import { emitA } from '../runtime/string/short.f.js'
import { emit } from '../wasm/module.f.js'
import { assert, assertEq, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import {
    add, at as l1At, bigInt, bitwiseAnd, bitwiseNot, bitwiseOr, bitwiseXor, shiftLeft, unsignedShiftRight, call as l1Call, charCodeAt, entry as l1Entry, every, filter, hasEntry as l1HasEntry,
    mapMethod, flatMapMethod, someMethod, findMethod, findIndexMethod, findLastMethod, findLastIndexMethod, reduceMethod, reduceRightMethod,
    includesMethod, indexOfMethod, lastIndexOfMethod, sliceMethod, concatMethod, joinMethod, flatMethod, withMethod, toReversedMethod, toSplicedMethod, charAtMethod, codePointAtMethod, substringMethod, startsWithMethod, endsWithMethod, toSortedMethod,
    replaceMethod, replaceAllMethod, splitMethod, repeatMethod, padStartMethod, padEndMethod, trimMethod, trimStartMethod, trimEndMethod, isWellFormedMethod, toWellFormedMethod, toUpperCaseMethod, toLowerCaseMethod, toFixedMethod, toExponentialMethod, toPrecisionMethod, toStringMethod,
    inOperator, refMapRead, refMapWrite, requireObjectCoercible, structEq as l1StructEq,
    objectKeys, objectValues, objectEntries, objectFromEntries, objectIs, numberIsFinite, numberIsNaN, numberIsInteger,
    numberIsSafeInteger, mathAbs, mathClz32, mathImul, mathLog2, mathSqrt, mathTrunc, mathFloor, mathCeil, mathRound, mathFround, mathMax, mathMin, encodeUriComponent, fromCharCode, tryFold, toIntegerOrInfinity, divide, functionText, get as l1GetFn, getOther, greaterThan, greaterThanOrEqual, lessThan, lessThanOrEqual,
    exponentiate, multiply, negate, number, objectSpread, remainder, shiftRight, strictEquals, stringEquals, stringIndex, stringLess, subtract, toBoolean,
    toIterable, toNumber, toNumeric, toPrimitive, toPropertyKey, toString as l1ToString, typeOf,
} from '../../wasm/runtime/l1/module.f.js'
import { l0 } from '../l0/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { native } from '../native/module.f.js'
import { print } from '../print/module.f.js'
import { iface as arraysIface } from '../runtime/containers/module.f.js'
import { edges, held, product, run, spellings } from '../wasm/testlib.mjs'
import { error as l1Error } from '../../wasm/runtime/l1/error/module.f.js'
import { keySources, value, withFunction } from '../../wasm/runtime/l1/parity/testlib.mjs'
import * as helpers from './helpers.f.js'
import { errorTable, linkedAnyEntryNames, linkedAnyHostNames, linkedHeapHostNames } from './link/module.f.js'
import { linkAlone, lower } from './module.f.js'
import { readL1 } from './bundle/module.mjs'
import * as sample from './sample.f.js'
import * as strings from './strings.f.js'
import * as constants from './constants.f.js'
import * as literals from './literals.f.js'
import * as arrays from './arrays.f.js'
import * as reads from './reads.f.js'
import * as throws from './throws.f.js'
import * as builds from './builds.f.js'
import * as closures from './closures.f.js'
import * as entryPrograms from './entries.f.js'
import * as intrinsicPrograms from './intrinsics.f.js'
import * as arityPrograms from './arity.f.js'
import * as optfieldPrograms from './optfield.f.js'
import * as refMapPrograms from './refmaps.f.js'
import * as structEqPrograms from './structeqs.f.js'
import * as staticPrograms from './statics.f.js'
import * as foldPrograms from './folds.f.js'
import * as constObjectPrograms from './constobjects.f.js'
import * as ownedFieldPrograms from './ownedfields.f.js'
import * as identityPrograms from './identity.f.js'
import * as localGroupPrograms from './localgroups.f.js'
import * as fallthroughPrograms from './fallthrough.f.js'
import * as optCallPrograms from './optcalls.f.js'
import * as outlinePrograms from './outlines.f.js'
import * as memberPrograms from './members.f.js'
import * as groupPrograms from './groups.f.js'
import * as immediatePrograms from './immediate.f.js'
import * as boxedLoopPrograms from './boxedloops.f.js'
import * as bitPrograms from './bitops.f.js'
import * as inPrograms from './inops.f.js'
import * as toBigIntPrograms from './tobigint.f.js'
import * as conversionPrograms from './conversions.f.js'
import * as thrownPrograms from './thrown.f.js'
import * as intValuePrograms from './intvalues.f.js'
import * as stringLiteralPrograms from './strlit.f.js'
import { runtime as jsRuntime } from '../../js/runtime/module.f.js'
import * as spreads from './spreads.f.js'
import * as programs from './programs.f.js'
import * as records from './records.f.js'
import {
    arrays as arraySignatures, builds as buildSignatures, constants as constantSignatures, helpers as helperSignatures,
    literals as literalSignatures, objects as objectSignatures, reads as readSignatures, signatures, strings as stringSignatures,
    stringsRuntime, throws as throwSignatures, throwsRuntime,
} from './testlib.f.js'
import { l1, l1Arith, l1Builders, l1Coerce, l1Get, l1Iterable, l1Runtime, l1Throws, l1Whole } from './l1/module.f.js'
import { runtime, sourceOf } from './l1/source/module.f.js'

/** The module that the lowering makes of a module's text, read from `url`, for the functions that `table` names, over the runtime `r`. @type {(url: URL, table: Parameters<typeof lower>[0], r?: Parameters<typeof lower>[1]) => Module} */
const fromText = (url, table, r = null) => {
    const { fast, imports } = assertOk(sourceOf(readFileSync(url, 'utf8')))
    return assertOk(lower(table, r)(fast, imports))
}

/** The module that the lowering makes of L1, read from its files, for the functions that `table` names, over the runtime `r`. @type {(table: Parameters<typeof lower>[0], r: Parameters<typeof lower>[1]) => Module} */
const lowerL1 = (table, r) => {
    const { fast, imports } = assertOk(readL1())
    return assertOk(lower(table, r)(fast, imports))
}

/**
 * The owned stage of `m`, what the lifetime pass writes; with `alone`, linked first to run on its own, since a module
 * with no L1 builds its containers in the IR heap (S2 of the post-step-7 plan).
 *
 * @type {(m: Module, alone: boolean) => Module}
 */
const owned = (m, alone) => assertOk(lifetime(alone ? assertOk(linkAlone()(m)) : m))

/** The module that the lowering makes of the sample's text. @type {() => Module} */
const lowered = () => fromText(new URL('./sample.f.js', import.meta.url), signatures)

/** The module that the lowering makes of L1's text, over the runtime. @type {() => Module} */
const fromL1 = () => lowerL1(l1, runtime)

/** The module that the lowering makes of the helpers' text, over the runtime. @type {() => Module} */
const fromHelpers = () => fromText(new URL('./helpers.f.js', import.meta.url), helperSignatures, runtime)

/** The owned stage of the module that the lowering makes of the string helpers' text, over the runtime: what the lifetime pass writes. @type {(alone?: boolean) => Module} */
const fromStrings = (alone = false) => owned(fromText(new URL('./strings.f.js', import.meta.url), stringSignatures, stringsRuntime), alone)

/** The owned stage of the module that the lowering makes of the constants' text, over the runtime: what the lifetime pass writes. @type {(alone?: boolean) => Module} */
const fromConstants = (alone = false) => owned(fromText(new URL('./constants.f.js', import.meta.url), constantSignatures, stringsRuntime), alone)

/** The owned stage of the module that the lowering makes of the literals' text, over the runtime: what the lifetime pass writes. @type {(alone?: boolean) => Module} */
const fromLiterals = (alone = false) => owned(fromText(new URL('./literals.f.js', import.meta.url), literalSignatures, stringsRuntime), alone)

/** The owned stage of the module that the lowering makes of the arrays' text, over the runtime: what the lifetime pass writes. @type {(alone?: boolean) => Module} */
const fromArrays = (alone = false) => owned(fromText(new URL('./arrays.f.js', import.meta.url), arraySignatures, stringsRuntime), alone)

/** The owned stage of the module that the lowering makes of the reads' text, over the runtime: what the lifetime pass writes. @type {(alone?: boolean) => Module} */
const fromReads = (alone = false) => owned(fromText(new URL('./reads.f.js', import.meta.url), readSignatures, stringsRuntime), alone)

/** L1's error table, read from its text. */
const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(new URL('../../wasm/runtime/l1/error/module.f.js', import.meta.url), 'utf8'))).fast))

/** The owned stage of the module that the lowering makes of the throws' text, over the runtime and L1's error table: what the lifetime pass writes. @type {(alone?: boolean) => Module} */
const fromThrows = (alone = false) => owned(fromText(new URL('./throws.f.js', import.meta.url), throwSignatures, throwsRuntime(errors)), alone)

/** The owned stage of the module that the lowering makes of L1's text for the functions that throw its errors, over the runtime and the table. @type {(alone?: boolean) => Module} */
const fromL1Throws = (alone = false) => owned(lowerL1(l1Throws, l1Runtime(errors)), alone)

/** The owned stage of the module that the lowering makes of the builds' text, over the runtime: what the lifetime pass writes. @type {(alone?: boolean) => Module} */
const fromBuilds = (alone = false) => owned(fromText(new URL('./builds.f.js', import.meta.url), buildSignatures, stringsRuntime), alone)

/** The owned stage of the module that the lowering makes of L1's `toIterable`, over the runtime and the table. @type {(alone?: boolean) => Module} */
const fromL1Iterable = (alone = false) => owned(lowerL1(l1Iterable, l1Runtime(errors)), alone)

/** The owned stage of the module that the lowering makes of the objects' text, over the runtime. @type {(alone?: boolean) => Module} */
const fromObjects = (alone = false) => owned(fromText(new URL('./objects.f.js', import.meta.url), objectSignatures, stringsRuntime), alone)

/** The owned stage of the module that the lowering makes of L1's builders, over the runtime and the table. @type {(alone?: boolean) => Module} */
const fromL1Builders = (alone = false) => owned(lowerL1(l1Builders, l1Runtime(errors)), alone)

/** The owned stage of L1's coercions and `call`, over the runtime and the table. @type {(alone?: boolean) => Module} */
const fromL1Coerce = (alone = false) => owned(lowerL1(l1Coerce, l1Runtime(errors)), alone)

/** The owned stage of L1's `get`, over the runtime and the table. @type {(alone?: boolean) => Module} */
const fromL1Get = (alone = false) => owned(lowerL1(l1Get, l1Runtime(errors)), alone)

/** The owned stage of L1's arithmetic and relational operators, over the runtime and the table. @type {(alone?: boolean) => Module} */
const fromL1Arith = (alone = false) => owned(lowerL1(l1Arith, l1Runtime(errors)), alone)

/** The owned stage of every export of L1, over the runtime and the table. @type {(alone?: boolean) => Module} */
const fromL1Whole = (alone = false) => owned(lowerL1(l1Whole, l1Runtime(errors)), alone)

/** The plain stage of every export of L1, which a program links. @type {() => Module} */
const plainL1 = () => lowerL1(l1Whole, l1Runtime(errors))

/** The owned stage of the programs, which no table types, with the bodies of L1 that they reach linked in. @type {(debug?: boolean) => Module} */
const fromPrograms = (debug = false) => assertOk(lifetime(fromText(new URL('./programs.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** The programs of the records pass, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromRecords = (debug = false) => assertOk(lifetime(fromText(new URL('./records.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** The programs of the helpers `entry` and `hasEntry`, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromEntries = (debug = false) => assertOk(lifetime(fromText(new URL('./entries.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** The programs of the helpers `charCodeAt` and `slice`, lowered as the programs are. @type {(debug?: boolean, d1?: boolean) => Module} */
const fromIntrinsics = (debug = false, d1 = false) => assertOk(lifetime(fromText(new URL('./intrinsics.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(d1 ? { d1: {} } : { d1: false }), ...(debug ? { debug: true } : {}) })))

/** Missing, exact and extra arguments of L1's built-in methods, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromArity = (debug = false) => assertOk(lifetime(fromText(new URL('./arity.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/**
 * A number calling `at` with no argument and with two. The compiler accepts
 * the text; a checked `.f.js` cannot hold it, because `tsc` finds no `at` on
 * `number`. @type {(debug?: boolean) => Module}
 */
const fromNumberAt = (debug = false) => {
    const { fast, imports } = assertOk(sourceOf('/** @module */\nexport const missing = () => (1.5).at()\nexport const extra = () => (1.5).at(0, 9)\n'))
    return assertOk(lifetime(assertOk(lower({}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })(fast, imports))))
}

/** The JavaScript originals of {@link fromNumberAt}: both throw. */
const numberAt = /** @type {const} */ ({
    missing: () => /** @type {{ at: () => unknown }} */ (/** @type {unknown} */ (1.5)).at(),
    extra: () => /** @type {{ at: (i: number, extra: number) => unknown }} */ (/** @type {unknown} */ (1.5)).at(0, 9),
})

/** The guarded calls of an own record field, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromOptfield = (debug = false) => assertOk(lifetime(fromText(new URL('./optfield.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** The programs of the helper `refMap`, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromRefMaps = (debug = false) => assertOk(lifetime(fromText(new URL('./refmaps.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** The programs of the helper `structEq`, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromStructEqs = (debug = false) => assertOk(lifetime(fromText(new URL('./structeqs.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/**
 * The originals of the statics' programs, but `fromEntries`, whose twin is
 * the language's `Object.fromEntries`, the common runtime's body, where
 * JavaScript's iterates a string and throws errors of its own.
 */
const staticTwins = /** @type {const} */ ({ ...staticPrograms, fromEntries: (/** @type {unknown} */ e) => /** @type {(v: unknown) => unknown} */ (jsRuntime.static('Object.fromEntries'))(e) })

/** The programs of the statics, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromStatics = (debug = false) => assertOk(lifetime(fromText(new URL('./statics.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** The programs of integers that the lowering knows, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromStringLiterals = (debug = false) => assertOk(lifetime(fromText(new URL('./strlit.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
const fromIntValues = (debug = false) => assertOk(lifetime(fromText(new URL('./intvalues.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
/** The programs that throw a number, a boolean or a bigint, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromThrown = (debug = false) => assertOk(lifetime(fromText(new URL('./thrown.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
/** The programs of the conversions `Boolean` and `+`, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromConversions = (debug = false) => assertOk(lifetime(fromText(new URL('./conversions.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
const fromToBigInt = (debug = false) => assertOk(lifetime(fromText(new URL('./tobigint.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
const fromIns = (debug = false) => assertOk(lifetime(fromText(new URL('./inops.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
const fromBits = (debug = false) => assertOk(lifetime(fromText(new URL('./bitops.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
const fromPowers = (debug = false) => assertOk(lifetime(fromText(new URL('./powers.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** The exports of `powers.f.js` as L1's `exponentiate`, run as JavaScript, answers them. */
const powerTwins = /** @type {const} */ ({
    power: (/** @type {unknown} */ a, /** @type {unknown} */ b) => exponentiate(a, b),
    powers: (/** @type {unknown} */ a) => [exponentiate(a, 2), exponentiate(a, -1), exponentiate(a, 0.5), exponentiate(2, a)],
    known: (/** @type {unknown} */ a) => {
        const n = number(a)
        return n ** 3 + (n + 1) ** 0.3
    },
})
const fromBoxedLoops = (debug = false) => assertOk(lifetime(fromText(new URL('./boxedloops.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
const fromGroups = (debug = false) => assertOk(lifetime(fromText(new URL('./groups.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
/** The function literals that are called where they are made, with no bound on inlining, or with `inlineLimit`. @type {(limit?: number, debug?: boolean) => Module} */
const fromImmediate = (limit, debug = false) => assertOk(lifetime(fromText(new URL('./immediate.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(limit === undefined ? {} : { inlineLimit: limit }), ...(debug ? { debug: true } : {}) })))
const fromConstObjects = (debug = false) => assertOk(lifetime(fromText(new URL('./constobjects.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
/** D1's witnesses of identity, lowered with D1. @type {(debug?: boolean) => Module} */
const fromIdentity = (debug = false) => assertOk(lifetime(fromText(new URL('./identity.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
/** The witnesses that throw past a literal that holds an owned array: the host's recover takes the cells it abandons. */
const identityAbandons = /** @type {const} */ (['exc', 'm8a', 'm8b', 'w5'])
const fromOwnedFields = (debug = false) => assertOk(lifetime(fromText(new URL('./ownedfields.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
const fromFallthrough = (debug = false) => assertOk(lifetime(fromText(new URL('./fallthrough.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
const fromOptCalls = (debug = false) => assertOk(lifetime(fromText(new URL('./optcalls.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
/** The calls of a guarded chain in parentheses in `optcalls.f.js`. */
const escapedCalls = /** @type {const} */ (['escaped', 'escapedSpread', 'escapedCall', 'escapedMethod', 'escapedOrder', 'escapedNone'])
/** The calls of helpers of the module, lowered with no bound on inlining, or with `inlineLimit`. @type {(limit?: number, debug?: boolean) => Module} */
const fromOutlines = (limit, debug = false) => assertOk(lifetime(fromText(new URL('./outlines.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(limit === undefined ? {} : { inlineLimit: limit }), ...(debug ? { debug: true } : {}) })))
/** The member functions of the specification that L1 has a body for. @type {(debug?: boolean) => Module} */
const fromMembers = (debug = false) => assertOk(lifetime(fromText(new URL('./members.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))
/** The programs of the common runtime's fold, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromFolds = (debug = false) => assertOk(lifetime(fromText(new URL('./folds.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** The closures of slice 11b, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromClosures = (debug = false) => assertOk(lifetime(fromText(new URL('./closures.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** The function groups that a function defines (B2 of #4631), lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromLocalGroups = (debug = false) => assertOk(lifetime(fromText(new URL('./localgroups.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** The spreads and rest parameters of slice 11c, lowered as the programs are. @type {(debug?: boolean) => Module} */
const fromSpreads = (debug = false) => assertOk(lifetime(fromText(new URL('./spreads.f.js', import.meta.url), {}, { ...l1Runtime(errors), l1: plainL1(), ...(debug ? { debug: true } : {}) })))

/** Each function of a module, taking its arguments as a list. @type {(m: object) => StringMap<_Twin>} */
const twinsOf = m => Object.fromEntries(Object.entries(m).map(([name, f]) => {
    const g = /** @type {(...xs: readonly _Value[]) => _Value} */ (f)
    return [name, /** @type {_Twin} */ (xs => g(...xs))]
}))

/** `pow` recurses `k` times, so the edges of `f64` do not suit `k`. @type {StringMap<readonly (readonly _Value[])[]>} */
const inputs = { pow: product([edges(['f64']), [0, -0, 1, 2, 10, -1, 0.5, 3.5]]) }

/**
 * `gcd` loops until a remainder is `0`, which a NaN or an infinity never
 * gives, so its inputs are finite: integers of both signs, and fractions
 * that divide each other. `index` reads the bounds of an index beside the
 * edges of `f64`. `steps` counts by `1` to twice its input, so its inputs
 * are small, a fraction and NaN among them.
 *
 * @type {StringMap<readonly (readonly _Value[])[]>}
 */
const helperInputs = {
    gcd: product([[0, -0, 1, 2, 6, 9, 12, -4, 0.5, 1.5, 1e300], [0, 1, 4, 6, -9, 0.25, 1.5]]),
    index: [...edges(['f64']), 4294967294, 4294967295, 4294967296, 4294967295.5, 1.5, -1].map(x => [x]),
    steps: [0, -0, 1, 2.25, 10, -3, -Infinity, NaN].map(x => [x]),
}

/**
 * Values for `strictEquals`: one of each kind, and of each kind two that
 * differ, or that are equal but not the same value, or the same value
 * twice: the two zeros and `NaN`, strings of the same units, bigints of
 * the same value, and arrays, objects and functions, which only the same
 * value equals.
 *
 * @type {readonly _Value[]}
 */
const anyValues = (() => {
    const array = [1]
    const object = { a: 1 }
    /** @type {() => number} */
    const f = () => 1
    return [
        undefined, null, false, true, 0, -0, NaN, 1, '', 'a', 'ab', 'a', 0n, 1n, -1n, 1n << 64n, 1n << 64n,
        array, array, [1], object, object, { a: 1 }, f, f, () => 1,
    ].map(any => ({ any }))
})()

/**
 * An operand of L1's string comparisons: a string of each length up to
 * three, two with a common prefix, units at both ends of their range, a
 * surrogate pair, which compares by its units, and half of one, or a value
 * of another kind, which neither takes.
 *
 * @type {readonly _Value[]}
 */
const operands = ['', 'a', 'b', 'ab', 'ba', 'abc', 'abd', '\u0000', '\uffff', '\ud83d\ude00', 'a\ud83d', 1, null, ['a']].map(any => ({ any }))

/** Every pair of operands, for both string comparisons. */
const pairs = product([operands, operands])

/** A float that a twin gets. @type {(v: _Value) => number} */
const float64 = v => {
    assert(typeof v === 'number', v)
    return v
}

/** The functions that read constants, on values as the host holds them: a value of `any` is a handle. @type {StringMap<_Twin>} */
const constantTwins = {
    scale: ([x]) => constants.scale(float64(x)),
    twice: ([x]) => constants.twice(float64(x)),
    shift: ([x]) => constants.shift(float64(x)),
    narrow: ([x]) => constants.narrow(float64(x)),
    dashed: ([v]) => ({ any: constants.dashed(held(v)) }),
    numberOrUndefined: ([v]) => ({ any: constants.numberOrUndefined(held(v)) }),
}

/** The functions that read string literals, on values as the host holds them. @type {StringMap<_Twin>} */
const literalTwins = {
    greet: ([v]) => ({ any: literals.greet(held(v)) }),
    empty: () => ({ any: literals.empty() }),
    units: () => literals.units(),
    surrogate: ([i]) => literals.surrogate(float64(i)),
    hello: ([s]) => ({ any: literals.hello(held(s)) }),
}

/** The twins of the builds, on the values that values of `any` hold. @type {StringMap<_Twin>} */
const buildTwins = {
    units: ([s]) => ({ any: builds.units(held(s)) }),
    repeated: ([v, n]) => ({ any: builds.repeated(held(v), float64(n)) }),
    rows: ([v]) => ({ any: builds.rows(held(v)) }),
    backwards: ([s]) => ({ any: builds.backwards(held(s)) }),
    step: ([s]) => builds.step(float64(s)),
    at: ([v, s]) => ({ any: builds.at(held(v), float64(s)) }),
    ordered: ([v]) => ({ any: builds.ordered(held(v)) }),
    stepped: ([v]) => ({ any: builds.stepped(held(v)) }),
}

/** Strings, and a value of each other kind. @type {readonly (readonly _Value[])[]} */
const iterables = [...['', 'a', 'ab', '\uD83D\uDE00', 'a\uD83D\uDE00b', '\uD800', '\uDC00a', '\uD800\uD800'], [], ['x', 'y'], {}, 1, 0n, undefined, null, true]
    .map(any => [{ any }])

/** The functions that make arrays, on values as the host holds them. @type {StringMap<_Twin>} */
const arrayTwins = {
    none: () => ({ any: arrays.none() }),
    pair: ([a, b]) => ({ any: arrays.pair(held(a), held(b)) }),
    nested: ([v]) => ({ any: arrays.nested(held(v)) }),
    counted: ([s]) => arrays.counted(held(s)),
    second: ([a, b]) => ({ any: arrays.second(held(a), held(b)) }),
    both: () => ({ any: arrays.both() }),
}

/** The reads, on values as the host holds them: a value of `any` is a handle. @type {StringMap<_Twin>} */
const readTwins = {
    pick: ([a, b, k]) => ({ any: reads.pick(held(a), held(b), float64(k)) }),
    only: ([a]) => ({ any: reads.only(held(a)) }),
    letter: ([k]) => ({ any: reads.letter(float64(k)) }),
    inner: ([a, k]) => ({ any: reads.inner(held(a), float64(k)) }),
}

/** The throws, on values as the host holds them: each throws what its original throws. @type {StringMap<_Twin>} */
const throwTwins = {
    textLength: ([v]) => throws.textLength(held(v)),
    rethrow: ([v]) => ({ any: throws.rethrow(held(v)) }),
    bigints: ([a, b]) => throws.bigints(held(a), held(b)),
    sign: ([x]) => throws.sign(float64(x)),
}

/** The string helpers, on values as the host holds them: a value of `any` is a handle. @type {StringMap<_Twin>} */
const stringTwins = {
    pair: ([a, b]) => ({ any: strings.pair(float64(a), float64(b)) }),
    twice: ([s]) => ({ any: strings.twice(held(s)) }),
    inner: ([s]) => ({ any: strings.inner(held(s)) }),
    trimStart: ([s]) => ({ any: strings.trimStart(held(s)) }),
    lastOfTwice: ([s]) => strings.lastOfTwice(held(s)),
    first: ([v]) => ({ any: strings.first(held(v)) }),
}

/**
 * Inputs of the string helpers: units at both ends of their range, past
 * them and between two integers; strings of each length up to four, a
 * surrogate half, and spaces at either end and between; arrays and objects
 * of a string, of a container and of nothing; and values of the kinds that
 * the helpers do not take.
 *
 * @type {StringMap<readonly (readonly _Value[])[]>}
 */
const stringInputs = (() => {
    const texts = ['', 'a', 'ab', 'abc', 'abcd', '\ud83d', ' ', '  ', ' a', '  a b ', 'a  ']
    const others = [undefined, null, true, 0, NaN, 1n, ['a'], { a: 'x' }, () => 0]
    const of = (/** @type {readonly unknown[]} */ xs) => xs.map(any => [{ any }])
    const containers = [[], ['x', 2], [[3]], {}, { a: 'x' }, { a: { b: 1 } }]
    return {
        pair: product([[0x61, 0, -0, 0xffff, 0x1_0000, -1, 0.5, NaN, Infinity], [0x62, 0xd83d]]),
        twice: of([...texts, ...others]),
        inner: of([...texts, ...others]),
        trimStart: of([...texts, ...others]),
        lastOfTwice: of([...texts, ...others]),
        first: of([...containers, ...texts, ...others]),
    }
})()

/**
 * Runs a program's exports against their originals on the values of the
 * parity table, an object of a nested object, one of a function and a
 * function of two arguments; `abandons` names the exports that may leave
 * what they made for a throw of L1 behind.
 *
 * @type {(m: Module, originals: object, abandons: readonly string[]) => void}
 */
const runPrograms = (m, originals, abandons) => {
    /** @type {(f: (...xs: readonly unknown[]) => unknown) => _Twin} */
    const boxed = f => xs => ({ any: f(...xs.map(held)) })
    const values = [
        ...withFunction.map(value),
        { a: { b: 1 } },
        { f: (/** @type {unknown} */ x) => x },
        (/** @type {unknown} */ a, /** @type {unknown} */ b) => [a, b],
    ]
    const few = values.filter((_, k) => k % 4 === 0)
    /** @type {StringMap<_Twin>} */
    const twins = Object.fromEntries(Object.entries(originals).map(([k, f]) => [k, boxed(/** @type {(...xs: readonly unknown[]) => unknown} */ (f))]))
    /** @type {(f: Function) => readonly (readonly _Value[])[]} */
    const rows = f => f.length === 0 ? [[]] : f.length === 1 ? values.map(any => [{ any }])
        : f.length === 2 ? values.flatMap(a => values.map(b => [{ any: a }, { any: b }]))
        : values.flatMap(a => few.flatMap(b => few.map(c => [{ any: a }, { any: b }, { any: c }])))
    run(m, twins, Object.fromEntries(Object.entries(originals).map(([k, f]) => [k, rows(f)])), abandons)
}

/**
 * The pages of memory that a program's export `name` leaves after `times`
 * calls more than after one: 0 where each call gives back every block that
 * it made, a group's shared array of captures included, so the paged heap
 * takes the same blocks again.
 *
 * @type {(m: Module, name: string, times: number) => number}
 */
const grown = (m, name, times) => {
    const checked = assertOk(check(m))
    const compiled = new WebAssembly.Module(new Uint8Array(write(emit(checked))))
    const loaded = loadAdmitting((values, { data, scratch, entries }) => jsTestHost(values, data, entries, emitA, scratch))
    const { exports, host } = loaded(compiled, [])
    const f = /** @type {() => bigint} */ (exports[name])
    const { memory } = /** @type {{ readonly memory: WebAssembly.Memory }} */ (host.imports)
    host.imports.drop(f())
    const before = memory.buffer.byteLength
    let k = 0
    while (k < times) { host.imports.drop(f()); k = k + 1 }
    return (memory.buffer.byteLength - before) / 0x1_0000
}

/** The original of each export of `tobigint.f.js` where its number is past the short range and has a fraction: L1's error. @type {() => never} */
const fraction = () => { throw l1Error.numberToBigint }

/** A fold step that adds the item to the state. @type {(x: unknown, s: unknown) => readonly unknown[]} */
const foldSum = (x, s) => [false, /** @type {number} */ (s) + /** @type {number} */ (x)]

/** A fold step that stops at the first item above 2, else counts. @type {(x: unknown, s: unknown) => readonly unknown[]} */
const foldStop = (x, s) => /** @type {number} */ (x) > 2 ? [true, ['found', x, s]] : [false, /** @type {number} */ (s) + 1]

/** A fold's completion that tags its last state. @type {(s: unknown) => unknown} */
const foldDone = s => ['done', s]

export const proof = {
    ir: () => assertEq(print(lowered()), [
        'fn atLeast(a: f64, b: f64) -> bool =',
        '    le(b, a)',
        '',
        'fn average(a: u(32), b: u(32)) -> f64 =',
        '    div(float(add(a, b)), 2.0)',
        '',
        'fn both(a: bool, b: bool) -> bool =',
        '    if a then b else a',
        '',
        'fn clamp(x: i(32), lo: i(32), hi: i(32)) -> i(32) =',
        '    if lt(x, lo) then lo else if lt(hi, x) then hi else x',
        '',
        'fn delta(a: u(16), b: u(16)) -> i(17) =',
        '    sub(a, b)',
        '',
        'fn differ(a: bool, b: bool) -> bool =',
        '    if a',
        '    then',
        '        if b then false else true',
        '    else',
        '        b',
        '',
        'fn distance(x: f64, y: f64, p: f64, q: f64) -> f64 =',
        '    hypot(sub(p, x), sub(q, y))',
        '',
        'fn early(a: f64, b: f64) -> f64 =',
        '    if lt(a, 0.0)',
        '    then',
        '        0.0',
        '    else',
        '        sub(',
        '            let #0 = mul(a, b)',
        '            add(#0, #0),',
        '            a',
        '        )',
        '',
        'fn either(a: bool, b: bool) -> bool =',
        '    if a then a else b',
        '',
        'fn greater(a: f64, b: f64) -> bool =',
        '    lt(b, a)',
        '',
        'fn hypot(a: f64, b: f64) -> f64 =',
        '    sqrt(add(mul(a, a), mul(b, b)))',
        '',
        'fn lessU64(a: u(64), b: u(64)) -> bool =',
        '    lt(a, b)',
        '',
        'fn magnitude(x: f64) -> f64 =',
        '    abs(neg(x))',
        '',
        'fn max(a: f64, b: f64) -> f64 =',
        '    if lt(a, b) then b else a',
        '',
        'fn negate(x: f64) -> f64 =',
        '    neg(x)',
        '',
        'fn notEqual(a: i(64), b: i(64)) -> bool =',
        '    if eq(a, b) then false else true',
        '',
        'fn opposite(x: i(32)) -> int(-2147483647, 2147483648) =',
        '    sub(0, x)',
        '',
        'fn pow(x: f64, k: f64) -> f64 =',
        '    if le(k, 0.0) then 1.0 else mul(x, pow(x, sub(k, 1.0)))',
        '',
        'fn product(a: u(32), b: u(32)) -> u(64) =',
        '    mul(a, b)',
        '',
        'fn safeDiv(a: f64, b: f64) -> f64 =',
        '    if eq(b, 0.0) then 0.0 else div(a, b)',
        '',
        'fn same(a: i(32), b: u(32)) -> bool =',
        '    eq(a, b)',
        '',
        'fn sameBool(a: bool, b: bool) -> bool =',
        '    if a then b else if b then false else true',
        '',
        'fn sign(x: i(32)) -> int(-1, 1) =',
        '    if lt(x, 0) then -1 else if eq(x, 0) then 0 else 1',
        '',
        'fn square(a: f64, b: f64) -> f64 =',
        '    let #0 = add(a, b)',
        '    mul(#0, #0)',
        '',
        'fn sum(a: u(32), b: u(32)) -> u(33) =',
        '    add(a, b)',
        '',
        'fn xor(a: bool, b: bool) -> bool =',
        '    if a',
        '    then',
        '        if b then false else true',
        '    else',
        '        b',
        '',
        'export atLeast, average, both, clamp, delta, differ, distance, early, either, greater, hypot, lessU64, magnitude, max, negate, notEqual, opposite, pow, product, safeDiv, same, sameBool, sign, square, sum, xor',
        '',
    ].join('\n')),
    run: () => run(lowered(), twinsOf(sample), inputs),
    l1: () => assertEq(print(fromL1()), [
        "import Any from fjs:l0",
        "    type any = undefined | null | boolean | number | string | bigint | array | object | function",
        "        kind: kind, carrier: i64, dup: dup, drop: drop, copy: undefined | null | boolean, literal: string by String.make_string",
        "    const undefined: any.only(undefined)",
        "    const null: any.only(null)",
        "    const true: any.only(boolean)",
        "    const false: any.only(boolean)",
        "    fn kind(v: any) -> int(0, 8)",
        "    fn to_f64(v: any.only(number)) -> f64c",
        "    fn from_f64(x: f64) -> any.only(number)",
        "    fn to_bool(v: any.only(boolean)) -> bool",
        "    fn from_bool(b: bool) -> any.only(boolean)",
        "    fn same(a: any.only(array, object, function), b: any.only(array, object, function)) -> bool",
        "    fn address(a: any.only(array, object, function)) -> f64",
        "    fn dup(v: any) -> any",
        "    fn drop(own v: any) -> unit",
        "",
        "import String from fjs:l0",
        "    fn length(s: any.only(string)) -> u(31)",
        "    fn unit(s: any.only(string), i: u(31)) -> u(16) may fail",
        "    fn from_unit(c: u(16)) -> any.only(string)",
        "    fn concat(a: any.only(string), b: any.only(string)) -> any.only(string)",
        "    fn substring(s: any.only(string), start: u(31), end: u(31)) -> any.only(string) may fail",
        "",
        "import BigInt from fjs:l0",
        "    fn length(b: any.only(bigint)) -> u(31)",
        "",
        "import Containers from fjs:l0",
        "    type builder = builder",
        "        carrier: i32",
        "    fn length(c: any.only(array, object)) -> u(31)",
        "    fn item(c: any.only(array, object), i: u(31)) -> any may fail",
        "    fn find(o: any.only(object), k: any.only(string)) -> i(32)",
        "    fn begin_array(n: u(31)) -> builder",
        "    fn begin_object(n: u(31)) -> builder",
        "    fn push(own b: builder, own v: any) -> builder, gives back b may fail",
        "    fn push_all(own b: builder, a: any.only(array)) -> builder, gives back b may fail",
        "    fn push_property(own b: builder, own k: any.only(string), own v: any) -> builder, gives back b may fail",
        "    fn seal(own b: builder) -> any.only(array, object) may fail",
        "    fn join(parts: any.only(array), separator: any.only(string)) -> any.only(string) may fail",
        "    fn key(o: any.only(object), i: u(31)) -> any.only(string) may fail",
        "",
        "import Functions from fjs:l0",
        "    fn length(f: any.only(function)) -> u(31)",
        "    fn make_function(c: code([any.only(function), any.only(array)], any), own frame: any.only(array), length: u(31), own text: any.only(string, undefined)) -> any.only(function)",
        "    fn make_member(c: code([any.only(function), any.only(array)], any), own group: any.only(array), m: u(31), length: u(31)) -> any.only(function)",
        "    fn call(f: any.only(function), args: any.only(array)) -> any may fail",
        "    fn text(f: any.only(function)) -> any.only(string, undefined)",
        "    fn throw(own v: any) -> never may fail",
        "    fn frame(self: any.only(function), i: u(31)) -> any may fail",
        "",
        "import Native from fjs:l1-native",
        "    fn bigintEquals(a: any.only(bigint), b: any.only(bigint)) -> bool",
        "    fn numberRemainder(a: f64, b: f64) -> f64",
        "    fn numberPower(a: f64, b: f64) -> f64",
        "    fn numberShiftRight(a: f64, b: f64) -> f64",
        "    fn numberShiftLeft(a: f64, b: f64) -> f64",
        "    fn numberUnsignedShiftRight(a: f64, b: f64) -> f64",
        "    fn numberAnd(a: f64, b: f64) -> f64",
        "    fn numberOr(a: f64, b: f64) -> f64",
        "    fn numberXor(a: f64, b: f64) -> f64",
        "    fn numberSqrt(a: f64) -> f64",
        "    fn numberToString(n: f64) -> any.only(string)",
        "    fn stringToNumber(s: any.only(string)) -> f64",
        "    fn stringEqual(a: any.only(string), b: any.only(string)) -> bool",
        "    fn stringBefore(a: any.only(string), b: any.only(string)) -> bool",
        "    fn arrayIndexOf(a: any.only(array), x: any.only(undefined, null, boolean, number, string, array, object), from: f64) -> f64",
        "    fn stringToBigInt(s: any.only(string)) -> any.only(bigint) may fail",
        "    fn bigintToString(b: any.only(bigint)) -> any.only(string)",
        "    fn bigintAdd(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint) may fail",
        "    fn bigintSubtract(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint) may fail",
        "    fn bigintMultiply(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint) may fail",
        "    fn bigintDivide(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint) may fail",
        "    fn bigintNegate(a: any.only(bigint)) -> any.only(bigint)",
        "    fn bigintRemainder(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint) may fail",
        "    fn bigintShiftRight(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint) may fail",
        "    fn bigintAnd(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint) may fail",
        "    fn bigintOr(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint) may fail",
        "    fn bigintXor(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint) may fail",
        "    fn bigintNot(a: any.only(bigint)) -> any.only(bigint) may fail",
        "    fn bigintToNumber(b: any.only(bigint)) -> f64",
        "    fn numberToBigInt(a: f64) -> any.only(bigint) may fail",
        "    fn stringParseBigInt(s: any.only(string)) -> any.only(bigint) may fail",
        "    fn bigintLess(a: any, b: any) -> f64",
        "",
        "import Arrays from fjs:ir/arrays",
        "    fn array_begin(n: u(31)) -> any.only(array)",
        "    fn array_push(own b: any.only(array), own v: any) -> any.only(array)",
        "    fn array_append(own b: any.only(array), a: any.only(array)) -> any.only(array) may fail",
        "    fn array_seal(own b: any.only(array)) -> any.only(array)",
        "    fn array_of_1(own v1: any) -> any.only(array)",
        "    fn array_of_2(own v1: any, own v2: any) -> any.only(array)",
        "    fn array_of_3(own v1: any, own v2: any, own v3: any) -> any.only(array)",
        "    fn array_of_4(own v1: any, own v2: any, own v3: any, own v4: any) -> any.only(array)",
        "    fn object_begin(n: u(31)) -> any.only(object)",
        "    fn object_push(own b: any.only(object), own k: any.only(string), own v: any) -> any.only(object) may fail",
        "    fn object_seal(own b: any.only(object)) -> any.only(object)",
        "    fn object_of_1(own k1: any.only(string), own v1: any) -> any.only(object)",
        "    fn object_of_2(own k1: any.only(string), own v1: any, own k2: any.only(string), own v2: any) -> any.only(object)",
        "    fn object_of_3(own k1: any.only(string), own v1: any, own k2: any.only(string), own v2: any, own k3: any.only(string), own v3: any) -> any.only(object)",
        "    fn object_of_4(own k1: any.only(string), own v1: any, own k2: any.only(string), own v2: any, own k3: any.only(string), own v3: any, own k4: any.only(string), own v4: any) -> any.only(object)",
        "    fn function_begin(c: code([any.only(function), any.only(array)], any), n: u(31), length: u(31), own text: any.only(string, undefined)) -> any.only(function)",
        "    fn function_push(own f: any.only(function), own v: any) -> any.only(function)",
        "    fn fixed_begin_0(c: code([any.only(function)], any), n: u(31), length: u(31), own text: any.only(string, undefined)) -> any.only(function)",
        "    fn fixed_begin_1(c: code([any.only(function), any], any), n: u(31), length: u(31), own text: any.only(string, undefined)) -> any.only(function)",
        "    fn fixed_begin_2(c: code([any.only(function), any, any], any), n: u(31), length: u(31), own text: any.only(string, undefined)) -> any.only(function)",
        "    fn fixed_begin_3(c: code([any.only(function), any, any, any], any), n: u(31), length: u(31), own text: any.only(string, undefined)) -> any.only(function)",
        "    fn call_0(f: any.only(function)) -> any may fail",
        "    fn call_1(f: any.only(function), a0: any) -> any may fail",
        "    fn call_2(f: any.only(function), a0: any, a1: any) -> any may fail",
        "    fn call_3(f: any.only(function), a0: any, a1: any, a2: any) -> any may fail",
        "",
        "const #c1: any.only(array) =",
        "    Arrays.array_seal(Arrays.array_push(Arrays.array_push(Arrays.array_push(Arrays.array_push(Arrays.array_push(Arrays.array_push(Arrays.array_push(Arrays.array_push(Arrays.array_push(Arrays.array_begin(9), \"undefined\"), \"object\"), \"boolean\"), \"number\"), \"string\"), \"bigint\"), \"object\"), \"object\"), \"function\"))",
        "",
        "fn strictEquals(a: any, b: any) -> bool =",
        "    let #0 = float(Any.kind(a))",
        "    if if eq(#0, float(Any.kind(b))) then false else true",
        "    then",
        "        false",
        "    else",
        "        if eq(#0, 4.0)",
        "        then",
        "            match a",
        "              string as a.string =>",
        "                match b",
        "                  string as b.string =>",
        "                    Native.stringEqual(a.string, b.string)",
        "                  else =>",
        "                    trap('not string')",
        "              else =>",
        "                trap('not string')",
        "        else",
        "            if eq(#0, 3.0)",
        "            then",
        "                eq(",
        "                    match a",
        "                      number as a.number =>",
        "                        Any.to_f64(a.number)",
        "                      else =>",
        "                        trap('not number'),",
        "                    match b",
        "                      number as b.number =>",
        "                        Any.to_f64(b.number)",
        "                      else =>",
        "                        trap('not number')",
        "                )",
        "            else",
        "                if eq(#0, 2.0)",
        "                then",
        "                    if",
        "                        match a",
        "                          boolean as a.boolean =>",
        "                            Any.to_bool(a.boolean)",
        "                          else =>",
        "                            trap('not boolean')",
        "                    then",
        "                        match b",
        "                          boolean as b.boolean =>",
        "                            Any.to_bool(b.boolean)",
        "                          else =>",
        "                            trap('not boolean')",
        "                    else",
        "                        if",
        "                            match b",
        "                              boolean as b.boolean =>",
        "                                Any.to_bool(b.boolean)",
        "                              else =>",
        "                                trap('not boolean')",
        "                        then",
        "                            false",
        "                        else",
        "                            true",
        "                else",
        "                    if eq(#0, 5.0)",
        "                    then",
        "                        match a",
        "                          bigint as a.bigint =>",
        "                            match b",
        "                              bigint as b.bigint =>",
        "                                Native.bigintEquals(a.bigint, b.bigint)",
        "                              else =>",
        "                                trap('not bigint')",
        "                          else =>",
        "                            trap('not bigint')",
        "                    else",
        "                        if",
        "                            let #1 =",
        "                                let #1 = eq(#0, 6.0)",
        "                                if #1 then #1 else eq(#0, 7.0)",
        "                            if #1 then #1 else eq(#0, 8.0)",
        "                        then",
        "                            match a",
        "                              array | object | function as a.same =>",
        "                                match b",
        "                                  array | object | function as b.same =>",
        "                                    Any.same(a.same, b.same)",
        "                                  else =>",
        "                                    trap('not array or object or function')",
        "                              else =>",
        "                                trap('not array or object or function')",
        "                        else",
        "                            true",
        "",
        "fn stringEquals(a: any, b: any) -> bool =",
        "    let #0 =",
        "        match a",
        "          string as a.string =>",
        "            a.string",
        "          else =>",
        "            trap('not string')",
        "    let #1 =",
        "        match b",
        "          string as b.string =>",
        "            b.string",
        "          else =>",
        "            trap('not string')",
        "    Native.stringEqual(#0, #1)",
        "",
        "fn stringIndex(s: any) -> f64 =",
        "    let #0 =",
        "        float(",
        "            match s",
        "              string as s.string =>",
        "                String.length(s.string)",
        "              bigint as s.bigint =>",
        "                BigInt.length(s.bigint)",
        "              array | object as s.containers =>",
        "                Containers.length(s.containers)",
        "              function as s.functions =>",
        "                Functions.length(s.functions)",
        "              undefined | null | boolean | number =>",
        "                trap('no length')",
        "        )",
        "    if",
        "        let #1 = eq(#0, 0.0)",
        "        if #1",
        "        then",
        "            #1",
        "        else",
        "            let #2 = lt(1.0, #0)",
        "            if #2",
        "            then",
        "                eq(",
        "                    float(",
        "                        match s",
        "                          string as s.string =>",
        "                            let unit.index = trunc_sat(u(31), 0.0)",
        "                            if eq(float(unit.index), 0.0) then String.unit(s.string, unit.index) else trap('inexact')",
        "                          else =>",
        "                            trap('not string')",
        "                    ),",
        "                    48.0",
        "                )",
        "            else",
        "                #2",
        "    then",
        "        -1.0",
        "    else",
        "        (",
        "            loop L0 (#1: { i: f64, value: f64 } = { i: 0.0, value: 0.0 })",
        "                if",
        "                    let #2 = lt(#1.i, #0)",
        "                    if #2 then le(0.0, #1.value) else #2",
        "                then",
        "                    let #2 =",
        "                        let #2 =",
        "                            float(",
        "                                match s",
        "                                  string as s.string =>",
        "                                    let unit.index.float = #1.i",
        "                                    let unit.index = trunc_sat(u(31), unit.index.float)",
        "                                    if eq(float(unit.index), unit.index.float) then String.unit(s.string, unit.index) else trap('inexact')",
        "                                  else =>",
        "                                    trap('not string')",
        "                            )",
        "                        if",
        "                            let #3 = le(48.0, #2)",
        "                            if #3 then le(#2, 57.0) else #3",
        "                        then",
        "                            sub(#2, 48.0)",
        "                        else",
        "                            -1.0",
        "                    let #3 = if lt(#2, 0.0) then -1.0 else add(mul(#1.value, 10.0), #2)",
        "                    br L0 { #1: { i: add(#1.i, 1.0), value: if lt(4294967295.0, #3) then -1.0 else #3 } }",
        "                else",
        "                    #1",
        "        ).value",
        "",
        "fn stringLess(a: any, b: any) -> bool =",
        "    let #0 =",
        "        match a",
        "          string as a.string =>",
        "            a.string",
        "          else =>",
        "            trap('not string')",
        "    let #1 =",
        "        match b",
        "          string as b.string =>",
        "            b.string",
        "          else =>",
        "            trap('not string')",
        "    Native.stringBefore(#0, #1)",
        "",
        "fn toBoolean(v: any) -> bool =",
        "    let #0 = float(Any.kind(v))",
        "    if eq(#0, 2.0)",
        "    then",
        "        match v",
        "          boolean as v.boolean =>",
        "            Any.to_bool(v.boolean)",
        "          else =>",
        "            trap('not boolean')",
        "    else",
        "        if eq(#0, 3.0)",
        "        then",
        "            match v",
        "              number as v.number =>",
        "                let #1 = Any.to_f64(v.number)",
        "                let #2 = eq(#1, #1)",
        "                if #2",
        "                then",
        "                    if eq(#1, 0.0) then false else true",
        "                else",
        "                    #2",
        "              else =>",
        "                trap('not number')",
        "        else",
        "            if",
        "                let #1 = eq(#0, 4.0)",
        "                if #1 then #1 else eq(#0, 5.0)",
        "            then",
        "                if",
        "                    eq(",
        "                        float(",
        "                            match v",
        "                              string as v.string =>",
        "                                String.length(v.string)",
        "                              bigint as v.bigint =>",
        "                                BigInt.length(v.bigint)",
        "                              array | object as v.containers =>",
        "                                Containers.length(v.containers)",
        "                              function as v.functions =>",
        "                                Functions.length(v.functions)",
        "                              undefined | null | boolean | number =>",
        "                                trap('no length')",
        "                        ),",
        "                        0.0",
        "                    )",
        "                then",
        "                    false",
        "                else",
        "                    true",
        "            else",
        "                let #1 =",
        "                    let #1 = eq(#0, 6.0)",
        "                    if #1 then #1 else eq(#0, 7.0)",
        "                if #1 then #1 else eq(#0, 8.0)",
        "",
        "fn typeOf(v: any) -> any =",
        "    let #0 = float(Any.kind(v))",
        "    let array.index = trunc_sat(u(31), #0)",
        "    if eq(float(array.index), #0)",
        "    then",
        "        if lt(array.index, Containers.length(self.#c1)) then Containers.item(self.#c1, array.index) else Any.undefined",
        "    else",
        "        Any.undefined",
        "",
        "export strictEquals, stringEquals, stringIndex, stringLess, toBoolean, typeOf",
        "",
    ].join('\n')),
    helpers: () => {
        const m = fromHelpers()
        assertStructurallySame(m.imports, [...l0, ['Native', native], ['Arrays', arraysIface]])
        assertEq(print({ ...m, imports: [] }), [
            'fn doubleBoth(a: u(8), b: u(16)) -> i(18) =',
            '    sub(add(a, a), add(b, b))',
            '',
            'fn gcd(a: f64, b: f64) -> f64 =',
            '    loop L0 (#0: { x: f64, y: f64 } = { x: a, y: b })',
            '        if if eq(#0.y, 0.0) then false else true then br L0 { #0: { x: #0.y, y: Native.numberRemainder(#0.x, #0.y) } } else #0.x',
            '',
            'fn index(n: f64) -> f64 =',
            '    if',
            '        let #0 =',
            '            let #0 = eq(Native.numberRemainder(n, 1.0), 0.0)',
            '            if #0 then le(0.0, n) else #0',
            '        if #0 then le(n, 4294967295.0) else #0',
            '    then',
            '        n',
            '    else',
            '        -1.0',
            '',
            'fn meanOfSquare(a: f64, b: f64) -> f64 =',
            '    let #0 = add(a, 1.0)',
            '    let #1 =',
            '        let #1 = add(b, 1.0)',
            '        mul(#1, #1)',
            '    div(add(#0, #1), 2.0)',
            '',
            'fn middle(a: f64, b: f64, c: f64, d: f64) -> f64 =',
            '    let #0 = { x: div(add(a, c), 2.0), y: div(add(b, d), 2.0) }',
            '    mul(#0.x, #0.y)',
            '',
            'fn mod3(a: f64) -> f64 =',
            '    remainder(a, 3.0)',
            '',
            'fn quadruple(x: f64) -> f64 =',
            '    sub(',
            '        let #0 = add(x, x)',
            '        add(#0, #0),',
            '        x',
            '    )',
            '',
            'fn remainder(a: f64, b: f64) -> f64 =',
            '    Native.numberRemainder(a, b)',
            '',
            'fn steps(a: f64) -> f64 =',
            '    let #0 = mul(a, 2.0)',
            '    loop L0 (#1: f64 = 0.0)',
            '        if lt(#1, #0) then br L0 { #1: add(#1, 1.0) } else #1',
            '',
            'fn sumOfTwice(a: f64, b: f64) -> f64 =',
            '    add(',
            '        add(a, a),',
            '        let #0 = add(b, 1.0)',
            '        add(#0, #0)',
            '    )',
            '',
            'export doubleBoth, gcd, index, meanOfSquare, middle, mod3, quadruple, remainder, steps, sumOfTwice',
            '',
        ].join('\n'))
    },
    helpersRun: () => run(owned(fromHelpers(), true), twinsOf(helpers), helperInputs),
    strings: () => {
        const m = fromStrings()
        assertStructurallySame(m.imports, [...l0, ['Native', native], ['Arrays', arraysIface]])
        assertEq(print({ ...m, imports: [] }), [
            'fn first(v: any) -> any =',
            '    if',
            '        let #0 =',
            '            let #0 = float(Any.kind(v))',
            '            let #1 = eq(#0, 6.0)',
            '            if #1 then #1 else eq(#0, 7.0)',
            '        if #0',
            '        then',
            '            let #1 =',
            '                float(',
            '                    match v',
            '                      string as v.string =>',
            '                        String.length(v.string)',
            '                      bigint as v.bigint =>',
            '                        BigInt.length(v.bigint)',
            '                      array | object as v.containers =>',
            '                        Containers.length(v.containers)',
            '                      function as v.functions =>',
            '                        Functions.length(v.functions)',
            '                      undefined | null | boolean | number =>',
            "                        trap('no length')",
            '                )',
            '            lt(0.0, #1)',
            '        else',
            '            #0',
            '    then',
            '        match v',
            '          array | object as v.item =>',
            '            let v.index = trunc_sat(u(31), 0.0)',
            "            if eq(float(v.index), 0.0) then Containers.item(v.item, v.index) else trap('inexact')",
            '          else =>',
            "            trap('not array or object')",
            '    else',
            '        Any.dup(v)',
            '',
            'fn inner(s: any) -> any.only(string) =',
            '    let #0 =',
            '        sub(',
            '            float(',
            '                match s',
            '                  string as s.string =>',
            '                    String.length(s.string)',
            '                  bigint as s.bigint =>',
            '                    BigInt.length(s.bigint)',
            '                  array | object as s.containers =>',
            '                    Containers.length(s.containers)',
            '                  function as s.functions =>',
            '                    Functions.length(s.functions)',
            '                  undefined | null | boolean | number =>',
            "                    trap('no length')",
            '            ),',
            '            1.0',
            '        )',
            '    match s',
            '      string as s.string =>',
            '        let s.end = trunc_sat(u(31), #0)',
            '        if eq(float(s.end), #0)',
            '        then',
            '            let s.start = trunc_sat(u(31), 1.0)',
            "            if eq(float(s.start), 1.0) then String.substring(s.string, s.start, s.end) else trap('inexact')",
            '        else',
            "            trap('inexact')",
            '      else =>',
            "        trap('not string')",
            '',
            'fn lastOfTwice(s: any) -> f64 =',
            '    let #0 =',
            '        match s',
            '          string as s.string =>',
            '            String.concat(s.string, s.string)',
            '          else =>',
            "            trap('not string')",
            '    let $0 =',
            '        if eq(float(String.length(#0)), 0.0)',
            '        then',
            '            -1.0',
            '        else',
            '            add(',
            '                let #1 = sub(float(String.length(#0)), 1.0)',
            '                float(',
            '                    let #1.index = trunc_sat(u(31), #1)',
            "                    if eq(float(#1.index), #1) then String.unit(#0, #1.index) else trap('inexact')",
            '                ),',
            '                float(String.length(#0))',
            '            )',
            '    let $1 = Any.drop(#0)',
            '    $0',
            '',
            'fn pair(a: f64, b: f64) -> any.only(string) =',
            '    let #0 =',
            '        let a.unit = trunc_sat(u(16), a)',
            "        if eq(float(a.unit), a) then String.from_unit(a.unit) else trap('inexact')",
            '    let $2 =',
            '        let #1 =',
            '            let b.unit = trunc_sat(u(16), b)',
            "            if eq(float(b.unit), b) then String.from_unit(b.unit) else trap('inexact')",
            '        let $0 = String.concat(#0, #1)',
            '        let $1 = Any.drop(#1)',
            '        $0',
            '    let $3 = Any.drop(#0)',
            '    $2',
            '',
            'fn trimStart(s: any) -> any.only(string) =',
            '    let #0 =',
            '        match s',
            '          string as s.string =>',
            '            s.string',
            '          else =>',
            "            trap('not string')",
            '    loop L0 (#1: any.only(string) = Any.dup(#0))',
            '        if',
            '            let #2 =',
            '                let #2 = float(String.length(#1))',
            '                lt(0.0, #2)',
            '            if #2',
            '            then',
            '                eq(',
            '                    float(',
            '                        let unit.index = trunc_sat(u(31), 0.0)',
            "                        if eq(float(unit.index), 0.0) then String.unit(#1, unit.index) else trap('inexact')",
            '                    ),',
            '                    32.0',
            '                )',
            '            else',
            '                #2',
            '        then',
            '            let $0 =',
            '                let #2 = float(String.length(#1))',
            '                let #1.end = trunc_sat(u(31), #2)',
            '                if eq(float(#1.end), #2)',
            '                then',
            '                    let #1.start = trunc_sat(u(31), 1.0)',
            "                    if eq(float(#1.start), 1.0) then String.substring(#1, #1.start, #1.end) else trap('inexact')",
            '                else',
            "                    trap('inexact')",
            '            let $1 = Any.drop(#1)',
            '            br L0 { #1: $0 }',
            '        else',
            '            #1',
            '',
            'fn twice(s: any) -> any.only(string) =',
            '    match s',
            '      string as s.string =>',
            '        String.concat(s.string, s.string)',
            '      else =>',
            "        trap('not string')",
            '',
            'export first, inner, lastOfTwice, pair, trimStart, twice',
            '',
        ].join('\n'))
    },
    stringsRun: () => run(fromStrings(true), stringTwins, stringInputs),
    // The constants' owned stage: each constant owns its value, and a function that answers one answers a dup of it.
    constants: () => {
        const m = fromConstants()
        assertStructurallySame(m.imports, [...l0, ['Native', native], ['Arrays', arraysIface]])
        assertEq(print({ ...m, imports: [] }), [
            'const #c0: f64 =',
            '    div(1.0, 2.0)',
            '',
            'const #c1: f64 =',
            '    mul(self.#c0, self.#c0)',
            '',
            'const #c2: f64 =',
            '    twice(2.0)',
            '',
            'const #c3: f64 =',
            '    mul(mul(2.0, 2.0), 2.0)',
            '',
            'const #c4: bool =',
            '    lt(self.#c1, self.#c0)',
            '',
            'const #c5: any.only(string) =',
            '    let fromUnit.unit = trunc_sat(u(16), 45.0)',
            "    if eq(float(fromUnit.unit), 45.0) then String.from_unit(fromUnit.unit) else trap('inexact')",
            '',
            'const #c6: any.only(string) =',
            '    String.concat(self.#c5, self.#c5)',
            '',
            'fn dashed(v: any) -> any =',
            '    if eq(float(Any.kind(v)), 4.0)',
            '    then',
            '        let #0 =',
            '            match v',
            '              string as v.string =>',
            '                String.concat(self.#c6, v.string)',
            '              else =>',
            "                trap('not string')",
            '        let $0 = String.concat(#0, self.#c6)',
            '        let $1 = Any.drop(#0)',
            '        $0',
            '    else',
            '        Any.dup(self.#c5)',
            '',
            'fn narrow(x: f64) -> f64 =',
            '    if self.#c4 then mul(x, self.#c0) else x',
            '',
            'fn numberOrUndefined(v: any) -> any =',
            '    if eq(float(Any.kind(v)), 3.0) then Any.dup(v) else Any.undefined',
            '',
            'fn scale(x: f64) -> f64 =',
            '    add(mul(x, self.#c1), self.#c0)',
            '',
            'fn shift(x: f64) -> f64 =',
            '    sub(add(x, self.#c2), self.#c3)',
            '',
            'fn twice(x: f64) -> f64 =',
            '    add(x, x)',
            '',
            'export dashed, narrow, numberOrUndefined, scale, shift, twice',
            '',
        ].join('\n'))
    },
    // Each call comes after `init`, on cells that the host then keeps, the constants' among them, and leaves them as it found them.
    constantsRun: () => run(fromConstants(true), constantTwins, {}),
    // A string literal is a borrow: a function that answers one answers a dup of it.
    literals: () => {
        const m = fromLiterals()
        assertStructurallySame(m.imports, [...l0, ['Native', native], ['Arrays', arraysIface]])
        assertEq(print({ ...m, imports: [] }), [
            'fn empty() -> any.only(string) =',
            '    Any.dup("")',
            '',
            'fn greet(v: any) -> any =',
            '    if eq(float(Any.kind(v)), 4.0)',
            '    then',
            '        let #0 = String.concat("hello", ", ")',
            '        let $0 =',
            '            match v',
            '              string as v.string =>',
            '                String.concat(#0, v.string)',
            '              else =>',
            "                trap('not string')",
            '        let $1 = Any.drop(#0)',
            '        $0',
            '    else',
            '        Any.dup("hello")',
            '',
            'fn hello(s: any) -> any.only(string) =',
            '    match s',
            '      string as s.string =>',
            '        String.concat("hello", s.string)',
            '      else =>',
            "        trap('not string')",
            '',
            'fn surrogate(i: f64) -> f64 =',
            '    float(',
            '        let i.index = trunc_sat(u(31), i)',
            '        if eq(float(i.index), i) then String.unit("😀", i.index) else trap(\'inexact\')',
            '    )',
            '',
            'fn units() -> f64 =',
            '    add(float(String.length("café")), float(String.length("😀")))',
            '',
            'export empty, greet, hello, surrogate, units',
            '',
        ].join('\n'))
    },
    // The start function makes the literals, which the host then keeps, and each call leaves the cells as it found them.
    literalsRun: () => run(fromLiterals(true), literalTwins, {}),
    // An array is built once its items are values, and an item that a module's array or a call holds is a count of its own.
    arrays: () => {
        const m = fromArrays()
        assertStructurallySame(m.imports, [...l0, ['Native', native], ['Arrays', arraysIface]])
        assertEq(print({ ...m, imports: [] }), [
            "const #c0: any.only(array) =",
            "    Arrays.array_seal(Arrays.array_push(Arrays.array_push(Arrays.array_begin(2), Any.dup(\"a\")), Any.dup(\"b\")))",
            "",
            "fn both() -> any =",
            "    Any.dup(self.#c0)",
            "",
            "fn counted(s: any) -> f64 =",
            "    float(",
            "        let $0 =",
            "            let #0 =",
            "                match s",
            "                  string as s.string =>",
            "                    String.concat(s.string, s.string)",
            "                  else =>",
            "                    trap('not string')",
            "            Arrays.array_seal(Arrays.array_push(Arrays.array_push(Arrays.array_begin(2), Any.dup(s)), #0))",
            "        let $1 = Containers.length($0)",
            "        let $2 = Any.drop($0)",
            "        $1",
            "    )",
            "",
            "fn nested(v: any) -> any =",
            "    let #0 = Arrays.array_seal(Arrays.array_push(Arrays.array_begin(1), Any.dup(v)))",
            "    Arrays.array_seal(Arrays.array_push(Arrays.array_push(Arrays.array_push(Arrays.array_push(Arrays.array_begin(4), #0), Any.dup(\"x\")), Any.undefined), Any.null))",
            "",
            "fn none() -> any.only(array, object) =",
            "    Arrays.array_seal(Arrays.array_begin(0))",
            "",
            "fn pair(a: any, b: any) -> any.only(array, object) =",
            "    Arrays.array_seal(Arrays.array_push(Arrays.array_push(Arrays.array_begin(2), Any.dup(a)), Any.dup(b)))",
            "",
            "fn second(a: any, b: any) -> any =",
            "    let #0 = Arrays.array_seal(Arrays.array_push(Arrays.array_push(Arrays.array_begin(2), Any.dup(a)), Any.dup(b)))",
            "    let $0 =",
            "        let #0.index = trunc_sat(u(31), 1.0)",
            "        if eq(float(#0.index), 1.0) then Containers.item(#0, #0.index) else trap('inexact')",
            "    let $1 = Any.drop(#0)",
            "    $0",
            "",
            "export both, counted, nested, none, pair, second",
            "",
        ].join('\n'))
    },
    // The owned stage of the reads: an item that a read answers is owned, and so is `undefined` where it reads none.
    reads: () => {
        const m = fromReads()
        assertStructurallySame(m.imports, [...l0, ['Native', native], ['Arrays', arraysIface]])
        assertEq(print({ ...m, imports: [] }), [
            "const #c0: any.only(array) =",
            "    Arrays.array_seal(Arrays.array_push(Arrays.array_push(Arrays.array_push(Arrays.array_begin(3), Any.dup(\"a\")), Any.dup(\"b\")), Any.dup(\"c\")))",
            "",
            "fn inner(a: any, k: f64) -> any =",
            "    let #0 =",
            "        let #0 = Arrays.array_seal(Arrays.array_push(Arrays.array_begin(1), Any.dup(a)))",
            "        Arrays.array_seal(Arrays.array_push(Arrays.array_push(Arrays.array_begin(2), #0), Any.dup(\"x\")))",
            "    let $0 =",
            "        let #0.index = trunc_sat(u(31), k)",
            "        if eq(float(#0.index), k)",
            "        then",
            "            if lt(#0.index, Containers.length(#0)) then Containers.item(#0, #0.index) else Any.undefined",
            "        else",
            "            Any.undefined",
            "    let $1 = Any.drop(#0)",
            "    $0",
            "",
            "fn letter(k: f64) -> any =",
            "    let array.index = trunc_sat(u(31), k)",
            "    if eq(float(array.index), k)",
            "    then",
            "        if lt(array.index, Containers.length(self.#c0)) then Containers.item(self.#c0, array.index) else Any.undefined",
            "    else",
            "        Any.undefined",
            "",
            "fn only(a: any) -> any =",
            "    let #0 = Arrays.array_seal(Arrays.array_push(Arrays.array_begin(1), Any.dup(a)))",
            "    let $0 =",
            "        let #0.index = trunc_sat(u(31), 0.0)",
            "        if eq(float(#0.index), 0.0)",
            "        then",
            "            if lt(#0.index, Containers.length(#0)) then Containers.item(#0, #0.index) else Any.undefined",
            "        else",
            "            Any.undefined",
            "    let $1 = Any.drop(#0)",
            "    $0",
            "",
            "fn pick(a: any, b: any, k: f64) -> any =",
            "    let #0 = Arrays.array_seal(Arrays.array_push(Arrays.array_push(Arrays.array_begin(2), Any.dup(a)), Any.dup(b)))",
            "    let $0 =",
            "        let #0.index = trunc_sat(u(31), k)",
            "        if eq(float(#0.index), k)",
            "        then",
            "            if lt(#0.index, Containers.length(#0)) then Containers.item(#0, #0.index) else Any.undefined",
            "        else",
            "            Any.undefined",
            "    let $1 = Any.drop(#0)",
            "    $0",
            "",
            "export inner, letter, only, pick",
            "",
        ].join('\n'))
    },
    // Each array is the twin's, item by item, and each call seals every builder that it begins and leaves the cells as it found them.
    arraysRun: () => run(fromArrays(true), arrayTwins, {}),
    readsRun: () => run(fromReads(true), readTwins, {}),
    // A throw of a value is `Functions.throw` of it, and a read of L1's error table the string literal of its text.
    throws: () => {
        const m = fromThrows()
        assertStructurallySame(m.imports, [...l0, ['Native', native], ['Arrays', arraysIface]])
        assertEq(print({ ...m, imports: [] }), [
            'fn bigints(a: any, b: any) -> bool =',
            '    let #0 = float(Any.kind(a))',
            '    if if eq(#0, float(Any.kind(b))) then false else true then Functions.throw(Any.dup("TypeError: Cannot mix BigInt and other types, use explicit conversions")) else eq(#0, 5.0)',
            '',
            'fn rethrow(v: any) -> any =',
            '    Functions.throw(Any.dup(v))',
            '',
            'fn sign(x: f64) -> f64 =',
            '    if if eq(x, x) then false else true then Functions.throw(Any.dup("TypeError: unexpected type")) else if eq(x, 0.0) then Functions.throw(Any.dup("RangeError: Division by zero")) else if lt(x, 0.0) then -1.0 else 1.0',
            '',
            'fn textLength(v: any) -> f64 =',
            '    if if eq(float(Any.kind(v)), 4.0) then false else true',
            '    then',
            '        Functions.throw(Any.dup("not a string"))',
            '    else',
            '        float(',
            '            match v',
            '              string as v.string =>',
            '                String.length(v.string)',
            '              bigint as v.bigint =>',
            '                BigInt.length(v.bigint)',
            '              array | object as v.containers =>',
            '                Containers.length(v.containers)',
            '              function as v.functions =>',
            '                Functions.length(v.functions)',
            '              undefined | null | boolean | number =>',
            "                trap('no length')",
            '        )',
            '',
            'export bigints, rethrow, sign, textLength',
            '',
        ].join('\n'))
    },
    throwsRun: () => run(fromThrows(true), throwTwins, {}),
    // L1's functionText, lowered from L1's text over its error table, throws what L1's own throws.
    l1Throws: () => assertEq(print({ ...fromL1Throws(), imports: [] }), [
        'fn functionText(t: any) -> any =',
        '    if if eq(float(Any.kind(t)), 4.0) then false else true then Functions.throw(Any.dup("TypeError: Cannot convert a function to its text")) else Any.dup(t)',
        '',
        'export functionText',
        '',
    ].join('\n')),
    l1ThrowsRun: () => run(fromL1Throws(true), { functionText: ([t]) => ({ any: functionText(held(t)) }) }, {}),
    // buildArray is one loop of Containers' builder, and the callbacks are inlined in it.
    builds: () => assertEq(print({ ...fromBuilds(), imports: [] }).split('\n\n').find(f => f.startsWith('fn repeated(')), [
        'fn repeated(v: any, n: f64) -> any.only(array) =',
        '    let B0.n = trunc_sat(u(31), n)',
        '    if eq(float(B0.n), n)',
        '    then',
        '        loop B0 (B0.b: any.only(array) = Arrays.array_begin(B0.n), B0.s: f64 = 0.0, B0.i: f64 = 0.0)',
        '            if lt(B0.i, float(B0.n))',
        '            then',
        '                let B0.item = v',
        '                let B0.pushed = Arrays.array_push(B0.b, Any.dup(B0.item))',
        '                let B0.i.next = add(B0.i, 1.0)',
        '                let B0.s.next = if lt(B0.i.next, float(B0.n)) then add(B0.s, 1.0) else B0.s',
        '                br B0 { B0.b: B0.pushed, B0.s: B0.s.next, B0.i: B0.i.next }',
        '            else',
        '                Arrays.array_seal(B0.b)',
        '    else',
        "        trap('inexact')",
    ].join('\n')),
    // `ordered` throws `at`'s value, not `step`'s, and `stepped` throws `step`'s after its first item: each leaves its builder behind, which the host recovers.
    buildsRun: () => run(fromBuilds(true), buildTwins, {
        repeated: product([[{ any: 'v' }, { any: [] }], [0, -0, 1, 3, 0.5, -1, NaN, Infinity, 2147483648]]),
        step: [0, 1, -1, NaN].map(x => [x]),
        at: product([[{ any: 'v' }], [0, 1]]),
    }, ['ordered', 'stepped']),
    // L1's toIterable, lowered from L1's text: an array as it is, and a string's code points, each built in one pass.
    l1IterableRun: () => run(fromL1Iterable(true), { toIterable: ([v]) => ({ any: toIterable(held(v)) }) }, { toIterable: iterables }),
    l1Run: () => run(owned(fromL1(), true), {
        toBoolean: ([v]) => toBoolean(held(v)),
        stringEquals: ([a, b]) => stringEquals(held(a), held(b)),
        stringLess: ([a, b]) => stringLess(held(a), held(b)),
        strictEquals: ([a, b]) => strictEquals(held(a), held(b)),
        stringIndex: ([s]) => stringIndex(held(s)),
        typeOf: ([v]) => ({ any: typeOf(held(v)) }),
    }, {
        stringEquals: pairs,
        stringLess: pairs,
        strictEquals: product([anyValues, anyValues]),
        stringIndex: [...spellings, ...[[], ['a'], {}, 1, 0n, undefined].map(any => ({ any }))].map(s => [s]),
    }),
    // Object literals: a record of floats, and Containers objects of values of any.
    // Records of floats stay products; object literals of values of `any` are Containers objects, cast to `object`.
    objects: () => assertEq(print({ ...fromObjects(), imports: [] }), [
        'fn area(a: f64, b: f64) -> f64 =',
        '    let #0 = { x: a, y: b }',
        '    mul(#0.x, #0.y)',
        '',
        'fn empty() -> any.only(array, object) =',
        '    Arrays.object_seal(Arrays.object_begin(0))',
        '',
        'fn nested(v: any) -> any =',
        '    let #0 = Arrays.object_seal(Arrays.object_push(Arrays.object_begin(1), Any.dup("v"), Any.dup(v)))',
        '    Arrays.object_seal(Arrays.object_push(Arrays.object_begin(1), Any.dup("inner"), #0))',
        '',
        'fn pair(a: any, b: any) -> any.only(array, object) =',
        '    Arrays.object_seal(Arrays.object_push(Arrays.object_push(Arrays.object_begin(2), Any.dup("a"), Any.dup(a)), Any.dup("b"), Any.dup(b)))',
        '',
        'export area, empty, nested, pair',
        '',
    ].join('\n')),
    objectsRun: () => run(fromObjects(true), {
        area: ([x, y]) => /** @type {number} */ (x) * /** @type {number} */ (y),
        empty: () => ({ any: {} }),
        pair: ([a, b]) => ({ any: { a: held(a), b: held(b) } }),
        nested: ([v]) => ({ any: { inner: { v: held(v) } } }),
    }, {
        area: product([[0, 1, -2, 0.5], [0, 1, 3, -0.5]]),
        nested: anyValues.map(v => [v]),
    }),
    // L1's toIterable and objectSpread, lowered from L1's text: each builds what L1's own builds.
    l1Builders: () => {
        // L1's builders build in the IR heap, as every module lowered over a runtime does (S2)
        const m = fromL1Builders()
        assert(print({ ...m, imports: [] }).includes('Arrays.array_begin'))
        assert(print({ ...m, imports: [] }).includes('Arrays.object_begin'))
    },
    l1BuildersRun: () => run(fromL1Builders(true), {
        toIterable: ([v]) => ({ any: toIterable(held(v)) }),
        objectSpread: ([v]) => ({ any: objectSpread(held(v)) }),
    }, {
        toIterable: [
            ...[[], [1], [1, 2], 'a', 'ab', '\uD800\uDC00', '\uD800'].map(any => [{ any }]),
        ],
        objectSpread: [
            ...[{}, { a: 1 }, [], [1, 2], 'ab', 1, null, undefined].map(any => [{ any }]),
        ],
    }, ['toIterable']),
    // L1's coercions and call, lowered from L1's text: each answers what L1's own answers.
    l1Coerce: () => {
        const text = print({ ...fromL1Coerce(), imports: [] })
        assert(text.includes('Functions.call'))
        assert(text.includes('Containers.find'))
        assert(text.includes('Functions.text'))
        assert(text.includes('Containers.join'))
    },
    l1CoerceRun: () => {
        /** @type {StringMap<_Twin>} */
        const twins = {
            functionText: ([t]) => ({ any: functionText(held(t)) }),
            toPrimitive: ([v, preferString]) => ({ any: toPrimitive(held(v), preferString === true) }),
            toNumber: ([v]) => toNumber(held(v)),
            toNumeric: ([v]) => ({ any: toNumeric(held(v)) }),
            // `toString` as a key needs an explicit `_Twin`: Object's method
            // type and a destructuring twin do not assign under StringMap.
            toString: /** @type {_Twin} */ (xs => ({ any: l1ToString(held(xs[0])) })),
            call: ([f, args]) => ({ any: l1Call(held(f), held(args)) }),
        }
        return run(fromL1Coerce(true), twins, {
            toPrimitive: [
                ...[1, 'a', true, null, undefined, 1n, [], {}, (/** @type {unknown} */ x) => x].map(any => [{ any }, false]),
            ],
            toNumber: [
                ...[1, '1', true, false, null, undefined, [], (/** @type {unknown} */ x) => x].map(any => [{ any }]),
            ],
            toNumeric: [
                ...[1, 1n, '1', true, null, (/** @type {unknown} */ x) => x].map(any => [{ any }]),
            ],
            toString: [
                ...[1, 'a', true, null, undefined, 1n, [], {}, (/** @type {unknown} */ x) => x].map(any => [{ any }]),
            ],
            call: [
                [{ any: (/** @type {unknown} */ a, /** @type {unknown} */ b) => /** @type {number} */ (a) + /** @type {number} */ (b) }, { any: [2, 3] }],
                [{ any: () => 'ok' }, { any: [] }],
            ],
        }, ['toPrimitive', 'toNumber', 'toNumeric', 'toString', 'call'])
    },
    // L1's `get`, lowered from L1's text: each answers what L1's own answers.
    l1Get: () => {
        const text = print({ ...fromL1Get(), imports: [] })
        assert(text.includes('Containers.find'))
        assert(text.includes('Native.numberToString'))
        assert(text.includes('Functions.throw'))
        assert(text.includes('stringEquals'))
        assert(text.includes('stringIndex'))
    },
    l1GetRun: () => {
        /** @type {StringMap<_Twin>} */
        const twins = {
            stringEquals: ([a, b]) => stringEquals(held(a), held(b)),
            stringIndex: ([s]) => stringIndex(held(s)),
            get: ([a, k]) => ({ any: l1GetFn(held(a), held(k)) }),
            getOther: ([a, k]) => ({ any: getOther(held(a), held(k)) }),
        }
        const f = /** @type {() => unknown} */ (() => {})
        const reads = [
            [{ any: { a: 1 } }, { any: 'a' }],
            [{ any: { a: 1 } }, { any: 0 }],
            [{ any: [10, 20] }, { any: 1 }],
            [{ any: [10, 20] }, { any: '1' }],
            [{ any: [10, 20] }, { any: 'length' }],
            [{ any: 'ab' }, { any: 1 }],
            [{ any: 'ab' }, { any: 'length' }],
            [{ any: f }, { any: 'length' }],
            [{ any: f }, { any: 'name' }],
            [{ any: 1 }, { any: 'x' }],
            [{ any: true }, { any: 0 }],
            [{ any: undefined }, { any: 'a' }],
            [{ any: null }, { any: 'a' }],
        ]
        return run(fromL1Get(true), twins, {
            stringEquals: [
                [{ any: 'a' }, { any: 'a' }],
                [{ any: 'a' }, { any: 'b' }],
            ],
            stringIndex: [
                [{ any: '0' }],
                [{ any: '01' }],
                [{ any: 'a' }],
            ],
            get: reads,
            getOther: reads,
        })
    },
    // L1's arithmetic and relations, lowered from L1's text: each answers what L1's own answers.
    l1Arith: () => {
        const text = print({ ...fromL1Arith(), imports: [] })
        assert(text.includes('Native.bigintAdd'))
        assert(text.includes('Native.bigintLess'))
        assert(text.includes('Native.bigintDivide'))
        assert(text.includes('Functions.throw'))
        assert(text.includes('stringLess'))
    },
    l1ArithRun: () => {
        /** @type {StringMap<_Twin>} */
        const twins = {
            functionText: ([t]) => ({ any: functionText(held(t)) }),
            toPrimitive: ([v, preferString]) => ({ any: toPrimitive(held(v), preferString === true) }),
            toNumber: ([v]) => toNumber(held(v)),
            toNumeric: ([v]) => ({ any: toNumeric(held(v)) }),
            number: ([v]) => number(held(v)),
            toString: /** @type {_Twin} */ (xs => ({ any: l1ToString(held(xs[0])) })),
            stringLess: ([a, b]) => stringLess(held(a), held(b)),
            add: ([a, b]) => ({ any: add(held(a), held(b)) }),
            subtract: ([a, b]) => ({ any: subtract(held(a), held(b)) }),
            multiply: ([a, b]) => ({ any: multiply(held(a), held(b)) }),
            divide: ([a, b]) => ({ any: divide(held(a), held(b)) }),
            remainder: ([a, b]) => ({ any: remainder(held(a), held(b)) }),
            shiftRight: ([a, b]) => ({ any: shiftRight(held(a), held(b)) }),
            bitwiseAnd: ([a, b]) => ({ any: bitwiseAnd(held(a), held(b)) }),
            bitwiseOr: ([a, b]) => ({ any: bitwiseOr(held(a), held(b)) }),
            bitwiseXor: ([a, b]) => ({ any: bitwiseXor(held(a), held(b)) }),
            shiftLeft: ([a, b]) => ({ any: shiftLeft(held(a), held(b)) }),
            unsignedShiftRight: ([a, b]) => ({ any: unsignedShiftRight(held(a), held(b)) }),
            exponentiate: ([a, b]) => ({ any: exponentiate(held(a), held(b)) }),
            bitwiseNot: ([a]) => ({ any: bitwiseNot(held(a)) }),
            bigInt: ([a]) => ({ any: bigInt(held(a)) }),
            negate: ([a]) => ({ any: negate(held(a)) }),
            lessThan: ([a, b]) => lessThan(held(a), held(b)),
            greaterThan: ([a, b]) => greaterThan(held(a), held(b)),
            lessThanOrEqual: ([a, b]) => lessThanOrEqual(held(a), held(b)),
            greaterThanOrEqual: ([a, b]) => greaterThanOrEqual(held(a), held(b)),
        }
        // `divide` and `remainder` may abandon what they hold when
        // `Native.bigintDivide` or `Native.bigintRemainder` throws for a zero
        // divisor: that throw is a callee's, not `Functions.throw`.
        return run(fromL1Arith(true), twins, {
            functionText: [[{ any: 'x' }]],
            toPrimitive: [[{ any: 1 }, false], [{ any: 'a' }, true]],
            toNumber: [[{ any: 1 }], [{ any: '2' }], [{ any: true }]],
            toNumeric: [[{ any: 1 }], [{ any: 1n }], [{ any: '1' }]],
            number: [[{ any: 1 }], [{ any: 2n ** 64n }], [{ any: ' 3 ' }], [{ any: [4] }]],
            toString: [[{ any: 1 }], [{ any: 'a' }], [{ any: 1n }]],
            stringLess: [[{ any: 'a' }, { any: 'b' }], [{ any: 'b' }, { any: 'a' }]],
            add: [
                [{ any: 2 }, { any: 3 }],
                [{ any: 1n }, { any: 2n }],
                [{ any: 'a' }, { any: 1 }],
                [{ any: 1 }, { any: 'b' }],
                [{ any: 1n }, { any: 1 }],
            ],
            subtract: [
                [{ any: 5 }, { any: 2 }],
                [{ any: 5n }, { any: 2n }],
                [{ any: 1n }, { any: 1 }],
            ],
            multiply: [
                [{ any: 3 }, { any: 4 }],
                [{ any: 3n }, { any: 4n }],
            ],
            divide: [
                [{ any: 8 }, { any: 2 }],
                [{ any: 8n }, { any: 2n }],
                [{ any: 1 }, { any: 0 }],
                [{ any: 1n }, { any: 0n }],
            ],
            remainder: [
                [{ any: -7 }, { any: 2 }],
                [{ any: -7n }, { any: 2n }],
                [{ any: '9' }, { any: 4 }],
                [{ any: 1n }, { any: 0n }],
                [{ any: 1n }, { any: 1 }],
            ],
            shiftRight: [
                [{ any: -9 }, { any: 1 }],
                [{ any: -9n }, { any: 1n }],
                [{ any: 2 ** 32 + 8 }, { any: 33 }],
                [{ any: 1n }, { any: 1 }],
            ],
            bitwiseAnd: [
                [{ any: 12 }, { any: 10 }],
                [{ any: -4n }, { any: -6n }],
                [{ any: true }, { any: '3' }],
            ],
            bitwiseOr: [
                [{ any: 12 }, { any: 10 }],
                [{ any: -4n }, { any: 2n ** 70n }],
                [{ any: 1n }, { any: 1 }],
            ],
            bitwiseXor: [
                [{ any: 2 ** 31 }, { any: 1 }],
                [{ any: -4n }, { any: -6n }],
                [{ any: '7' }, { any: null }],
            ],
            shiftLeft: [
                [{ any: 1 }, { any: 31 }],
                [{ any: -3n }, { any: 70n }],
                [{ any: 5n }, { any: -1n }],
            ],
            unsignedShiftRight: [
                [{ any: -8 }, { any: 1 }],
                [{ any: 1n }, { any: 1n }],
                [{ any: 'x' }, { any: 0 }],
            ],
            exponentiate: [
                [{ any: 2 }, { any: -1074 }],
                [{ any: -3n }, { any: 41n }],
                [{ any: 10 }, { any: 23 }],
                [{ any: 2n }, { any: -1n }],
            ],
            bigInt: [
                [{ any: 5 }],
                [{ any: -(2 ** 70) }],
                [{ any: 1.5 }],
                [{ any: ' 0x1F ' }],
                [{ any: '-12' }],
                [{ any: '1.5' }],
                [{ any: true }],
                [{ any: 3n }],
                [{ any: undefined }],
            ],
            bitwiseNot: [
                [{ any: 5 }],
                [{ any: -(2n ** 70n) }],
                [{ any: '1.5' }],
            ],
            negate: [
                [{ any: 3 }],
                [{ any: 3n }],
                [{ any: -0 }],
            ],
            lessThan: [
                [{ any: 1 }, { any: 2 }],
                [{ any: 2 }, { any: 1 }],
                [{ any: 'a' }, { any: 'b' }],
                [{ any: 1n }, { any: 2n }],
                [{ any: 1n }, { any: 2 }],
                [{ any: NaN }, { any: 1 }],
            ],
            greaterThan: [
                [{ any: 2 }, { any: 1 }],
                [{ any: 1n }, { any: 2n }],
            ],
            lessThanOrEqual: [
                [{ any: 1 }, { any: 1 }],
                [{ any: 1 }, { any: 2 }],
                [{ any: NaN }, { any: 1 }],
            ],
            greaterThanOrEqual: [
                [{ any: 2 }, { any: 1 }],
                [{ any: 1n }, { any: 1n }],
            ],
        }, ['divide', 'remainder'])
    },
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
        // `../../wasm/runtime/l1/parity/proof.mjs` runs against the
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
        // `divide` may abandon what it holds when `Native.bigintDivide` throws
        // for a zero divisor, as in `l1ArithRun`.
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
    // Slice 11a: every export of the programs, of `any` alone, and the
    // bodies of L1 that they reach, by their linked names, and no others.
    programs: () => {
        const m = fromPrograms()
        // Program exports vs host heap brackets and host-object admission that link always exposes.
        const heapExports = [...m.exports].filter(k => k.startsWith('heap.')).toSorted()
        const hostAnyExports = [...m.exports].filter(k => k.startsWith('any.')).toSorted()
        const programExports = [...m.exports].filter(k => !k.startsWith('heap.') && !k.startsWith('any.')).toSorted()
        assertEq(programExports.join(' '), Object.keys(programs).toSorted().join(' '))
        assertEq(heapExports.join(' '),
            linkedHeapHostNames.toSorted().join(' '))
        assertEq(hostAnyExports.join(' '), [...linkedAnyHostNames, ...linkedAnyEntryNames].toSorted().join(' '))
        // linkHeap drops Heap and adds its Memory; Any no longer adds Units or Words: nothing crosses into NaNVM (S2).
        assertEq(m.imports.map(([k]) => k).join(' '), 'Ref Memory String BigInt Containers Functions Native')
        assert(m.defines !== undefined && m.defines.name === 'Any')
        const names = m.functions.map(([k]) => k)
        assert(names.includes('l1.add') && names.includes('l1.toPrimitive'))
        // Any's isRef is hinted always, so the inline pass writes it into its callers and leaves it out; program.proof.f.js checks the scalar functions.
        assert(names.includes('any.kind') && !names.includes('any.isRef'))
        assert(names.includes('heap.dup') && !names.includes('heap.type_of'))
        assert(names.includes('kind'))
        assert(!names.includes('l1.toIterable') && !names.includes('l1.objectSpread'))
        const text = print({ ...m, imports: [] })
        assert(text.includes('fn sum3(p0: any, p1: any, p2: any) -> any ='))
        assert(text.includes('any.kind(') && !text.includes('Any.kind('))
        // debug links the debug heap (checkedPaged), which answers type_of.
        assert(fromPrograms(true).functions.find(([k]) => k === 'heap.type_of') !== undefined)
    },
    // Each program answers what JavaScript answers on the values of the
    // parity table, an object of a nested object, one of a function and a
    // function of two arguments, and throws L1's value of the error that
    // JavaScript throws. A throw of L1 leaves what the caller made for it
    // behind, a boxed key or number, which the host recovers.
    programsRun: () => runPrograms(fromPrograms(), programs, ['allBelow', 'apply', 'below', 'bits', 'called', 'countDown', 'first', 'method', 'mixed', 'pair', 'sum3', 'twice']),
    // `%`, `>>` and `&` of numbers on the edges of the IR's own paths (`%` of two positive words, `>>` of a non-negative word by a
    // count in [0, 31], `&` of two non-negative words) and of the native rows: each answers what JavaScript does, `-0` included.
    bitsRun: () => {
        /** @type {readonly number[]} */
        const edges = [0, -0, 1, 2, 3, 7, 12, 31, 32, 33, -1, -9, 2 ** 31 - 1, 2 ** 31, 2 ** 32 - 1, 2 ** 32, 2 ** 32 + 8, 0.5, 1.5, -0.5, NaN, Infinity, -Infinity, 2 ** 53]
        const m = fromPrograms()
        // Any's and the Heap's exports stay, which the host reads a result through (no-Rust 7c1)
        run({ ...m, exports: ['bits', ...m.exports.filter(k => k.startsWith('any.') || k.startsWith('heap.'))] }, { bits: ([a, b]) => ({ any: programs.bits(held(a), held(b)) }) }, {
            bits: edges.flatMap(a => edges.map(b => [{ any: a }, { any: b }])),
        })
    },
    // The same programs on the debug paged heap (`debug: true`).
    programsRunDebug: () => runPrograms(fromPrograms(true), programs, ['allBelow', 'apply', 'below', 'bits', 'called', 'countDown', 'first', 'method', 'mixed', 'pair', 'sum3', 'twice']),
    // The records pass: the objects that a program only reads back by keys
    // that they have are split, so no function that reads one back builds
    // it, and every other object stays one.
    records: () => {
        const m = fromRecords()
        // An export whose body moved to bracket.body.f is printed from that body.
        /** @type {(name: string) => string} */
        const text = name => {
            const body = m.functions.find(([k]) => k === `bracket.body.${name}`)
            const src = body !== undefined ? body : m.functions.find(([k]) => k === name)
            return print({ ...m, imports: [], functions: src !== undefined ? [src] : [], exports: [] })
        }
        // an object of the IR heap, which programs build by default, is made whole or begins with `object_begin`
        /** @type {(name: string) => boolean} */
        const builds = name => ['object_begin', 'object_of_'].some(x => text(name).includes(x))
        for (const name of ['pair', 'counted', 'both', 'nested', 'chosen']) { assert(!builds(name), name) }
        for (const name of ['whole', 'missing', 'twice', 'given', 'reordered', 'kept']) { assert(builds(name), name) }
    },
    // Each answers what JavaScript answers, split or not.
    recordsRun: () => runPrograms(fromRecords(), records, ['both', 'counted', 'given', 'kept', 'reordered']),
    recordsRunDebug: () => runPrograms(fromRecords(true), records, ['both', 'counted', 'given', 'kept', 'reordered']),
    // Slice 11b: every export of the closures, and the lifted code of each
    // function that they make as a value, `(#self, #args) -> any`, which reads
    // its frame through `#self`, a block of the IR heap by default.
    closures: () => {
        const m = fromClosures()
        assertEq([...m.exports].filter(k => !k.startsWith('heap.') && !k.startsWith('any.')).toSorted().join(' '),
            Object.keys(closures).toSorted().join(' '))
        const text = print({ ...m, imports: [] })
        // a function of at most three parameters and no rest takes its arguments one by one (M4)
        assert(text.includes('fn #f1(#self: any.only(function), #a0: any) -> any ='))
        assert(text.includes('any.fixed_begin_1('))
        // function values are blocks of the IR heap by default, made and read through Any's module that holds them
        assert(text.includes('any.make_function('))
        assert(text.includes('any.frame(#self, 0)'))
    },
    // Each export of the closures answers what JavaScript answers, as the
    // programs do, and each function that it answers agrees with
    // JavaScript's on probes of its own; `given` passes one to a function of
    // JavaScript, which calls it.
    closuresRun: () => runPrograms(fromClosures(), closures, ['applied', 'callTwice', 'given', 'sameLocal', 'viaCallback']),
    closuresRunDebug: () => runPrograms(fromClosures(true), closures, ['applied', 'callTwice', 'given', 'sameLocal', 'viaCallback']),
    // `entry` and `hasEntry` bound to L1's bodies, called and read as values (#4613's stack).
    entriesRun: () => runPrograms(fromEntries(), entryPrograms, ['read', 'has', 'passed', 'asValue']),
    entriesRunDebug: () => runPrograms(fromEntries(true), entryPrograms, ['read', 'has', 'passed', 'asValue']),
    // `charCodeAt` and `slice` bound to L1's bodies, called and read as values, with D1 off and on and with release and debug heaps.
    intrinsicsRun: () => runPrograms(fromIntrinsics(), intrinsicPrograms, ['code', 'cut', 'cutFrom', 'codes', 'slices', 'own', 'asValue', 'passed', 'arity']),
    intrinsicsRunDebug: () => runPrograms(fromIntrinsics(true), intrinsicPrograms, ['code', 'cut', 'cutFrom', 'codes', 'slices', 'own', 'asValue', 'passed', 'arity']),
    intrinsicsRunD1: () => runPrograms(fromIntrinsics(false, true), intrinsicPrograms, ['code', 'cut', 'cutFrom', 'codes', 'slices', 'own', 'asValue', 'passed', 'arity']),
    intrinsicsRunD1Debug: () => runPrograms(fromIntrinsics(true, true), intrinsicPrograms, ['code', 'cut', 'cutFrom', 'codes', 'slices', 'own', 'asValue', 'passed', 'arity']),
    // Missing, exact and extra arguments of L1's built-in methods, with release and debug heaps alike.
    arityRun: () => runPrograms(fromArity(), arityPrograms, Object.keys(arityPrograms)),
    arityRunDebug: () => runPrograms(fromArity(true), arityPrograms, Object.keys(arityPrograms)),
    arityNumberRun: () => runPrograms(fromNumberAt(), numberAt, ['missing', 'extra']),
    arityNumberRunDebug: () => runPrograms(fromNumberAt(true), numberAt, ['missing', 'extra']),
    // An own record field's guarded call runs where the field is present and skips where it is not.
    optfieldRun: () => runPrograms(fromOptfield(), optfieldPrograms, ['own', 'missing']),
    optfieldRunDebug: () => runPrograms(fromOptfield(true), optfieldPrograms, ['own', 'missing']),
    // The helper `refMap` as a program calls it and reads it as a value, with release and debug heaps alike;
    // a set of a primitive key throws L1's error, as JavaScript's throws its own. A host's function is a key too,
    // at address 0, which `same` tells apart.
    refMapsRun: () => runPrograms(fromRefMaps(), refMapPrograms, ['setRead']),
    refMapsRunDebug: () => runPrograms(fromRefMaps(true), refMapPrograms, ['setRead']),
    // The helper `structEq` as a program calls it and reads it as a value, with release and debug heaps alike.
    structEqsRun: () => runPrograms(fromStructEqs(), structEqPrograms, []),
    structEqsRunDebug: () => runPrograms(fromStructEqs(true), structEqPrograms, []),
    // The statics as a program calls them and reads them as values, with release and debug heaps alike.
    staticsRun: () => runPrograms(fromStatics(), staticTwins, ['properties', 'fromEntries', 'maths', 'uri', 'units', 'asValues']),
    staticsRunDebug: () => runPrograms(fromStatics(true), staticTwins, ['properties', 'fromEntries', 'maths', 'uri', 'units', 'asValues']),
    // The common runtime's fold as a program calls it, with release and debug heaps alike: a step's throw, and a
    // source that is no array or string, throw as JavaScript's do.
    foldsRun: () => {
        const m = fromFolds()
        // the canonical text is the EDAG's fold, which calls L1's body, not a loop of the program's own
        assert(m.functions.some(([k]) => k === 'l1.tryFold'))
        runPrograms(m, foldPrograms, ['sum', 'firstPast'])
    },
    foldsRunDebug: () => runPrograms(fromFolds(true), foldPrograms, ['sum', 'firstPast']),
    // Groups of functions that a function defines, each member a function of its own block, with release and debug heaps alike.
    localGroupsRun: () => runPrograms(fromLocalGroups(), localGroupPrograms, []),
    localGroupsRunDebug: () => runPrograms(fromLocalGroups(true), localGroupPrograms, []),
    // Each call of a group gives its shared array of captures back with its last member: memory does not grow.
    localGroupsRelease: () => {
        const m = fromLocalGroups()
        for (const name of ['even', 'asValue', 'four', 'twoMade', 'keys', 'eighteen', 'escaped']) { assertEq(grown(m, name, 3000), 0) }
    },
    // Module constants that are object literals of scalars, built as objects of the heap, with release and debug heaps alike.
    constObjectsRun: () => runPrograms(fromConstObjects(), constObjectPrograms, ['withNone', 'innerSum', 'nestedSame', 'wrapped', 'viaHelper', 'sameTwice', 'sameInner', 'sameNaN', 'sameInLoop', 'sameReturned', 'keyBeforeValue', 'itemThenMember', 'repeatedKey']),
    ownedFieldsRun: () => runPrograms(fromOwnedFields(), ownedFieldPrograms, ['thenThrow', 'throwsAfter']),
    identityRun: () => runPrograms(fromIdentity(), identityPrograms, identityAbandons),
    // `if` statements that give no value, whose arms go on with what follows them, with release and debug heaps alike.
    fallthroughRun: () => runPrograms(fromFallthrough(), fallthroughPrograms, ['drain', 'count', 'sumUntil', 'walked']),
    fallthroughRunDebug: () => runPrograms(fromFallthrough(true), fallthroughPrograms, ['drain', 'count', 'sumUntil', 'walked']),
    // `BigInt` of the values JavaScript converts, with release and debug heaps alike.
    toBigIntRun: () => runPrograms(fromToBigInt(), toBigIntPrograms, ['big', 'wide']),
    toBigIntRunDebug: () => runPrograms(fromToBigInt(true), toBigIntPrograms, ['big', 'wide']),
    // a number past the short range that has a fraction throws L1's error, as JavaScript's `RangeError` says it does
    toBigIntFraction: () => run(fromToBigInt(), { big: fraction, wide: fraction, edges: fraction, fraction }, { big: [], wide: [], edges: [], fraction: [[]] }),
    // `Boolean(x)` and `+x`, L1's `toBoolean` and `toNumber` where the operand is not a boolean or a float, with release and debug heaps alike.
    conversionsRun: () => runPrograms(fromConversions(), conversionPrograms, ['truthy', 'known', 'plus', 'numbers']),
    conversionsRunDebug: () => runPrograms(fromConversions(true), conversionPrograms, ['truthy', 'known', 'plus', 'numbers']),
    // A throw of a value that the lowering boxes, with release and debug heaps alike.
    thrownRun: () => runPrograms(fromThrown(), thrownPrograms, ['inCallback']),
    thrownRunDebug: () => runPrograms(fromThrown(true), thrownPrograms, ['inCallback']),
    // The `in` operator of keys the parser admits, with release and debug heaps alike.
    insRun: () => runPrograms(fromIns(), inPrograms, ['has', 'guarded']),
    insRunDebug: () => runPrograms(fromIns(true), inPrograms, ['has', 'guarded']),
    // The bit operators of values of any and of numbers, with release and debug heaps alike.
    bitOpsRun: () => runPrograms(fromBits(), bitPrograms, ['anyBits', 'numberBits']),
    bitOpsRunDebug: () => runPrograms(fromBits(true), bitPrograms, ['anyBits', 'numberBits']),
    // `**` through L1 as WASM against L1 run as JavaScript, with release and debug heaps alike.
    powersRun: () => runPrograms(fromPowers(), powerTwins, ['power', 'powers']),
    powersRunDebug: () => runPrograms(fromPowers(true), powerTwins, ['power', 'powers']),
    // `sumUntil` of arrays whose items pass 100, so that the `break` leaves the loop, with release and debug heaps alike.
    sumUntilBreaks: () => {
        const rows = [[1, 101, 2], [-1, 3, 200, 5], [150]].map(xs => [{ any: xs }])
        const twins = { sumUntil: (/** @type {readonly _Value[]} */ [v]) => ({ any: fallthroughPrograms.sumUntil(held(v)) }) }
        // Only sumUntil runs: each other export has no rows.
        const inputs = { ...Object.fromEntries(Object.keys(fallthroughPrograms).map(k => [k, []])), sumUntil: rows }
        for (const debug of [false, true]) { run(fromFallthrough(debug), { ...Object.fromEntries(Object.keys(fallthroughPrograms).map(k => [k, twins.sumUntil])), ...twins }, inputs, []) }
    },
    // An integer the lowering knows, boxed where a program takes a value of any, with release and debug heaps alike.
    // `===` and `!==` of a value and a string literal, with release and debug heaps alike.
    stringLiteralsRun: () => runPrograms(fromStringLiterals(), stringLiteralPrograms, Object.keys(stringLiteralPrograms)),
    stringLiteralsRunDebug: () => runPrograms(fromStringLiterals(true), stringLiteralPrograms, Object.keys(stringLiteralPrograms)),
    intValuesRun: () => runPrograms(fromIntValues(), intValuePrograms, ['called', 'guarded', 'argument', 'parts', 'method', 'index']),
    intValuesRunDebug: () => runPrograms(fromIntValues(true), intValuePrograms, ['called', 'guarded', 'argument', 'parts', 'method', 'index']),
    // Loops whose parameter is an integer or a record of one, a value of any in a program, with release and debug heaps alike.
    boxedLoopsRun: () => runPrograms(fromBoxedLoops(), boxedLoopPrograms, ['counted', 'weighed', 'summed']),
    boxedLoopsRunDebug: () => runPrograms(fromBoxedLoops(true), boxedLoopPrograms, ['counted', 'weighed', 'summed']),
    // Each frame of a stack that a loop's parameter of `any` holds is given back.
    boxedLoopsRelease: () => assertEq(grown(fromBoxedLoops(), 'framesNested', 3000), 0),
    // Functions of the module that call each other, each called through its one value, with release and debug heaps alike.
    groupsRun: () => runPrograms(fromGroups(), groupPrograms, ['parity', 'same', 'missing']),
    groupsRunDebug: () => runPrograms(fromGroups(true), groupPrograms, ['parity', 'same', 'missing']),
    // Function literals called where they are made, inlined or, past a bound of 0, called, with release and debug heaps alike.
    immediateRun: () => runPrograms(fromImmediate(), immediatePrograms, Object.keys(immediatePrograms)),
    immediateRunDebug: () => runPrograms(fromImmediate(undefined, true), immediatePrograms, Object.keys(immediatePrograms)),
    immediateRunBound: () => runPrograms(fromImmediate(0), immediatePrograms, Object.keys(immediatePrograms)),
    immediateRunBoundDebug: () => runPrograms(fromImmediate(0, true), immediatePrograms, Object.keys(immediatePrograms)),
    // Guarded calls, with release and debug heaps alike: a callee that is no function throws as JavaScript's does.
    optCallsRun: () => runPrograms(fromOptCalls(), optCallPrograms, ['call', 'member', 'chain', 'thenRead', 'method', 'methodChain', 'stringMethod', 'arrayMethod', 'arrayFilter', 'spreadAny', ...escapedCalls]),
    optCallsRunDebug: () => runPrograms(fromOptCalls(true), optCallPrograms, ['call', 'member', 'chain', 'thenRead', 'method', 'methodChain', 'stringMethod', 'arrayMethod', 'arrayFilter', 'spreadAny', ...escapedCalls]),
    // Member functions of the specification, each against JavaScript, with release and debug heaps alike.
    membersRun: () => runPrograms(fromMembers(), memberPrograms, Object.keys(memberPrograms)),
    membersRunDebug: () => runPrograms(fromMembers(true), memberPrograms, Object.keys(memberPrograms)),
    // A bound of 0 makes each helper that it can a function of the IR; with no bound, each is inlined: both answer as JavaScript does.
    outlinesRun: () => runPrograms(fromOutlines(), outlinePrograms, ['throwing', 'order', 'throwOwned']),
    outlinesRunBound: () => runPrograms(fromOutlines(0), outlinePrograms, ['throwing', 'order', 'throwOwned']),
    outlinesRunBoundDebug: () => runPrograms(fromOutlines(0, true), outlinePrograms, ['throwing', 'order', 'throwOwned']),
    constObjectsRunDebug: () => runPrograms(fromConstObjects(true), constObjectPrograms, ['withNone', 'innerSum', 'nestedSame', 'wrapped', 'viaHelper', 'sameTwice', 'sameInner', 'sameNaN', 'sameInLoop', 'sameReturned', 'keyBeforeValue', 'itemThenMember', 'repeatedKey']),
    ownedFieldsRunDebug: () => runPrograms(fromOwnedFields(true), ownedFieldPrograms, ['thenThrow', 'throwsAfter']),
    identityRunDebug: () => runPrograms(fromIdentity(true), identityPrograms, identityAbandons),
    // Slice 11c: every export of the spreads, each against JavaScript.
    spreads: () => {
        const m = fromSpreads()
        assertEq([...m.exports].filter(k => !k.startsWith('heap.') && !k.startsWith('any.')).toSorted().join(' '),
            Object.keys(spreads).toSorted().join(' '))
    },
    spreadsRun: () => runPrograms(fromSpreads(), spreads, ['around', 'spreadCall', 'spreadMixed']),
    spreadsRunDebug: () => runPrograms(fromSpreads(true), spreads, ['around', 'spreadCall', 'spreadMixed']),
}
