/**
 * Utility functions for working with strings and lists of strings.
 *
 * @module
 *
 * @example
 *
 * ```js
 * import { join, concat, repeat, cmp, occurrences } from './module.f.js'
 *
 * const words = ['hello', 'world']
 * join(' ')(words) // 'hello world'
 * concat(words) // 'helloworld'
 * repeat('abc')(3) // 'abcabcabc'
 * cmp('apple')('banana') // -1
 * occurrences('a')('banana') // 3
 * ```
 *
 * @import { List } from '../list/types.ts'
 * @import { Sign } from '../function/compare/types.ts'
 * @import { Monoid } from '../../common/monoid/types.ts'
 */

import { repeat as listRepeat } from '../list/module.f.js'
import { toArray } from '../list/alt/module.f.js'
import { compose } from '../function/module.f.js'
import { cmp as uCmp } from '../function/compare/module.f.js'
import { addition as additionOp } from '../function/operator/module.f.js'
import { fold } from '../../common/monoid/module.f.js'
import { assert } from '../../asserts/module.f.js'

/** String concatenation weighted by UTF-16 length. @type {Monoid<string>} */
export const concatMonoid = { identity: '', operation: additionOp, weight: s => s.length }

/**
 * The items of `input` with `separator` between each two. The items are
 * gathered into one array and joined once, so every unit is copied once:
 * adding them one by one would copy the joined prefix again at each step,
 * which is quadratic where strings are not ropes (the IR runtime).
 *
 * @type {(separator: string) => (input: List<string>) => string}
 */
export const join = separator => input => toArray(input).join(separator)

/**
 * String concatenation with identity `''` is a lawful monoid, so `concat` is a
 * monoid fold. The operation is accumulator-first (`a` on the left), matching
 * `monoid.fold`'s convention — unlike the element-first `concat` in
 * `function/operator`, which is written for `list.reduce`.
 *
 * @type {(input: List<string>) => string}
 */
export const concat = fold(concatMonoid)

/** @type {(n: string) => (v: number) => string} */
export const repeat = v => compose(listRepeat(v))(concat)

/** @type {(a: string) => (b: string) => Sign} */
export const cmp = uCmp

/** @type {(p: number) => (v: string) => readonly[string, string]} */
export const splitAt = p => v =>
    [v.substring(0, p), v.substring(p)]

/**
 * How many times `needle` occurs in `text`, without overlap and from the
 * left, as `split` cuts it: `occurrences('aa')('aaa')` is `1`. An empty
 * `needle` is refused: `split` would count the gaps between code units.
 *
 * @type {(needle: string) => (text: string) => number}
 */
export const occurrences = needle => {
    assert(needle !== '', 'occurrences: the needle is empty')
    return text => text.split(needle).length - 1
}
