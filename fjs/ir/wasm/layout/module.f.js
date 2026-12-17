/**
 * The `fjs.layout` custom section, written by [the emitter](../module.f.js)
 * and read by [the loader's edge](../layout.mjs): three unsigned 32-bit
 * LEB128 numbers, in the order of {@link Fields}, each in the
 * binary format's own [writer](../../../media/wasm/binary/write/module.f.js)
 * and [reader](../../../media/wasm/binary/parse/module.f.js).
 *
 * **A module without the section asks for nothing**: each field is `0`.
 * **A section that is there must hold the three numbers and nothing else**:
 * a truncated or overlong number, one past 2^32, a missing field, bytes
 * after the third, or a second section is refused, naming why. The emitter
 * writes the section once with all three fields, so no module it made is
 * refused.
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
export const none = [0, 0, 0]

/** The section's bytes. @type {(fields: Fields) => Bytes} */
export const encode = ([data, scratch, entries]) => [...u32(data), ...u32(scratch), ...u32(entries)]

/**
 * The numbers from offset `i` of `b` on, after the ones already `read`,
 * until there are three and `b` ends.
 *
 * @type {(b: Bytes, i: number, read: readonly number[]) => Result<readonly number[], string>}
 */
const fields = (b, i, read) => {
    if (read.length === 3) {
        return i === b.length ? ok(read) : error(`${name}: bytes after the third field at byte ${i}`)
    }
    const [tag, value] = readU32(b, i)
    if (tag === 'error') { return error(`${name}: ${value}`) }
    const [v, j] = value
    return fields(b, j, [...read, v])
}

/** What one section's bytes ask for. @type {(b: Bytes) => Result<Fields, string>} */
export const decode = b => {
    const [tag, value] = fields(b, 0, [])
    if (tag === 'error') { return error(value) }
    const [data, scratch, entries] = value
    return ok([data, scratch, entries])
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
