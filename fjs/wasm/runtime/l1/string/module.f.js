/**
 * L1's bodies of the string members of the specification,
 * `<name>Method(o, args)`: the reads, the searches, the members that build
 * a string, and the case conversions over the [case tables](../case/gen.module.f.js).
 *
 * @module
 */

import {
    FUNCTION, STRING, UNDEFINED, asNumber, asString, buildArray, concat, fromUnit, item, join, kind, length, substring,
    unit,
} from '../../l0/module.f.js'
import { numberUnsignedShiftRight } from '../native/module.f.js'
import { error } from '../error/module.f.js'
import {
    caseIgnorable, cased, lowerRuns, lowerSpecialMaps, lowerSpecialPoints, upperRuns, upperSpecialMaps,
    upperSpecialPoints,
} from '../case/gen.module.f.js'
import {
    _argumentOf, _bounded, call, _inRange, _memberFunction, _ownCall, _position, _positionOf, toNumber, toString, _truncated, _unitsAt,
    _unitsIndex,
} from '../core/module.f.js'

/**
 * `o.charAt(i)`: for a string, the one-unit string at the position `i`
 * converts to, or `''` outside it, as
 * [`String.prototype.charAt`](https://tc39.es/ecma262/#sec-string.prototype.charat)
 * answers; for any other kind, the call of its own member `charAt`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const charAtMethod = (o, args) => {
    if (kind(o) !== STRING) { return _ownCall(o, 'charAt', args) }
    const p = _positionOf(args, 0)
    return p >= 0 && p < length(o) ? fromUnit(unit(o, p)) : ''
}

/**
 * `o.codePointAt(i)`: for a string, the code point that starts at the
 * position `i` converts to, a surrogate pair's whole and a lone surrogate
 * itself, or `undefined` outside it, as
 * [`String.prototype.codePointAt`](https://tc39.es/ecma262/#sec-string.prototype.codepointat)
 * answers; for any other kind, the call of its own member `codePointAt`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const codePointAtMethod = (o, args) => {
    if (kind(o) !== STRING) { return _ownCall(o, 'codePointAt', args) }
    const n = length(o)
    const p = _positionOf(args, 0)
    if (p < 0 || p >= n) { return undefined }
    const u = unit(o, p)
    if (!_inRange(u, 0xD800, 0xDBFF) || p + 1 >= n) { return u }
    const low = unit(o, p + 1)
    return _inRange(low, 0xDC00, 0xDFFF) ? (u - 0xD800) * 0x400 + (low - 0xDC00) + 0x1_0000 : u
}

/**
 * `o.substring(start, end)`: for a string, the units between `start` and
 * `end`, each clamped to the string and in either order, `end` the end
 * where it is `undefined`, as
 * [`String.prototype.substring`](https://tc39.es/ecma262/#sec-string.prototype.substring)
 * answers; for any other kind, the call of its own member `substring`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const substringMethod = (o, args) => {
    if (kind(o) !== STRING) { return _ownCall(o, 'substring', args) }
    const n = length(o)
    const a = _bounded(_positionOf(args, 0), n)
    const b = kind(_argumentOf(args, 1)) === UNDEFINED ? n : _bounded(_positionOf(args, 1), n)
    return a < b ? substring(o, a, b) : substring(o, b, a)
}

/** Whether the string of `x` is the units of the string `o` from the position `from` on. @type {(o: unknown, x: unknown, from: unknown) => boolean} */
const startsAt = (o, x, from) => {
    const t = toString(x)
    const start = _bounded(_position(from), length(o))
    return start + length(t) <= length(o) && _unitsAt(o, t, start)
}

/**
 * `o.startsWith(t, from)`: for a string, whether the string of `t` is its
 * units from the position `from` on, as
 * [`String.prototype.startsWith`](https://tc39.es/ecma262/#sec-string.prototype.startswith)
 * answers; for any other kind, the call of its own member `startsWith`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const startsWithMethod = (o, args) => kind(o) !== STRING ? _ownCall(o, 'startsWith', args) : startsAt(o, _argumentOf(args, 0), _argumentOf(args, 1))

/** `o.startsWith(t)`, of exactly that argument: {@link startsWithMethod}. @type {(o: unknown, t: unknown) => unknown} */
export const startsWith = (o, t) => kind(o) !== STRING ? _memberFunction(o, 'startsWith')(t) : startsAt(o, t, undefined)

