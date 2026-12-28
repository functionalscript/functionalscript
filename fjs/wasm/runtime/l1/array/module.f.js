/**
 * L1's bodies of the array members of the specification,
 * `<name>Method(o, args)`: the callbacks, the searches, the copies and
 * `toSorted`. Those that programs call most have a second body, which takes
 * the arguments of a call of one number of them one by one, so that the
 * call makes no array of them: `map(o, f)` is `mapMethod(o, [f])`.
 *
 * @module
 */

import {
    ARRAY, BIGINT, FUNCTION, NULL, NUMBER, STRING, UNDEFINED, asNumber, buildArray, item, join, kind, length, substring,
} from '../../l0/module.f.js'
import { error } from '../error/module.f.js'
import { arrayIndexOf } from '../native/module.f.js'
import {
    _argumentOf, _bounded, call, _callback, _callbackOf, _memberFunction, _ownCall, _position, _positionOf, _relative, strictEquals, stringLess, toBoolean,
    toIntegerOrInfinity, toNumber, toString, _unitsIndex,
} from '../core/module.f.js'

/** The answers of `g` of each item of the array `o`, its index and the array, in order. @type {(o: unknown, g: (...xs: readonly unknown[]) => unknown) => unknown} */
const mapped = (o, g) => buildArray(length(o), 0, i => i + 1, i => g(item(o, i), i, o))

/**
 * `o.map(f)`: for an array, `f` of each item, its index and the array, in
 * order, as [`Array.prototype.map`](https://tc39.es/ecma262/#sec-array.prototype.map)
 * answers; for any other kind, the call of its own member `map`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const mapMethod = (o, args) => kind(o) !== ARRAY ? _ownCall(o, 'map', args) : mapped(o, _callbackOf(args))

/** `o.map(f)`, of exactly that argument: {@link mapMethod}. @type {(o: unknown, f: unknown) => unknown} */
export const map = (o, f) => kind(o) !== ARRAY ? _memberFunction(o, 'map')(f) : mapped(o, _callback(f))

/**
 * The first part from `i` on that holds an item: an array that is not
 * empty, or a value that is no array, which is its own one item; `n` where
 * none does.
 *
 * @type {(parts: unknown, n: number, i: number) => number}
 */
const nextPart = (parts, n, i) => {
    let r = { i }
    while (r.i < n && kind(item(parts, r.i)) === ARRAY && length(item(parts, r.i)) === 0) {
        r = { i: r.i + 1 }
    }
    return r.i
}

/**
 * The items of `parts`, flattened one level: the items of a part that is an
 * array, and any other part itself.
 *
 * @type {(parts: unknown) => unknown}
 */
const flatOnce = parts => {
    const n = length(parts)
    let r = { i: 0, total: 0 }
    while (r.i < n) {
        const p = item(parts, r.i)
        r = { i: r.i + 1, total: r.total + (kind(p) === ARRAY ? length(p) : 1) }
    }
    return r.total === 0 ? [] : buildArray(
        r.total,
        { i: nextPart(parts, n, 0), j: 0 },
        s => {
            const p = item(parts, s.i)
            return kind(p) === ARRAY && s.j + 1 < length(p) ? { i: s.i, j: s.j + 1 } : { i: nextPart(parts, n, s.i + 1), j: 0 }
        },
        s => {
            const p = item(parts, s.i)
            return kind(p) === ARRAY ? item(p, s.j) : p
        },
    )
}

/**
 * `o.flatMap(f)`: for an array, the answers of `f` of each item, its index
 * and the array, in order, each that is an array spread one level, as
 * [`Array.prototype.flatMap`](https://tc39.es/ecma262/#sec-array.prototype.flatmap)
 * answers; for any other kind, the call of its own member `flatMap`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const flatMapMethod = (o, args) => kind(o) !== ARRAY ? _ownCall(o, 'flatMap', args) : flatOnce(mapped(o, _callbackOf(args)))

/** `o.flatMap(f)`, of exactly that argument: {@link flatMapMethod}. @type {(o: unknown, f: unknown) => unknown} */
export const flatMap = (o, f) => kind(o) !== ARRAY ? _memberFunction(o, 'flatMap')(f) : flatOnce(mapped(o, _callback(f)))

