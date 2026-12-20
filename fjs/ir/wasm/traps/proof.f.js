import { assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { decode, encode, fromSections, textOf } from './module.f.js'

/** @type {readonly (readonly [string, string])[]} */
const sites = [['f', 'not a value'], ['g', 'out of memory']]

export const proof = {
    absent: () => {
        assertStructurallySame(assertOk(fromSections([])), [])
    },
    empty: () => {
        assertStructurallySame(encode([]), [0])
        assertStructurallySame(assertOk(decode([0])), [])
    },
    oneEntry: () => {
        assertStructurallySame(encode([['f', 'x']]), [1, 1, 0x66, 1, 0x78])
    },
    roundTrip: () => {
        assertStructurallySame(assertOk(fromSections([encode(sites)])), sites)
    },
    // A name past ASCII keeps its UTF-8 bytes.
    utf8: () => {
        /** @type {readonly (readonly [string, string])[]} */
        const wide = [['φ', 'не значение']]
        assertStructurallySame(assertOk(decode(encode(wide))), wide)
    },
    text: () => {
        assertEq(textOf(sites, 1), 'f: not a value')
        assertEq(textOf(sites, 2), 'g: out of memory')
        assertEq(textOf(sites, 0), null)
        assertEq(textOf(sites, 3), null)
    },
    nothing: () => {
        assertEq(assertError(decode([])), 'fjs.traps: unexpected end at byte 0')
    },
    truncated: () => {
        assertEq(assertError(decode([1, 1, 0x66])), 'fjs.traps: unexpected end at byte 3')
    },
    malformed: () => {
        assertEq(assertError(decode([1, 1, 0xff, 0])), 'fjs.traps: malformed UTF-8 at byte 2')
    },
    trailing: () => {
        assertEq(assertError(decode([0, 0])), 'fjs.traps: bytes after the last entry at byte 1')
    },
    twoSections: () => {
        assertEq(assertError(fromSections([[0], [0]])), 'fjs.traps: 2 sections, not one')
    },
}
