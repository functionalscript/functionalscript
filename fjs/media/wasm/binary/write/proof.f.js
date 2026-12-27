import { assertOk, assertStructurallySame } from '../../../../asserts/module.f.js'
import { u8ListMsb } from '../../../../types/bit_vec/module.f.js'
import { toArray } from '../../../../types/list/alt/module.f.js'
import { emptyModule, everything, header } from '../../testlib.f.js'
import { parse } from '../parse/module.f.js'
import { code, coded, write, writeChunked } from './module.f.js'

export const proof = {
    empty: () => {
        assertStructurallySame(write(emptyModule), header)
    },
    // Written twice, the same bytes: the writer depends on the module alone.
    deterministic: () => {
        const bytes = write(everything)
        assertStructurallySame(write(assertOk(parse(bytes))), bytes)
    },
    // In chunks, the same bytes, and each function's size is its entry's.
    chunked: () => {
        for (const m of [emptyModule, everything]) {
            const functions = m.functions.map(coded)
            const chunks = writeChunked({ ...m, functions })
            assertStructurallySame(chunks.flatMap(v => toArray(u8ListMsb(v))), write(m))
            assertStructurallySame(functions.map(f => f.code.size), m.functions.map(f => code(f).length))
        }
    },
    // Each integer in its shortest LEB128, whatever its sign.
    shortest: () => {
        const bytes = write({
            ...emptyModule,
            types: [{ params: [], results: [] }],
            functions: [{
                type: 0,
                locals: [],
                body: [['i32.const', 63], ['i32.const', 64], ['i32.const', -64], ['i32.const', -65], ['call', 0x80]],
            }],
        })
        // The module ends with the one body: its size, no locals, then the code.
        assertStructurallySame(bytes.slice(-16), [
            15, 0,
            0x41, 0x3f, 0x41, 0xc0, 0x00, 0x41, 0x40, 0x41, 0xbf, 0x7f, 0x10, 0x80, 0x01, 0x0b,
        ])
    },
    // A custom section stays after the section it follows, which is written
    // empty to hold it there, and read back after that section.
    customPlace: () => {
        const m = { ...emptyModule, customs: [{ after: /** @type {const} */ ('import'), content: /** @type {const} */ (['raw', 'x', [7]]) }] }
        const bytes = write(m)
        assertStructurallySame(bytes, [...header, 2, 1, 0, 0, 3, 1, 0x78, 7])
        assertStructurallySame(assertOk(parse(bytes)), m)
    },
    // An empty type section read with a custom section after it is written
    // back as it was.
    customAfterEmpty: () => {
        const bytes = [...header, 1, 1, 0, 0, 2, 1, 0x78]
        assertStructurallySame(write(assertOk(parse(bytes))), bytes)
    },
}
