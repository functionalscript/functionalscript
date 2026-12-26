/**
 * UTF-8 helpers: `utf8`/`tryUtf8` encode a string as an MSB-first UTF-8 bit
 * vector. The decode direction is `utf8ToString`/`fromVec` in `./utf8`.
 *
 * @module
 *
 * @import { List } from '../types/list/types.ts'
 * @import { Nullable } from '../types/nullable/types.ts'
 * @import { Utf8 } from './types.ts'
 */

import { maxVecBytes, msb, u8ListToVecMsb, vec } from '../types/bit_vec/module.f.js'
import { stringToU8List } from './utf8/module.f.js'
import { floorCodePointBoundary } from './utf16/module.f.js'
import { mapUnwrap } from '../types/nullable/module.f.js'
import { generate } from '../types/array/generate/module.f.js'
import { flatMap, map } from '../types/list/module.f.js'

/**
 * The code units one block of {@link tryUtf8} holds, less the one a cut may
 * take back. A block of ASCII is encoded by {@link ascii}; a block that is not
 * is cut again, into blocks of {@link mixedUnits}.
 */
const blockUnits = /** @type {const} */ (6144)

/**
 * The code units one block of a text that is not ASCII holds, less the one a
 * cut may take back. Such a block is encoded by one loop into one `bigint`, so
 * it is short enough for that `bigint` to grow cheaply and long enough for the
 * blocks of a text to be few.
 */
const mixedUnits = /** @type {const} */ (256)

/** The code units whose bytes {@link asciiRun} puts one after another into one `bigint`: 16 words of six. */
const runUnits = /** @type {const} */ (96)

/** The bytes a `number` gathers before they go into the block's `bigint`. */
const gatherBytes = /** @type {const} */ (6)

/** What a gathering number is multiplied by to take one more code point, by the count of its bytes. */
const scale = /** @type {const} */ ([1, 0x100, 0x1_0000, 0x100_0000, 0x1_0000_0000])

/**
 * The UTF-8 of a block of whole code points, or `null` at its first unpaired
 * surrogate, which {@link block} leaves to the general encoder.
 *
 * One loop over the code units: the bytes of a code point are one `number`,
 * up to {@link gatherBytes} bytes gather in a `number`, and only then are they
 * shifted into the `bigint`. A cell and a `bigint` per byte, as the list
 * encoder spends, is what this saves.
 *
 * @type {(s: string) => Nullable<Utf8>}
 */
const plain = s => {
    const n = s.length
    let i = 0
    let uint = 0n
    let bytes = 0
    let gathered = 0
    let count = 0
    // an unpaired surrogate ends the loop: it is a code point of no bytes, and the answer is `null`
    let unpaired = false
    while (i < n && !unpaired) {
        const a = s.charCodeAt(i)
        i += 1
        let v = a
        let c = 1
        if (a >= 0x80) {
            if (a < 0x800) {
                v = ((0xc0 | (a >> 6)) << 8) | (0x80 | (a & 0x3f))
                c = 2
            } else if (a < 0xd800 || a > 0xdfff) {
                v = ((0xe0 | (a >> 12)) << 16) | ((0x80 | ((a >> 6) & 0x3f)) << 8) | (0x80 | (a & 0x3f))
                c = 3
            } else {
                const b = a > 0xdbff || i === n ? 0 : s.charCodeAt(i)
                if (b < 0xdc00 || b > 0xdfff) {
                    unpaired = true
                    v = 0
                    c = 0
                } else {
                    i += 1
                    const p = 0x1_0000 + ((a - 0xd800) << 10) + (b - 0xdc00)
                    v = (0xf0 | (p >> 18)) * 0x100_0000
                        + (((0x80 | ((p >> 12) & 0x3f)) << 16) | ((0x80 | ((p >> 6) & 0x3f)) << 8) | (0x80 | (p & 0x3f)))
                    c = 4
                }
            }
        }
        if (count + c > gatherBytes) {
            uint = (uint << BigInt(count << 3)) | BigInt(gathered)
            bytes += count
            gathered = 0
            count = 0
        }
        gathered = gathered * scale[Number(c)] + v
        count += c
    }
    return unpaired ? null : vec(BigInt((bytes + count) << 3))((uint << BigInt(count << 3)) | BigInt(gathered))
}