/**
 * The first index from `from` on, stepping by `step`, whose item `f` finds,
 * called in that order up to it: -1 where none.
 *
 * @type {(o: unknown, f: (...xs: readonly unknown[]) => unknown, from: number, step: number) => number}
 */
const found = (o, f, from, step) => {
    const n = length(o)
    let r = { i: from, hit: false }
    while (!r.hit && r.i >= 0 && r.i < n) {
        r = toBoolean(f(item(o, r.i), r.i, o)) ? { i: r.i, hit: true } : { i: r.i + step, hit: false }
    }
    return r.hit ? r.i : -1
}

/**
 * `o.some(f)`: for an array, whether `f` of an item, its index and the
 * array is truthy, called in order up to the first that is, as
 * [`Array.prototype.some`](https://tc39.es/ecma262/#sec-array.prototype.some)
 * answers; for any other kind, the call of its own member `some`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const someMethod = (o, args) => kind(o) !== ARRAY ? _ownCall(o, 'some', args) : found(o, _callbackOf(args), 0, 1) >= 0

/** `o.some(f)`, of exactly that argument: {@link someMethod}. @type {(o: unknown, f: unknown) => unknown} */
export const some = (o, f) => kind(o) !== ARRAY ? _memberFunction(o, 'some')(f) : found(o, _callback(f), 0, 1) >= 0

/** The item of the array `o` at `i`, `undefined` where `i` is negative: what a search that found none answers. @type {(o: unknown, i: number) => unknown} */
const itemFound = (o, i) => i < 0 ? undefined : item(o, i)

/**
 * `o.find(f)`: for an array, the first item for which `f` of it, its index
 * and the array is truthy, else `undefined`, as
 * [`Array.prototype.find`](https://tc39.es/ecma262/#sec-array.prototype.find)
 * answers; for any other kind, the call of its own member `find`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const findMethod = (o, args) => kind(o) !== ARRAY ? _ownCall(o, 'find', args) : itemFound(o, found(o, _callbackOf(args), 0, 1))

/** `o.find(f)`, of exactly that argument: {@link findMethod}. @type {(o: unknown, f: unknown) => unknown} */
export const find = (o, f) => kind(o) !== ARRAY ? _memberFunction(o, 'find')(f) : itemFound(o, found(o, _callback(f), 0, 1))

/**
 * `o.findIndex(f)`: for an array, the index of the first item for which `f`
 * is truthy, else -1, as
 * [`Array.prototype.findIndex`](https://tc39.es/ecma262/#sec-array.prototype.findindex)
 * answers; for any other kind, the call of its own member `findIndex`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const findIndexMethod = (o, args) => kind(o) !== ARRAY ? _ownCall(o, 'findIndex', args) : found(o, _callbackOf(args), 0, 1)

/** `o.findIndex(f)`, of exactly that argument: {@link findIndexMethod}. @type {(o: unknown, f: unknown) => unknown} */
export const findIndex = (o, f) => kind(o) !== ARRAY ? _memberFunction(o, 'findIndex')(f) : found(o, _callback(f), 0, 1)

/**
 * `o.findLast(f)`: {@link findMethod} from the last item back, as
 * [`Array.prototype.findLast`](https://tc39.es/ecma262/#sec-array.prototype.findlast)
 * answers.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const findLastMethod = (o, args) => kind(o) !== ARRAY ? _ownCall(o, 'findLast', args) : itemFound(o, found(o, _callbackOf(args), length(o) - 1, -1))

/**
 * `o.findLastIndex(f)`: {@link findIndexMethod} from the last item back, as
 * [`Array.prototype.findLastIndex`](https://tc39.es/ecma262/#sec-array.prototype.findlastindex)
 * answers.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const findLastIndexMethod = (o, args) => kind(o) !== ARRAY ? _ownCall(o, 'findLastIndex', args) : found(o, _callbackOf(args), length(o) - 1, -1)

/**
 * `f` of the state, the item, its index and the array, for each index from
 * `from`, stepping by `step`, from the state `first` on.
 *
 * @type {(o: unknown, f: (...xs: readonly unknown[]) => unknown, first: unknown, from: number, step: number) => unknown}
 */
