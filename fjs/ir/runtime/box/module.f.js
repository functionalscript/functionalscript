/**
 * The NaN box's constants, as
 * [Sergey's README](../../../../doc/sergey-shandar/nanvm/README.md) and
 * [nan-box-patterns.md](../../../../doc/sasha-gil/ir/nan-box-patterns.md)
 * lay it out: one JavaScript copy for Any's and String's IR modules, the
 * short-string helpers and the counting host. Each pattern comes as a
 * `bigint` test for hosts and as an IR term for modules. NaNVM's Rust side
 * (`abi.rs`, `abi/short.rs`) keeps its own copy. Proofs spell the values
 * out, so that they check these rather than repeat them.
 *
 * @module
 *
 * @import { Term } from '../../types.ts'
 */

import { and, eq, if_, n, true_ } from '../../module.f.js'

/** The exponent's bits: a float whose exponent is not all ones is finite. */
export const EXP = 0x7FF0_0000_0000_0000n

/** The bits that tell a non-finite number from the other scalars. */
export const TAG8 = 0x7FF0_0000_0000_00FFn

/** The low two tag bits with the exponent: non-finite scalars against references. */
export const TAG2 = 0x7FF0_0000_0000_0003n

/** The scalar family under {@link TAG2}: the exponent all ones, the low two bits clear. */
export const SCALAR = 0x7FF0_0000_0000_0000n

/** The mask and pattern of a dynamic reference. */
export const REF_TAG = 0xFFF0_0000_0000_0003n
export const DYN_REF = 0x7FF0_0000_0000_0002n

/** The kind nibble of a reference, `tttt`, in bits 48 to 51. */
export const KIND = 0x000F_0000_0000_0000n

/**
 * The box of a long string in the IR heap whose block is at address 0: a
 * reference whose kind nibble is 9, so that the string at `p` is
 * `IR_STRING | p`
 * ([long-strings.md, choice 3](../../../../doc/sasha-gil/ir/long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)).
 */
export const IR_STRING = 0x7FF9_0000_0000_0002n

/** An immortal string in module data, with the sign bit set. */
export const STATIC_STRING = 0xFFF9_0000_0000_0002n

/** @type {(b: Term) => Term} */
export const isStaticStringTerm = b => eq(and(b, n(0xFFFF_FFFF_0000_0007n)), n(STATIC_STRING))

/** The address of a reference into the IR heap: bits 3 to 31, since a block is 8-aligned. */
export const BLOCK = 0xFFFF_FFF8n

/** The one NaN that a number is boxed as. */
export const NAN = 0x7FF8_0000_0000_0000n

/** The NaN box of `false`. */
export const FALSE = 0x7FF0_0000_0000_0010n

/** The NaN box of `true`. */
export const TRUE = 0xFFF0_0000_0000_0010n

/** The NaN box of `undefined`. */
export const UNDEFINED = 0x7FF0_0000_0000_0020n

/** The NaN box of `null`. */
export const NULL = 0x7FF0_0000_0000_0030n

/** The NaN box of the empty string. */
export const EMPTY = 0x7FF0_0000_0000_0008n

/** All 64 bits: `b & U64` reads an `i64` as unsigned. */
const U64 = 0xFFFF_FFFF_FFFF_FFFFn

/** Whether bits, as an `i64` or as unsigned, are a number: finite, or non-finite with the number's tag. @type {(b: bigint) => boolean} */
export const isNumberBits = b => {
    const x = b & U64
    return (x & EXP) !== EXP || (x & TAG8) === EXP
}

/** Whether bits, as an `i64` or as unsigned, are a dynamic reference. @type {(b: bigint) => boolean} */
export const isRefBits = b => (b & U64 & REF_TAG) === DYN_REF

/** Whether bits, as an `i64` or as unsigned, are a long string in the IR heap: a reference whose kind nibble is 9. @type {(b: bigint) => boolean} */
export const isIrStringBits = b => isRefBits(b) && (b & U64 & KIND) === (IR_STRING & KIND)

/**
 * The pattern of a short bigint, `s111_1111_1111_…_vvv1`
 * ([bigint.md, choice 1](../../../../doc/sasha-gil/ir/bigint.md#1-a-short-bigints-box)):
 * the exponent all ones and bit 0 set; bit 63 is the sign and bits 1 to 51
 * the magnitude.
 *
 * @type {bigint}
 */
export const SHORT_BIGINT = 0x7FF0_0000_0000_0001n

/** The largest magnitude of a short bigint, `2^51 - 1`. @type {bigint} */
export const SHORT_MOST = 0x7_FFFF_FFFF_FFFFn

/** Whether bits, as an `i64` or as unsigned, are a short bigint. @type {(b: bigint) => boolean} */
export const isShortBigintBits = b => (b & U64 & SHORT_BIGINT) === SHORT_BIGINT

/** The bigint of the bits of a short bigint. @type {(b: bigint) => bigint} */
export const shortBigintOf = b => {
    const m = (b & U64) >> 1n & SHORT_MOST
    return (b & U64) >> 63n === 1n ? -m : m
}

/** The unsigned bits of the short bigint of `v`, or `null` where its magnitude is past {@link SHORT_MOST}. Zero is positive. @type {(v: bigint) => bigint | null} */
export const shortBigintBits = v => {
    const m = v < 0n ? -v : v
    return m > SHORT_MOST ? null : (v < 0n ? 1n << 63n : 0n) | SHORT_BIGINT | m << 1n
}

/** {@link isShortBigintBits} as an IR term over `u64` bits. @type {(b: Term) => Term} */
export const isShortBigintTerm = b => eq(and(b, n(SHORT_BIGINT)), n(SHORT_BIGINT))

/** {@link isNumberBits} as an IR term over `u64` bits. @type {(b: Term) => Term} */
export const isNumberTerm = b => if_(eq(and(b, n(EXP)), n(EXP)), eq(and(b, n(TAG8)), n(EXP)), true_)

/** {@link isRefBits} as an IR term over `u64` bits. @type {(b: Term) => Term} */
export const isRefTerm = b => eq(and(b, n(REF_TAG)), n(DYN_REF))

/**
 * {@link isIrStringBits} as an IR term over the `u64` bits of a reference:
 * whether its kind nibble is 9. It tells nothing of bits that
 * {@link isRefTerm} does not hold of.
 *
 * @type {(b: Term) => Term}
 */
export const isIrStringTerm = b => eq(and(b, n(KIND)), n(IR_STRING & KIND))

/** The block that the bits of a reference into the IR heap name, a `u(32)`, as an IR term over `u64` bits. @type {(b: Term) => Term} */
export const blockTerm = b => and(b, n(BLOCK))
