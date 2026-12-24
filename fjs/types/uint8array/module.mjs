/**
 * JavaScript host conversions between `Uint8Array` values and bit vectors.
 *
 * @deprecated FunctionalScript represents byte data as `bigint`-based bit
 * vectors (`Vec` from `fjs/types/bit_vec`). Use `utf8` from `fjs/text` and
 * `utf8ToString` from `fjs/text/utf8` for strings, and the `bit_vec` module directly for raw
 * byte manipulation. `Uint8Array` interop belongs at JavaScript host boundaries only
 * (e.g. `fromVec`/`toVec` when reading or writing files).
 *
 * @module
 *
 * @import { Vec } from '../bit_vec/types.ts'
 * @import { List } from '../list/types.ts'
 */

import { assert } from '../../asserts/module.f.js'
import { utf8 } from '../../text/module.f.js'
import { utf8ToString } from '../../text/utf8/module.f.js'
import { length, maxLengthBytes, msb, vec } from '../bit_vec/module.f.js'
import { compose } from '../function/module.f.js'
import { encodeScalar } from '../../basen/base16/module.f.js'
import { next } from '../list/module.f.js'
import { generate } from '../array/generate/module.f.js'

// Both conversions go through the bigint's hexadecimal spelling, two digits
// a byte, rather than through a list of bytes: one `BigInt` or one
// `toString` over the whole, where the list cost a bigint shift per byte —
// on 128 KiB, the chunk the HTTP pump writes, `fromVec` is between five
// and eighteen times faster this way, by machine, which is what keeps the
// pump's parked-socket proof inside the five seconds Bun gives one.

/** A byte as two lowercase hexadecimal digits. */
const hexOfByte = encodeScalar(2)

/** @type {(bytes: Uint8Array) => string} */
const hexOf = bytes => generate(bytes.length, i => hexOfByte(bytes[Number(i)])).join('')

/**
 * Concatenates a list of `Uint8Array` values into one MSB-first bit vector.
 *
 * Throws if the result would exceed `maxLength`, saying so, where the
 * vector's own constructor would fail on a bare assertion — and throws as
 * soon as the bytes read so far exceed it, so a list longer than the bound,
 * an unbounded one included, is read no further than the bound.
 *
 * @type {(input: List<Uint8Array>) => Vec}
 */
export const listToVec = input => {
    let bytes = 0n
    let hex = ''
    for (let item = next(input); item !== null; item = next(item.tail)) {
        const { first: chunk } = item
        bytes += BigInt(chunk.length)
        assert(bytes <= maxLengthBytes, 'the array is too big')
        hex += hexOf(chunk)
    }
    return vec(bytes << 3n)(BigInt(`0x0${hex}`))
}

/**
 * Converts a Uint8Array into an MSB-first bit vector.
 *
 * @type {(input: Uint8Array) => Vec}
 */
export const toVec = input => listToVec([input])

/** `Uint8Array.fromHex`, where a runtime has it. */
const nativeFromHex = /** @type {{ readonly fromHex?: (hex: string) => Uint8Array }} */(/** @type {unknown} */(Uint8Array)).fromHex

/** The bytes of {@link bytesOfHex}, each parsed from its two digits. @type {(bytes: number, hex: string) => Uint8Array} */
const parsedBytes = (bytes, hex) =>
    Uint8Array.from({ length: bytes }, (_, i) => Number(`0x${hex.substring(i << 1, (i << 1) + 2)}`))

/**
 * The `bytes` bytes that `hex`, two digits a byte, spells: in one native pass
 * where a runtime has it, else parsed. The native pass takes exactly two
 * digits a byte; no bytes are spelled `0`, one digit, which the parse reads as
 * no bytes.
 *
 * @type {(bytes: number, hex: string) => Uint8Array}
 */
const bytesOfHex = typeof nativeFromHex === 'function'
    ? (bytes, hex) => hex.length === bytes << 1 ? nativeFromHex.call(Uint8Array, hex) : parsedBytes(bytes, hex)
    : parsedBytes

/**
 * Converts an MSB-first bit vector into a Uint8Array. A trailing partial
 * byte is zero-padded in its low bits, as `u8ListMsb` pads it.
 *
 * @type {(input: Vec) => Uint8Array}
 */
export const fromVec = input => {
    const bits = length(input)
    const bytes = Number((bits + 7n) >> 3n)
    // padded to the byte count rather than marked with a leading `1`: on a
    // vector of `maxLength` bits the mark would be one bit past the bigint
    // Bun can build
    const hex = encodeScalar(bytes << 1)(msb.front(bits)(input) << ((8n - bits % 8n) % 8n))
    return bytesOfHex(bytes, hex)
}

/** @type {(input: Uint8Array) => string} */
export const decodeUtf8 = compose(toVec)(utf8ToString)

/** @type {(input: string) => Uint8Array} */
export const encodeUtf8 = compose(utf8)(fromVec)
