/**
 * SHA-1, as FIPS 180-4 and RFC 3174 define it. It is here because Git
 * names objects by it in the repository format it defaults to, which is
 * nearly every repository in use today — GitHub, GitLab and Radicle among
 * the hosts — and for no other reason; a SHA-256 repository, which Git
 * can make since 2.29, is the exception [`fjs/crypto/sha2`](../sha2/module.f.js)
 * covers. SHA-1's collision
 * resistance is broken, by an identical-prefix attack in 2017 (SHAttered)
 * and a chosen-prefix one in 2020, so nothing that vouches for an object
 * may rest on this hash alone. What a trust layer does about that is
 * [`todo/git-sha1-collisions.md`](../../../todo/git-sha1-collisions.md);
 * what Git itself does, refusing an input the known attack shaped, is
 * `sha1dc`, a task in [`todo/sha1.md`](../todo/sha1.md).
 *
 * In the shape of [`fjs/crypto/sha2`](../sha2/module.f.js): `init`,
 * `update` and `end` over a `State`, so `computeSync` there computes it.
 * The framing is SHA-256's — 512-bit blocks, a `1` bit, zeros, and the
 * message length in 64 bits — and is `sha2`'s, shared through `framed`, over
 * the one thing that differs: the compression, five words through eighty
 * rounds in four twenties, on a schedule that rotates. See RFC 3174
 * section 6.
 *
 * @module
 *
 * @import { Sha1, V5 } from './types.ts'
 */

import { mask } from '../../types/bigint/module.f.js'
import { generate } from '../../types/array/generate/module.f.js'
import { ch, framed, fromWords, maj } from '../sha2/module.f.js'

const wordLength = /** @type {const} */ (32n)

const m = mask(wordLength)

const hashLength = /** @type {const} */ (160n)

/** Sixteen words a block. */
const chunkLength = /** @type {const} */ (512n)

/** The message length closes the last block, in this many bits. */
const lengthLength = /** @type {const} */ (64n)

/**
 * A 32-bit word rotated left, as a signed `number`: a sum of a few words,
 * signed or not, is exact, so only what a round keeps is wrapped, by `>>> 0`.
 *
 * @type {(x: number, d: number) => number}
 */
const rotl = (x, d) => x << d | x >>> 32 - d

/** @type {(b: number, c: number, d: number) => number} */
const parity = (b, c, d) => b ^ c ^ d

/**
 * The four twenties of rounds: each its function of `b`, `c` and `d`, and
 * its constant.
 *
 * @type {readonly (readonly [(b: number, c: number, d: number) => number, number])[]}
 */
const stages = [
    [ch, 0x5a82_7999],
    [parity, 0x6ed9_eba1],
    [maj, 0x8f1b_bcdc],
    [parity, 0xca62_c1d6],
]

const roundsPerStage = /** @type {const} */ (20)

/** The rounds a block goes through: the four stages, twenty each. */
const rounds = /** @type {const} */ (80)

/**
 * The schedule's next sixteen words from the last sixteen: `W[t]` is
 * `W[t-3] ^ W[t-8] ^ W[t-14] ^ W[t-16]` rotated left by one, so each new
 * word reads three old ones and, from the fourth on, one just made.
 *
 * @type {(...w: readonly number[]) => readonly number[]}
 */
const nextW = (w0, w1, w2, w3, w4, w5, w6, w7, w8, w9, wA, wB, wC, wD, wE, wF) => {
    const n0 = rotl(wD ^ w8 ^ w2 ^ w0, 1) >>> 0
    const n1 = rotl(wE ^ w9 ^ w3 ^ w1, 1) >>> 0
    const n2 = rotl(wF ^ wA ^ w4 ^ w2, 1) >>> 0
    const n3 = rotl(n0 ^ wB ^ w5 ^ w3, 1) >>> 0
    const n4 = rotl(n1 ^ wC ^ w6 ^ w4, 1) >>> 0
    const n5 = rotl(n2 ^ wD ^ w7 ^ w5, 1) >>> 0
    const n6 = rotl(n3 ^ wE ^ w8 ^ w6, 1) >>> 0
    const n7 = rotl(n4 ^ wF ^ w9 ^ w7, 1) >>> 0
    const n8 = rotl(n5 ^ n0 ^ wA ^ w8, 1) >>> 0
    const n9 = rotl(n6 ^ n1 ^ wB ^ w9, 1) >>> 0
    const nA = rotl(n7 ^ n2 ^ wC ^ wA, 1) >>> 0
    const nB = rotl(n8 ^ n3 ^ wD ^ wB, 1) >>> 0
    const nC = rotl(n9 ^ n4 ^ wE ^ wC, 1) >>> 0
    const nD = rotl(nA ^ n5 ^ wF ^ wD, 1) >>> 0
    const nE = rotl(nB ^ n6 ^ n0 ^ wE, 1) >>> 0
    const nF = rotl(nC ^ n7 ^ n1 ^ wF, 1) >>> 0
    return [n0, n1, n2, n3, n4, n5, n6, n7, n8, n9, nA, nB, nC, nD, nE, nF]
}

/**
 * The sixteen words of a block, most significant first: the block is one
 * unsigned integer of `chunkLength` bits, and word `i` sits `15 - i` words
 * from its low end.
 *
 * @type {(u: bigint) => readonly number[]}
 */
const words = u => generate(16, i => Number(u >> BigInt(15 - i) * wordLength & m))

/**
 * One block folded into the state: RFC 3174 section 6.1, steps b to e.
 *
 * @type {(hash: V5) => (u: bigint) => V5}
 */
const compress = hash => u => {
    const [h0, h1, h2, h3, h4] = hash.map(x => Number(x))
    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let w = words(u)
    let t = 0
    while (true) {
        for (let j = 0; j < 16; j += 1) {
            const [f, k] = stages[Number(Math.trunc((t + j) / roundsPerStage))]
            const temp = rotl(a, 5) + f(b, c, d) + e + k + w[Number(j)] >>> 0
            e = d
            d = c
            c = rotl(b, 30) >>> 0
            b = a
            a = temp
        }
        t += 16
        // The schedule is expanded for the rounds still to come and not
        // after the last sixteen, whose words nothing reads.
        if (t === rounds) { break }
        w = nextW(...w)
    }
    return [
        BigInt(h0 + a >>> 0),
        BigInt(h1 + b >>> 0),
        BigInt(h2 + c >>> 0),
        BigInt(h3 + d >>> 0),
        BigInt(h4 + e >>> 0),
    ]
}

/**
 * SHA-1.
 *
 * @example
 *
 * ```js
 * const h = computeSync(sha1)([utf8('abc')])
 * // h === vec(160n)(0xa9993e364706816aba3e25717850c26c9cd0d89dn)
 * ```
 *
 * @type {Sha1}
 */
export const sha1 = framed(
    {
        chunkLength,
        lengthLength,
        digestLength: hashLength,
        compress,
        digest: fromWords(wordLength),
    },
    [0x6745_2301n, 0xefcd_ab89n, 0x98ba_dcfen, 0x1032_5476n, 0xc3d2_e1f0n],
    hashLength,
)
