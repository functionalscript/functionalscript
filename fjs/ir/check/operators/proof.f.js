/**
 * Proofs of [the operators' types](./module.f.js): each operator of two
 * integers, of floats and of one operand, as a type or as its refusal.
 */

import { assertEq } from '../../../asserts/module.f.js'
import { codeUnit, f64, f64c, int, u } from '../../module.f.js'
import { show } from '../../print/module.f.js'
import { count, isFloat, opType } from './module.f.js'

/** @typedef {import('../../types.ts').OpName} OpName */
/** @typedef {import('../../types.ts').Type} Type */

/** A type's text, or the refusal's. @type {(name: OpName, args: readonly Type[]) => string} */
const typeOf = (name, args) => {
    const r = opType(name, args)
    return r[0] === 'ok' ? show(r[1]) : `error: ${r[1]}`
}

/** A signed range of one byte. */
const s8 = int(-128n, 127n)

/** Every operand range below 2^64. */
const u64 = u(64)

/** Each operator on its operands, and what it answers. @type {readonly (readonly [OpName, readonly Type[], string])[]} */
const cases = [
    // integers
    ['add', [u(8), u(8)], show(int(0n, 510n))],
    ['sub', [u(8), u(8)], show(int(-255n, 255n))],
    ['mul', [s8, u(8)], show(int(-32_640n, 32_385n))],
    ['add', [u64, u64], `error: add of ${show(u64)} and ${show(u64)} is ${show(int(0n, 0x1_FFFF_FFFF_FFFF_FFFEn))}, which needs more than one word`],
    ['lt', [u(8), s8], 'bool'],
    ['eq', [int(-1n, 0n), u64], `error: eq of ${show(int(-1n, 0n))} and ${show(u64)} needs more than one word`],
    ['div', [u(8), int(1n, 4n)], show(int(0n, 255n))],
    ['rem', [u(8), int(1n, 4n)], show(int(0n, 3n))],
    ['rem', [u(2), int(1n, 9n)], show(int(0n, 3n))],
    ['div', [u(8), u(8)], `error: div of ${show(u(8))} and ${show(u(8))}: an integer div takes an unsigned integer and a divisor that is never 0`],
    // bits
    ['and', [u(8), u(4)], show(u(4))],
    ['and', [u(4), u(8)], show(u(4))],
    ['or', [u(9), u(8)], show(u(9))],
    ['or', [u(8), int(0n, 300n)], show(u(9))],
    ['xor', [int(0n, 0n), int(0n, 0n)], show(int(0n, 0n))],
    ['shl', [u(8), int(0n, 3n)], show(int(0n, 2_040n))],
    ['shr', [u(8), int(1n, 3n)], show(int(0n, 127n))],
    ['shl', [u(8), int(0n, 64n)], `error: shl of ${show(u(8))} by ${show(int(0n, 64n))}: a shift count is below 64`],
    ['shl', [u64, int(0n, 1n)], `error: shl of ${show(u64)} and ${show(int(0n, 1n))} is ${show(int(0n, 0x1_FFFF_FFFF_FFFF_FFFEn))}, which needs more than one word`],
    ['and', [s8, u(8)], `error: and of ${show(s8)} and ${show(u(8))}: a bit operator takes unsigned integers`],
    // a brand opens to its width
    ['add', [codeUnit, u(1)], show(int(0n, 0x1_0000n))],
    // one operand of an integer
    ['float', [int(-3n, 3n)], 'f64c'],
    ['float', [u64], `error: float of ${show(u64)}: a float holds the integers within ±2^53 only`],
    ['from_bits', [u64], 'f64'],
    ['from_bits', [s8], `error: from_bits of ${show(s8)}: from_bits takes an unsigned integer`],
    ['to_bits', [u64], `error: to_bits of ${show(u64)}: to_bits takes a float`],
    ['neg', [u(8)], 'error: neg of an integer is not in this slice'],
    // floats
    ['add', [f64, f64c], 'f64'],
    ['abs', [f64c], 'f64c'],
    ['le', [f64, f64], 'bool'],
    ['eq', [f64, f64], 'bool'],
    ['lt', [f64, f64], 'bool'],
    ['canon', [f64], 'f64c'],
    ['to_bits', [f64c], show(u64)],
    ['to_bits', [f64], 'error: to_bits of f64: to_bits takes an f64c, whose one NaN has one bit pattern'],
    ['from_bits', [f64], 'error: from_bits of f64: from_bits takes an unsigned integer'],
    ['float', [f64], 'error: float of f64: float takes an integer'],
    ...(/** @type {const} */ (['and', 'or', 'xor', 'shl', 'shr'])).map(name => /** @type {const} */ ([name, [f64, f64], `error: ${name} of f64: a bit operator takes unsigned integers`])),
    ['rem', [f64, f64], 'error: rem of f64: rem takes integers'],
    // the operands
    ['add', [u(8)], 'error: add takes 2 operands, not 1'],
    ['sqrt', [f64, f64], 'error: sqrt takes one operand, not 2'],
    ['add', [u(8), f64], `error: add of ${show(u(8))} and f64: the operands are integers or floats, not both`],
    ['add', [u(8), ['product', []]], `error: add of ${show(u(8))} and ${show(['product', []])}: an operator takes integers or floats`],
]

export const proof = {
    operators: () => {
        for (const [name, args, expected] of cases) { assertEq(typeOf(name, args), expected) }
    },
    count: () => {
        assertEq(count(1, 'operand'), 'one operand')
        assertEq(count(3, 'argument'), '3 arguments')
    },
    isFloat: () => {
        assertEq([f64, f64c, u(8)].map(isFloat).join(), 'true,true,false')
    },
}