const folded = (o, f, first, from, step) => {
    const n = length(o)
    let i = from
    let state = first
    while (i >= 0 && i < n) {
        state = f(state, item(o, i), i, o)
        i = i + step
    }
    return state
}

/**
 * The fold of `reduce` and `reduceRight`, {@link folded} from `from`. The
 * first state is the second argument where the call gives one, even
 * `undefined`; else the first item that the fold reaches, and an empty
 * array then throws NaNVM's `TypeError`, as JavaScript throws one.
 *
 * @type {(o: unknown, args: unknown, from: number, step: number) => unknown}
 */
const reduced = (o, args, from, step) => {
    const f = _callbackOf(args)
    if (length(args) > 1) { return folded(o, f, item(args, 1), from, step) }
    if (length(o) === 0) { throw error.unexpectedType }
    return folded(o, f, item(o, from), from + step, step)
}

/**
 * `o.reduce(f, initial)`: for an array, the fold of `f` from the first item
 * on, as [`Array.prototype.reduce`](https://tc39.es/ecma262/#sec-array.prototype.reduce)
 * answers; for any other kind, the call of its own member `reduce`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const reduceMethod = (o, args) => kind(o) !== ARRAY ? _ownCall(o, 'reduce', args) : reduced(o, args, 0, 1)

/** `o.reduce(f, initial)`, of exactly those arguments: {@link reduceMethod}. @type {(o: unknown, f: unknown, initial: unknown) => unknown} */
export const reduceFrom = (o, f, initial) => kind(o) !== ARRAY ? _memberFunction(o, 'reduce')(f, initial) : folded(o, _callback(f), initial, 0, 1)

/**
 * `o.reduceRight(f, initial)`: for an array, the fold of `f` from the last
 * item back, as [`Array.prototype.reduceRight`](https://tc39.es/ecma262/#sec-array.prototype.reduceright)
 * answers; for any other kind, the call of its own member `reduceRight`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const reduceRightMethod = (o, args) => kind(o) !== ARRAY ? _ownCall(o, 'reduceRight', args) : reduced(o, args, length(o) - 1, -1)

/** `o.reduceRight(f, initial)`, of exactly those arguments: {@link reduceRightMethod}. @type {(o: unknown, f: unknown, initial: unknown) => unknown} */
export const reduceRightFrom = (o, f, initial) => kind(o) !== ARRAY ? _memberFunction(o, 'reduceRight')(f, initial) : folded(o, _callback(f), initial, length(o) - 1, -1)

/**
 * [`SameValueZero`](https://tc39.es/ecma262/#sec-samevaluezero), the
 * equality `includes` finds an item by: `===`, and `NaN` equal to itself.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
const sameValueZero = (a, b) => strictEquals(a, b) || (kind(a) === NUMBER && kind(b) === NUMBER && asNumber(a) !== asNumber(a) && asNumber(b) !== asNumber(b))

/**
 * The first index from `from`, stepping by `step`, whose item of the array
 * `o` equals `x`, by {@link sameValueZero} where `zero`, else by `===`:
 * -1 where none. A search up the array is the native row `arrayIndexOf`'s,
 * but for a bigint, a function or, where `zero`, a `NaN`, which it does not
 * take or finds in no item.
 *
 * @type {(o: unknown, x: unknown, from: number, step: number, zero: boolean) => number}
 */
const itemIndex = (o, x, from, step, zero) => {
    const k = kind(x)
    if (step === 1 && k !== BIGINT && k !== FUNCTION && !(zero && k === NUMBER && asNumber(x) !== asNumber(x))) { return arrayIndexOf(o, x, from) }
    const n = length(o)
    let r = { i: from, hit: false }
    while (!r.hit && r.i >= 0 && r.i < n) {
        r = (zero ? sameValueZero(item(o, r.i), x) : strictEquals(item(o, r.i), x)) ? { i: r.i, hit: true } : { i: r.i + step, hit: false }
    }
    return r.hit ? r.i : -1
}

/** Whether a value is an array or a string, the two kinds that the searches and `slice` answer for. @type {(o: unknown) => boolean} */
const isSequence = o => kind(o) === ARRAY || kind(o) === STRING