/**
 * `o.endsWith(t, end)`: for a string, whether the string of `t` is its
 * units up to the position `end`, its end where `end` is `undefined`, as
 * [`String.prototype.endsWith`](https://tc39.es/ecma262/#sec-string.prototype.endswith)
 * answers; for any other kind, the call of its own member `endsWith`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const endsWithMethod = (o, args) => {
    if (kind(o) !== STRING) { return _ownCall(o, 'endsWith', args) }
    const t = toString(_argumentOf(args, 0))
    const n = length(o)
    const end = kind(_argumentOf(args, 1)) === UNDEFINED ? n : _bounded(_positionOf(args, 1), n)
    const start = end - length(t)
    return start >= 0 && _unitsAt(o, t, start)
}

// The string members that build a string: G5 of the L1 methods

/**
 * The longest string NaNVM holds, `2³² − 1` units: a longer one throws
 * NaNVM's `RangeError`, as V8 throws its own for far shorter ones.
 *
 * @type {number}
 */
const longestString = 0xffff_ffff

/**
 * The positions of the string `t` in the string `s` from `from` on, each
 * the next one at least `step` after the last, `step` at least 1, as an
 * array, at most `most` of them.
 *
 * @type {(s: unknown, t: unknown, from: number, step: number, most: number) => unknown}
 */
const positionsOf = (s, t, from, step, most) => {
    let r = { i: _unitsIndex(s, t, from, 1), count: 0 }
    while (r.i >= 0 && r.count < most) {
        r = { i: _unitsIndex(s, t, r.i + step, 1), count: r.count + 1 }
    }
    return buildArray(r.count, _unitsIndex(s, t, from, 1), p => _unitsIndex(s, t, p + step, 1), p => p)
}

/**
 * How many units of the template `t` from `i` on make one piece of
 * [`GetSubstitution`](https://tc39.es/ecma262/#sec-getsubstitution) for a
 * string pattern: 2 for `$$`, `$&`, `` $` `` and `$'`, else 1. A string
 * pattern has no captures and no named groups, so `$1` and `$<name>` stay
 * as written, as JavaScript answers.
 *
 * @type {(t: unknown, i: number) => number}
 */
const pieceWidth = (t, i) => {
    if (unit(t, i) !== 0x24 || i + 1 >= length(t)) { return 1 }
    const c = unit(t, i + 1)
    return c === 0x24 || c === 0x26 || c === 0x60 || c === 0x27 ? 2 : 1
}

/**
 * The text that replaces the match of `m` units at `p` in `s` by the
 * template `t`, as [`GetSubstitution`](https://tc39.es/ecma262/#sec-getsubstitution)
 * answers for a string pattern: `$$` is `$`, `$&` the match, `` $` `` what
 * precedes it and `$'` what follows it.
 *
 * @type {(t: unknown, s: unknown, p: number, m: number) => unknown}
 */
const substitution = (t, s, p, m) => {
    const n = length(t)
    let r = { i: 0, count: 0 }
    while (r.i < n) {
        r = { i: r.i + pieceWidth(t, r.i), count: r.count + 1 }
    }
    return join(buildArray(r.count, 0, i => i + pieceWidth(t, i), i => {
        if (pieceWidth(t, i) === 1) { return fromUnit(unit(t, i)) }
        const c = unit(t, i + 1)
        return c === 0x24 ? '$' : c === 0x26 ? substring(s, p, p + m) : c === 0x60 ? substring(s, 0, p) : substring(s, p + m, length(s))
    }), '')
}

/**
 * Whether the string `t` holds a `$`, so that a template must be read for
 * its substitutions.
 *
 * @type {(t: unknown) => boolean}
 */
const hasDollar = t => _unitsIndex(t, '$', 0, 1) >= 0

/**
 * The text that replaces each match at the positions `ps` of the string `t`
 * in `s`: the answer of the function `v`, called with the match, its
 * position and `s`, in order, where `f`, else the
 * substitutions of `template`, which is all of it where it holds no `$`.
 *
 * @type {(s: unknown, ps: unknown, t: unknown, v: unknown, f: boolean, template: unknown) => unknown}
 */
const answersAt = (s, ps, t, v, f, template) => {
    const plain = !hasDollar(template)
    return buildArray(length(ps), 0, i => i + 1, i => {
        const p = asNumber(item(ps, i))
        return f ? toString(call(v, [t, p, s])) : plain ? template : substitution(template, s, p, length(t))
    })
}

/**
 * The string `s` with the match of `m` units at each of the positions `ps`
 * replaced by the answer of the same index.
 *
 * @type {(s: unknown, ps: unknown, m: number, answers: unknown) => unknown}
 */
