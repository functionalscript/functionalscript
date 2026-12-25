import { assertEq, assertNotNullish } from '../asserts/module.f.js'
import { utf8, tryUtf8 } from './module.f.js'
import { stringToU8List, utf8ToString } from './utf8/module.f.js'
import { byteLength, empty, maxLengthBytes, maxVecBytes, tryU8ListToVecMsb } from '../types/bit_vec/module.f.js'

const overflowStr = 'a'.repeat(Number(maxLengthBytes) + 1)

export const proof = {
    encoding: () => {
        const v = utf8('Hello world!')
        const r = utf8ToString(v)
        assertEq(r, 'Hello world!')
    },
    tryUtf8RoundTrip: () => {
        const v = assertNotNullish(tryUtf8('Hello world!'))
        assertEq(v, utf8('Hello world!'))
        assertEq(utf8ToString(v), 'Hello world!')
    },
    tryUtf8Empty: () => {
        assertEq(tryUtf8(''), empty)
    },
    tryUtf8Overflow: {
        // One byte past `maxLengthBytes`; `tryUtf8` should report `null`
        // instead of building an oversized `bigint`, and the throwing `utf8`
        // wrapper should raise on the same input.
        try: () => {
            assertEq(tryUtf8(overflowStr), null)
        },
        throw: () => {
            utf8(overflowStr)
        },
    },
    // The longest text of a vector, and one whose units are fewer than a vector's bytes and whose bytes are more.
    longest: () => {
        assertEq(byteLength(assertNotNullish(tryUtf8('a'.repeat(maxVecBytes)))), maxLengthBytes)
        assertEq(tryUtf8('\u20ac'.repeat(43_691)), null)
    },
    // `tryUtf8` encodes block by block; the list encoder is the definition it
    // has to agree with, byte for byte, on every kind of code unit and on
    // texts that span a block's cut.
    asTheListEncoder: () => {
        const pair = /** @type {const} */ ('\u{1F600}')
        const filler = 'a'.repeat(255)
        // 63 units again and again, so that no two runs of 96 beside each other are the same
        const long = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789\u007f'.repeat(200)
        const texts = /** @type {const} */ ([
            'a', '\u007f', '\u0080', '\u07ff', '\u0800', '\ud7ff', '\ue000', '\uffff', pair, '\u{10000}', '\u{10FFFF}',
            'a\u00e9\u20ac' + pair + 'z',
            // one to seven bytes left in the gathering number
            'ab\u20ac', 'abc\u20ac', 'abcd\u20ac', 'abcde\u20ac', 'abcdef\u20ac', 'abc' + pair, 'abcdefg',
            // a pair on the cut, before it and after it
            filler + pair + 'b', filler + 'a' + pair, filler.slice(1) + pair + pair,
            filler + filler + filler + '\u20ac' + pair,
            // runs of ASCII and what is left of them, and a unit that is not ASCII in the last run and in the last units
            ...[95, 96, 97, 101, 192, 193, 500, 6143, 6144, 6145, 12_300].flatMap(n => [
                long.slice(0, n), long.slice(0, n - 1) + '\u00e9', long.slice(0, n - 7) + '\u00e9abcdef',
            ]),
            // a pair on the cut of a wide block
            long.slice(0, 6143) + pair + 'b', long.slice(0, 6144) + pair,
            // unpaired surrogates, alone and beside a cut
            '\ud800', '\udc00', 'a\ud800b', '\udc00\ud800', filler + '\ud800', filler + 'a\udc00' + pair,
        ])
        for (const text of texts) {
            assertEq(tryUtf8(text), tryU8ListToVecMsb(stringToU8List(text)))
        }
    },
}
