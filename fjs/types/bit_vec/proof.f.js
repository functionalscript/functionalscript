/**
 * @import { Sign } from '../function/compare/types.ts'
 * @import { Vec, BitOrder } from './types.ts'
 * @import { List } from '../list/types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { mask } from '../bigint/module.f.js'
import { asBase, asNominal } from '../nominal/module.f.js'
import { length, empty, uint, vec, lsb, msb, repeat, vec8, maxLength, maxLengthBytes, maxVecBytes, u8ListToVec, tryU8ListToVec, tryU8ListToVecMsb, u8List, u8ListToVecMsb, u8ListToVecChunksMsb, u8ListToMaxVecChunksMsb, vecChunksMsb, maxVecChunksMsb, u8ArrayMsb, chunkList, tailPaddedUintChunkList, fromSentinel, padLastBlockMsb, unpadMsb, bytesIn, bitsIn, wholeBytes, isWholeBytesIn, byteLength, isWholeBytes, unpack, unpackedUint, isVec } from './module.f.js'
import { flat, repeat as listRepeat } from '../list/module.f.js'
import { toArray } from '../list/alt/module.f.js'
import { generate } from '../array/generate/module.f.js'

/** @type {(a: bigint) => Vec} */
const unsafeVec = a => asNominal(a)

// 0x8 = 0b1000 = 0 + 8
// 0x9 = 0b1001 = 1 + 8
// 0xA = 0b1010 = 2 + 8
// 0xB = 0b1011 = 3 + 8
// 0xC = 0b1100 = 4 + 8
// 0xD = 0b1101 = 5 + 8
// 0xE = 0b1110 = 6 + 8
// 0xF = 0b1111 = 7 + 8

/**
 * @template F
 * @template T
 * @param {readonly [F, T]} a
 * @param {readonly [F, T]} b
 */
const assertEq2 = ([a0, a1], [b0, b1]) => {
    assertEq(a0, b0)
    assertEq(a1, b1)
}

/** @type {(e: BitOrder) => (r0: bigint) => (r1: bigint) => () => void} */
const frontTest = e => r0 => r1 => () => {
    const vector = vec(8n)(0xF5n) // 0xF5n
    assertEq(vector, unsafeVec(0xF5n))
    const result = e.front(4n)(vector)
    assertEq(result, r0)
    const result2 = e.front(16n)(vector)
    assertEq(result2, r1)
}

/** @type {(e: BitOrder) => (r0: readonly [bigint, bigint]) => (r1: readonly [bigint, bigint]) => () => void} */
const popFront = e => ([r00, r01]) => ([r10, r11]) => () => {
    const vector = vec(8n)(0xF5n) // 0xF5n
    const [result, rest] = e.popFront(4n)(vector)
    assertEq(result, r00)
    assertEq(rest, unsafeVec(r01))
    const [result2, rest2] = e.popFront(16n)(vector)
    assertEq(result2, r10)
    assertEq(rest2, unsafeVec(r11))
}

/** @type {(e: BitOrder) => (r0: Vec) => (r1: Vec) => () => void} */
const removeFront = e => r0 => r1 => () => {
    const v = vec(16n)(0x3456n) // -0xB456n
    assertEq(v, unsafeVec(-0xB456n))
    const r = e.removeFront(4n)(v)
    assertEq(r, r0)
    const r2 = e.removeFront(24n)(v)
    assertEq(r2, r1)
}

/** @type {(e: BitOrder) => (r: Vec) => () => void} */
const concatVec = e => r => () => {
    const u8 = vec(8n)
    const a = u8(0x45n) // -0xC5n
    assertEq(a, unsafeVec(-0xC5n))
    const b = u8(0x89n) // 0x89n
    assertEq(b, unsafeVec(0x89n))
    const ab = e.concatVec(a)(b) // 0x8945n
    assertEq(ab, r)
}

