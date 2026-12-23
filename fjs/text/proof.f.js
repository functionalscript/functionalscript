import { assertEq, assertNotNullish } from '../asserts/module.f.js'
import { utf8, tryUtf8 } from './module.f.js'
import { stringToU8List, utf8ToString } from './utf8/module.f.js'
import { empty, maxLengthBytes, tryU8ListToVecMsb } from '../types/bit_vec/module.f.js'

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
    // `tryUtf8` encodes block by block; the list encoder is the definition it
    // has to agree with, byte for byte, on every kind of code unit and on
    // texts that span a block's cut.
    asTheListEncoder: () => {
        const pair = /** @type {const} */ ('\u{1F600}')
        const filler = 'a'.repeat(255)
        const texts = /** @type {const} */ ([
            'a', '\u007f', '\u0080', '\u07ff', '\u0800', '\ud7ff', '\ue000', '\uffff', pair, '\u{10000}', '\u{10FFFF}',
            'a\u00e9\u20ac' + pair + 'z',
            // one to seven bytes left in the gathering number
            'ab\u20ac', 'abc\u20ac', 'abcd\u20ac', 'abcde\u20ac', 'abcdef\u20ac', 'abc' + pair, 'abcdefg',
            // a pair on the cut, before it and after it
            filler + pair + 'b', filler + 'a' + pair, filler.slice(1) + pair + pair,
            filler + filler + filler + '\u20ac' + pair,
            // unpaired surrogates, alone and beside a cut
            '\ud800', '\udc00', 'a\ud800b', '\udc00\ud800', filler + '\ud800', filler + 'a\udc00' + pair,
        ])
        for (const text of texts) {
            assertEq(tryUtf8(text), tryU8ListToVecMsb(stringToU8List(text)))
        }
    },
}
