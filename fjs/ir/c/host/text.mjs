/**
 * Values of JavaScript as the [C host](./host.c) handles them: `admitted`,
 * the C that admits one, and `written`, the text that the host's
 * `fjs_write` writes of the value that the program answers, so that a proof
 * compares a C program's answers with JavaScript's.
 *
 * @module
 */

import { SHORT_MOST } from '../../runtime/box/module.f.js'

/** The bits of a number's box: its IEEE bits, with every NaN the one NaN. @type {(x: number) => bigint} */
const floatBits = x => {
    if (Number.isNaN(x)) { return 0x7ff8000000000000n }
    const v = new DataView(new ArrayBuffer(8))
    v.setFloat64(0, x, true)
    return v.getBigUint64(0, true)
}

/** Bits as `fjs_write` writes them. @type {(b: bigint) => string} */
const bits = b => `bits ${b.toString(16).padStart(16, '0')}`

/**
 * What `fjs_write` writes of the value that a program answers as `v` does
 * in JavaScript: a number's bits, a string's units, a short bigint's bits,
 * and a longer bigint's sign and 32-bit limbs, high first.
 *
 * @type {(v: unknown) => string}
 */
export const written = v => {
    if (typeof v === 'number') { return bits(floatBits(v)) }
    if (typeof v === 'string') { return ['string', ...Array.from({ length: v.length }, (_, k) => v.charCodeAt(k).toString(16).padStart(4, '0'))].join(' ') }
    if (typeof v === 'bigint') {
        const m = v < 0n ? -v : v
        if (m <= SHORT_MOST) { return bits((v < 0n ? 1n << 63n : 0n) | 0x7ff0000000000001n | m << 1n) }
        const hex = m.toString(16)
        const padded = hex.padStart(Math.ceil(hex.length / 8) * 8, '0')
        return [`bigint ${v < 0n ? '-' : '+'}`, ...Array.from({ length: padded.length / 8 }, (_, k) => padded.slice(8 * k, 8 * k + 8))].join(' ')
    }
    throw new Error(`fjs/ir/c/host: no text of a ${typeof v}`)
}

/**
 * The C expression that admits `v` by the host: a number, an ASCII
 * string, a bigint that 64 bits hold, an array of such, or an object of
 * such, its keys ASCII.
 *
 * @type {(v: unknown) => string}
 */
export const admitted = v => {
    if (typeof v === 'number') { return `fjs_number(${Number.isNaN(v) ? '0.0 / 0.0' : Object.is(v, -0) ? '-0.0' : `${v === Infinity ? '1.0 / 0.0' : v === -Infinity ? '-1.0 / 0.0' : `${v}`}`})` }
    if (typeof v === 'string') { return `fjs_string_ascii(${JSON.stringify(v)})` }
    if (typeof v === 'bigint') { return v === -(1n << 63n) ? 'fjs_bigint_i64(INT64_MIN)' : `fjs_bigint_i64(INT64_C(${v}))` }
    if (Array.isArray(v)) { return `fjs_array(${v.length}, (const uint64_t[]){ ${v.map(admitted).join(', ')}${v.length === 0 ? '0' : ''} })` }
    if (typeof v === 'object' && v !== null) {
        const entries = Object.entries(v)
        const keys = entries.map(([k]) => JSON.stringify(k)).join(', ')
        const values = entries.map(([, x]) => admitted(x)).join(', ')
        return entries.length === 0 ? 'fjs_object(0, 0, 0)' : `fjs_object(${entries.length}, (const char *const[]){ ${keys} }, (const uint64_t[]){ ${values} })`
    }
    throw new Error(`fjs/ir/c/host: no admission of a ${typeof v}`)
}