/**
 * The search of `includes` and `indexOf` in an array or a string: the first
 * index from the position `from` on where an array has `x`, by
 * {@link sameValueZero} where `zero`, else by `===`, or where a string has
 * the string of `x`; -1 where none.
 *
 * @type {(o: unknown, x: unknown, from: unknown, zero: boolean) => number}
 */
const indexFrom = (o, x, from, zero) => {
    const n = length(o)
    if (kind(o) === STRING) {
        const t = toString(x)
        return _unitsIndex(o, t, _bounded(_position(from), n), 1)
    }
    return n === 0 ? -1 : itemIndex(o, x, _relative(_position(from), n), 1, zero)
}

/**
 * `o.includes(x, from)`: for an array, whether an item from `from` on is
 * `x`, by {@link sameValueZero}, as
 * [`Array.prototype.includes`](https://tc39.es/ecma262/#sec-array.prototype.includes)
 * answers; for a string, whether the string of `x` is in it from `from` on,
 * as [`String.prototype.includes`](https://tc39.es/ecma262/#sec-string.prototype.includes)
 * answers; for any other kind, the call of its own member `includes`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const includesMethod = (o, args) => !isSequence(o) ? _ownCall(o, 'includes', args) : indexFrom(o, _argumentOf(args, 0), _argumentOf(args, 1), true) >= 0

/** `o.includes(x)`, of exactly that argument: {@link includesMethod}. @type {(o: unknown, x: unknown) => unknown} */
export const includes = (o, x) => !isSequence(o) ? _memberFunction(o, 'includes')(x) : indexFrom(o, x, undefined, true) >= 0

/**
 * `o.indexOf(x, from)`: for an array, the first index from `from` on whose
 * item is `x`, by `===`, as
 * [`Array.prototype.indexOf`](https://tc39.es/ecma262/#sec-array.prototype.indexof)
 * answers; for a string, where the string of `x` is first found from
 * `from` on, as [`String.prototype.indexOf`](https://tc39.es/ecma262/#sec-string.prototype.indexof)
 * answers; -1 where none; for any other kind, the call of its own member
 * `indexOf`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const indexOfMethod = (o, args) => !isSequence(o) ? _ownCall(o, 'indexOf', args) : indexFrom(o, _argumentOf(args, 0), _argumentOf(args, 1), false)

/** `o.indexOf(x)`, of exactly that argument: {@link indexOfMethod}. @type {(o: unknown, x: unknown) => unknown} */
export const indexOf = (o, x) => !isSequence(o) ? _memberFunction(o, 'indexOf')(x) : indexFrom(o, x, undefined, false)

/**
 * `o.lastIndexOf(x, from)`: the search of {@link indexOfMethod} from
 * `from` back, as
 * [`Array.prototype.lastIndexOf`](https://tc39.es/ecma262/#sec-array.prototype.lastindexof)
 * and [`String.prototype.lastIndexOf`](https://tc39.es/ecma262/#sec-string.prototype.lastindexof)
 * answer. For an array, a missing `from` is the last index, and an
 * explicit `undefined` is `0`; for a string, a `from` whose number is
 * `NaN` is the end.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const lastIndexOfMethod = (o, args) => {
    const k = kind(o)
    if (k === STRING) {
        const t = toString(_argumentOf(args, 0))
        const p = toNumber(_argumentOf(args, 1))
        const last = length(o) - length(t)
        const start = _bounded(p !== p ? Infinity : toIntegerOrInfinity(p), length(o))
        return _unitsIndex(o, t, start < last ? start : last, -1)
    }
    if (k !== ARRAY) { return _ownCall(o, 'lastIndexOf', args) }
    const n = length(o)
    if (n === 0) { return -1 }
    const p = length(args) > 1 ? _positionOf(args, 1) : n - 1
    return itemIndex(o, _argumentOf(args, 0), p < 0 ? n + p : (p > n - 1 ? n - 1 : p), -1, false)
}

/**
 * The items of an array, or the units of a string, from the position
 * `start` up to `end`, each relative, `end` that of the sequence where it
 * is `undefined`.
 *
 * @type {(o: unknown, start: unknown, end: unknown) => unknown}
 */
