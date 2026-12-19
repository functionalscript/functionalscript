/**
 * What L1's member functions share: the method calls a program makes with
 * the receiver (`charCodeAt`, `at`, `every`, `filter`), and the readers of a
 * member function's receiver and arguments, `<name>Method(o, args)`, which
 * the [array](./array/module.f.js), [string](./string/module.f.js) and
 * [number](./number/module.f.js) members use.
 *
 * @module
 */

import {
    ARRAY, FUNCTION, STRING, asBoolean, asFunction, buildArray, fromUnit, item, kind, length, unit,
} from '../../l0/module.f.js'
import { error } from '../error/module.f.js'
import { toBoolean, toIntegerOrInfinity, toNumber } from '../abstract/module.f.js'
import { call, get } from '../operators/module.f.js'

/**
 * The member `name` of a receiver that has no method body here, as a
 * function: NaNVM's `TypeError` where it is none, before any argument
 * array is made for it.
 *
 * @type {(o: unknown, name: string) => (x: unknown) => unknown}
 */
const memberFunction = (o, name) => {
    const m = get(o, name)
    if (kind(m) !== FUNCTION) { throw error.unexpectedType }
    return asFunction(m)
}

/**
 * The method call `o.charCodeAt(pos)`: for a string, the UTF-16 unit at the
 * position `pos` converts to, or `NaN` outside the string, as
 * [`String.prototype.charCodeAt`](https://tc39.es/ecma262/#sec-string.prototype.charcodeat)
 * answers; for any other kind, the call of its member `charCodeAt`.
 *
 * @type {(o: unknown, pos: unknown) => unknown}
 */
export const charCodeAt = (o, pos) => {
    if (kind(o) !== STRING) { return memberFunction(o, 'charCodeAt')(pos) }
    const p = toIntegerOrInfinity(toNumber(pos))
    return p >= 0 && p < length(o) ? unit(o, p) : NaN
}

/**
 * The method call `o.at(i)`: for an array or a string, the item or the
 * one-unit string at the position `i` converts to, a negative one counting
 * from the end, or `undefined` outside it, as
 * [`Array.prototype.at`](https://tc39.es/ecma262/#sec-array.prototype.at)
 * and `String.prototype.at` answer; for any other kind, the call of its
 * member `at`.
 *
 * @type {(o: unknown, i: unknown) => unknown}
 */
export const at = (o, i) => {
    const k = kind(o)
    if (k !== ARRAY && k !== STRING) { return memberFunction(o, 'at')(i) }
    const n = length(o)
    const p = toIntegerOrInfinity(toNumber(i))
    const j = p < 0 ? n + p : p
    if (j < 0 || j >= n) { return undefined }
    return k === ARRAY ? item(o, j) : fromUnit(unit(o, j))
}

/**
 * The method call `o.every(f)`: for an array, whether `f` of each item, its
 * index and the array is truthy, calling `f` in order up to the first that
 * is not, as [`Array.prototype.every`](https://tc39.es/ecma262/#sec-array.prototype.every)
 * does; for any other kind, the call of its member `every`. A callback that
 * is no function throws NaNVM's `TypeError`, even for an empty array.
 *
 * @type {(o: unknown, f: unknown) => unknown}
 */
export const every = (o, f) => {
    if (kind(o) !== ARRAY) { return memberFunction(o, 'every')(f) }
    if (kind(f) !== FUNCTION) { throw error.unexpectedType }
    const g = asFunction(f)
    const n = length(o)
    let r = { i: 0, all: true }
    while (r.all && r.i < n) {
        r = { i: r.i + 1, all: toBoolean(g(item(o, r.i), r.i, o)) }
    }
    return r.all
}

/**
 * The first index from `i` whose item of `kept` is `true`: there is one,
 * since {@link filter} asks only for as many as it counted, and asks for
 * the first only where it counted one.
 *
 * @type {(kept: unknown, i: number) => number}
 */
const nextKept = (kept, i) => {
    let r = { i }
    while (!asBoolean(item(kept, r.i))) {
        r = { i: r.i + 1 }
    }
    return r.i
}

