/**
 * See https://www.rfc-editor.org/rfc/rfc6234
 *
 * @module
 *
 * @import { Vec } from '../../types/bit_vec/types.ts'
 * @import { Fold } from '../../types/function/operator/types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { Base, Framed, Framing, FramingInit, Hash, Sha2, V16, V8, Words } from './types.ts'
 */

import { assert } from '../../asserts/module.f.js'
import { divUp8, mask } from '../../types/bigint/module.f.js'
import {
    vec,
    length,
    empty,
    msb,
    chunkList,
    uint,
} from '../../types/bit_vec/module.f.js'
import { fold, run } from '../../types/list/module.f.js'
import { fromStateFold } from '../../types/function/operator/module.f.js'

const { concatVec: concat, front, removeFront } = msb

// `chunkList(msb)` depends on neither `chunkLength` nor `v`/`state` — shared
// across every `base(...)` config (32-bit and 64-bit SHA-2 variants).
const chunkListMsb = chunkList(msb)

/** @type {Vec} */
const lastOne = vec(1n)(1n)

/**
 * Folds one block, or the final leftover shorter than a block, into the
 * state: the chunks come `chunkLength` bits long except possibly the
 * last, so `remainder` only ever holds that last one, and `empty`
 * otherwise.
 *
 * @type {<H>(chunkLength: bigint, compress: (hash: H) => (block: bigint) => H) => Fold<Vec, Framed<H>>}
 */
const appendChunk = (chunkLength, compress) => chunk => state =>
    length(chunk) === chunkLength
        ? { hash: compress(state.hash)(uint(chunk)), len: state.len + chunkLength, remainder: empty }
        : { ...state, remainder: chunk }

/**
 * The Merkle–Damgård framing SHA-1 and SHA-2 share, over a compression it
 * is given: data folded into the state a block at a time, and the last
 * block padded with a `1` bit, zeros, and the message length. SHA-2's
 * `base` is built on it, and so is [`fjs/crypto/sha1`](../sha1/module.f.js),
 * whose compression alone differs; a fix to the framing is made once.
 * SHA-3 is not one of them: it is a sponge, absorbing and squeezing a
 * state rather than folding blocks into a hash value, and a hash built
 * that way is no caller of this.
 *
 * `update` never joins the remainder it holds to the new `Vec`, which may
 * be as long as a `Vec` may be: with no remainder it chunks the new data
 * as it is; with one, and the data too short to fill the block, it joins
 * the two, which is short; otherwise it completes the block as one
 * integer from the front of the data, compresses it, and chunks the rest
 * on its own, so no `Vec` longer than the longer input is built.
 *
 * @type {<H>(init: FramingInit<H>) => Framing<H>}
 */
export const framing = ({ chunkLength, lengthLength, digestLength, compress, digest }) => {
    const chunks = chunkListMsb(chunkLength)

    const foldChunks = fold(appendChunk(chunkLength, compress))

    // See https://www.rfc-editor.org/rfc/rfc6234#section-4
    const lastChunkLength = chunkLength - 1n - lengthLength

    return {
        update: (state, v) => {
            const { remainder } = state
            const rLen = length(remainder)
            if (rLen === 0n) { return foldChunks(state)(chunks(v)) }
            const need = chunkLength - rLen
            if (length(v) < need) { return { ...state, remainder: concat(remainder)(v) } }
            const block = uint(remainder) << need | front(need)(v)
            return foldChunks({ hash: compress(state.hash)(block), len: state.len + chunkLength, remainder: empty })(chunks(removeFront(need)(v)))
        },
        end: hashLength => {
            const offset = digestLength - hashLength
            const result = vec(hashLength)
            return ({ hash, len, remainder }) => {
                const rLen = length(remainder)
                const u = front(chunkLength)(concat(remainder)(lastOne))
                // last chunk overflow
                const [h, last] = rLen > lastChunkLength ? [compress(hash)(u), 0n] : [hash, u]
                return result(digest(compress(h)(last | (len + rLen))) >> offset)
            }
        },
    }
}

/**
 * The `Hash` over the framing of `init`, starting from the hash value
 * `hash` and answering `hashLength` bits: the one place the
 * `hashBytes`/`blockBytes` rounding and the initial state are spelled.
 * Every SHA-2 variant is one, and so is
 * [`fjs/crypto/sha1`](../sha1/module.f.js).
 *
 * It takes the `FramingInit` rather than a built `Framing` so that the
 * block length it advertises is the one its `update` and `end` were
 * built for: there is no value in which the two exist separately.
 *
 * `hashLength` must be positive and at most `init.digestLength`, since
 * `end` answers the high `hashLength` bits of the digest and a longer
 * hash has no bits to answer with. A violation is a caller error no data
 * can cause, so it throws.
 *
 * @type {<H>(init: FramingInit<H>, hash: H, hashLength: bigint) => Hash<Framed<H>>}
 */