const sliced = (o, start, end) => {
    const n = length(o)
    const from = _relative(_position(start), n)
    const to = kind(end) === UNDEFINED ? n : _relative(_position(end), n)
    const last = to < from ? from : to
    return kind(o) === STRING ? substring(o, from, last) : buildArray(last - from, from, i => i + 1, i => item(o, i))
}

/**
 * `o.slice(start, end)`: for an array or a string, {@link sliced}, as
 * [`Array.prototype.slice`](https://tc39.es/ecma262/#sec-array.prototype.slice)
 * and [`String.prototype.slice`](https://tc39.es/ecma262/#sec-string.prototype.slice)
 * answer; for any other kind, the call of its own member `slice`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const sliceMethod = (o, args) => !isSequence(o) ? _ownCall(o, 'slice', args) : sliced(o, _argumentOf(args, 0), _argumentOf(args, 1))

/** `o.slice(start)`, of exactly that argument: {@link sliceMethod}. @type {(o: unknown, start: unknown) => unknown} */
export const sliceFrom = (o, start) => !isSequence(o) ? _memberFunction(o, 'slice')(start) : sliced(o, start, undefined)

/** `o.slice(start, end)`, of exactly those arguments: {@link sliceMethod}. @type {(o: unknown, start: unknown, end: unknown) => unknown} */
export const slice = (o, start, end) => !isSequence(o) ? _memberFunction(o, 'slice')(start, end) : sliced(o, start, end)

/**
 * `o.concat(...xs)`: for an array, its items, then each argument's items
 * where it is an array, else the argument itself, as
 * [`Array.prototype.concat`](https://tc39.es/ecma262/#sec-array.prototype.concat)
 * answers; for a string, the string and the string of each argument, as
 * [`String.prototype.concat`](https://tc39.es/ecma262/#sec-string.prototype.concat)
 * answers; for any other kind, the call of its own member `concat`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const concatMethod = (o, args) => {
    const k = kind(o)
    const n = length(args)
    if (k === ARRAY) { return flatOnce(buildArray(n + 1, 0, i => i + 1, i => i === 0 ? o : item(args, i - 1))) }
    if (k !== STRING) { return _ownCall(o, 'concat', args) }
    return join(buildArray(n + 1, 0, i => i + 1, i => i === 0 ? /** @type {string} */ (o) : toString(item(args, i - 1))), '')
}

/**
 * `o.join(separator)`: for an array, the strings of its items, `undefined`
 * and `null` as nothing, with the string of `separator` between, `,` where
 * it is `undefined`, as
 * [`Array.prototype.join`](https://tc39.es/ecma262/#sec-array.prototype.join)
 * answers; for any other kind, the call of its own member `join`. The
 * separator converts before any item.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const joinMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return _ownCall(o, 'join', args) }
    const s = _argumentOf(args, 0)
    const separator = kind(s) === UNDEFINED ? ',' : toString(s)
    return join(buildArray(length(o), 0, i => i + 1, i => {
        const x = item(o, i)
        const kx = kind(x)
        return kx === UNDEFINED || kx === NULL ? '' : toString(x)
    }), separator)
}

/**
 * Whether an item of the array `a` is an array.
 *
 * @type {(a: unknown) => boolean}
 */
const nested = a => {
    const n = length(a)
    let r = { i: 0 }
    while (r.i < n && kind(item(a, r.i)) !== ARRAY) {
        r = { i: r.i + 1 }
    }
    return r.i < n
}

/**
 * The items of the array `a` with arrays among them flattened `depth`
 * more levels deep: one level at a time, as long as levels and arrays
 * among the items are left, a call of itself last, so that it is a loop.
 *
 * @type {(a: unknown, depth: number) => unknown}
 */
const flatTo = (a, depth) => depth < 1 || !nested(a) ? a : flatTo(flatOnce(a), depth - 1)