const joinedAt = (s, ps, m, answers) => {
    const k = length(ps)
    return join(buildArray(k + k + 1, 0, i => i + 1, i => {
        if (i % 2 === 1) { return item(answers, (i - 1) / 2) }
        const j = i / 2
        return substring(s, j === 0 ? 0 : asNumber(item(ps, j - 1)) + m, j < k ? asNumber(item(ps, j)) : length(s))
    }), '')
}

/**
 * The string `s` with the string of `args[0]` replaced, at its first
 * position or, where `all`, at each, the next one searched from past the
 * last, by `args[1]`: a function's answer, called with the match, its
 * position and `s`, in order, after every position is found, else the
 * substitutions of its string, as
 * [`String.prototype.replace`](https://tc39.es/ecma262/#sec-string.prototype.replace)
 * and [`replaceAll`](https://tc39.es/ecma262/#sec-string.prototype.replaceall)
 * answer for a pattern that is no regular expression, which FunctionalScript
 * has none of.
 *
 * @type {(s: unknown, args: unknown, all: boolean) => unknown}
 */
const replaced = (s, args, all) => {
    const t = toString(_argumentOf(args, 0))
    const v = _argumentOf(args, 1)
    const f = kind(v) === FUNCTION
    const template = f ? '' : toString(v)
    const m = length(t)
    const ps = positionsOf(s, t, 0, m > 0 ? m : 1, all ? longestString : 1)
    if (length(ps) === 0) { return s }
    return joinedAt(s, ps, m, answersAt(s, ps, t, v, f, template))
}

/**
 * `o.replace(pattern, replacement)`: for a string, {@link replaced} at the
 * first position; for any other kind, the call of its own member `replace`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const replaceMethod = (o, args) => kind(o) !== STRING ? _ownCall(o, 'replace', args) : replaced(o, args, false)

/**
 * `o.replaceAll(pattern, replacement)`: for a string, {@link replaced} at
 * each position; for any other kind, the call of its own member
 * `replaceAll`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const replaceAllMethod = (o, args) => kind(o) !== STRING ? _ownCall(o, 'replaceAll', args) : replaced(o, args, true)

/**
 * A one-item array of `x`.
 *
 * @type {(x: unknown) => unknown}
 */
const single = x => [x]

/**
 * `o.split(separator, limit)`: for a string, its pieces between the
 * positions of the string of `separator`, at most `ToUint32(limit)` of
 * them, each unit where the separator is empty, the string itself where it
 * is `undefined`, as
 * [`String.prototype.split`](https://tc39.es/ecma262/#sec-string.prototype.split)
 * answers for a separator that is no regular expression; for any other
 * kind, the call of its own member `split`. The limit converts before the
 * separator.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const splitMethod = (o, args) => {
    if (kind(o) !== STRING) { return _ownCall(o, 'split', args) }
    const x = _argumentOf(args, 0)
    const limit = _argumentOf(args, 1)
    const most = kind(limit) === UNDEFINED ? longestString : numberUnsignedShiftRight(toNumber(limit), 0)
    const undefinedSeparator = kind(x) === UNDEFINED
    const t = undefinedSeparator ? '' : toString(x)
    const n = length(o)
    if (most === 0) { return [] }
    if (undefinedSeparator) { return single(o) }
    const m = length(t)
    if (m === 0) { return buildArray(n < most ? n : most, 0, i => i + 1, i => fromUnit(unit(o, i))) }
    if (n === 0) { return single(o) }
    const ps = positionsOf(o, t, 0, m, most)
    const k = length(ps)
    return buildArray(k < most ? k + 1 : k, 0, i => i + 1, i => substring(o, i === 0 ? 0 : asNumber(item(ps, i - 1)) + m, i < k ? asNumber(item(ps, i)) : n))
}

/**
 * The string `s`, not empty, `n` times, `n` at least 1, by doubling: a
 * call of itself last, so that it is a loop.
 *
 * @type {(acc: unknown, s: unknown, n: number) => unknown}
 */
const repeated = (acc, s, n) => {
    const odd = n % 2 === 1
    const next = odd ? concat(acc, s) : acc
    return n === 1 ? next : repeated(next, concat(s, s), (odd ? n - 1 : n) / 2)
}

