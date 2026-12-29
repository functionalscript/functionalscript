/**
 * Shared bit-codec factory for alphabet-based encodings such as `base64` and
 * `cbase32`.
 *
 * Each call returns the raw `Vec ↔ string` codec parameterised by the chunk
 * width (`bits`) and the alphabet (and an optional input-character
 * normalisation step on the decode side). Padding strategies — RFC 4648 `=`
 * octet-alignment, Crockford-style stop-bit sentinels, etc. — are deliberately
 * out of scope: they vary per format and are handled by the caller around
 * `vecToString` / `stringToVec`.
 *
 * @module
 *
 * @import { Vec } from '../types/bit_vec/types.ts'
 * @import { List } from '../types/list/types.ts'
 * @import { BaseN } from './types.ts'
 */

import { msb, lsb, length, vec, tailPaddedUintChunkList } from '../types/bit_vec/module.f.js'
import { divUp } from '../types/bigint/module.f.js'
import { map } from '../types/list/module.f.js'
import { join } from '../types/string/module.f.js'

const { tryListToVec: reversedListToVec } = lsb

// `tailPaddedUintChunkList(msb)` doesn't depend on `bits` or `v` — shared
// across every `baseN(...)` codec (base64, cbase32, ...).
const uintChunkListMsb = tailPaddedUintChunkList(msb)

const joinWords = join('')

/**
 * The most bits of a word, the run of characters that a codec converts at
 * once: exact as a `number`, so that only a word, and not each of its
 * characters, costs `bigint` operations and a list item.
 */
const maxWordBits = /** @type {const} */ (48n)

/**
 * Builds a {@link BaseN} codec for a fixed chunk width and alphabet.
 *
 * @param {bigint} bits The chunk width in bits. `alphabet.length` must equal `2 ** bits`.
 * @param {string} alphabet The character used for each unsigned `bits`-bit value, in
 *   ascending order (index `0` → first character).
 * @param {undefined | ((c: string) => string)} normalize Optional pre-lookup transform applied to each input
 *   character on decode — e.g. Crockford base32 lowercases and folds
 *   `i`/`l`→`1`, `o`→`0`.
 * @return {BaseN}
 */
export const baseN = (
    bits,
    alphabet,
    normalize = undefined,
) => {
    const wordLength = maxWordBits / bits
    const wordChars = Number(wordLength)
    const wordBits = wordLength * bits
    const base = alphabet.length
    const toIndex = normalize === undefined
        ? (/** @type {string} */c) => alphabet.indexOf(c)
        : (/** @type {string} */c) => alphabet.indexOf(normalize(c))
    /** @type {(word: bigint) => string} */
    const wordToString = word => {
        let rest = Number(word)
        let result = ''
        for (let i = 0; i < wordChars; i += 1) {
            const index = rest % base
            result = alphabet[Number(index)] + result
            rest = (rest - index) / base
        }
        return result
    }
    const words = uintChunkListMsb(wordBits)
    const wordList = map(wordToString)
    const charCount = divUp(bits)
    const wordToVec = vec(wordBits)
    return {
        // A trailing partial word arrives already zero-extended to `wordBits`
        // (see `tailPaddedUintChunkList`), so the characters past the last one
        // that holds bits of `v` are cut off.
        vecToString: v => joinWords(wordList(words(v))).slice(0, Number(charCount(length(v)))),
        stringToVec: s => {
            // Build a reversed list of words, bailing out at the first invalid
            // character so malformed input is rejected in O(prefix) time and
            // `normalize` is never run past it. `listToVec` then concatenates in
            // O(n log n).
            /** @type {List<Vec>} */
            let chunks = null
            let word = 0
            let count = 0
            for (const c of s) {
                const index = toIndex(c)
                if (index < 0) { return null }
                word = word * base + index
                count += 1
                if (count === wordChars) {
                    chunks = { first: wordToVec(BigInt(word)), tail: chunks }
                    word = 0
                    count = 0
                }
            }
            return reversedListToVec(count === 0 ? chunks : { first: vec(BigInt(count) * bits)(BigInt(word)), tail: chunks })
        },
    }
}
