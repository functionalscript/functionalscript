/**
 * What the proofs of the lowering share: the signatures of
 * [`sample.f.js`](./sample.f.js), of [`helpers.f.js`](./helpers.f.js), of
 * [`strings.f.js`](./strings.f.js), of [`constants.f.js`](./constants.f.js),
 * of [`literals.f.js`](./literals.f.js) and of [`arrays.f.js`](./arrays.f.js),
 * which FAST does not have, and what they take of [L1](./l1/module.f.js).
 *
 * @module
 *
 * @import { Interface, Signature } from '../types.ts'
 */

import { any, array, container } from '../l0/module.f.js'
import { bool, f64, i, int, only, signature, u } from '../module.f.js'
import { l1Runtime as importedL1Runtime, l1Whole as importedL1Whole } from './l1/module.f.js'
import { l1Source as importedL1Source, runtime as importedRuntime, sourceOf as importedSourceOf } from './l1/source/module.f.js'

export const sourceOf = importedSourceOf

export const runtime = importedRuntime

export const l1Source = importedL1Source

export const l1Runtime = importedL1Runtime

export const l1Whole = importedL1Whole

/** The runtime that `strings.f.js` is lowered over: the specifiers by which a module of this directory imports the L0 view and L1's native rows. */
export const stringsRuntime = { l0: '../../wasm/runtime/l0/module.f.js', native: '../../wasm/runtime/l1/native/module.f.js', arrays: importedRuntime.arrays }

/**
 * The runtime that `throws.f.js` is lowered over: that of `strings.f.js`,
 * and L1's error table, by the specifier of a module of this directory.
 *
 * @type {(table: readonly (readonly [string, string])[]) => { readonly l0: string, readonly native: string, readonly arrays: Interface, readonly errors: { readonly specifier: string, readonly table: readonly (readonly [string, string])[] } }}
 */
export const throwsRuntime = table => ({ ...stringsRuntime, errors: { specifier: '../../wasm/runtime/l1/error/module.f.js', table } })

const any2 = /** @type {const} */ ([['a', any], ['b', any]])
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

/** The signatures of `objects.f.js`, which the lowering reads over the runtime. @type {Readonly<Record<string, Signature>>} */
export const objects = {
    area: signature(f2, f64),
    empty: signature([], container),
    pair: signature(any2, container),
    nested: signature([['v', any]], any),
}