/**
 * `o.repeat(count)`: for a string, the string `count` times, as
 * [`String.prototype.repeat`](https://tc39.es/ecma262/#sec-string.prototype.repeat)
 * answers; for any other kind, the call of its own member `repeat`. A
 * negative or infinite count throws NaNVM's `RangeError`, even for `''`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const repeatMethod = (o, args) => {
    if (kind(o) !== STRING) { return _ownCall(o, 'repeat', args) }
    const n = _positionOf(args, 0)
    if (n < 0 || n === Infinity) { throw error.invalidCount }
    const m = length(o)
    if (n === 0 || m === 0) { return '' }
    if (m * n > longestString) { throw error.stringTooLong }
    return repeated('', o, n)
}

/**
 * The string `s` padded at its start, where `start`, else at its end, to
 * `ToLength(args[0])` units by the string of `args[1]`, `' '` where it is
 * `undefined`, repeated and cut to fit, as
 * [`StringPaddingBuiltinsImpl`](https://tc39.es/ecma262/#sec-stringpaddingbuiltinsimpl)
 * answers: no padding where the length is not above the string's, and then
 * the filler does not even convert, nor where it is empty.
 *
 * @type {(s: unknown, args: unknown, start: boolean) => unknown}
 */
const padded = (s, args, start) => {
    const p = _positionOf(args, 0)
    const target = p > 0x1f_ffff_ffff_ffff ? 0x1f_ffff_ffff_ffff : p
    const n = length(s)
    if (target <= n) { return s }
    const x = _argumentOf(args, 1)
    const fill = kind(x) === UNDEFINED ? ' ' : toString(x)
    const m = length(fill)
    if (m === 0) { return s }
    if (target > longestString) { throw error.stringTooLong }
    const gap = target - n
    const rest = gap % m
    const whole = (gap - rest) / m
    const padding = join(buildArray(rest > 0 ? whole + 1 : whole, 0, i => i + 1, i => i < whole ? fill : substring(fill, 0, rest)), '')
    return start ? concat(padding, s) : concat(s, padding)
}

/**
 * `o.padStart(length, filler)`: for a string, {@link padded} at its start;
 * for any other kind, the call of its own member `padStart`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const padStartMethod = (o, args) => kind(o) !== STRING ? _ownCall(o, 'padStart', args) : padded(o, args, true)

/**
 * `o.padEnd(length, filler)`: for a string, {@link padded} at its end; for
 * any other kind, the call of its own member `padEnd`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const padEndMethod = (o, args) => kind(o) !== STRING ? _ownCall(o, 'padEnd', args) : padded(o, args, false)

/**
 * Whether the unit `u` is ECMAScript
 * [`WhiteSpace`](https://tc39.es/ecma262/#sec-white-space) or
 * [`LineTerminator`](https://tc39.es/ecma262/#sec-line-terminators), each
 * of which is one unit: the set NaNVM's `is_ecma_whitespace` holds.
 *
 * @type {(u: number) => boolean}
 */
const isSpace = u => _inRange(u, 0x09, 0x0D) || u === 0x20 || u === 0xA0 || u === 0x1680 || _inRange(u, 0x2000, 0x200A) ||
    u === 0x2028 || u === 0x2029 || u === 0x202F || u === 0x205F || u === 0x3000 || u === 0xFEFF

/**
 * The string `s` without the white space and line terminators at its start,
 * where `start`, and at its end, where `end`, as
 * [`TrimString`](https://tc39.es/ecma262/#sec-trimstring) answers.
 *
 * @type {(s: unknown, start: boolean, end: boolean) => unknown}
 */
const trimmed = (s, start, end) => {
    const n = length(s)
    let a = { i: 0 }
    while (start && a.i < n && isSpace(unit(s, a.i))) {
        a = { i: a.i + 1 }
    }
    let b = { i: n }
    while (end && b.i > a.i && isSpace(unit(s, b.i - 1))) {
        b = { i: b.i - 1 }
    }
    return substring(s, a.i, b.i)
}

/**
 * `o.trim()`: for a string, {@link trimmed} at both ends; for any other
 * kind, the call of its own member `trim`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const trimMethod = (o, args) => kind(o) !== STRING ? _ownCall(o, 'trim', args) : trimmed(o, true, true)

/**
 * `o.trimStart()`: for a string, {@link trimmed} at its start; for any
 * other kind, the call of its own member `trimStart`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const trimStartMethod = (o, args) => kind(o) !== STRING ? _ownCall(o, 'trimStart', args) : trimmed(o, true, false)

/**
 * `o.trimEnd()`: for a string, {@link trimmed} at its end; for any other
 * kind, the call of its own member `trimEnd`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const trimEndMethod = (o, args) => kind(o) !== STRING ? _ownCall(o, 'trimEnd', args) : trimmed(o, false, true)

/**
 * Whether the unit of the string `s` at `i` is a surrogate with no pair:
 * a high one with no low one after it, or a low one with no high one
 * before it.
 *
 * @type {(s: unknown, i: number) => boolean}
 */
