/**
 * UTF-8 byte-level encoding and decoding utilities for FunctionalScript streams.
 *
 * @module
 *
 * @import { Stack } from '../../types/stack_walk/types.ts'
 * @import { List, Thunk } from '../../types/list/types.ts'
 * @import { StateScan, Transducer } from '../../types/function/operator/types.ts'
 * @import { Vec } from '../../types/bit_vec/types.ts'
 * @import { U8, Utf8NonEmptyState, Utf8State, } from './types.ts'
 * @import { CodePoint } from '../code_point/types.ts'
 */

import { flatMap } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { fromBottom } from '../../types/stack_walk/module.f.js'
import { concat } from '../../types/string/module.f.js'
import { fromStateScan } from '../../types/function/operator/module.f.js'
import {
    bmpMax,
    decoder,
    eofFlush,
    errorMask,
    isSupplementaryPlane,
    isValidCodePoint,
    restart,
} from '../code_point/module.f.js'
import { u8ListMsb, isWholeBytes } from '../../types/bit_vec/module.f.js'
import { contains } from '../../types/range/module.f.js'
import { isByte } from '../../types/number/module.f.js'
import { codePointListToString, stringToCodePointList } from '../utf16/module.f.js'

/**
 * UTF-8 byte-format constants. Each byte kind is defined by a tag — the fixed
 * high bits identifying the kind — and a payload mask selecting the code-point
 * bits the byte carries. The encoder and the decoder are exact inverses, so
 * both read their bit patterns from this single set of definitions:
 *
 * | byte kind   | pattern      | tag       | payload mask |
 * |-------------|--------------|-----------|--------------|
 * | 1-byte      | `0xxx_xxxx`  | `asciiTag`| `asciiMask`  |
 * | continuation| `10xx_xxxx`  | `contTag` | `contMask`   |
 * | 2-byte lead | `110x_xxxx`  | `lead2Tag`| `lead2Mask`  |
 * | 3-byte lead | `1110_xxxx`  | `lead3Tag`| `lead3Mask`  |
 * | 4-byte lead | `1111_0xxx`  | `lead4Tag`| `lead4Mask`  |
 */
const asciiTag = /** @type {const} */ 0b0000_0000
const asciiMask = /** @type {const} */ 0b0111_1111
const contTag = 0b1000_0000
const contMask = 0b0011_1111
const lead2Tag = 0b1100_0000
const lead2Mask = 0b0001_1111
const lead3Tag = 0b1110_0000
const lead3Mask = 0b0000_1111
const lead4Tag = 0b1111_0000
const lead4Mask = 0b0000_0111

/**
 * The number of payload bits a continuation byte carries: the width of
 * `contMask`. A sequence lays its code point out in these units, and
 * {@link seq} and {@link payload} are the only places that layout is spelled
 * out.
 */
const contBits = /** @type {const} */ 6

/**
 * Error-tag flags. A malformed sequence decodes to one `errorMask`-tagged code
 * point whose low bits carry the bytes read so far, and whose flag, set just
 * above that payload, names the partial sequence they came from, so that the
 * encoder can re-emit exactly those bytes. These are the rows of the
 * "utf8 error" table in `../README.md`, which names the same flags:
 *
 * | bytes    | utf8 code                       | code point            | flag                  |
 * |----------|---------------------------------|-----------------------|-----------------------|
 * | one byte | `1xxx_xxxx`                     | `0000_0000 1xxx_xxxx` | `errorByteFlag`       |
 * | [d,c,]   | `1111_0xxx 10xx_xxxx`           | `0000_001x xxxx_xxxx` | `errorLead4ContFlag`  |
 * | [c,b,]   | `1110_xxxx 10xx_xxxx`           | `0000_01xx xxxx_xxxx` | `errorLead3ContFlag`  |
 * | [d,c,b,] | `1111_0xxx 10xx_xxxx 10xx_xxxx` | `1xxx_xxxx xxxx_xxxx` | `errorLead4Cont2Flag` |
 *
 * The decoder adds no flag to a lone byte: every byte that fails alone is at
 * least `contTag`, so its own high bit is `errorByteFlag`. A lower flag can be
 * a payload bit of a wider row, so the encoder tests them from the highest down.
 */