/**
 * The units of `s` from `from` to `to` as one unsigned integer, a byte each,
 * or `null` where one of them is not ASCII. Six units at a time are one
 * `number`, checked by one comparison, and only then a `bigint`.
 *
 * @type {(s: string, from: number, to: number) => Nullable<bigint>}
 */
const asciiRun = (s, from, to) => {
    const end = Number(to)
    let uint = 0n
    let i = Number(from)
    while (i + gatherBytes <= end) {
        const a = Number(s.charCodeAt(i))
        const b = Number(s.charCodeAt(i + 1))
        const c = Number(s.charCodeAt(i + 2))
        const d = Number(s.charCodeAt(i + 3))
        const e = Number(s.charCodeAt(i + 4))
        const f = Number(s.charCodeAt(i + 5))
        if ((a | b | c | d | e | f) > 0x7f) { return null }
        uint = (uint << 48n) | BigInt((a << 16 | b << 8 | c) * 0x100_0000 + (d << 16 | e << 8 | f))
        i += gatherBytes
    }
    while (i < end) {
        const a = Number(s.charCodeAt(i))
        if (a > 0x7f) { return null }
        uint = (uint << 8n) | BigInt(a)
        i += 1
    }
    return uint
}

/**
 * {@link asciiRun} of any number of units: runs of {@link runUnits} joined by
 * halves, so that a long `bigint` is shifted once per level and not once per
 * word. `half` is the units of the left half, a power of two of runs.
 *
 * @type {(s: string, from: number, to: number, half: number) => Nullable<bigint>}
 */
const asciiHalves = (s, from, to, half) => {
    if (half < runUnits) { return asciiRun(s, from, to) }
    const middle = from + half
    if (middle >= to) { return asciiHalves(s, from, to, half / 2) }
    const a = asciiHalves(s, from, middle, half / 2)
    if (a === null) { return null }
    const b = asciiHalves(s, middle, to, half / 2)
    return b === null ? null : (a << BigInt((to - middle) << 3)) | b
}

/** The UTF-8 of a block, or `null` where it is not ASCII. @type {(s: string) => Nullable<Utf8>} */
const ascii = s => {
    const uint = asciiHalves(s, 0, s.length, blockUnits / 2)
    return uint === null ? null : vec(BigInt(s.length << 3))(uint)
}

/**
 * The UTF-8 of a block of whole code points: {@link plain}, and where that
 * meets an unpaired surrogate, the list encoder, so that such a text is
 * answered, or refused, exactly as it was before.
 *
 * @type {(s: string) => Utf8}
 */
const mixed = s => plain(s) ?? u8ListToVecMsb(stringToU8List(s))

/**
 * The blocks of `s`, each of whole code points and at most `units + 1` code
 * units: cut as `fjs/effects/node`'s pieces are.
 *
 * @type {(units: number) => (s: string) => readonly string[]}
 */
const blocks = units => s => {
    const floor = floorCodePointBoundary(s)
    /** @type {(k: number) => number} */
    const cutAt = k => floor(k * units)
    return generate(Math.ceil(s.length / units), k => s.slice(cutAt(k), cutAt(k + 1)))
}

const wideBlocks = blocks(blockUnits)

const mixedBlocks = blocks(mixedUnits)

const mixedEncoded = map(mixed)

/** The UTF-8 of a block of whole code points, in one vector where it is ASCII. @type {(s: string) => List<Utf8>} */
const block = s => {
    const v = ascii(s)
    return v === null ? mixedEncoded(mixedBlocks(s)) : [v]
}

const encoded = flatMap(block)

const { tryListToVec } = msb

/**
 * Converts a string to an UTF-8, represented as an MSB first bit vector,
 * returning `null` instead of throwing if the result would exceed
 * `maxLength`.
 *
 * The text is encoded block by block, and a block only when the concatenation
 * asks for it, so a text too long for a vector is not encoded past the block
 * that takes it over the cap. A text of more code units than a vector has bytes
 * is refused at once: a code unit takes a byte or more.
 *
 * @param {string} s The input string to be converted.
 * @returns {Nullable<Utf8>} The resulting UTF-8 bit vector, MSB first, or `null` on overflow.
 */
export const tryUtf8 = s =>
    s.length > maxVecBytes ? null : tryListToVec(encoded(wideBlocks(s)))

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