const loneSurrogate = (s, i) => {
    const u = unit(s, i)
    if (_inRange(u, 0xD800, 0xDBFF)) { return i + 1 >= length(s) || !_inRange(unit(s, i + 1), 0xDC00, 0xDFFF) }
    return _inRange(u, 0xDC00, 0xDFFF) && (i === 0 || !_inRange(unit(s, i - 1), 0xD800, 0xDBFF))
}

/**
 * The first position from `i` of a lone surrogate of the string `s`, its
 * length where none.
 *
 * @type {(s: unknown, i: number) => number}
 */
const nextLone = (s, i) => {
    const n = length(s)
    let r = { i }
    while (r.i < n && !loneSurrogate(s, r.i)) {
        r = { i: r.i + 1 }
    }
    return r.i
}

/**
 * `o.isWellFormed()`: for a string, whether it has no lone surrogate, as
 * [`String.prototype.isWellFormed`](https://tc39.es/ecma262/#sec-string.prototype.iswellformed)
 * answers; for any other kind, the call of its own member `isWellFormed`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const isWellFormedMethod = (o, args) => kind(o) !== STRING ? _ownCall(o, 'isWellFormed', args) : nextLone(o, 0) === length(o)

/**
 * `o.toWellFormed()`: for a string, each lone surrogate replaced by
 * U+FFFD, as
 * [`String.prototype.toWellFormed`](https://tc39.es/ecma262/#sec-string.prototype.towellformed)
 * answers; for any other kind, the call of its own member `toWellFormed`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toWellFormedMethod = (o, args) => {
    if (kind(o) !== STRING) { return _ownCall(o, 'toWellFormed', args) }
    const n = length(o)
    if (nextLone(o, 0) === n) { return o }
    return join(buildArray(n, 0, i => i + 1, i => loneSurrogate(o, i) ? '\uFFFD' : fromUnit(unit(o, i))), '')
}

/**
 * The item `i` of a table of the [case tables](./case/gen.module.f.js), whose
 * items are in rows of 64.
 *
 * @type {(xs: readonly (readonly unknown[])[], i: number) => unknown}
 */
const tableItem = (xs, i) => item(item(xs, _truncated(i / 64)), i % 64)

/**
 * The count of the items of a table in rows of 64: every row but the
 * last is full, and no table is empty.
 *
 * @type {(xs: readonly (readonly unknown[])[]) => number}
 */
const tableLength = xs => {
    const n = length(xs)
    return (n - 1) * 64 + length(item(xs, n - 1))
}

/**
 * The position of the last entry of the table `xs` whose first number is
 * at most `c`, `-1` where none: the table is entries of `w` numbers each,
 * sorted by their first.
 *
 * @type {(xs: readonly (readonly number[])[], w: number, c: number) => number}
 */
const lastAtMost = (xs, w, c) => {
    let r = { low: 0, high: tableLength(xs) / w }
    while (r.low < r.high) {
        const m = _truncated((r.low + r.high) / 2)
        r = asNumber(tableItem(xs, m * w)) <= c ? { low: m + 1, high: r.high } : { low: r.low, high: m }
    }
    return r.low - 1
}

/**
 * Whether the code point `c` is in one of the ranges of the table `xs`:
 * pairs of the first and the last code point, sorted.
 *
 * @type {(xs: readonly (readonly number[])[], c: number) => boolean}
 */
const inRanges = (xs, c) => {
    const k = lastAtMost(xs, 2, c)
    return k >= 0 && c <= asNumber(tableItem(xs, 2 * k + 1))
}

/**
 * The code point `c` mapped by the runs `runs` of the
 * [case tables](./case/gen.module.f.js), each `start, end, delta, step`: `c`
 * itself where no run holds it.
 *
 * @type {(runs: readonly (readonly number[])[], c: number) => number}
 */
const runMapped = (runs, c) => {
    const k = lastAtMost(runs, 4, c)
    if (k < 0 || c > asNumber(tableItem(runs, 4 * k + 1))) { return c }
    return (c - asNumber(tableItem(runs, 4 * k))) % asNumber(tableItem(runs, 4 * k + 3)) === 0 ? c + asNumber(tableItem(runs, 4 * k + 2)) : c
}