export const framed = (init, hash, hashLength) => {
    const { chunkLength, digestLength } = init
    assert(0n < hashLength && hashLength <= digestLength, 'hashLength out of range')
    const { update, end } = framing(init)
    return {
        ...fromStateFold({ init: { hash, len: 0n, remainder: empty }, update, end: end(hashLength) }),
        hashLength,
        blockLength: chunkLength,
        hashBytes: divUp8(hashLength),
        blockBytes: divUp8(chunkLength),
    }
}

/**
 * The number `words` spell, most significant first, each `wordLength`
 * bits wide: how a hash value of words becomes its digest. `[]` spells
 * `0n`.
 *
 * `wordLength` must be positive and every word must fit in it, or two
 * words could spell what no run of words that wide can. The words are
 * hash state, masked by the compression, so a violation is a caller
 * error no data can cause, and it throws.
 *
 * @type {(wordLength: bigint) => (words: readonly bigint[]) => bigint}
 */
export const fromWords = wordLength => {
    assert(0n < wordLength, 'wordLength must be positive')
    const limit = 1n << wordLength
    return words => words.reduce(
        (p, v) => {
            assert(0n <= v && v < limit, 'word out of range')
            return p << wordLength | v
        },
        0n)
}

/**
 * The choice function SHA-1 and SHA-2 share, of 32-bit words: each bit of
 * `x` picks the bit of `y` or of `z`.
 *
 * @type {(x: number, y: number, z: number) => number}
 */
export const ch = (x, y, z) => x & y ^ ~x & z

/**
 * The majority function SHA-1 and SHA-2 share, of 32-bit words: each bit
 * is the one at least two of `x`, `y` and `z` hold.
 *
 * @type {(x: number, y: number, z: number) => number}
 */
export const maj = (x, y, z) => x & y ^ x & z ^ y & z

/** @type {(x: number, d: number) => number} */
const rotr = (x, d) => x >>> d | x << 32 - d

/**
 * The 32-bit words of SHA-224 and SHA-256 are `number`s. A bit operator
 * answers a signed word, and a sum of a few words, signed or not, is
 * exact, so only what a round keeps is wrapped, by `>>> 0`.
 *
 * @type {Words<number>}
 */
