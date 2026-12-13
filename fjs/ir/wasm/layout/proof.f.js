import { assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { decode, encode, fromSections, none } from './module.f.js'

export const proof = {
    // No section: nothing asked for.
    absent: () => {
        assertStructurallySame(assertOk(fromSections([])), none)
    },
    zero: () => {
        assertStructurallySame(encode(none), [0, 0, 0])
        assertStructurallySame(assertOk(fromSections([[0, 0, 0]])), none)
    },
    // 127 fits one byte; 128 takes two; 2^32 - 1 takes five.
    multiByte: () => {
        /** @type {readonly [number, number, number]} */
        const layout = [127, 128, 0xffff_ffff]
        const bytes = encode(layout)
        assertStructurallySame(bytes, [0x7f, 0x80, 0x01, 0xff, 0xff, 0xff, 0xff, 0x0f])
        assertStructurallySame(assertOk(decode(bytes)), layout)
    },
    // Nonzero scratch and entries keep their places.
    order: () => {
        /** @type {readonly [number, number, number]} */
        const layout = [300, 8, 5]
        assertStructurallySame(assertOk(decode(encode(layout))), layout)
    },
    truncated: () => {
        assertEq(assertError(decode([0x80])), 'fjs.layout: unexpected end at byte 1')
    },
    missingField: () => {
        assertEq(assertError(decode([1, 2])), 'fjs.layout: unexpected end at byte 2')
    },
    tooLong: () => {
        assertEq(assertError(decode([0x80, 0x80, 0x80, 0x80, 0x80, 0x00, 0, 0])), 'fjs.layout: integer representation too long at byte 0')
    },
    overflow: () => {
        assertEq(assertError(decode([0x80, 0x80, 0x80, 0x80, 0x10, 0, 0])), 'fjs.layout: integer out of range at byte 0')
    },
    trailing: () => {
        assertEq(assertError(decode([0, 0, 0, 0])), 'fjs.layout: bytes after the third field at byte 3')
    },
    duplicate: () => {
        assertEq(assertError(fromSections([[0, 0, 0], [0, 0, 0]])), 'fjs.layout: 2 sections, not one')
    },
}