const errorByteFlag = 0b0000_0000_1000_0000
const errorLead4ContFlag = 0b0000_0010_0000_0000
const errorLead3ContFlag = 0b0000_0100_0000_0000
const errorLead4Cont2Flag = 0b1000_0000_0000_0000

/**
 * Encodes the low six bits of `x` as a UTF-8 continuation byte.
 *
 * @type {(x: number) => number}
 */
const contByte = x => x & contMask | contTag

/**
 * Reads the six payload bits of a continuation byte.
 *
 * @type {(b: number) => number}
 */
const contPayload = b => b & contMask

/**
 * Encodes `value` as a lead byte followed by `k` continuation bytes, most
 * significant first. Each continuation byte carries `contBits` of `value`, and
 * the lead byte the bits above them, selected by `mask` and tagged with `tag`.
 * The inverse of {@link payload}.
 *
 * @type {(tag: number, mask: number, k: number) => (value: number) => readonly U8[]}
 */
const seq = (tag, mask, k) => {
    if (k === 0) { return value => [value & mask | tag] }
    const lead = seq(tag, mask, k - 1)
    return value => [...lead(value >> contBits), contByte(value)]
}

/**
 * The sequences the encoder emits: one per valid length, then one per partial
 * sequence it re-emits from an error-tagged code point (the rows of the
 * error-tag table above, named after their flags).
 */
const seq1 = seq(asciiTag, asciiMask, 0)
const seq2 = seq(lead2Tag, lead2Mask, 1)
const seq3 = seq(lead3Tag, lead3Mask, 2)
const seq4 = seq(lead4Tag, lead4Mask, 3)
const seqLead4Cont2 = seq(lead4Tag, lead4Mask, 2)
const seqLead3Cont = seq(lead3Tag, lead3Mask, 1)
const seqLead4Cont = seq(lead4Tag, lead4Mask, 1)

/**
 * Decodes the payload of a lead byte, selected by `mask`, followed by its
 * continuation bytes, most significant first. The inverse of {@link seq}.
 *
 * @type {(mask: number) => (bytes: readonly [number, ...number[]]) => number}
 */
const payload = mask => ([lead, ...conts]) =>
    conts.reduce((acc, b) => (acc << contBits) + contPayload(b), lead & mask)

/**
 * The payloads the decoder reads, one per lead-byte kind.
 */
const lead2Payload = payload(lead2Mask)
const lead3Payload = payload(lead3Mask)
const lead4Payload = payload(lead4Mask)

/**
 * The valid lead-byte range for 2-, 3-, and 4-byte sequences (RFC 3629);
 * excludes overlong 2-byte leads (`C0`, `C1`) and leads above `U+10FFFF` (`F5`-`F7`).
 */
const leadMin = 0b1100_0010
const leadMax = 0b1111_0100
const isLeadByte = contains(leadMin, leadMax)

/** A byte that is a sequence of its own. The bounds take a fraction, which is no byte. @type {(byte: number) => boolean} */
const isAscii = byte => isByte(byte) && byte < contTag

/**
 * Dispatches a fresh-state byte, emitting `prefix` ahead of whatever the byte
 * itself produces. Shared by the `state === null` arm and by error recovery
 * after {@link utf8StateToError}, which differ only in `prefix`.
 *
 * @type {(prefix: readonly CodePoint[]) => (byte: number) => readonly [readonly CodePoint[], Utf8State]}
 */
const restartUtf8 = restart(byte =>
    byte < contTag ? [[byte], null]
    : isLeadByte(byte) ? [[], [byte]]
    : [[byte | errorMask], null])

/**
 * Converts a Unicode code point to a sequence of UTF-8 bytes.
 * @param {CodePoint} input The Unicode code point to be converted. Valid range:
 *   - 0x0000 to 0x007F for 1-byte sequences.
 *   - 0x0080 to 0x07FF for 2-byte sequences.
 *   - 0x0800 to 0xFFFF for 3-byte sequences.
 *   - 0x10000 to 0x10FFFF for 4-byte sequences.
 * @returns {readonly U8[]} A readonly array of UTF-8 bytes representing the input code point.
 *   - Returns `[errorMask]` if the input does not match valid UTF-8 encoding rules.
 */
