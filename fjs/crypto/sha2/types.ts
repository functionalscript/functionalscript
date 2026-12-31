/**
 * Types for the SHA-2 family of hash functions.
 *
 * @module
 */

import type { FixedArray } from '../../types/array/types.ts'
import type { Vec } from '../../types/bit_vec/types.ts'
import type { NextStep, Transducer } from '../../types/function/operator/types.ts'

/**
 * 8-word SHA-2 state vector.
 */
export type V8 = FixedArray<8, bigint>

/**
 * 16-word SHA-2 message schedule chunk, of words `W`.
 */
export type V16<W> = FixedArray<16, W>

/**
 * The words that a SHA-2 compression works on: `2 ** logBitLen` bits each,
 * held as `W`, `number` or `bigint`. The hash value and the block are
 * `bigint`s whichever it is.
 *
 * `t1` and `t2` are the two sums of a round, from the state's words, the
 * round's constant and its message word, and `wi` the next word of the
 * schedule; see RFC 6234 sections 5 and 6. `add` and `wi` answer an
 * unsigned word; `t1` and `t2` answer what `add` takes, a sum not wrapped yet.
 */
export type Words<W> = {
    readonly logBitLen: bigint
    readonly word: (x: bigint) => W
    readonly uint: (x: W) => bigint
    readonly add: (x: W, y: W) => W
    readonly t1: (e: W, f: W, g: W, h: W, k: W, w: W) => W
    readonly t2: (a: W, b: W, c: W) => W
    readonly wi: (a0: W, a1: W, a2: W, a3: W) => W
}

/**
 * The state of a hash built on the Merkle–Damgård framing SHA-1 and
 * SHA-2 share, and SHA-3, a sponge, does not: `hash` is the current hash
 * value, `len` the length of the data processed so far, and `remainder`
 * the data that has not yet filled a block. `H` is the hash value's own
 * shape: eight words for SHA-2, five for SHA-1.
 */
export type Framed<H> = {
    readonly hash: H
    readonly len: bigint
    readonly remainder: Vec
}

/**
 * State of the SHA-2 algorithm: {@link Framed} over its eight words.
 */
export type State = Framed<V8>

/**
 * What a hash gives {@link Framing} to be framed: its block length, the
 * width of the message length that closes the last block, the width of
 * the digest its hash value spells, the compression of one block into
 * the hash value, and the hash value as that digest.
 */
export type FramingInit<H> = {
    readonly chunkLength: bigint
    readonly lengthLength: bigint
    readonly digestLength: bigint
    readonly compress: (hash: H) => (block: bigint) => H
    readonly digest: (hash: H) => bigint
}

/**
 * The framing, built: `update` folds data into the state a block at a
 * time, and `end` pads the last block and closes it with the length,
 * answering `hashLength` bits of the digest, the high ones.
 */
export type Framing<H> = {
    readonly update: (state: Framed<H>, input: Vec) => Framed<H>
    readonly end: (hashLength: bigint) => (state: Framed<H>) => Vec
}

export type Base = {
    readonly bitLength: bigint
    readonly chunkLength: bigint
    readonly compress: (i: V8) => (u: bigint) => V8
    readonly fromV8: (a: V8) => bigint
    readonly update: (state: State, input: Vec) => State
    readonly end: (hashLength: bigint) => (state: State) => Vec
}

/**
 * SHA2. See https://en.wikipedia.org/wiki/SHA-2
 *
 * `hashLength` is a hash length, `blockLength` an internal block length,
 * `init` is the first transducer step, `update` adds data to a state and
 * returns the next step, and `end` returns the terminal step with the digest.
 *
 * @example
 *
 * ```js
 * import { vec } from '../../types/bit_vec/module.f.js'
 * import { utf8 } from '../../text/module.f.js'
 * import { computeSync, sha224 } from './module.f.js'
 *
 * const s = utf8('The quick brown fox jumps over the lazy dog.')
 * const h = computeSync(sha224)([s])
 * if (h !== vec(224n)(0x619cba8e8e05826e9b8c519c0a5c68f4fb653e8a3d8aa04bb2c8cd4cn)) { throw h }
 * ```
 */
export type Sha2 = Hash<State>

/**
 * A hash over a state of its own, answering `R` at its end: what every
 * SHA-2 variant is, over its state and a `Vec`, and what
 * [`fjs/crypto/sha1`](../sha1/types.ts) is over a state of five words. `R`
 * is a `Vec` unless a hash has more to say than the digest — a detector
 * that answers the digest or a refusal answers a `Result` — and
 * `computeSync` takes any, answering its `R`.
 *
 * A consumer that only sizes buffers and folds blocks takes any hash whose
 * `R` is a `Vec`, whatever its state: [`fjs/crypto/hmac`](../hmac/module.f.js)
 * is one, so `hmac(sha1)` is HMAC-SHA1 and `hmac(sha256)` is HMAC-SHA256,
 * the RFC 2202 and RFC 4231 vectors for both in its proof. A consumer that
 * reads the digest itself needs `R` to be a `Vec`, which is why the
 * parameter has that default and not the other way round.
 */
export type Hash<S, R = Vec> = {
    /** Hashing consumes the whole message; only EOF produces its result. */
    readonly init: NextStep<S, never>
    readonly update: (state: S, input: Vec) => NextStep<S, never>
    readonly hashLength: bigint
    readonly blockLength: bigint
    /**
     * `hashLength` and `blockLength` in whole bytes, rounded up. Consumers
     * that size a byte buffer read these instead of converting: `hmac` and
     * `sign` each used to do it themselves, with two different spellings
     * (`>> 3n` and `divUp8`), leaving a reader to work out per site whether
     * the two roundings agree. They do for every SHA-2 variant, whose lengths
     * are byte multiples — which is exactly why the decision belongs here
     * once rather than at each call site.
     */
    readonly hashBytes: bigint
    readonly blockBytes: bigint
} & Transducer<Vec, S, never, R>
