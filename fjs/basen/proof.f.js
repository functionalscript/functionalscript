import { assertEq, assertNotNullish } from '../asserts/module.f.js'
import { empty, maxLength, vec, length } from '../types/bit_vec/module.f.js'
import { countdown } from '../types/list/module.f.js'
import { toArray } from '../types/list/alt/module.f.js'
import { baseN } from './module.f.js'

const hex = baseN(4n, '0123456789abcdef')

// A synthetic normalizer keeps this proof focused on `baseN`'s mechanism
// rather than duplicating the rules owned by a concrete codec.
const normalizedHex = baseN(4n, '0123456789abcdef', c =>
    c === 'x' ? 'a' : c === 'y' ? 'z' : c.toLowerCase())

// Five bits do not divide the 48 bits of a word, so its words are of 45.
const base32 = baseN(5n, '0123456789abcdefghijklmnopqrstuv')

// Forty digits, more than three words of either codec.
const digits = /** @type {const} */ ('0123456789abcdeffedcba98765432100f1e2d3c')
const digitsUint = /** @type {const} */ (0x0123456789abcdeffedcba98765432100f1e2d3cn)

/** Every number of the digits. */
const counts = toArray(countdown(digits.length + 1))

// Sample input for the `big` proof below: 262 144 `f` characters decode into a
// 1 Mibit (`maxLength`) vector.
const bigSampleHex = `f`.repeat(Number(maxLength >> 2n))

export const proof = {
    encodeEmpty: () => {
        const s = hex.vecToString(empty)
        assertEq(s, '', [s])
    },
    encodeAligned: () => {
        // Two 4-bit chunks → two hex digits
        const s = hex.vecToString(vec(8n)(0xa5n))
        assertEq(s, 'a5', [s])
    },
    encodeUnaligned: () => {
        // 6 bits → first 4-bit chunk + a 2-bit tail that popFront pads with
        // trailing zeros (the standard `popFront` behaviour the codec inherits).
        const s = hex.vecToString(vec(6n)(0b101001n))
        assertEq(s, 'a4', [s])
    },
    decodeEmpty: () => {
        const v = hex.stringToVec('')
        assertEq(v, empty, [v])
    },
    decodeRoundTrip: () => {
        const v = hex.stringToVec('ab')
        assertEq(v, vec(8n)(0xabn), [v])
    },
    decodeInvalid: () => {
        assertEq(hex.stringToVec('z'), null, 'invalid char should return null')
        assertEq(hex.stringToVec('aZ'), null, 'mixed invalid char should return null')
    },
    normalizeHit: () => {
        // 'A' lowercases to 'a' — same vector as the lowercase input.
        const a = normalizedHex.stringToVec('A')
        const b = normalizedHex.stringToVec('a')
        assertEq(a, b, [a, b])
        assertEq(normalizedHex.stringToVec('x'), a, 'x→a')
    },
    normalizeMiss: () => {
        assertEq(normalizedHex.stringToVec('y'), null, 'normalizing to an unknown char should return null')
    },
    // The codec converts a word of characters at a time: every length around
    // the ends of the words reads as the number it spells, and back.
    words: {
        hex: () => {
            for (const count of counts) {
                const s = digits.slice(0, count)
                const v = vec(BigInt(count) << 2n)(digitsUint >> (BigInt(digits.length - count) << 2n))
                assertEq(hex.stringToVec(s), v, s)
                assertEq(hex.vecToString(v), s, s)
            }
        },
        base32: () => {
            for (const count of counts) {
                const s = digits.slice(0, count)
                const v = assertNotNullish(base32.stringToVec(s))
                assertEq(length(v), BigInt(count) * 5n, s)
                assertEq(base32.vecToString(v), s, s)
            }
        },
        unaligned: () => {
            // a whole word, then 6 bits: `f`, and `01` padded to `4`
            assertEq(hex.vecToString(vec(54n)(0x0123456789abn << 6n | 0b111101n)), '0123456789abf4')
        },
        invalid: () => {
            assertEq(hex.stringToVec('0123456789abz'), null)
            assertEq(hex.stringToVec('0123456789az'), null)
        },
    },
    // Decodes a 1 Mibit hex string. With the O(n log n) `listToVec` builder this
    // runs in well under a second (was ~13 s node / ~43 s bun under the old
    // per-chunk `concat`).
    big: () => {
        const x = hex.stringToVec(bigSampleHex)
        assertEq(length(assertNotNullish(x)), maxLength)
    }
}