const codePointToUtf8 = input => {
    if (input >= 0x0000 && input <= 0x007f) {
        return seq1(input)
    }
    if (input >= 0x0080 && input <= 0x07ff) {
        return seq2(input)
    }
    if (input >= 0x0800 && input <= bmpMax) {
        return seq3(input)
    }
    if (isSupplementaryPlane(input)) {
        return seq4(input)
    }
    if ((input & errorMask) !== 0) {
        if ((input & errorLead4Cont2Flag) !== 0) {
            return seqLead4Cont2(input)
        }
        if ((input & errorLead3ContFlag) !== 0) {
            return seqLead3Cont(input)
        }
        if ((input & errorLead4ContFlag) !== 0) {
            return seqLead4Cont(input)
        }
        if ((input & errorByteFlag) !== 0) { return [input & 0b1111_1111] }
    }
    return [errorMask]
}

/**
 * Maps a list of Unicode code points to a stream of UTF-8 bytes.
 *
 * @param input - A list of Unicode code points to be converted.
 * @returns A thunk that lazily produces a sequence of UTF-8 bytes.
 *
 * @type {(input: List<CodePoint>) => Thunk<U8>}
 */
export const fromCodePointList = flatMap(
    codePointToUtf8,
)

/**
 * Converts a non-empty UTF-8 decoding state to an error code.
 *
 * @param {Utf8NonEmptyState} state A non-empty UTF-8 decoding state.
 * @returns {CodePoint} An error-tagged code point derived from the invalid UTF-8 state.
 */
export const utf8StateToError = state => {
    switch (state.length) {
        case 1: {
            const [x] = state
            return x | errorMask
        }
        case 2: {
            const [s0] = state
            const x = s0 < lead4Tag
                ? lead3Payload(state) + errorLead3ContFlag
                : lead4Payload(state) + errorLead4ContFlag
            return x | errorMask
        }
        default: {
            return (lead4Payload(state) + errorLead4Cont2Flag) | errorMask
        }
    }
}

/**
 * Decodes a byte into a Unicode code point, using a given UTF-8 state.
 *
 * Rejects overlong 3-/4-byte encodings (Unicode Table 3-7): a lead `E0` must
 * be followed by a continuation `>= 0xA0`, and a lead `F0` by a continuation
 * `>= 0x90`. It does not itself reject surrogates (`ED A0..BF`) or code
 * points above `U+10FFFF` (`F4 90..BF`); {@link fromU8List}'s
 * `isValidCodePoint` pass filters those out of the raw code-point stream.
 *
 * @param state - The current UTF-8 decoding state.
 * @param byte - A single byte to decode.
 * @returns A tuple containing:
 *   - A list of decoded Unicode code points or error codes.
 *   - The updated UTF-8 state.
 *
 * @type {StateScan<number, Utf8State, readonly CodePoint[]>}
 */
export const utf8ByteToCodePointOp = (byte, state) => {
    // `U8` is just `number`. The dispatch below partitions only the integers
    // in `0x00`–`0xff`, and its bitwise payload arithmetic truncates silently,
    // so a fraction has to be refused here rather than misread.
    if (!isByte(byte)) {
        return [[errorMask], state]
    }
    if (state === null) { return restartUtf8([])(byte) }
    if (byte >= contTag && byte < lead2Tag) {
        const { length } = state
        if (length === 1) {
            const [s0] = state
            if (s0 < lead3Tag) {
                return [[lead2Payload([s0, byte])], null]
            }
            if (s0 < 0b1111_1000) {
                // Reject overlong 3-/4-byte encodings: after lead `E0` the
                // first continuation must be >= 0xA0, after lead `F0` it
                // must be >= 0x90 (Unicode Table 3-7).
                const overlong = s0 === lead3Tag && byte < 0b1010_0000 ||
                    s0 === lead4Tag && byte < 0b1001_0000
                if (!overlong) { return [[], [s0, byte]] }
            }
        } else if (length === 2) {
            const [s0, s1] = state
            if (s0 < lead4Tag) {
                return [[lead3Payload([s0, s1, byte])], null]
            }
            if (s0 < 0b1111_1000) { return [[], [s0, s1, byte]] }
        } else {
            return [[lead4Payload([...state, byte])], null]
        }
    }
    return restartUtf8([utf8StateToError(state)])(byte)
}