/**
 * Whether the unit of the string `s` at `i` is the low half of a surrogate
 * pair.
 *
 * @type {(s: unknown, i: number) => boolean}
 */
const pairLow = (s, i) => i > 0 && _inRange(unit(s, i), 0xDC00, 0xDFFF) && _inRange(unit(s, i - 1), 0xD800, 0xDBFF)

/**
 * The code point of the string `s` that starts at `i`: a surrogate pair's
 * whole, else the unit.
 *
 * @type {(s: unknown, i: number) => number}
 */
const pointAt = (s, i) => {
    const u = unit(s, i)
    return i + 1 < length(s) && pairLow(s, i + 1) ? (u - 0xD800) * 0x400 + (unit(s, i + 1) - 0xDC00) + 0x1_0000 : u
}

/**
 * The string of the code point `c`: a surrogate pair past U+FFFF.
 *
 * @type {(c: number) => string}
 */
const ofPoint = c => {
    if (c < 0x1_0000) { return fromUnit(c) }
    const d = c - 0x1_0000
    return concat(fromUnit(0xD800 + _truncated(d / 0x400)), fromUnit(0xDC00 + d % 0x400))
}

/**
 * Whether the code point `c` is cased in the case rules, as the final
 * sigma rule reads it from `s` at `i` going in the direction `step`:
 * `true` at a cased one, `false` at the edge or at one neither cased nor
 * case-ignorable, the next one past a case-ignorable one.
 *
 * @type {(s: unknown, i: number, step: number) => boolean}
 */
const casedNext = (s, i, step) => {
    let r = { i }
    while (r.i >= 0 && r.i < length(s)) {
        const at = step < 0 && pairLow(s, r.i) ? r.i - 1 : r.i
        const c = pointAt(s, at)
        // A letter that is both cased and case-ignorable is skipped, as Unicode's Final_Sigma context reads it.
        if (!inRanges(caseIgnorable, c)) { return inRanges(cased, c) }
        r = { i: step < 0 ? at - 1 : at + (c < 0x1_0000 ? 1 : 2) }
    }
    return false
}

/**
 * The string `s`'s code point at `i` in upper case, or, where `lower`, in
 * lower case, with the final sigma rule: a capital sigma after a cased
 * code point, and before none, is a final small sigma. The low half of a
 * surrogate pair is the empty string, since the pair maps at its high
 * half.
 *
 * @type {(s: unknown, i: number, lower: boolean) => string}
 */
const caseAt = (s, i, lower) => {
    if (pairLow(s, i)) { return '' }
    const c = pointAt(s, i)
    const points = lower ? lowerSpecialPoints : upperSpecialPoints
    const k = lastAtMost(points, 1, c)
    if (k >= 0 && asNumber(tableItem(points, k)) === c) { return asString(tableItem(lower ? lowerSpecialMaps : upperSpecialMaps, k)) }
    if (lower && c === 0x3A3 && casedNext(s, i - 1, -1) && !casedNext(s, i + 1, 1)) { return '\u03C2' }
    return ofPoint(runMapped(lower ? lowerRuns : upperRuns, c))
}

/**
 * `o.toUpperCase()`: for a string, each code point in upper case, with the
 * maps of [Unicode](./case/gen.module.f.js) to more than one code point, as
 * [`String.prototype.toUpperCase`](https://tc39.es/ecma262/#sec-string.prototype.touppercase)
 * answers; for any other kind, the call of its own member `toUpperCase`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toUpperCaseMethod = (o, args) =>
    kind(o) !== STRING ? _ownCall(o, 'toUpperCase', args) : join(buildArray(length(o), 0, i => i + 1, i => caseAt(o, i, false)), '')

/**
 * `o.toLowerCase()`: for a string, each code point in lower case, with the
 * final sigma rule, as
 * [`String.prototype.toLowerCase`](https://tc39.es/ecma262/#sec-string.prototype.tolowercase)
 * answers; for any other kind, the call of its own member `toLowerCase`.
 *
 * @type {(o: unknown, args: unknown) => unknown}
 */
export const toLowerCaseMethod = (o, args) =>
    kind(o) !== STRING ? _ownCall(o, 'toLowerCase', args) : join(buildArray(length(o), 0, i => i + 1, i => caseAt(o, i, true)), '')

// Number.prototype.toFixed, toExponential and toPrecision: exact, by bigints
