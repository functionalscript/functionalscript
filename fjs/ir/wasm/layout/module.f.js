/**
 * The `fjs.layout` custom section, written by [the emitter](../module.f.js)
 * and read by [the loader's edge](../layout.mjs): three unsigned 32-bit
 * LEB128 numbers, in the order of {@link Fields}, and a fourth, 1, where
 * the module has strings of units of one byte, each in the
 * binary format's own [writer](../../../media/wasm/binary/write/module.f.js)
 * and [reader](../../../media/wasm/binary/parse/module.f.js).
 *
 * **A module without the section asks for nothing**: each number is `0`.
 * **A section that is there must hold the three numbers, the fourth where
 * it is one, and nothing else**: a truncated or overlong number, one past
 * 2^32, a missing field, a fourth that is not 1, bytes after the last, or a
 * second section is refused, naming why. The emitter writes the section
 * once with all its fields, so no module it made is refused.
 *
 * The fourth number is for a host that does not know it: a host that reads
 * every string as units of two bytes takes three numbers alone, so it
 * refuses such a module and does not misread its strings
 * ([host-contract.md R9](../../../../doc/sasha-gil/ir/host-contract.md#5-rules)).
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Bytes } from '../../../media/wasm/types.ts'
 * @import { Fields } from './types.ts'
 */

import { error, ok } from '../../../types/result/module.f.js'
import { readU32 } from '../../../media/wasm/binary/parse/module.f.js'
import { u32 } from '../../../media/wasm/binary/write/module.f.js'

/** The custom section's name. @type {string} */
export const name = 'fjs.layout'

/** What a module without the section asks for. @type {Fields} */
export const none = [0, 0, 0, 2]

/** The section's bytes. @type {(fields: Fields) => Bytes} */
export const encode = ([data, scratch, entries, unit]) => [...u32(data), ...u32(scratch), ...u32(entries), ...unit === 1 ? u32(unit) : []]

/**
 * The numbers from offset `i` of `b` on, after the ones already `read`,
 * until `b` ends after three or four.
 *
 * @type {(b: Bytes, i: number, read: readonly number[]) => Result<readonly number[], string>}
 */
const fields = (b, i, read) => {
    if (i === b.length && read.length >= 3) { return ok(read) }
    if (read.length === 4) { return error(`${name}: bytes after the fourth field at byte ${i}`) }
    const [tag, value] = readU32(b, i)
    if (tag === 'error') { return error(`${name}: ${value}`) }
    const [v, j] = value
    return fields(b, j, [...read, v])
}

/** What one section's bytes ask for. @type {(b: Bytes) => Result<Fields, string>} */
export const decode = b => {
    const [tag, value] = fields(b, 0, [])
    if (tag === 'error') { return error(value) }
    const [data, scratch, entries, unit = 2] = value
    return unit === 2 && value.length === 3 || unit === 1 ? ok([data, scratch, entries, unit]) : error(`${name}: strings of units of ${unit} bytes`)
}

/**
 * What a module asks for, given the bytes of each of its custom sections
 * named {@link name}: none, or exactly one.
 *
 * @type {(sections: readonly Bytes[]) => Result<Fields, string>}
 */
export const fromSections = sections =>
    sections.length === 0 ? ok(none)
    : sections.length === 1 ? decode(sections[0])
    : error(`${name}: ${sections.length} sections, not one`)
