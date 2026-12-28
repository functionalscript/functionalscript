/** @import { Fields } from './types.ts' */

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
        /** @type {Fields} */
        const layout = [127, 128, 0xffff_ffff, 2]
        const bytes = encode(layout)
        assertStructurallySame(bytes, [0x7f, 0x80, 0x01, 0xff, 0xff, 0xff, 0xff, 0x0f])
        assertStructurallySame(assertOk(decode(bytes)), layout)
    },
    // Nonzero scratch and entries keep their places.
    order: () => {
        /** @type {Fields} */
        const layout = [300, 8, 5, 2]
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
    // Strings of units of one byte add a fourth number, which a codec of three numbers refuses as bytes after the
    // third; two bytes are what the three numbers say, so they are not written, and no other width is one.
    unit: () => {
        /** @type {Fields} */
        const layout = [300, 0, 5, 1]
        const bytes = encode(layout)
        assertStructurallySame(bytes, [0xac, 0x02, 0, 5, 1])
        assertStructurallySame(assertOk(decode(bytes)), layout)
        for (const unit of [0, 2, 4]) {
            assertEq(assertError(decode([0, 0, 0, unit])), `fjs.layout: strings of units of ${unit} bytes`)
        }
    },
    trailing: () => {
        assertEq(assertError(decode([0, 0, 0, 1, 0])), 'fjs.layout: bytes after the fourth field at byte 4')
        assertEq(assertError(decode([0, 0, 0, 0x80])), 'fjs.layout: unexpected end at byte 4')
    },
    duplicate: () => {
        assertEq(assertError(fromSections([[0, 0, 0], [0, 0, 0]])), 'fjs.layout: 2 sections, not one')
    },
}
