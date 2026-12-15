/**
 * The bodies of today's natives as L1 operations
 * ([`l2-design.md` §2](../../../../../doc/sasha-gil/wasm/l2-design.md#2-todays-natives-become-l1-operations)):
 * the intrinsic `slice` of
 * [`fjs/js/intrinsic`](../../../../js/intrinsic/module.f.js), the statics
 * `String.fromCharCode` and `Object.entries`.
 * Each is written over the [L0 view](../../l0/module.f.js) and the L1
 * operations, and proved against the host's own function.
 *
 * [`fjs/js/runtime`](../../../../js/runtime/module.f.js) does not change:
 * the WASM backend is to bind these names to the bodies here once
 * `fjs/ir`'s lowering takes them, while the interpreter and the Rust
 * backend keep answering them natively. Nothing binds them yet: the
 * lowering takes only the method calls that L1 itself answers.
 * `charCodeAt` is one of those since #4063, so its body is L1's
 * [`charCodeAt`](../module.f.js), not one here, and so are the helpers
 * `entry` and `hasEntry`, which the lowering binds since #4613's stack.
 *
 * @module
 */

import {
    ARRAY, NULL, OBJECT, STRING, UNDEFINED,
    asArray, asString, buildArray, fromUnit, item, join, key, kind, length, substring, unit,
} from '../../l0/module.f.js'
import { toIntegerOrInfinity, toNumber } from '../module.f.js'
import { error } from '../error/module.f.js'
import { numberToString } from '../native/module.f.js'

/**
 * A position of [`String.prototype.slice`](https://tc39.es/ecma262/#sec-string.prototype.slice)
 * in a string of `n` units: a negative one counts from the end, and either
 * is clamped to `0` to `n`.
 *
 * @type {(x: number, n: number) => number}
 */
const position = (x, n) => {
    const p = toIntegerOrInfinity(x)
    return p < 0 ? (n + p < 0 ? 0 : n + p) : (p < n ? p : n)
}

/**
 * `String.prototype.slice`: the units of `s` from `start` up to `end`,
 * `end` the length when it is `undefined`, and `''` when `end` is not past
 * `start`.
 *
 * @type {(s: unknown, start: unknown, end: unknown) => string}
 */
export const slice = (s, start, end) => {
    const n = length(asString(s))
    const from = position(toNumber(start), n)
    const to = kind(end) === UNDEFINED ? n : position(toNumber(end), n)
    return substring(s, from, to < from ? from : to)
}

/**
 * [`ToUint16`](https://tc39.es/ecma262/#sec-touint16) of a number.
 *
 * @type {(x: number) => number}
 */
const uint16 = x => {
    const m = x === Infinity || x === -Infinity ? 0 : toIntegerOrInfinity(x) % 0x1_0000
    return m < 0 ? m + 0x1_0000 : m + 0
}

/**
 * [`String.fromCharCode`](https://tc39.es/ecma262/#sec-string.fromcharcode),
 * with its arguments as an array, as every variadic L1 operation takes
 * them: a string of one unit per argument, each `ToUint16` of its number.
 *
 * @type {(args: unknown) => string}
 */
export const fromCharCode = args => {
    const a = asArray(args)
    return join(buildArray(length(a), 0, i => i + 1, i => fromUnit(uint16(toNumber(item(a, i))))), '')
}

/**
 * [`Object.entries`](https://tc39.es/ecma262/#sec-object.entries), by
 * kind: an object's properties in order; an array's items and a string's
 * units under their index keys; a `TypeError` for `undefined` and `null`;
 * and `[]` for any other kind, which owns nothing enumerable.
 *
 * @type {(o: unknown) => readonly unknown[]}
 */
export const entries = o => {
    const k = kind(o)
    if (k === UNDEFINED || k === NULL) { throw error.nullishToObject }
    if (k === OBJECT) { return buildArray(length(o), 0, i => i + 1, i => [key(o, i), item(o, i)]) }
    if (k !== ARRAY && k !== STRING) { return [] }
    return buildArray(length(o), 0, i => i + 1, i => [numberToString(i), k === ARRAY ? item(o, i) : fromUnit(unit(o, i))])
}