/**
 * `o.flat(depth)`: for an array, its items with arrays among them
 * flattened `depth` levels deep, one where `depth` is `undefined`, as
 * [`Array.prototype.flat`](https://tc39.es/ecma262/#sec-array.prototype.flat)
 * answers; for any other kind, the call of its own member `flat`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const flatMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return _ownCall(o, 'flat', args) }
    const depth = kind(_argumentOf(args, 0)) === UNDEFINED ? 1 : _positionOf(args, 0)
    return flatTo(buildArray(length(o), 0, i => i + 1, i => item(o, i)), depth)
}

/**
 * A copy of the array `o` with `skip` items from `from` replaced by the
 * items of `items` from `first` on: what `with` and `toSpliced` answer.
 *
 * @type {(o: unknown, from: number, skip: number, items: unknown, first: number) => unknown}
 */
const spliced = (o, from, skip, items, first) => {
    const m = length(items)
    const added = m > first ? m - first : 0
    return buildArray(length(o) - skip + added, 0, i => i + 1, i => i < from ? item(o, i) : i < from + added ? item(items, i - from + first) : item(o, i - added + skip))
}

/**
 * The index of a relative position in a sequence of `n`, a negative one
 * counting from the end: NaNVM's `RangeError` where it is outside.
 *
 * @type {(p: number, n: number) => number}
 */
const indexIn = (p, n) => {
    const i = p < 0 ? n + p : p
    if (i < 0 || i >= n) { throw error.invalidIndex }
    return i
}

/**
 * `o.with(i, x)`: for an array, a copy with `x` at the position `i`, a
 * negative one counting from the end, as
 * [`Array.prototype.with`](https://tc39.es/ecma262/#sec-array.prototype.with)
 * answers, and NaNVM's `RangeError` for a position outside it; for any
 * other kind, the call of its own member `with`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const withMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return _ownCall(o, 'with', args) }
    return spliced(o, indexIn(_positionOf(args, 0), length(o)), 1, [_argumentOf(args, 1)], 0)
}

/**
 * `o.toReversed()`: for an array, its items from the last back, as
 * [`Array.prototype.toReversed`](https://tc39.es/ecma262/#sec-array.prototype.toreversed)
 * answers; for any other kind, the call of its own member `toReversed`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toReversedMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return _ownCall(o, 'toReversed', args) }
    const n = length(o)
    return buildArray(n, n - 1, i => i - 1, i => item(o, i))
}

/**
 * `o.toSpliced(start, count, ...xs)`: for an array, a copy with `count`
 * items from `start`, relative, replaced by `xs`, as
 * [`Array.prototype.toSpliced`](https://tc39.es/ecma262/#sec-array.prototype.tospliced)
 * answers: none replaced where the call passes no `start`, and all from
 * `start` on where it passes no `count`; for any other kind, the call of
 * its own member `toSpliced`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toSplicedMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return _ownCall(o, 'toSpliced', args) }
    const n = length(o)
    const given = length(args)
    const from = _relative(_positionOf(args, 0), n)
    const skip = given === 0 ? 0 : given === 1 ? n - from : _bounded(_positionOf(args, 1), n - from)
    return spliced(o, from, skip, args, 2)
}

/**
 * Whether the entry `x`, before `y` in the array being sorted, goes after
 * it, each entry the string of an item and the item: by the comparison `c`
 * of the two items, above zero, where it is a function, else by the
 * strings, as [`SortCompare`](https://tc39.es/ecma262/#sec-sortcompare)
 * orders two items that are not `undefined`. `NaN` is no answer above
 * zero, so the two keep their order.
 *
 * @type {(c: unknown, x: unknown, y: unknown) => boolean}
 */
const sortsAfter = (c, x, y) => kind(c) === UNDEFINED ? stringLess(item(y, 0), item(x, 0)) : toNumber(call(c, [item(x, 1), item(y, 1)])) > 0

/**
 * The state of a merge from the left run's `l` up to `lEnd` and the right
 * run's `r` up to `rEnd`, of which at least one is left, and whether the
 * next entry comes from the left: it does unless the left run is done or
 * its entry goes after the right one's, so equal entries keep their order.
 *
 * @type {(a: unknown, c: unknown, l: number, lEnd: number, r: number, rEnd: number) => { readonly l: number, readonly lEnd: number, readonly r: number, readonly rEnd: number, readonly left: boolean }}
 */