/**
 * The method call `o.filter(f)`: for an array, the items for which `f` of
 * the item, its index and the array is truthy, in order, as
 * [`Array.prototype.filter`](https://tc39.es/ecma262/#sec-array.prototype.filter)
 * answers; for any other kind, the call of its member `filter`. `f` is
 * called once for each item, in order, and what it answers is kept in an
 * array of booleans; a count of those, then one pass that builds the
 * answer from them, follow. A callback that is no function throws NaNVM's
 * `TypeError`, even for an empty array.
 *
 * @type {(o: unknown, f: unknown) => unknown}
 */
export const filter = (o, f) => {
    if (kind(o) !== ARRAY) { return memberFunction(o, 'filter')(f) }
    if (kind(f) !== FUNCTION) { throw error.unexpectedType }
    const g = asFunction(f)
    const n = length(o)
    const kept = buildArray(n, 0, i => i + 1, i => toBoolean(g(item(o, i), i, o)))
    let r = { i: 0, count: 0 }
    while (r.i < n) {
        r = { i: r.i + 1, count: asBoolean(item(kept, r.i)) ? r.count + 1 : r.count }
    }
    // The first state is found before any item is asked for, so none kept builds none.
    return r.count === 0 ? [] : buildArray(r.count, nextKept(kept, 0), i => nextKept(kept, i + 1), i => item(o, i))
}

/**
 * The call of `o`'s own member `name` with `args`, where `o` is no receiver
 * that the body of the member function answers: JavaScript calls what `o`
 * holds there, and a value that is no function throws NaNVM's `TypeError`.
 *
 * @type {(o: unknown, name: string, args: unknown) => unknown}
 */
export const _ownCall = (o, name, args) => call(get(o, name), args)

/**
 * The callback that an array's member function takes first: a value that is
 * no function throws NaNVM's `TypeError`, even for an empty array.
 *
 * @type {(args: unknown) => (...xs: readonly unknown[]) => unknown}
 */
export const _callbackOf = args => {
    const f = length(args) > 0 ? item(args, 0) : undefined
    if (kind(f) !== FUNCTION) { throw error.unexpectedType }
    return asFunction(f)
}

/**
 * The argument `i` of a call, `undefined` where the call passed none.
 *
 * @type {(args: unknown, i: number) => unknown}
 */
export const _argumentOf = (args, i) => length(args) > i ? item(args, i) : undefined

/**
 * The argument `i` as a position:
 * [`ToIntegerOrInfinity`](https://tc39.es/ecma262/#sec-tointegerorinfinity)
 * of its number, `0` where the call passed none.
 *
 * @type {(args: unknown, i: number) => number}
 */
export const _positionOf = (args, i) => toIntegerOrInfinity(toNumber(_argumentOf(args, i)))

/**
 * A relative position in a sequence of `n`: a negative one counts from the
 * end, and either is clamped to `0` to `n`, as `slice` takes its bounds.
 *
 * @type {(p: number, n: number) => number}
 */
export const _relative = (p, n) => p < 0 ? (n + p < 0 ? 0 : n + p) : (p > n ? n : p)

/**
 * A position clamped to `0` to `n`, as the string searches take theirs.
 *
 * @type {(p: number, n: number) => number}
 */
export const _bounded = (p, n) => p < 0 ? 0 : (p > n ? n : p)

/**
 * Whether the units of the string `t` are those of the string `s` from
 * `at` on, where `at + length(t) <= length(s)`.
 *
 * @type {(s: unknown, t: unknown, at: number) => boolean}
 */
export const _unitsAt = (s, t, at) => {
    const m = length(t)
    let r = { i: 0 }
    while (r.i < m && unit(s, at + r.i) === unit(t, r.i)) {
        r = { i: r.i + 1 }
    }
    return r.i === m
}

/**
 * The first position from `from`, stepping by `step`, where the string `t`
 * is found in the string `s`: -1 where none. An empty `t` is found at
 * `from` itself, where `from` is at most the length of `s`.
 *
 * @type {(s: unknown, t: unknown, from: number, step: number) => number}
 */
export const _unitsIndex = (s, t, from, step) => {
    const last = length(s) - length(t)
    let r = { i: from, hit: false }
    while (!r.hit && r.i >= 0 && r.i <= last) {
        r = _unitsAt(s, t, r.i) ? { i: r.i, hit: true } : { i: r.i + step, hit: false }
    }
    return r.hit ? r.i : -1
}
