/**
 * Proofs for Rust source literals.
 */

import { assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { error, ok } from '../../types/result/module.f.js'
import { asciiBytes, builtInIdentifier, f64Bits, i64Literal, snakeCase, stringLiteral, u64WordItems, u64Words, utf16Literal, utf16Units } from './module.f.js'

export const proof = {
    // the items the literals list, for a printer that marks each one
    items: () => {
        assertStructurallySame(utf16Units('a\ud800'), ['97', '55296'])
        assertStructurallySame(utf16Units(''), [])
        // a pair is listed as its two code units, high first
        assertStructurallySame(utf16Units('\u{1F600}\udc00'), ['55357', '56832', '56320'])
        assertStructurallySame(u64WordItems(2n ** 64n), ['0x0000000000000000', '0x0000000000000001'])
        assertStructurallySame(u64WordItems(-1n), ['0x0000000000000001'])
        assertStructurallySame(u64WordItems(0n), [])
    },
    utf16Literal: () => {
        assertEq(utf16Literal(''), '&[]')
        assertEq(utf16Literal('a'), '&[97]')
        assertEq(utf16Literal('a\ud800'), '&[97, 55296]')
        assertEq(utf16Literal('\u{1F600}'), '&[55357, 56832]')
    },
    asciiBytes: () => {
        assertStructurallySame(asciiBytes(''), ok('b""'))
        assertStructurallySame(asciiBytes('ab'), ok('b"ab"'))
        // the escapes a string literal shares, and `\x` for a control, which
        // a byte string spells with no `\u{…}`
        assertStructurallySame(asciiBytes('a"\\\n\r\t'), ok('b"a\\"\\\\\\n\\r\\t"'))
        assertStructurallySame(asciiBytes('\u0000\u001f\u007f'), ok('b"\\x00\\x1f\\x7f"'))
        assertStructurallySame(asciiBytes('a\u0080'), error('a\u0080'))
        assertStructurallySame(asciiBytes('\ud800'), error('\ud800'))
    },
    stringLiteral: () => {
        assertStructurallySame(stringLiteral(''), ok('""'))
        assertStructurallySame(stringLiteral('abc'), ok('"abc"'))
        assertStructurallySame(stringLiteral('a\\b'), ok('"a\\\\b"'))
        assertStructurallySame(stringLiteral('a"b'), ok('"a\\"b"'))
        assertStructurallySame(stringLiteral('a\nb'), ok('"a\\nb"'))
        assertStructurallySame(stringLiteral('a\rb'), ok('"a\\rb"'))
        assertStructurallySame(stringLiteral('a\tb'), ok('"a\\tb"'))
        // Non-ASCII needs no escape: Rust source is UTF-8. A surrogate pair
        // is one character, not two lone surrogates.
        assertStructurallySame(stringLiteral('é'), ok('"é"'))
        assertStructurallySame(stringLiteral('‰😀'), ok('"‰😀"'))
        // A control character has no place in a Rust literal as it stands,
        // and neither has a bidirectional control, which `rustc` refuses:
        // both take the `\u{…}` escape.
        assertStructurallySame(stringLiteral('a\u0000b'), ok('"a\\u{0}b"'))
        assertStructurallySame(stringLiteral('\u001f'), ok('"\\u{1f}"'))
        assertStructurallySame(stringLiteral('a\u007fb'), ok('"a\\u{7f}b"'))
        assertStructurallySame(stringLiteral('a\u202ab\u202ec'), ok('"a\\u{202a}b\\u{202e}c"'))
        assertStructurallySame(stringLiteral('a\u2066b\u2069c'), ok('"a\\u{2066}b\\u{2069}c"'))
        // A lone surrogate, high or low, has no spelling: the refusal is
        // the string itself.
        assertStructurallySame(stringLiteral('a\ud800b'), error('a\ud800b'))
        assertStructurallySame(stringLiteral('\udc00'), error('\udc00'))
    },
    f64Bits: () => {
        // One spelling for every number, its own bits: the values a decimal
        // literal cannot spell are ordinary here.
        assertEq(f64Bits(0), '0x0')
        assertEq(f64Bits(-0), '0x8000000000000000')
        assertEq(f64Bits(1), '0x3ff0000000000000')
        assertEq(f64Bits(-1), '0xbff0000000000000')
        assertEq(f64Bits(2.3), '0x4002666666666666')
        assertEq(f64Bits(-0.3), '0xbfd3333333333333')
        assertEq(f64Bits(-239), '0xc06de00000000000')
        assertEq(f64Bits(1e21), '0x444b1ae4d6e2ef50')
        assertEq(f64Bits(NaN), '0x7ff8000000000000')
        assertEq(f64Bits(-NaN), '0x7ff8000000000000')
        assertEq(f64Bits(Infinity), '0x7ff0000000000000')
        assertEq(f64Bits(-Infinity), '0xfff0000000000000')
        // Either side of a power of two, and the two neighbours of 1.
        assertEq(f64Bits(1_024), '0x4090000000000000')
        assertEq(f64Bits(0.9999999999999999), '0x3fefffffffffffff')
        assertEq(f64Bits(1.0000000000000002), '0x3ff0000000000001')
        // The largest and the smallest normal, and two subnormals down to
        // the smallest double there is.
        assertEq(f64Bits(1.7976931348623157e308), '0x7fefffffffffffff')
        assertEq(f64Bits(2.2250738585072014e-308), '0x10000000000000')
        assertEq(f64Bits(2.225073858507201e-308), '0xfffffffffffff')
        assertEq(f64Bits(5e-324), '0x1')
    },
    i64Literal: () => {
        assertStructurallySame(i64Literal(0n), ok('0'))
        assertStructurallySame(i64Literal(-456n), ok('-456'))
        assertStructurallySame(i64Literal(-(2n ** 63n)), ok('-9223372036854775808'))
        assertStructurallySame(i64Literal(2n ** 63n - 1n), ok('9223372036854775807'))
        // One past either end of `i64`: the refusal is the value itself.
        assertStructurallySame(i64Literal(2n ** 63n), error(2n ** 63n))
        assertStructurallySame(i64Literal(-(2n ** 63n) - 1n), error(-(2n ** 63n) - 1n))
    },
    u64Words: () => {
        assertEq(u64Words(0n), '&[]')
        assertEq(u64Words(1n), '&[0x0000000000000001]')
        assertEq(u64Words(2n ** 64n - 1n), '&[0xffffffffffffffff]')
        // The magnitude only: the sign is the caller's.
        assertEq(u64Words(-(2n ** 63n)), '&[0x8000000000000000]')
        // Least significant word first, a zero word kept in the middle.
        assertEq(u64Words(2n ** 64n), '&[0x0000000000000000, 0x0000000000000001]')
        assertEq(
            u64Words(123_456_789_012_345_678_901_234_567_890n),
            '&[0xc373e0ee4e3f0ad2, 0x000000018ee90ff6]')
        assertEq(u64Words(2n ** 128n + 5n), '&[0x0000000000000005, 0x0000000000000000, 0x0000000000000001]')
    },
    builtInIdentifier: () => {
        assertEq(builtInIdentifier('Object.is'), 'object_is')
        assertEq(builtInIdentifier('String.prototype.startsWith'), 'string_prototype_starts_with')
        assertEq(builtInIdentifier('Number.isNaN'), 'number_is_nan')
        assertEq(builtInIdentifier('Number.isSafeInteger'), 'number_is_safe_integer')
        assertEq(builtInIdentifier('toJSON'), 'to_json')
        assertEq(builtInIdentifier('toUTF8'), 'to_utf8')
        assertEq(builtInIdentifier('codePointAt'), 'code_point_at')
        assertEq(builtInIdentifier('NaN'), 'nan')
        assertEq(builtInIdentifier('x'), 'x')
        // a lone final capital after a lowercase run is a word, `NaN`'s
        // shape is not
        assertEq(builtInIdentifier('getX'), 'get_x')
        assertEq(builtInIdentifier('aB'), 'a_b')
        // a digit is neither case, so no word starts after it
        assertEq(builtInIdentifier('x2Y'), 'x2y')
    },
    snakeCase: () => {
        assertEq(snakeCase('emptyArray'), 'empty_array')
        assertEq(snakeCase('stringCoercion'), 'string_coercion')
        assertEq(snakeCase('eq'), 'eq')
    },
}