const merging = (a, c, l, lEnd, r, rEnd) => ({ l, lEnd, r, rEnd, left: r >= rEnd || (l < lEnd && !sortsAfter(c, item(a, l), item(a, r))) })

/**
 * The state after `s`, in a pass of runs of `w` over `n` entries: the next
 * of the same two runs, else the first of the next two.
 *
 * @type {(a: unknown, c: unknown, w: number, n: number, s: { readonly l: number, readonly lEnd: number, readonly r: number, readonly rEnd: number, readonly left: boolean }) => { readonly l: number, readonly lEnd: number, readonly r: number, readonly rEnd: number, readonly left: boolean }}
 */
const merged = (a, c, w, n, s) => {
    const l = s.left ? s.l + 1 : s.l
    const r = s.left ? s.r : s.r + 1
    if (l < s.lEnd || r < s.rEnd) { return merging(a, c, l, s.lEnd, r, s.rEnd) }
    const lEnd = s.rEnd + w > n ? n : s.rEnd + w
    return merging(a, c, s.rEnd, lEnd, lEnd, lEnd + w > n ? n : lEnd + w)
}

/**
 * The entries of `a`, more than `w`, with each two runs of `w` merged into
 * one of `2w`.
 *
 * @type {(a: unknown, c: unknown, w: number) => unknown}
 */
const mergePass = (a, c, w) => {
    const n = length(a)
    // {@link sortedFrom} makes a pass only where `w` is below `n`, so the first left run is whole.
    return buildArray(n, merging(a, c, 0, w, w, w + w > n ? n : w + w), s => merged(a, c, w, n, s), s => item(a, s.left ? s.l : s.r))
}

/**
 * The entries of `a`, whose runs of `w` are each in order, sorted: a pass
 * that doubles the runs at a time, a call of itself last, so that it is a
 * loop. A merge sort keeps equal entries in their order, as `toSorted`
 * must.
 *
 * @type {(a: unknown, c: unknown, w: number) => unknown}
 */
const sortedFrom = (a, c, w) => w >= length(a) ? a : sortedFrom(mergePass(a, c, w), c, w * 2)

/**
 * The first index from `i` whose item of the array `o` is not `undefined`:
 * there is one, since {@link toSortedMethod} asks only for as many as it
 * counted.
 *
 * @type {(o: unknown, i: number) => number}
 */
const nextDefined = (o, i) => {
    let r = { i }
    while (kind(item(o, r.i)) === UNDEFINED) {
        r = { i: r.i + 1 }
    }
    return r.i
}

/**
 * The items of sorted entries, then `undefined` up to `n` items.
 *
 * @type {(sorted: unknown, n: number) => unknown}
 */
const itemsThenUndefined = (sorted, n) => {
    return buildArray(n, 0, i => i + 1, i => i < length(sorted) ? item(item(sorted, i), 1) : undefined)
}

/**
 * `o.toSorted(c)`: for an array, its items in order, by the comparison `c`
 * where it is a function, else by their strings, each made once (none for a
 * lone item, which nothing compares), with `undefined` items last and equal ones in their order, as
 * [`Array.prototype.toSorted`](https://tc39.es/ecma262/#sec-array.prototype.tosorted)
 * answers; NaNVM's `TypeError` where `c` is neither `undefined` nor a
 * function; for any other kind, the call of its own member `toSorted`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toSortedMethod = (o, args) => {
    if (kind(o) !== ARRAY) { return _ownCall(o, 'toSorted', args) }
    const c = _argumentOf(args, 0)
    const kc = kind(c)
    if (kc !== UNDEFINED && kc !== FUNCTION) { throw error.invalidComparisonFunction }
    const n = length(o)
    let r = { i: 0, count: 0 }
    while (r.i < n) {
        r = { i: r.i + 1, count: kind(item(o, r.i)) === UNDEFINED ? r.count : r.count + 1 }
    }
    const count = r.count
    const entries = count === 0 ? [] : buildArray(count, nextDefined(o, 0), i => nextDefined(o, i + 1), i => {
        const x = item(o, i)
        return [kc === UNDEFINED && count > 1 ? toString(x) : '', x]
    })
    return itemsThenUndefined(sortedFrom(entries, c, 1), n)
}