export const proof = {
    representation: () => {
        const vector = vec(8n)(0x53n)
        assertEq(unpackedUint(unpack(vector)), 0x53n)
        assertEq(isVec(vector), true)
        assertEq(isVec(0x53), false)
    },
    fromSentinel: () => {
        // Two data bytes; the leading 0x1 nibble is the sentinel, stripped out.
        const v = fromSentinel(0x1_8950n)
        assertEq(length(v), 16n)
        assertEq(uint(v), 0x8950n)
        // Leading zero bytes survive because the sentinel pins the length.
        const z = fromSentinel(0x1_0005n)
        assertEq(length(z), 16n)
        assertEq(uint(z), 0x0005n)
        // A bare sentinel yields the empty vector.
        assertEq(fromSentinel(0x1n), empty)
    },
    examples: {
        vec: () => {
            const vec4 = vec(4n)
            const v0 = vec4(5n) // 0b0101 => -0b1101
            assertEq(v0, unsafeVec(-0xDn))
            const v1 = vec4(0x5FEn) // 0xEn
            assertEq(v1, unsafeVec(0xEn))
        },
        uint: () => {
            const vector = vec(8n)(0x5n) // -0x85n
            assertEq(vector, unsafeVec(-0x85n))
            const result = uint(vector) // result is 0x5n
            assertEq(result, 0x5n)
        },
        front: () => {
            const vector = vec(8n)(0xF5n) // 0xF5n

            assertEq(lsb.front(4n)(vector), 5n)
            assertEq(lsb.front(16n)(vector), 0xF5n)

            assertEq(msb.front(4n)(vector), 0xFn)
            assertEq(msb.front(16n)(vector), 0xF500n)
        },
        removeFront: () => {
            const v = vec(16n)(0x3456n) // -0xB456n

            assertEq(lsb.removeFront(4n)(v), asNominal(-0xB45n))
            assertEq(lsb.removeFront(24n)(v), empty)

            assertEq(msb.removeFront(4n)(v), asNominal(-0xC56n))
            assertEq(msb.removeFront(24n)(v), empty)
        },
        popFront: () => {
            const vector = vec(8n)(0xF5n) // 0xF5n

            assertEq2(lsb.popFront(4n)(vector), [5n, asNominal(0xFn)])
            assertEq2(lsb.popFront(16n)(vector), [0xF5n, empty])

            assertEq2(msb.popFront(4n)(vector), [0xFn, asNominal(-0xDn)])
            assertEq2(msb.popFront(16n)(vector), [0xF500n, empty])
        },
        concatVec: () => {
            const u8 = vec(8n)
            const a = u8(0x45n) // -0xC5n
            const b = u8(0x89n) // 0x89n

            assertEq(lsb.concatVec(a)(b), asNominal(0x8945n))
            assertEq(msb.concatVec(a)(b), asNominal(-0xC589n))
        }
    },
    front: {
        lsbf: frontTest(lsb)(5n)(0xF5n),
        msbf: frontTest(msb)(0xFn)(0xF500n),
    },
    popFront: {
        lsbm: popFront(lsb)([5n, 0xFn])([0xF5n, 0n]),
        msbm: popFront(msb)([0xFn, -0xDn])([0xF500n, 0n]),
    },
    removeFront: {
        lsbm: removeFront(lsb)(asNominal(-0xB45n))(empty),
        msbm: removeFront(msb)(asNominal(-0xC56n))(empty),
    },
    concatVec: {
        lsbm: concatVec(lsb)(asNominal(0x8945n)),
        msbm: concatVec(msb)(asNominal(-0xC589n)),
    },
    uintLsb: () => {
        /** @type {Vec} */
        const vector = asNominal(0b110101n)
        const extract3Bits = lsb.front(3n)
        const result = extract3Bits(vector) // result is 0b101n (5n)
        assertEq(result, 0b101n)
    },
    uintSmall: () => {
        /** @type {Vec} */
        const vector = asNominal(0b1n)
        const extract3Bits = lsb.front(3n)(vector)
        assertEq(extract3Bits, 0b1n)
    },
    vecExample: () => {
        const createVector = vec(4n)
        const vector = createVector(5n) // vector is -0b1101n
        assertEq(vector, unsafeVec(-0b1101n))
    },
    length: () => {
        const len = length(empty)
        assertEq(len, 0n)
    },
    bytes: {
        // Seven, eight and nine bits: short of a byte, exactly one, one past.
        bytesIn: () => {
            assertEq(bytesIn(7n), 0n)
            assertEq(bytesIn(8n), 1n)
            assertEq(bytesIn(9n), 1n)
        },
        bitsIn: () => {
            assertEq(bitsIn(0n), 0n)
            assertEq(bitsIn(3n), 24n)
            assertEq(bytesIn(bitsIn(3n)), 3n)
        },
        // Zero, seven, eight and nine bits: no bytes, one, one, two.
        wholeBytes: () => {
            assertEq(wholeBytes(0n)(0xFFn), empty)
            assertEq(wholeBytes(7n)(0x7Fn), vec8(0x7Fn))
            assertEq(wholeBytes(8n)(0xFFn), vec8(0xFFn))
            assertEq(wholeBytes(9n)(0x1FFn), vec(16n)(0x1FFn))
        },
        isWholeBytesIn: () => {
            assert(!isWholeBytesIn(7n))
            assert(isWholeBytesIn(8n))
            assert(!isWholeBytesIn(9n))
        },
        byteLength: () => {
            assertEq(byteLength(empty), 0n)
            assertEq(byteLength(vec(9n)(0n)), 1n)
            assertEq(byteLength(vec(16n)(0n)), 2n)
        },
        isWholeBytes: () => {
            assert(isWholeBytes(empty))
            assert(!isWholeBytes(vec(9n)(0n)))
            assert(isWholeBytes(vec(16n)(0n)))
        },
        // A negative count is refused, not answered: `-1n >> 3n` would be
        // `-1n`, and `-8n` would pass as whole bytes.
        negativeBytesIn: { throw: () => bytesIn(-1n) },
        negativeIsWholeBytesIn: { throw: () => isWholeBytesIn(-8n) },
        negativeBitsIn: { throw: () => bitsIn(-1n) },
        negativeWholeBytes: { throw: () => wholeBytes(-8n) },
        maxLengthBytes: () => {
            assertEq(maxLengthBytes, 131_072n)
            assert(isWholeBytesIn(maxLength))
        },
        maxVecBytes: () => {
            assertEq(maxVecBytes, 131_072)
        },
    },
    bitset: () => {
        const v = vec(8n)(0x5FEn)
        assertEq(v, unsafeVec(0xFEn))
        assertEq(length(v), 8n, 'len')
        const u = lsb.front(8n)(v)
        assertEq(u, 0xFEn, v)
    },
    appendBack: () => {
        const vec8 = vec(8n)
        const a = vec8(0x345n)
        const b = vec8(0x789n)
        const ab = lsb.concatVec(a)(b)
        assertEq(ab, unsafeVec(0x8945n))
        const s = length(ab)
        assertEq(s, 16n)
    },
    removeBack: () => {
        const v = vec(17n)(0x1_2345n)
        assertEq(v, unsafeVec(0x1_2345n), (asBase(v)).toString(16))
        const r = lsb.removeFront(9n)(v)
        assertEq(r, unsafeVec(0x91n), (asBase(r)).toString(16))
    },
    uint: [
        // 0
        () => {
            const x = uint(asNominal(0n))
            assertEq(x, 0n)
        },
        // 1
        () => {
            /** @type {Vec} */
            const v = asNominal(1n)
            const x = uint(v)
            assertEq(x, 1n)
            const len = length(v)
            assertEq(len, 1n)
        },
        // 2
        () => {
            /** @type {Vec} */
            const v = asNominal(0b10n)
            const x = uint(v)
            assertEq(x, 0b10n)
            const len = length(v)
            assertEq(len, 2n)
        },
        // 3
        () => {
            /** @type {Vec} */
            const v = asNominal(0b11n)
            const x = uint(v)
            assertEq(x, 0b11n)
            const len = length(v)
            assertEq(len, 2n)
        },
        // 4
        () => {
            /** @type {Vec} */
            const v = asNominal(-1n)
            const x = uint(v)
            assertEq(x, 0n)
            const len = length(v)
            assertEq(len, 1n)
        },
        () => {
            /** @type {Vec} */
            const v = asNominal(-0b10n)
            const x = uint(v)
            assertEq(x, 0n)
            const len = length(v)
            assertEq(len, 2n)
        },
        () => {
            /** @type {Vec} */
            const v = asNominal(-0b11n)
            const x = uint(v)
            assertEq(x, 1n)
            const len = length(v)
            assertEq(len, 2n)
        }
    ],
    vec: [
        // 0
        () => {
            const v = asBase(vec(0n)(0n))
            assertEq(v, 0n)
        },
        () => {
            const v = asBase(vec(0n)(1n))
            assertEq(v, 0n)
        },
        () => {
            const v = asBase(vec(0n)(-1n))
            assertEq(v, 0n)
        },
        // 1
        () => {
            const v = asBase(vec(1n)(0n))
            assertEq(v, -1n)
        },
        () => {
            const v = asBase(vec(1n)(1n))
            assertEq(v, 1n)
        },
        () => {
            const v = asBase(vec(1n)(-1n))
            assertEq(v, 1n)
        },
        () => {
            const v = asBase(vec(1n)(0b10n))
            assertEq(v, -1n)
        },
        () => {
            const v = asBase(vec(1n)(0b11n))
            assertEq(v, 1n)
        }
    ],
    both: () => {
        const c = (/** @type {bigint} */ len) => (/** @type {bigint} */ ui) => (/** @type {bigint} */ raw) => {
            const v = vec(len)(ui)
            const x = asBase(v)
            assertEq(x, raw)
            const len2 = length(v)
            assertEq(len2, len)
            const u = uint(v)
            const mui = mask(len) & ui
            assertEq(u, mui, [u, mui])
        }
        // 0n
        for (const i of [0n, 1n, -1n, 2n, -2n, 3n, -3n]) {
            c(0n)(i)(0n)
        }
        return [
            // 1n
            () => c(1n)(0n)(-1n),
            () => c(1n)(1n)(1n),
            () => c(1n)(-11n)(1n), //< overflow
            // 2n
            () => c(2n)(0n)(-0b10n),
            () => c(2n)(1n)(-0b11n),
            () => c(2n)(0b10n)(0b10n),
            () => c(2n)(0b11n)(0b11n),
            // -1 is 0b.....1
            // -2 is 0b....10
            // -3 is 0b...101
            // -4 is 0b...100
            // -5 is 0b..1011
            // -6 is 0b..1010
            // -7 is 0b..1011, cut 0b11, vec: -0b11
            // -8 is 0b..1100 = ~(8-1) = ~7
            () => c(2n)(-0b111n)(-0b11n), //< overflow.
        ]
    },
    concat2: () => {
        const c = (/** @type {Vec} */ a) => (/** @type {Vec} */ b) => (/** @type {Vec} */ abx) => {
            const ab = msb.concatVec(a)(b)
            const abLen = length(ab)
            const abxLen = length(abx)
            assertEq(abLen, abxLen)
            const abU = uint(ab)
            const abxU = uint(abx)
            assertEq(abU, abxU)
        }
        c(vec(4n)(0xFn))(vec(8n)(0xA7n))(vec(12n)(0xFA7n))
        c(vec(4n)(0xFn))(vec(8n)(0x57n))(vec(12n)(0xF57n))
        c(vec(4n)(0x5n))(vec(8n)(0xA7n))(vec(12n)(0x5A7n))
        c(vec(4n)(0x5n))(vec(8n)(0x79n))(vec(12n)(0x579n))
    },
    lsbXor: () => {
        const c = (/** @type {Vec} */ a) => (/** @type {Vec} */ b) => (/** @type {Vec} */ e) => {
            const r = lsb.xor(a)(b)
            assertEq(r, e)
        }
        c(vec(4n)(0x7n))(vec(8n)(0x12n))(vec(8n)(0x7n ^ 0x12n))
    },
    msbXor: () => {
        const c = (/** @type {Vec} */ a) => (/** @type {Vec} */ b) => (/** @type {Vec} */ e) => {
            const r = msb.xor(a)(b)
            assertEq(r, e)
        }
        c(vec(4n)(0x7n))(vec(8n)(0x12n))(vec(8n)(0x70n ^ 0x12n))
    },
    repeat: () => {
        assertEq(repeat(4n)(vec8(0xA5n)), vec(32n)(0xA5A5_A5A5n), 'repeat failed')
        assertEq(repeat(7n)(vec(5n)(0x13n)), vec(35n)(0b10011_10011_10011_10011_10011_10011_10011n), 'repeat failed')
    },
    lsbCmp: () => {
        const c = (/** @type {Vec} */ a) => (/** @type {Vec} */ b) => (/** @type {Sign} */ r) => {
            const result = lsb.cmp(a)(b)
            assertEq(result, r)
        }
        c(vec(4n)(0x5n))(vec(4n)(0x5n))(0)   // [1,0,1,0] == [1,0,1,0]
        c(vec(4n)(0x5n))(vec(4n)(0x6n))(1)   // bit0: 1 > 0
        c(vec(4n)(0x6n))(vec(4n)(0x5n))(-1)  // bit0: 0 < 1
        c(vec(4n)(0x5n))(vec(5n)(0x5n))(-1)  // equal prefix, shorter is less
        c(vec(5n)(0x5n))(vec(4n)(0x5n))(1)   // equal prefix, longer is greater
        c(vec(4n)(0x5n))(vec(5n)(0xAn))(1)   // bit0: 1 > 0
    },
    msbCmp: () => {
        const c = (/** @type {Vec} */ a) => (/** @type {Vec} */ b) => (/** @type {Sign} */ r) => {
            const result = msb.cmp(a)(b)
            assertEq(result, r)
        }
        c(vec(4n)(0x5n))(vec(4n)(0x5n))(0)  // 0b0101 == 0b0101
        c(vec(4n)(0x5n))(vec(4n)(0x6n))(-1) // 0b0101 < 0b0110
        c(vec(4n)(0x6n))(vec(4n)(0x5n))(1)  // 0b0110 > 0b0101
        c(vec(4n)(0x5n))(vec(5n)(0x5n))(1)  // 0b0101_ < 0b00101
        c(vec(5n)(0x5n))(vec(4n)(0x5n))(-1) // 0b00101 < 0b0101_
        c(vec(4n)(0x5n))(vec(5n)(0xAn))(-1) // 0b0101_ < 0b01010
    },
    startsWith: {
        // vector 0xF5 = 0b1111_0101 (8 bits)
        // LSB reads from the low end: bits 0-3 = 0101 = 0x5, bits 4-7 = 1111 = 0xF
        lsb: () => {
            const v = vec(8n)(0xF5n)
            assertEq(lsb.startsWith(vec(4n)(0x5n))(v), true)   // low nibble matches
            assertEq(lsb.startsWith(vec(4n)(0xFn))(v), false)  // low nibble doesn't match
            assertEq(lsb.startsWith(v)(vec(4n)(0x5n)), false)  // prefix longer than vector
            assertEq(lsb.startsWith(empty)(v), true)            // empty prefix always matches
        },
        // MSB reads from the high end: bits 0-3 = 1111 = 0xF, bits 4-7 = 0101 = 0x5
        msb: () => {
            const v = vec(8n)(0xF5n)
            assertEq(msb.startsWith(vec(4n)(0xFn))(v), true)   // high nibble matches
            assertEq(msb.startsWith(vec(4n)(0x5n))(v), false)  // high nibble doesn't match
            assertEq(msb.startsWith(v)(vec(4n)(0xFn)), false)  // prefix longer than vector
            assertEq(msb.startsWith(empty)(v), true)            // empty prefix always matches
        },
        emptyVec: () => {
            assertEq(lsb.startsWith(empty)(empty), true)
            assertEq(msb.startsWith(empty)(empty), true)
        },
    },
    u8ListToVec: () => {
        // 131_072 is too much for Bun
        const x = u8ListToVec(msb)(listRepeat(0x12)(131_071))
        return () => {
            const m = u8List(msb)(x)
            const y = toArray(m)
            if (y.length !== 131_071) {
                throw `y.lenght: ${y.length}`
            }
        }
    },
    msbBytes: () => {
        const bytes = [0x12, 0x34, 0x56]
        const v = u8ListToVecMsb(bytes)
        assertEq(v, u8ListToVec(msb)(bytes))
        assertEq(v, vec(24n)(0x12_3456n))
        assertStructurallySame(u8ArrayMsb(v), bytes)
        // not an inverse off whole bytes: the partial byte is zero-padded
        const ragged = u8ArrayMsb(vec(9n)(0x83n))
        assertStructurallySame(ragged, [0x41, 0x80])
        assertEq(u8ListToVecMsb(ragged), vec(16n)(0x4180n))
        // every place where a word or a block of the reading ends, whole bytes or not, as the byte-wide chunks have it
        for (const words of [0n, 1n, 2n, 15n, 16n, 17n, 32n]) {
            for (const more of [0n, 1n, 7n, 8n, 9n, 24n, 25n, 40n, 47n]) {
                const size = words * 48n + more
                const v = vec(size)(0x9E37_79B9_7F4A_7C15n ** 27n)
                assertStructurallySame(u8ArrayMsb(v), toArray(u8List(msb)(v)))
            }
        }
    },
    tryConcat: () => {
        const a = vec(8n)(0x45n)
        const b = vec(8n)(0x89n)
        // Within the cap it is `concatVec`.
        assertEq(lsb.tryConcat(a)(b), lsb.concatVec(a)(b))
        assertEq(msb.tryConcat(a)(b), msb.concatVec(a)(b))
        // Exactly `maxLength` is allowed; one bit past it is refused.
        const one = vec(1n)(1n)
        const full = vec(maxLength - 1n)(1n)
        assertEq(lsb.tryConcat(full)(one), lsb.concatVec(full)(one))
        assertEq(msb.tryConcat(full)(one), msb.concatVec(full)(one))
        assertEq(lsb.tryConcat(vec(maxLength)(1n))(one), null)
        assertEq(msb.tryConcat(one)(vec(maxLength)(1n)), null)
    },
    tryListToVecOverflow: () => {
        /** @type {List<Vec>} */
        const list = [vec(maxLength)(1n), vec(1n)(1n)]
        assertEq(lsb.tryListToVec(list), null)
        assertEq(msb.tryListToVec(list), null)
        // The cap is on the total, so where the long vector stands among the
        // short ones does not matter.
        /** @type {List<Vec>} */
        const longer = [vec(1n)(1n), vec(maxLength)(1n), vec(1n)(1n)]
        assertEq(lsb.tryListToVec(longer), null)
        assertEq(msb.tryListToVec(longer), null)
    },
    tryListToVecUnbounded: () => {
        // `List` includes `Thunk`, so an unbounded lazy list is a legal input —
        // and at 128 KiB, `maxLength` is an ordinary amount for a stream to
        // exceed. The cap is checked on the total as each vector arrives, so
        // the walk stops at the vector that crosses it: each element here is
        // half of `maxLength`, the third crosses, and the rest of the list
        // asserts it is never read.
        const half = vec(maxLength / 2n)(1n)
        /** @type {(n: number) => List<Vec>} */
        const from = n => () => {
            assert(n <= 3)
            return { first: half, tail: from(n + 1) }
        }
        assertEq(lsb.tryListToVec(from(1)), null)
        assertEq(msb.tryListToVec(from(1)), null)
    },
    // Empty vectors weigh nothing, so they never make the fold merge the runs
    // beneath them; the cap does not wait for a merge. Two full vectors and
    // then empties without end: the second full vector crosses the cap and
    // the walk stops there, never reading an empty one. Within the cap, the
    // empties concatenate to nothing, before, between and after.
    tryListToVecEmptyTail: () => {
        const full = vec(maxLength)(1n)
        /** @type {List<Vec>} */
        const empties = () => {
            assert(false)
            return { first: empty, tail: empties }
        }
        /** @type {List<Vec>} */
        const list = { first: full, tail: { first: full, tail: empties } }
        assertEq(lsb.tryListToVec(list), null)
        assertEq(msb.tryListToVec(list), null)
        const half = vec(maxLength / 2n)(1n)
        assertEq(lsb.tryListToVec([empty, half, empty, half, empty]), lsb.concatVec(half)(half))
        assertEq(msb.tryListToVec([empty, half, empty, half, empty]), msb.concatVec(half)(half))
        assertEq(lsb.tryListToVec([half, empty, empty, half, vec(1n)(1n)]), null)
    },
    listToVecOverflow: {
        // Same oversized input, but through the throwing `listToVec` wrapper.
        throw: () => {
            /** @type {List<Vec>} */
            const list = { first: vec(maxLength + 1n)(1n), tail: null }
            lsb.listToVec(list)
        },
    },
    // An item that is no byte is refused where it becomes an 8-bit piece:
    // above the range, below it, and a wide item beside a correct one, whose
    // extra bit would otherwise land in its neighbour (`[64, 256]` read as
    // `[65, 0]`). The `try` form refuses too — its `null` is only overflow.
    u8ListNotAByte: {
        throw: {
            above: () => u8ListToVecMsb([256]),
            below: () => u8ListToVec(lsb)([-1]),
            middle: () => u8ListToVecMsb([65, 300, 66]),
            neighbour: () => u8ListToVecMsb([64, 256]),
            try: () => tryU8ListToVec(msb)([256]),
            // the byte that overflows is read, and refused as itself first
            past: () => tryU8ListToVecMsb({ head: listRepeat(0x12)(maxVecBytes), tail: [256] }),
        },
    },
    u8ListToVecOverflow: {
        // 131_073 bytes is 8 bits past `maxLength`; same null/throw split as
        // `tryListToVec`/`listToVec` above, exercised through the byte-list API.
        try: () => {
            assertEq(tryU8ListToVec(msb)(listRepeat(0x12)(131_073)), null)
            assertEq(tryU8ListToVecMsb(listRepeat(0x12)(131_073)), null)
        },
        throw: {
            u8ListToVec: () => {
                u8ListToVec(msb)(listRepeat(0x12)(131_073))
            },
            u8ListToVecMsb: () => {
                u8ListToVecMsb(listRepeat(0x12)(131_073))
            },
        },
    },
    // Every length around a word of six bytes and around a block of 768, from
    // bytes and back, against the conversions that take either bit order.
    msbLengths: () => {
        const bytes = generate(1700, i => i * 37 + (i >> 5) & 0xFF)
        for (const n of [...generate(30, i => i), 95, 96, 97, 191, 193, 383, 385, 767, 768, 769, 773, 774, 1535, 1536, 1537, 1700]) {
            const part = bytes.slice(0, n)
            const v = u8ListToVec(msb)(part)
            assertEq(u8ListToVecMsb(part), v, n)
            assertStructurallySame(u8ArrayMsb(v), part, n)
        }
    },
    // A partial last byte is padded wherever it falls in a word or a block.
    msbPartial: () => {
        for (const n of [1n, 7n, 9n, 47n, 49n, 95n, 97n, 763n, 769n, 6143n, 6145n, 6200n]) {
            const v = vec(n)((1n << n) / 7n)
            assertStructurallySame(u8ArrayMsb(v), toArray(u8List(msb)(v)), n)
        }
    },
    vecChunksMsb: {
        // The chunks are the ones the same bytes are cut into, whatever `Vec`s
        // hold them: shorter than a chunk, longer than a few, or empty.
        cuts: () => {
            const bytes = generate(100, i => i * 11 & 0xFF)
            const all = /** @type {const} */ ([1, 3, 7, 50, 99, 100, 101])
            for (const from of all) {
                const pieces = toArray(u8ListToVecChunksMsb(from)(bytes))
                for (const to of all) {
                    const expected = toArray(u8ListToVecChunksMsb(to)(bytes))
                    assertStructurallySame(toArray(vecChunksMsb(to)(pieces)), expected, [from, to])
                    assertStructurallySame(toArray(vecChunksMsb(to)(pieces.flatMap(p => [empty, p, empty]))), expected, [from, to])
                }
            }
        },
        empty: () => {
            assertEq(toArray(vecChunksMsb(3)([])).length, 0)
            assertEq(toArray(vecChunksMsb(3)([empty, empty])).length, 0)
        },
        // Bits that are no whole bytes are cut where they fall.
        bits: () => {
            assertStructurallySame(toArray(vecChunksMsb(1)([vec(4n)(0xAn), vec(5n)(0x16n)])), [vec(8n)(0xABn), vec(1n)(0n)])
        },
        max: () => {
            const chunks = toArray(maxVecChunksMsb([vec8(1n), repeat(maxLengthBytes)(vec8(2n))]))
            assertStructurallySame(chunks.map(byteLength), [maxLengthBytes, 1n])
        },
        // One chunk is read at a time.
        lazy: () => {
            const list = vecChunksMsb(1)({ first: vec8(5n), tail: () => { throw 'read' } })
            assert(typeof list === 'function')
            const node = list()
            assert(node !== null && 'first' in node && node.first === vec8(5n))
        },
        throw: {
            zero: () => { vecChunksMsb(0) },
            overMax: () => { vecChunksMsb(maxVecBytes + 1) },
        },
    },
    u8ListToVecChunksMsb: {
        cut: () => {
            const chunks = toArray(u8ListToVecChunksMsb(3)([1, 2, 3, 4, 5, 6, 7]))
            assertEq(chunks.length, 3)
            assertEq(chunks[0], vec(24n)(0x01_0203n))
            assertEq(chunks[1], vec(24n)(0x04_0506n))
            assertEq(chunks[2], vec8(0x07n))
        },
        whole: () => {
            const chunks = toArray(u8ListToVecChunksMsb(2)(listRepeat(0xab)(4)))
            assertEq(chunks.length, 2)
            assertEq(chunks[0], vec(16n)(0xababn))
            assertEq(chunks[1], vec(16n)(0xababn))
        },
        // every length around a word of six bytes, over a list of parts that
        // end inside a word and inside a chunk
        parts: () => {
            for (let size = 0; size < 40; size += 1) {
                const bytes = generate(size, i => i * 37 & 0xFF)
                /** @type {List<number>} */
                const list = flat([bytes.slice(0, 5), [], bytes.slice(5, 6), () => bytes.slice(6, 19), bytes.slice(19)])
                const want = u8ListToVec(msb)(bytes)
                assertEq(u8ListToVecMsb(list), want)
                const chunks = toArray(u8ListToVecChunksMsb(7)(list))
                assertEq(chunks.length, Math.ceil(size / 7))
                assertEq(msb.listToVec(chunks), want)
            }
        },
        // one long array in many short chunks: each takes its own bytes only,
        // so this is linear and not a copy of the rest per chunk
        long: () => {
            const bytes = generate(20_000, i => i * 37 & 0xFF)
            const chunks = toArray(u8ListToVecChunksMsb(1)(bytes))
            assertEq(chunks.length, bytes.length)
            assert(chunks.every((c, i) => c === vec8(BigInt(bytes[Number(i)]))))
        },
        empty: () => {
            assertEq(toArray(u8ListToVecChunksMsb(3)([])).length, 0)
        },
        max: () => {
            const chunks = toArray(u8ListToMaxVecChunksMsb(listRepeat(0x12)(131_073)))
            assertEq(chunks.length, 2)
            assertEq(length(chunks[0]), maxLength)
            assertEq(chunks[1], vec8(0x12n))
        },
        throw: {
            zero: () => { u8ListToVecChunksMsb(0) },
            fraction: () => { u8ListToVecChunksMsb(1.5) },
            overMax: () => { u8ListToVecChunksMsb(maxVecBytes + 1) },
            notByte: () => { toArray(u8ListToVecChunksMsb(2)([1, 256])) },
        },
    },
    u8ListUnaligned: () => {
        const x = vec(9n)(0x83n)
        const a = toArray(u8List(msb)(x))
        if (a.length !== 2) {
            throw `a.lenght: ${a.length}`
        }
        const [a0, a1] = a
        if (a0 !== 0x41) {
            throw `a0: ${a0.toString(16)}`
        }
        if (a1 !== 0x80) {
            throw `a1: ${a1.toString(16)}`
        }
    },
    chunkList: {
        empty: () => {
            const chunks = toArray(chunkList(lsb)(4n)(empty))
            assertEq(chunks.length, 0)
        },
        // 8-bit vector 0xF5 = 0b1111_0101, aligned to 4-bit chunks
        lsbAligned: () => {
            const chunks = toArray(chunkList(lsb)(4n)(vec(8n)(0xF5n)))
            // LSB: low nibble first — bits 0-3 = 0101 = 5, bits 4-7 = 1111 = 15
            assertEq(chunks.length, 2)
            assert(!(length(chunks[0]) !== 4n || uint(chunks[0]) !== 5n), chunks[0])
            assert(!(length(chunks[1]) !== 4n || uint(chunks[1]) !== 0xFn), chunks[1])
        },
        msbAligned: () => {
            const chunks = toArray(chunkList(msb)(4n)(vec(8n)(0xF5n)))
            // MSB: high nibble first — bits 0-3 = 1111 = 15, bits 4-7 = 0101 = 5
            assertEq(chunks.length, 2)
            assert(!(length(chunks[0]) !== 4n || uint(chunks[0]) !== 0xFn), chunks[0])
            assert(!(length(chunks[1]) !== 4n || uint(chunks[1]) !== 5n), chunks[1])
        },
        // 10-bit vector 0x1B5 = 0b01_1011_0101, unaligned to 4-bit chunks (last chunk is 2 bits)
        lsbUnaligned: () => {
            const chunks = toArray(chunkList(lsb)(4n)(vec(10n)(0x1B5n)))
            // LSB: bits 0-3 = 0101 = 5, bits 4-7 = 1011 = 11, bits 8-9 = 01 = 1
            assertEq(chunks.length, 3)
            assert(!(length(chunks[0]) !== 4n || uint(chunks[0]) !== 5n), chunks[0])
            assert(!(length(chunks[1]) !== 4n || uint(chunks[1]) !== 0xBn), chunks[1])
            assert(!(length(chunks[2]) !== 2n || uint(chunks[2]) !== 1n), chunks[2])
        },
        msbUnaligned: () => {
            const chunks = toArray(chunkList(msb)(4n)(vec(10n)(0x1B5n)))
            // MSB: bits 0-3 = 0110 = 6, bits 4-7 = 1101 = 13, bits 8-9 = 01 = 1
            assertEq(chunks.length, 3)
            assert(!(length(chunks[0]) !== 4n || uint(chunks[0]) !== 6n), chunks[0])
            assert(!(length(chunks[1]) !== 4n || uint(chunks[1]) !== 0xDn), chunks[1])
            assert(!(length(chunks[2]) !== 2n || uint(chunks[2]) !== 1n), chunks[2])
        },
    },
    /**
     * **The terminator is a `1` then zeros, completing the last block**, and
     * `unpadMsb` strips it again. The padded vector itself is never built.
     */
    padLastBlockMsb: {
        examples: () => {
            const pad5 = padLastBlockMsb(5n)
            assertEq2(pad5(vec(7n)(0x5An)), [vec(5n)(0x16n), vec(5n)(0x14n)])
            assertEq2(pad5(vec(4n)(0n)), [empty, vec(5n)(1n)])
            assertEq2(pad5(vec(12n)(0xFFFn)), [vec(10n)(0x3FFn), vec(5n)(0x1Cn)])
        },
        // An aligned `v` gets a whole block of terminator, never none.
        aligned: () => {
            assertEq2(padLastBlockMsb(5n)(empty), [empty, vec(5n)(0x10n)])
            assertEq2(padLastBlockMsb(5n)(vec(10n)(0x3FFn)), [vec(10n)(0x3FFn), vec(5n)(0x10n)])
            assertEq2(padLastBlockMsb(1n)(vec(3n)(5n)), [vec(3n)(5n), vec(1n)(1n)])
        },
        // `maxLength` is not a multiple of five, so its last block is one
        // data bit and the terminator, and nothing longer than `v` is built.
        maxLength: () => {
            const [whole, last] = padLastBlockMsb(5n)(vec(maxLength)(0n))
            assertEq(whole, vec(maxLength - 1n)(0n))
            assertEq(last, vec(5n)(0b01000n))
        },
        roundtrip: () => {
            for (const len of [0n, 1n, 4n, 5n, 6n, 9n, 10n, 64n]) {
                const v = vec(len)(0x5A5A_5A5A_5A5A_5A5An)
                const [whole, last] = padLastBlockMsb(8n)(v)
                assertEq(length(whole) % 8n, 0n)
                assertEq(length(last), 8n)
                const tail = unpadMsb(last)
                assert(tail !== null, 'the last block keeps its terminator')
                assertEq(msb.concatVec(whole)(tail), v)
            }
        },
        throw: {
            zero: () => padLastBlockMsb(0n),
            negative: () => padLastBlockMsb(-5n),
        },
    },
    unpadMsb: {
        examples: () => {
            assertEq(unpadMsb(vec(5n)(0x14n)), vec(2n)(2n))
            assertEq(unpadMsb(vec(5n)(0x10n)), empty)
            assertEq(unpadMsb(vec(5n)(1n)), vec(4n)(0n))
            assertEq(unpadMsb(vec(1n)(1n)), empty)
        },
        // No `1` is no terminator.
        null: () => {
            assertEq(unpadMsb(empty), null)
            assertEq(unpadMsb(vec(5n)(0n)), null)
        },
    },
    // 10-bit vector 0x1B5 = 0b01_1011_0101 in 4-bit chunks: the 2-bit trailing
    // chunk is zero-extended at the tail of the bit order.
    tailPaddedUintChunkList: {
        empty: () => {
            assertEq(toArray(tailPaddedUintChunkList(msb)(4n)(empty)).length, 0)
        },
        // LSB: the trailing chunk `01` keeps its value; zeros fill the high bits.
        lsb: () => {
            const [a, b, c, ...rest] = toArray(tailPaddedUintChunkList(lsb)(4n)(vec(10n)(0x1B5n)))
            assertEq(rest.length, 0)
            assertEq(a, 5n)
            assertEq(b, 0xBn)
            assertEq(c, 1n)
        },
        // MSB: the trailing chunk `01` is shifted left to `0100`; zeros fill the low bits.
        msb: () => {
            const [a, b, c, ...rest] = toArray(tailPaddedUintChunkList(msb)(4n)(vec(10n)(0x1B5n)))
            assertEq(rest.length, 0)
            assertEq(a, 6n)
            assertEq(b, 0xDn)
            assertEq(c, 4n)
        },
    },
}
