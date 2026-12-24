/**
 * UTF-8 helpers: `utf8`/`tryUtf8` encode a string as an MSB-first UTF-8 bit
 * vector. The decode direction is `utf8ToString`/`fromVec` in `./utf8`.
 *
 * @module
 *
 * @import { Nullable } from '../types/nullable/types.ts'
 * @import { Utf8 } from './types.ts'
 */

import { msb, u8ListToVecMsb, vec } from '../types/bit_vec/module.f.js'
import { stringToU8List } from './utf8/module.f.js'
import { floorCodePointBoundary } from './utf16/module.f.js'
import { mapUnwrap } from '../types/nullable/module.f.js'
import { generate } from '../types/array/generate/module.f.js'
import { map } from '../types/list/module.f.js'

/**
 * The code units one block of {@link tryUtf8} holds, less the one a cut may
 * take back. A block is encoded by one loop into one `bigint`, so it is short
 * enough for that `bigint` to grow cheaply and long enough for the blocks of a
 * text to be few.
 */
const blockUnits = /** @type {const} */ (256)

/** The bytes a `number` gathers before they go into the block's `bigint`. */
const gatherBytes = /** @type {const} */ (6)

/** What a gathering number is multiplied by to take one more code point, by the count of its bytes. */
const scale = /** @type {const} */ ([1, 0x100, 0x1_0000, 0x100_0000, 0x1_0000_0000])

/** The code point of the high surrogate `a` before the unit `b`: `a` itself where `b` is no low one. @type {(a: number, b: number) => number} */
const pair = (a, b) => b < 0xdc00 || b > 0xdfff ? a : 0x1_0000 + ((a - 0xd800) << 10) + (b - 0xdc00)

/** The code point of `s` at the unit `i`, a surrogate itself where it is unpaired, or -1 at the end. @type {(s: string, i: number) => number} */
const pointAt = (s, i) => {
    if (i >= s.length) { return -1 }
    const a = s.charCodeAt(i)
    return a < 0xd800 || a > 0xdbff || i + 1 === s.length ? a : pair(a, s.charCodeAt(i + 1))
}

/** The bytes of a code point: none of an unpaired surrogate, nor of the end. @type {(p: number) => number} */
const bytesOf = p =>
    p < 0x80 ? (p < 0 ? 0 : 1)
    : p < 0x800 ? 2
    : p > 0xffff ? 4
    : p < 0xd800 || p > 0xdfff ? 3
    : 0

/** The UTF-8 of a code point as one number. @type {(p: number) => number} */
const encoding = p =>
    p < 0x80 ? p
    : p < 0x800 ? ((0xc0 | (p >> 6)) << 8) | (0x80 | (p & 0x3f))
    : p < 0x1_0000 ? ((0xe0 | (p >> 12)) << 16) | ((0x80 | ((p >> 6) & 0x3f)) << 8) | (0x80 | (p & 0x3f))
    : (0xf0 | (p >> 18)) * 0x100_0000
        + (((0x80 | ((p >> 12) & 0x3f)) << 16) | ((0x80 | ((p >> 6) & 0x3f)) << 8) | (0x80 | (p & 0x3f)))

/**
 * The UTF-8 of a block of whole code points, or `null` at its first unpaired
 * surrogate, which {@link block} leaves to the general encoder.
 *
 * The bytes of a code point are one `number`, up to {@link gatherBytes} bytes
 * gather in a `number` in the inner loop, and only then are they shifted into
 * the `bigint`. A cell and a `bigint` per byte, as the list encoder spends, is
 * what this saves. No `if` sets several variables: the IR lowering would
 * carry them out of it in an array, one per code unit.
 *
 * @type {(s: string) => Nullable<Utf8>}
 */
const plain = s => {
    let i = 0
    let uint = 0n
    let bytes = 0
    let point = pointAt(s, 0)
    let size = bytesOf(point)
    while (size > 0) {
        let gathered = 0
        let count = 0
        while (size > 0 && count + size <= gatherBytes) {
            gathered = gathered * scale[Number(size)] + encoding(point)
            count += size
            i += size === 4 ? 2 : 1
            point = pointAt(s, i)
            size = bytesOf(point)
        }
        uint = (uint << BigInt(count << 3)) | BigInt(gathered)
        bytes += count
    }
    // the end is no code point, and an unpaired surrogate is one of no bytes
    return point < 0 ? vec(BigInt(bytes << 3))(uint) : null
}

/**
 * The UTF-8 of a block of whole code points: {@link plain}, and where that
 * meets an unpaired surrogate, the list encoder, so that such a text is
 * answered, or refused, exactly as it was before.
 *
 * @type {(s: string) => Utf8}
 */
const block = s => plain(s) ?? u8ListToVecMsb(stringToU8List(s))

/**
 * The blocks of `s`, each of whole code points and at most `blockUnits + 1`
 * code units: cut as `fjs/effects/node`'s pieces are.
 *
 * @type {(s: string) => readonly string[]}
 */
const blocks = s => {
    const floor = floorCodePointBoundary(s)
    /** @type {(k: number) => number} */
    const cutAt = k => floor(k * blockUnits)
    return generate(Math.ceil(s.length / blockUnits), k => s.slice(cutAt(k), cutAt(k + 1)))
}

const encoded = map(block)

const { tryListToVec } = msb

/**
 * Converts a string to an UTF-8, represented as an MSB first bit vector,
 * returning `null` instead of throwing if the result would exceed
 * `maxLength`.
 *
 * The text is encoded block by block, and a block only when the concatenation
 * asks for it, so a text too long for a vector is not encoded past the block
 * that takes it over the cap.
 *
 * @param {string} s The input string to be converted.
 * @returns {Nullable<Utf8>} The resulting UTF-8 bit vector, MSB first, or `null` on overflow.
 */
export const tryUtf8 = s =>
    tryListToVec(encoded(blocks(s)))

/**
 * Converts a string to an UTF-8, represented as an MSB first bit vector.
 *
 * @param s The input string to be converted.
 * @returns The resulting UTF-8 bit vector, MSB first.
 *
 * @type {(s: string) => Utf8}
 */
export const utf8 =
    mapUnwrap(tryUtf8)
