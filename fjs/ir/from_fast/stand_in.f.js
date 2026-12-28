/**
 * A stand-in for L1, which the proofs of programs link in its place, and
 * the runtime of a program that links it, which
 * [`program.proof.f.js`](./program.proof.f.js) and
 * [`containers.proof.f.js`](./containers.proof.f.js) share.
 *
 * @module
 *
 * @import { Module } from '../types.ts'
 */

import { any, array, container, l0 } from '../l0/module.f.js'
import { bool, call, cast, constant, f64, f64c, false_, fn, get, lit } from '../module.f.js'
import { native } from '../native/module.f.js'
import { runtime } from './testlib.f.js'

const anyOne = /** @type {const} */ ([['v', any]])
const anyTwo = /** @type {const} */ ([['a', any], ['b', any]])

/**
 * A stand-in for L1, which a program links: each function that the
 * lowering of a program calls, of the signature that L1's has, with a body
 * that only shows what links, and a function and a constant that nothing
 * calls or reads until a function does.
 *
 * @type {Module}
 */
export const standIn = {
    imports: [...l0, ['Native', native]],
    constants: [['#c0', { type: any, value: constant('Any', 'undefined') }]],
    functions: [
        ...['add', 'subtract', 'multiply', 'divide', 'remainder', 'shiftRight', 'bitwiseAnd', 'get'].map(k => /** @type {const} */ ([k, fn(anyTwo, any, get('a'))])),
        ['negate', fn(anyOne, any, get('v'))],
        ['typeOf', fn(anyOne, any, constant('self', '#c0'))],
        ['number', fn(anyOne, f64, lit(f64c, 0))],
        ['toNumber', fn(anyOne, f64, lit(f64c, 0))],
        ['toString', fn(anyOne, any, get('v'))],
        ['toPropertyKey', fn(anyOne, any, get('v'))],
        ...['lessThan', 'lessThanOrEqual', 'greaterThan', 'greaterThanOrEqual', 'strictEquals'].map(k => /** @type {const} */ ([k, fn(anyTwo, bool, false_)])),
        ['toBoolean', fn(anyOne, bool, call('self', 'strictEquals', [get('v'), get('v')]))],
        ['call', fn([['f', any], ['args', any]], any, get('f'))],
        ['toIterable', fn(anyOne, array, cast(array, get('v'), 'v.array', x => x))],
        ['objectSpread', fn(anyOne, container, cast(container, get('v'), 'v.container', x => x))],
        ...['charCodeAt', 'at', 'every', 'filter'].map(k => /** @type {const} */ ([k, fn(anyTwo, any, get('a'))])),
        ['map', fn([['o', any], ['a', any]], any, get('a'))],
        ['slice', fn([['o', any], ['a', any], ['b', any]], any, get('b'))],
        ['sliceFrom', fn([['o', any], ['a', any]], any, get('a'))],
        ['mapMethod', fn([['o', any], ['args', any]], any, get('o'))],
        ['sliceMethod', fn([['o', any], ['args', any]], any, get('o'))],
        ['concatMethod', fn([['o', any], ['args', any]], any, get('o'))],
        ['requireObjectCoercible', fn(anyOne, any, get('v'))],
        ['unused', fn([], any, constant('Any', 'null'))],
    ],
    exports: [],
}

/**
 * The runtime of a program, which links the stand-in for L1. Its prints
 * build containers in the IR heap, as every program does;
 * `containers.proof.f.js` proves the IR heap's builders.
 */
export const programRuntime = { ...runtime, l1: standIn }
