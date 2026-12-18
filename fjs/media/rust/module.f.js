/**
 * Rust source literals.
 *
 * Printing a value as Rust source is not specific to any one generator: the
 * MVP roadmap's `fjs compile <input>.rs` backend and `nanvm-lib`'s generated
 * operator tests both need the same escaping and the same spelling of the
 * numeric edge cases. This module owns that layer — the syntax of a literal —
 * and nothing above it. The items several generators write over strings — a
 * `const` table, the `@generated` header — are its sibling
 * [`./item`](./item/module.f.js)'s; expressions, other items, and whatever
 * API a generator targets stay with the generator.
 *
 * The sibling of `fjs/media/nix`, which does the same for Nix expressions.
 *
 * A literal the target type cannot hold — a string with a lone surrogate,
 * which no Rust `&str` can hold (`utf16Literal` spells it as code units
 * instead), or a bigint outside `i64`, which `u64Words` spells —
 * is refused as a `Result` rather than thrown or truncated, and the refusal carries the
 * value itself under `unknown`: this layer commits to nothing about the
 * shape of a reason, and the printer above it names one.
 *
 * @module
 *
 * @import { Result } from '../../types/result/types.ts'
 *
 * @example
 *
 * ```js
 * import { f64Bits, i64Literal, stringLiteral } from './module.f.js'
 *
 * stringLiteral('a"b') // ok('"a\\"b"')
 * f64Bits(2.3)         // '0x4002666666666666'
 * i64Literal(-456n)    // ok('-456')
 * ```
 */

import { error, ok } from '../../types/result/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { isWellFormed, stringToList } from '../../text/utf16/module.f.js'
import { bitsOf } from '../../types/number/module.f.js'
import { encodeScalar } from '../../basen/base16/module.f.js'

/**
 * A character a Rust string literal cannot hold as it stands: a control
 * character — U+0000 to U+001F, or U+007F — or one of the bidirectional
 * controls, U+202A to U+202E and U+2066 to U+2069, which `rustc` refuses in
 * a literal under its default `text_direction_codepoint_in_literal` deny.
 * Each is spelled by its `\u{…}` escape instead. The comparisons are on
 * one character, so they compare its code unit, and every character named
 * here is one code unit.
 *
 * @type {(c: string) => boolean}
 */
const unspellable = c =>
    c < ' ' || c === '\u007f' || (c >= '\u202a' && c <= '\u202e') || (c >= '\u2066' && c <= '\u2069')

/**
 * One character of a Rust literal: the five escapes Rust and JavaScript
 * spell alike, `escape` of its code unit for what {@link unspellable} names,
 * and every other character as it stands, Rust source being UTF-8.
 *
 * @type {(escape: (unit: number) => string) => (c: string) => string}
 */
const spelled = escape => c => {
    switch (c) {
        case '\\': { return '\\\\' }
        case '"': { return '\\"' }
        case '\n': { return '\\n' }
        case '\r': { return '\\r' }
        case '\t': { return '\\t' }
        default: { return unspellable(c) ? escape(c.charCodeAt(0)) : c }
    }
}

/** One character of a Rust string literal, with the `\u{…}` escape. */
const character = spelled(unit => `\\u{${unit.toString(16)}}`)

/**
 * One character of a Rust byte string literal, which has no `\u{…}` escape:
 * `\x` and two digits, for the controls an ASCII string can hold.
 */
const byte = spelled(unit => `\\x${unit < 0x10 ? '0' : ''}${unit.toString(16)}`)

/**
 * A double-quoted Rust string literal, or the refusal of a string holding a
 * lone surrogate: a Rust `&str` is UTF-8 and cannot hold one, and no escape
 * spells it — `"\u{d800}"` is refused by `rustc` — so the string has no
 * spelling in the API a printer targets, and is answered back as the
 * refusal rather than written as bytes `rustc` then refuses to read.
 *
 * @type {(v: string) => Result<string, unknown>}
 */
export const stringLiteral = v =>
    isWellFormed(v) ? ok(`"${[...v].map(character).join('')}"`) : error(v)

/**
 * The Rust byte string literal of an ASCII string, `b"ab"`, or the refusal
 * of a string with a code unit of `0x80` or above: the spelling of the bytes
 * of a constant held one byte for each code unit.
 *
 * @type {(v: string) => Result<string, unknown>}
 */
export const asciiBytes = v =>
    toArray(stringToList(v)).every(unit => unit < 0x80) ? ok(`b"${[...v].map(byte).join('')}"`) : error(v)

const wordDigits = encodeScalar(16)

