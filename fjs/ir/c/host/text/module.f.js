/**
 * Values of JavaScript as the [C host](../host.c) handles them: `admitted`,
 * the C that admits one, and `written`, the text that the host's
 * `fjs_write` writes of the value that the program answers, so that a proof
 * compares a C program's answers with JavaScript's.
 *
 * @module
 */

import { stringLiteral } from '../../../../js/string_escape/module.f.js'
import { isArray, generate } from '../../../../types/array/module.f.js'
import { bitsOf } from '../../../../types/number/module.f.js'
import { SHORT_BIGINT, SHORT_MOST } from '../../../runtime/box/module.f.js'

/** The bit of a sign in a NaN box. */
const SIGN = 1n << 63n

/** The least integer of 64 bits, which C has no literal of. */
const I64_LEAST = -(1n << 63n)

/** A number in hexadecimal, of at least `n` digits. @type {(n: number) => (v: number | bigint) => string} */
const hex = n => v => v.toString(16).padStart(n, '0')

const hex4 = hex(4)
const hex16 = hex(16)

/** Bits as `fjs_write` writes them. @type {(b: bigint) => string} */
const bits = b => `bits ${hex16(b)}`

/**
 * What `fjs_write` writes of the value that a program answers as `v` does
 * in JavaScript: a number's bits, a string's units, a short bigint's bits,
 * and a longer bigint's sign and 32-bit limbs, high first.
 *
 * @type {(v: unknown) => string}
 */
export const written = v => {
    if (typeof v === 'number') { return bits(bitsOf(v)) }
    if (typeof v === 'string') { return ['string', ...generate(v.length, k => hex4(v.charCodeAt(k)))].join(' ') }
    if (typeof v === 'bigint') {
        const m = v < 0n ? -v : v
        if (m <= SHORT_MOST) { return bits((v < 0n ? SIGN : 0n) | SHORT_BIGINT | m << 1n) }
        const digits = m.toString(16)
        const limbs = Math.ceil(digits.length / 8)
        const padded = digits.padStart(8 * limbs, '0')
        return [`bigint ${v < 0n ? '-' : '+'}`, ...generate(limbs, k => padded.slice(8 * k, 8 * k + 8))].join(' ')
    }
    throw ['fjs/ir/c/host: no text of a', typeof v]
}

/** The C expression of a number. @type {(v: number) => string} */
const numberText = v =>
    Number.isNaN(v) ? '0.0 / 0.0'
    : v === Infinity ? '1.0 / 0.0'
    : v === -Infinity ? '-1.0 / 0.0'
    : Object.is(v, -0) ? '-0.0'
    : `${v}`

/**
 * The C expression that admits `v` by the host: a number, an ASCII
 * string, a bigint that 64 bits hold, an array of such, or an object of
 * such, its keys ASCII.
 *
 * @type {(v: unknown) => string}
 */
export const admitted = v => {
    if (typeof v === 'number') { return `fjs_number(${numberText(v)})` }
    if (typeof v === 'string') { return `fjs_string_ascii(${stringLiteral(v)})` }
    if (typeof v === 'bigint') { return v === I64_LEAST ? 'fjs_bigint_i64(INT64_MIN)' : `fjs_bigint_i64(INT64_C(${v}))` }
    if (isArray(v)) { return `fjs_array(${v.length}, (const uint64_t[]){ ${v.map(admitted).join(', ')}${v.length === 0 ? '0' : ''} })` }
    if (typeof v === 'object' && v !== null) {
        const entries = Object.entries(v)
        const keys = entries.map(([k]) => stringLiteral(k)).join(', ')
        const values = entries.map(([, x]) => admitted(x)).join(', ')
        return entries.length === 0 ? 'fjs_object(0, 0, 0)' : `fjs_object(${entries.length}, (const char *const[]){ ${keys} }, (const uint64_t[]){ ${values} })`
    }
    throw ['fjs/ir/c/host: no admission of a', typeof v]
}