const words32 = {
    logBitLen: 5n,
    word: x => Number(x),
    uint: x => BigInt(x),
    add: (x, y) => x + y >>> 0,
    t1: (e, f, g, h, k, w) => h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ch(e, f, g) + k + w,
    t2: (a, b, c) => (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + maj(a, b, c),
    wi: (a0, a1, a2, a3) =>
        (rotr(a0, 17) ^ rotr(a0, 19) ^ a0 >>> 10) + a1 + (rotr(a2, 7) ^ rotr(a2, 18) ^ a2 >>> 3) + a3 >>> 0,
}

/** @type {(d: bigint) => (x: bigint) => bigint} */
const rotr64 = d => {
    const r = 64n - d
    return x => x >> d | x << r
}

/** @type {(a: bigint, b: bigint, third: (x: bigint) => bigint) => (x: bigint) => bigint} */
const sigma64 = (a, b, third) => {
    const ra = rotr64(a)
    const rb = rotr64(b)
    return x => ra(x) ^ rb(x) ^ third(x)
}

const bigSigma0 = sigma64(28n, 34n, rotr64(39n))

const bigSigma1 = sigma64(14n, 18n, rotr64(41n))

const smallSigma0 = sigma64(1n, 8n, x => x >> 7n)

const smallSigma1 = sigma64(19n, 61n, x => x >> 6n)

const mask64 = mask(64n)

/**
 * The 64-bit words of the SHA-512 variants are `bigint`s: a `number`
 * holds no such word.
 *
 * @type {Words<bigint>}
 */
const words64 = {
    logBitLen: 6n,
    word: x => x,
    uint: x => x,
    add: (x, y) => x + y & mask64,
    t1: (e, f, g, h, k, w) => h + bigSigma1(e) + (e & f ^ ~e & g) + k + w,
    t2: (a, b, c) => bigSigma0(a) + (a & b ^ a & c ^ b & c),
    wi: (a0, a1, a2, a3) =>
        smallSigma1(a0) + a1 + smallSigma0(a2) + a3 & mask64,
}

/**
 * The framing of a width of words, `words`, over its round constants `k`.
 *
 * @template W
 * @param {Words<W>} words
 * @param {readonly V16<W>[]} k
 * @returns {FramingInit<V8>}
 */
const framingInit = ({ logBitLen, word, uint, add, t1, t2, wi }, k) => {

    const bitLength = 1n << logBitLen

    const m = mask(bitLength)

    /** @type {(...w: V16<W>) => V16<W>} */
    const nextW
    = (w0, w1, w2, w3, w4, w5, w6, w7, w8, w9, wA, wB, wC, wD, wE, wF) => {
        w0 = wi(wE, w9, w1, w0)
        w1 = wi(wF, wA, w2, w1)
        w2 = wi(w0, wB, w3, w2)
        w3 = wi(w1, wC, w4, w3)
        w4 = wi(w2, wD, w5, w4)
        w5 = wi(w3, wE, w6, w5)
        w6 = wi(w4, wF, w7, w6)
        w7 = wi(w5, w0, w8, w7)
        w8 = wi(w6, w1, w9, w8)
        w9 = wi(w7, w2, wA, w9)
        wA = wi(w8, w3, wB, wA)
        wB = wi(w9, w4, wC, wB)
        wC = wi(wA, w5, wD, wC)
        wD = wi(wB, w6, wE, wD)
        wE = wi(wC, w7, wF, wE)
        wF = wi(wD, w8, w0, wF)
        return [w0, w1, w2, w3, w4, w5, w6, w7, w8, w9, wA, wB, wC, wD, wE, wF]
    }

    const kLength = k.length

    /** @type {(hash: V8) => (block: bigint) => V8} */
    const compress = hash => u => {
        const [a0, b0, c0, d0, e0, f0, g0, h0] = hash.map(x => word(x))
        /** @type {(i: bigint) => W} */
        const at = i => word(u >> (i << logBitLen) & m)
        /** @type {V16<W>} */
        let w = [
            at(15n), at(14n), at(13n), at(12n), at(11n), at(10n), at(9n), at(8n),
            at(7n), at(6n), at(5n), at(4n), at(3n), at(2n), at(1n), at(0n),
        ]
        let a = a0
        let b = b0
        let c = c0
        let d = d0
        let e = e0
        let f = f0
        let g = g0
        let h = h0

        let i = 0
        while (true) {
            const ki = k[Number(i)]
            for (let j = 0; j < 16; j += 1) {
                const x = t1(e, f, g, h, ki[Number(j)], w[Number(j)])
                const y = t2(a, b, c)
                h = g
                g = f
                f = e
                e = add(d, x)
                d = c
                c = b
                b = a
                a = add(x, y)
            }
            i += 1
            if (i === kLength) { break }
            w = nextW(...w)
        }

        return [
            uint(add(a0, a)),
            uint(add(b0, b)),
            uint(add(c0, c)),
            uint(add(d0, d)),
            uint(add(e0, e)),
            uint(add(f0, f)),
            uint(add(g0, g)),
            uint(add(h0, h)),
        ]
    }

    // A block is sixteen words, the length closing the last block is two
    // words wide, and the digest the eight words spell is eight; see RFC
    // 6234 section 4.
    return {
        chunkLength: bitLength << 4n,
        lengthLength: bitLength << 1n,
        digestLength: bitLength << 3n,
        compress,
        digest: fromWords(bitLength),
    }
}

/**
 * The exported view of a width's `FramingInit`.
 *
 * @type {(init: FramingInit<V8>) => Base}
 */
const base = init => {
    const { chunkLength, compress, digest } = init
    const { update, end } = framing(init)
    // A block is sixteen words.
    return { bitLength: chunkLength >> 4n, chunkLength, compress, fromV8: digest, update, end }
}

/**
 * Computes a hash from a list of message chunks: any SHA-2 variant, or
 * SHA-1 from [`fjs/crypto/sha1`](../sha1/module.f.js), which has the
 * same shape over a state of its own, answering what the hash's `end`
 * answers.
 *
 * @type {<S, R>(hash: Hash<S, R>) => (list: List<Vec>) => R}
 */
export const computeSync = hash => run(hash)

/** The framing of the 32-bit SHA-2 variants, SHA-224 and SHA-256. */
const init32 = framingInit(
    words32,
    [
        [
            0x428a_2f98, 0x7137_4491, 0xb5c0_fbcf, 0xe9b5_dba5, 0x3956_c25b, 0x59f1_11f1, 0x923f_82a4, 0xab1c_5ed5,
            0xd807_aa98, 0x1283_5b01, 0x2431_85be, 0x550c_7dc3, 0x72be_5d74, 0x80de_b1fe, 0x9bdc_06a7, 0xc19b_f174,
        ],
        [
            0xe49b_69c1, 0xefbe_4786, 0x0fc1_9dc6, 0x240c_a1cc, 0x2de9_2c6f, 0x4a74_84aa, 0x5cb0_a9dc, 0x76f9_88da,
            0x983e_5152, 0xa831_c66d, 0xb003_27c8, 0xbf59_7fc7, 0xc6e0_0bf3, 0xd5a7_9147, 0x06ca_6351, 0x1429_2967,
        ],
        [
            0x27b7_0a85, 0x2e1b_2138, 0x4d2c_6dfc, 0x5338_0d13, 0x650a_7354, 0x766a_0abb, 0x81c2_c92e, 0x9272_2c85,
            0xa2bf_e8a1, 0xa81a_664b, 0xc24b_8b70, 0xc76c_51a3, 0xd192_e819, 0xd699_0624, 0xf40e_3585, 0x106a_a070,
        ],
        [
            0x19a4_c116, 0x1e37_6c08, 0x2748_774c, 0x34b0_bcb5, 0x391c_0cb3, 0x4ed8_aa4a, 0x5b9c_ca4f, 0x682e_6ff3,
            0x748f_82ee, 0x78a5_636f, 0x84c8_7814, 0x8cc7_0208, 0x90be_fffa, 0xa450_6ceb, 0xbef9_a3f7, 0xc671_78f2,
        ],
    ],
)

/**
 * 32-bit SHA-2 base configuration shared by SHA-224 and SHA-256.
 *
 * @type {Base}
 */
export const base32 = base(init32)

/** The framing of the 64-bit SHA-2 variants: SHA-384, SHA-512, SHA-512/224 and SHA-512/256. */
const init64 = framingInit(
    words64,
    [
        [
            0x428a_2f98_d728_ae22n, 0x7137_4491_23ef_65cdn, 0xb5c0_fbcf_ec4d_3b2fn, 0xe9b5_dba5_8189_dbbcn,
            0x3956_c25b_f348_b538n, 0x59f1_11f1_b605_d019n, 0x923f_82a4_af19_4f9bn, 0xab1c_5ed5_da6d_8118n,
            0xd807_aa98_a303_0242n, 0x1283_5b01_4570_6fben, 0x2431_85be_4ee4_b28cn, 0x550c_7dc3_d5ff_b4e2n,
            0x72be_5d74_f27b_896fn, 0x80de_b1fe_3b16_96b1n, 0x9bdc_06a7_25c7_1235n, 0xc19b_f174_cf69_2694n,
        ],
        [
            0xe49b_69c1_9ef1_4ad2n, 0xefbe_4786_384f_25e3n, 0x0fc1_9dc6_8b8c_d5b5n, 0x240c_a1cc_77ac_9c65n,
            0x2de9_2c6f_592b_0275n, 0x4a74_84aa_6ea6_e483n, 0x5cb0_a9dc_bd41_fbd4n, 0x76f9_88da_8311_53b5n,
            0x983e_5152_ee66_dfabn, 0xa831_c66d_2db4_3210n, 0xb003_27c8_98fb_213fn, 0xbf59_7fc7_beef_0ee4n,
            0xc6e0_0bf3_3da8_8fc2n, 0xd5a7_9147_930a_a725n, 0x06ca_6351_e003_826fn, 0x1429_2967_0a0e_6e70n,
        ],
        [
            0x27b7_0a85_46d2_2ffcn, 0x2e1b_2138_5c26_c926n, 0x4d2c_6dfc_5ac4_2aedn, 0x5338_0d13_9d95_b3dfn,
            0x650a_7354_8baf_63den, 0x766a_0abb_3c77_b2a8n, 0x81c2_c92e_47ed_aee6n, 0x9272_2c85_1482_353bn,
            0xa2bf_e8a1_4cf1_0364n, 0xa81a_664b_bc42_3001n, 0xc24b_8b70_d0f8_9791n, 0xc76c_51a3_0654_be30n,
            0xd192_e819_d6ef_5218n, 0xd699_0624_5565_a910n, 0xf40e_3585_5771_202an, 0x106a_a070_32bb_d1b8n,
        ],
        [
            0x19a4_c116_b8d2_d0c8n, 0x1e37_6c08_5141_ab53n, 0x2748_774c_df8e_eb99n, 0x34b0_bcb5_e19b_48a8n,
            0x391c_0cb3_c5c9_5a63n, 0x4ed8_aa4a_e341_8acbn, 0x5b9c_ca4f_7763_e373n, 0x682e_6ff3_d6b2_b8a3n,
            0x748f_82ee_5def_b2fcn, 0x78a5_636f_4317_2f60n, 0x84c8_7814_a1f0_ab72n, 0x8cc7_0208_1a64_39ecn,
            0x90be_fffa_2363_1e28n, 0xa450_6ceb_de82_bde9n, 0xbef9_a3f7_b2c6_7915n, 0xc671_78f2_e372_532bn,
        ],
        [
            0xca27_3ece_ea26_619cn, 0xd186_b8c7_21c0_c207n, 0xeada_7dd6_cde0_eb1en, 0xf57d_4f7f_ee6e_d178n,
            0x06f0_67aa_7217_6fban, 0x0a63_7dc5_a2c8_98a6n, 0x113f_9804_bef9_0daen, 0x1b71_0b35_131c_471bn,
            0x28db_77f5_2304_7d84n, 0x32ca_ab7b_40c7_2493n, 0x3c9e_be0a_15c9_bebcn, 0x431d_67c4_9c10_0d4cn,
            0x4cc5_d4be_cb3e_42b6n, 0x597f_299c_fc65_7e2an, 0x5fcb_6fab_3ad6_faecn, 0x6c44_198c_4a47_5817n,
        ],
    ],
)

/**
 * 64-bit SHA-2 base configuration shared by SHA-384, SHA-512, SHA-512/224 and SHA-512/256.
 *
 * @type {Base}
 */
export const base64 = base(init64)

/**
 * SHA-256
 *
 * @type {Sha2}
 */
export const sha256 = framed(
    init32,
    [0x6a09_e667n, 0xbb67_ae85n, 0x3c6e_f372n, 0xa54f_f53an, 0x510e_527fn, 0x9b05_688cn, 0x1f83_d9abn, 0x5be0_cd19n],
    256n,
)

/**
 * SHA-224
 *
 * @type {Sha2}
 */
export const sha224 = framed(
    init32,
    [0xc105_9ed8n, 0x367c_d507n, 0x3070_dd17n, 0xf70e_5939n, 0xffc0_0b31n, 0x6858_1511n, 0x64f9_8fa7n, 0xbefa_4fa4n],
    224n,
)

/**
 * SHA-512
 *
 * @type {Sha2}
 */
export const sha512 = framed(
    init64,
    [
        0x6a09_e667_f3bc_c908n, 0xbb67_ae85_84ca_a73bn, 0x3c6e_f372_fe94_f82bn, 0xa54f_f53a_5f1d_36f1n,
        0x510e_527f_ade6_82d1n, 0x9b05_688c_2b3e_6c1fn, 0x1f83_d9ab_fb41_bd6bn, 0x5be0_cd19_137e_2179n,
    ],
    512n,
)

/**
 * SHA-384
 *
 * @type {Sha2}
 */
export const sha384 = framed(
    init64,
    [
        0xcbbb_9d5d_c105_9ed8n, 0x629a_292a_367c_d507n, 0x9159_015a_3070_dd17n, 0x152f_ecd8_f70e_5939n,
        0x6733_2667_ffc0_0b31n, 0x8eb4_4a87_6858_1511n, 0xdb0c_2e0d_64f9_8fa7n, 0x47b5_481d_befa_4fa4n,
    ],
    384n,
)

/**
 * SHA-512/256
 *
 * @type {Sha2}
 */
export const sha512x256 = framed(
    init64,
    [
        0x2231_2194_fc2b_f72cn, 0x9f55_5fa3_c84c_64c2n, 0x2393_b86b_6f53_b151n, 0x9638_7719_5940_eabdn,
        0x9628_3ee2_a88e_ffe3n, 0xbe5e_1e25_5386_3992n, 0x2b01_99fc_2c85_b8aan, 0x0eb7_2ddC_81c5_2ca2n,
    ],
    256n,
)

/**
 * SHA-512/224
 *
 * @type {Sha2}
 */
export const sha512x224 = framed(
    init64,
    [
        0x8c3d_37c8_1954_4da2n, 0x73e1_9966_89dc_d4d6n, 0x1dfa_b7ae_32ff_9c82n, 0x679d_d514_582f_9fcfn,
        0x0f6d_2b69_7bd4_4da8n, 0x77e3_6f73_04C4_8942n, 0x3f9d_85a8_6a1d_36C8n, 0x1112_e6ad_91d6_92a1n,
    ],
    224n,
)