/**
 * A Rust slice literal of already-spelled items: `&[a, b]`, and `&[]` for none.
 *
 * @type {(items: readonly string[]) => string}
 */
const sliceLiteral = items => `&[${items.join(', ')}]`

/**
 * The code units of `v`, each as the decimal literal `utf16Literal` lists: its
 * items, for a printer that marks each one.
 *
 * @type {(v: string) => readonly string[]}
 */
export const utf16Units = v => toArray(stringToList(v)).map(unit => unit.toString())

/**
 * A string's UTF-16 code units as a Rust `&[u16]` slice literal,
 * `&[55296, 97]`: the spelling for a string {@link stringLiteral}
 * refuses, since a code unit array holds a lone surrogate where a `&str`
 * cannot. Every string has one.
 *
 * @type {(v: string) => string}
 */
export const utf16Literal = v => sliceLiteral(utf16Units(v))

/**
 * The IEEE 754 binary64 bits of a number as an unpadded hexadecimal Rust
 * `u64` literal — `f64::from_bits` reads it back as the same number, `-0`, the
 * infinities and subnormals included. The shared {@link bitsOf} conversion
 * supplies the bits in exact arithmetic. Every `NaN` uses the canonical
 * quiet-NaN encoding `0x7ff8000000000000`, whatever sign
 * or payload an engine holds it with: FunctionalScript has one `NaN`
 * ([spec](../../../spec/values/numbers/README.md)), a `NaN`'s bits being no
 * observation the language admits, so one spelling is the whole of what
 * the value means.
 *
 * @type {(v: number) => string}
 */
export const f64Bits = v => `0x${bitsOf(v).toString(16)}`

const i64Min = -(2n ** 63n)
const i64Max = 2n ** 63n - 1n

/**
 * An `i64` literal, or the refusal of a value the type cannot hold, rather
 * than a silent truncation.
 *
 * @type {(v: bigint) => Result<string, unknown>}
 */
export const i64Literal = v => v < i64Min || v > i64Max ? error(v) : ok(v.toString())

/** @type {(a: bigint) => readonly bigint[]} */
const words = a => a === 0n ? [] : [a & 0xffff_ffff_ffff_ffffn, ...words(a >> 64n)]

/**
 * The `u64` words of `v`'s magnitude, least significant first, each as the
 * hex literal `u64Words` lists: its items, for a printer that marks each one.
 *
 * @type {(v: bigint) => readonly string[]}
 */
export const u64WordItems = v => words(v < 0n ? -v : v).map(word => `0x${wordDigits(word)}`)

/**
 * The magnitude of `v` as a Rust `&[u64]` literal, least significant word
 * first, each word in hexadecimal — the spelling of a bigint outside `i64`,
 * which {@link i64Literal} refuses. Zero is `&[]`.
 *
 * @type {(v: bigint) => string}
 */
export const u64Words = v => sliceLiteral(u64WordItems(v))

/**
 * A `snake_case` Rust identifier from a `camelCase` name.
 *
 * Only the casing is converted: a name that is not already a valid identifier
 * stays invalid, so callers pass names they control.
 *
 * @type {(v: string) => string}
 */
export const snakeCase = v => [...v].map(c => {
    const lower = c.toLowerCase()
    return c === lower ? c : `_${lower}`
}).join('')

/** Whether `c` is a lowercase letter: a digit or a mark is neither case. @type {(c: string) => boolean} */
const isLower = c => c === c.toLowerCase() && c !== c.toUpperCase()

/**
 * The Rust identifier of a built-in's name — `object_is` for `Object.is`,
 * `string_prototype_starts_with` for `String.prototype.startsWith` — the
 * one spelling the static runtime's accessors are printed under and
 * compiled code reads them by. Each part of the name is in snake case,
 * the parts joined by one underscore. A word starts at a capital after a
 * lowercase letter, so `toJSON` is `to_json` and `startsWith` is
 * `starts_with` — except a capital that ends the part after one lowercase
 * letter that itself follows a capital, the shape of `NaN`, so that
 * `isNaN` is `is_nan` as Rust spells it, where {@link snakeCase}, a word
 * at every capital, would make `is_na_n` of it. A capital first, or after
 * another capital or a digit, starts no word.
 *
 * @type {(name: string) => string}
 */
export const builtInIdentifier = name => name.split('.').map(part => [...part].map((c, i) => {
    const lower = c.toLowerCase()
    const last = i === part.length - 1
    const nan = last && i >= 2 && !isLower(part[Number(i - 2)])
    const starts = c !== lower && i > 0 && isLower(part[Number(i - 1)]) && !nan
    return starts ? `_${lower}` : lower
}).join('')).join('_')
