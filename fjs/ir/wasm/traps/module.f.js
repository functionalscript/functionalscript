/**
 * The `fjs.traps` custom section, written by [the emitter](../module.f.js)
 * and read by [the host](../../host/js/module.mjs)
 * ([host-contract.md R8](../../../../doc/sasha-gil/ir/host-contract.md#5-rules)): the reason of each trap site
 * of the module, by its code. A site stores its code before it traps, and
 * the host reads the code after a trap with nothing thrown.
 *
 * **A code is a site's place in the table, from 1 on.** Code 0 is no site:
 * nothing trapped with a reason. An entry is the function that holds the
 * site and the site's reason, so that two sites of one function with one
 * reason share a code.
 *
 * **The section is the count of entries, an unsigned 32-bit LEB128, then
 * each entry's two names**, as the binary format writes a name. A
 * truncated or overlong number, malformed UTF-8, bytes after the last
 * entry, or a second section is refused, naming why. A module without the
 * section has no entries.
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Bytes } from '../../../media/wasm/types.ts'
 * @import { Site } from './types.ts'
 */

import { error, ok } from '../../../types/result/module.f.js'
import { readName, readU32 } from '../../../media/wasm/binary/parse/module.f.js'
import { name as writeName, u32 } from '../../../media/wasm/binary/write/module.f.js'

/** The custom section's name. @type {string} */
export const name = 'fjs.traps'

/** The section's bytes. @type {(sites: readonly Site[]) => Bytes} */
export const encode = sites => [...u32(sites.length), ...sites.flatMap(([where, reason]) => [...writeName(where), ...writeName(reason)])]

/**
 * The `n` entries from offset `i` of `b` on, after the ones already
 * `read`, until `b` ends.
 *
 * @type {(b: Bytes, i: number, n: number, read: readonly Site[]) => Result<readonly Site[], string>}
 */
const entries = (b, i, n, read) => {
    if (read.length === n) {
        return i === b.length ? ok(read) : error(`${name}: bytes after the last entry at byte ${i}`)
    }
    const [wt, wv] = readName(b, i)
    if (wt === 'error') { return error(`${name}: ${wv}`) }
    const [rt, rv] = readName(b, wv[1])
    if (rt === 'error') { return error(`${name}: ${rv}`) }
    return entries(b, rv[1], n, [...read, [wv[0], rv[0]]])
}

/** The entries of one section's bytes. @type {(b: Bytes) => Result<readonly Site[], string>} */
export const decode = b => {
    const [tag, value] = readU32(b, 0)
    if (tag === 'error') { return error(`${name}: ${value}`) }
    return entries(b, value[1], value[0], [])
}

/**
 * The entries of a module, given the bytes of each of its custom sections
 * named {@link name}: none, or exactly one.
 *
 * @type {(sections: readonly Bytes[]) => Result<readonly Site[], string>}
 */
export const fromSections = sections =>
    sections.length === 0 ? ok([])
    : sections.length === 1 ? decode(sections[0])
    : error(`${name}: ${sections.length} sections, not one`)

/**
 * The text of code `code` in `sites`: `where: reason`, or `null` for code
 * 0, which names no site, and for a code past the table.
 *
 * @type {(sites: readonly Site[], code: number) => string | null}
 */
export const textOf = (sites, code) => {
    const site = code === 0 ? undefined : sites[Number(code - 1)]
    return site === undefined ? null : `${site[0]}: ${site[1]}`
}