/**
 * Handles the end-of-file (EOF) case for UTF-8 decoding: a leftover incomplete
 * sequence is flushed as a single error code and the state resets to `null`.
 * The flush itself is `eofFlush` from `code_point`, shared with UTF-16.
 *
 * @type {(state: Utf8State) => readonly [readonly CodePoint[], null]}
 */
const utf8EofToCodePointOp = eofFlush(utf8StateToError)

/**
 * UTF-8 as a shared `init` / `update(state, byte)` / `end(state)` machine.
 * Each step emits decoded code points; `end` emits one error unit for an
 * incomplete sequence and completes with a `null` summary.
 *
 * @type {Transducer<U8, Utf8State, CodePoint, null>}
 */
export const utf8Decoder = fromStateScan(
    /** @type {Utf8State} */ (null),
    utf8ByteToCodePointOp,
    state => utf8EofToCodePointOp(state)[0],
)

/**
 * Converts a list of UTF-8 bytes into a list of Unicode code points.
 *
 * @param input - A list of UTF-8 bytes.
 * @returns A list of Unicode code points or error codes.
 *
 * @type {(input: List<U8>) => List<CodePoint>}
 */
export const toCodePointList =
    decoder(utf8Decoder)

/**
 * Encodes a string as UTF-8 bytes. The inverse of {@link u8ListToString} for
 * any string without unpaired surrogates.
 *
 * @type {(s: string) => List<U8>}
 */
export const stringToU8List = s => fromCodePointList(stringToCodePointList(s))

/**
 * Decodes UTF-8 bytes into a string, unchecked: a malformed sequence, a
 * surrogate, or a value above `U+10FFFF` is not refused, and comes out as
 * whatever `codePointListToString` makes of it. {@link fromU8List} is the
 * checked sibling, and {@link utf8ToString} the same decode over one `Vec`.
 *
 * @type {(bytes: List<U8>) => string}
 */
export const u8ListToString = bytes =>
    codePointListToString(toCodePointList(bytes))

/**
 * The end of the run of ASCII bytes that starts at `from`, `from` itself
 * where there is none.
 *
 * @type {(bytes: readonly U8[], from: number) => number}
 */
const asciiEnd = (bytes, from) => {
    let end = from
    while (end < bytes.length && isAscii(bytes[Number(end)])) { end += 1 }
    return end
}

/**
 * Returns the decoded string if `input` is valid UTF-8, or `null` otherwise.
 * Rejects invalid byte sequences, surrogates, and out-of-range code points.
 * The checked decode over a byte list, which has no length cap; {@link fromVec}
 * is the same decode over one `Vec`.
 *
 * @type {(input: List<U8>) => string | null}
 */
export const fromU8List = input => {
    const bytes = toArray(input)
    /** @type {Stack<string>} */
    let parts = null
    /** @type {Utf8State} */
    let state = null
    let valid = true
    let i = 0
    while (valid && i < bytes.length) {
        // an ASCII byte is its own code point, so a run of them is decoded whole
        const end = state === null ? asciiEnd(bytes, i) : i
        if (end !== i) {
            parts = { top: codePointListToString(bytes.slice(i, end)), rest: parts }
            i = end
        } else {
            /** @type {readonly [readonly CodePoint[], Utf8State]} */
            const [points, after] = utf8ByteToCodePointOp(bytes[Number(i)], state)
            valid = points.every(isValidCodePoint)
            parts = { top: codePointListToString(points), rest: parts }
            state = after
            i += 1
        }
    }
    // a sequence the input ends inside is no code point
    return valid && state === null ? concat(fromBottom(parts)) : null
}

/**
 * Returns the decoded string if `v` is valid UTF-8, or `null` otherwise.
 * Rejects non-octet Vecs, and everything {@link fromU8List} rejects.
 *
 * @type {(v: Vec) => string | null}
 */
export const fromVec = v => isWholeBytes(v) ? fromU8List(u8ListMsb(v)) : null

/**
 * Decodes an MSB-first UTF-8 bit vector into a string, unchecked: the
 * {@link u8ListToString} decode of its bytes. Nothing is refused; a malformed
 * sequence, a surrogate, or a value above `U+10FFFF` comes out as whatever
 * `codePointListToString` makes of it. {@link fromVec} is the checked sibling.
 *
 * @type {(v: Vec) => string}
 */
export const utf8ToString = v => u8ListToString(u8ListMsb(v))
