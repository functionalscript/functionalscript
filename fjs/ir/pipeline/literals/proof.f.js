/**
 * @import { Module } from '../../types.ts'
 */

import { assertEq, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { l0, string } from '../../l0/module.f.js'
import { call, fn, lit, u } from '../../module.f.js'
import { literals as written } from '../../testlib.f.js'
import { ownedReadyOf, wasmChecked } from '../module.f.js'
import { literalKey, placeOf } from './module.f.js'

/** What the WASM emitter reads of a module that has its own `dup` and `drop`. */
const ownedWasm = ownedReadyOf(wasmChecked)

/** A module of one function for each spelling, which reads the length of its literal, and the literals that the pipeline makes of it. @type {(imports: Module['imports'], spellings: readonly string[]) => import('./types.ts').Literals} */
const literalsOf = (imports, spellings) => assertOk(ownedWasm({
    imports,
    functions: spellings.map((text, k) => [`f${k}`, fn([], u(31), call('String', 'length', [lit(string, text)]))]),
    exports: [],
})).literals

/** L0 with an encoding for the literals of `any`, of blocks laid out as `block`: up to two units are short. @type {(block: import('../../types.ts').StaticBlock) => Module['imports']} */
const encodedAs = block => l0.map(([k, x]) => [k, k !== 'Any' ? x : {
    ...x,
    types: x.types.map(([t, d]) => [t, d.literal === undefined ? d : {
        ...d, literal: { ...d.literal, encoding: { carrier: 'i64', staticTag: 0x1_0000_0007n, shortTags: [1n, 2n, 3n], unitShift: 4n, block } },
    }]),
}])

/** The same with blocks as String's stock ones are. */
const encoded = encodedAs({ header: 4n, length: 4n, unit: 2n, most: 0xFFFFn })

export const proof = {
    // A module with no string literal has an empty segment.
    none: () => {
        const { list, bytes } = literalsOf(l0, [])
        assertEq(list.length, 0)
        assertEq(bytes.length, 0)
    },
    // With no encoding, the maker of the type makes each from its units, which stand one after another, not aligned.
    hosted: () => {
        const literals = literalsOf(l0, ['a', 'bc', 'a', '', 'd'])
        const { list, bytes } = literals
        // Each once, in the order that they first stand.
        assertStructurallySame(list.map(x => x.spelling), ['a', 'bc', '', 'd'])
        assertStructurallySame(list.map(x => x.units), [1, 2, 0, 1])
        assertStructurallySame(list.map(x => x.offset), [0, 2, 6, 6])
        assertEq(list.every(x => x.bits === null && !x.block), true)
        assertStructurallySame(list[0].maker, { abi: 'fjs:l0', module: 'String', member: 'make_string' })
        assertStructurallySame(list[0].type, ['sealed', 'Any', 'any', ['string']])
        assertEq(bytes.join(), [97, 0, 98, 0, 99, 0, 100, 0].join())
        // A literal is found by its type and its spelling, whichever variants the type holds.
        assertEq(placeOf(literals, string, 'bc'), 1)
        assertEq(placeOf(literals, ['sealed', 'Any', 'any', ['string', 'null']], 'd'), 3)
        assertEq(placeOf(literals, string, 'e'), null)
    },
    // The literals of the functions stand before those of the constants, in whose order the two that only constants hold stand.
    order: () => {
        const { list } = assertOk(ownedWasm(written)).literals
        assertStructurallySame(list.map(x => x.spelling), ['', 'hello', 'caf\u00e9', '\u{1F600}', ', world'])
        assertStructurallySame(list.map(x => x.units), [0, 5, 4, 2, 7])
    },
    // With an encoding, a short literal is its bits and has no bytes, and a longer one is an eight-aligned block of its length and its units.
    encoded: () => {
        const { list, bytes } = literalsOf(encoded, ['xy', 'abc', '', 'defg'])
        assertStructurallySame(list.map(x => x.block), [false, true, false, true])
        assertStructurallySame(list.map(x => x.bits), [3n | (120n << 4n) | (121n << 20n), 0x1_0000_0007n, 1n, 0x1_0000_0007n])
        // The block of three units ends at 10, so six bytes pad the next.
        assertStructurallySame(list.map(x => x.offset), [0, 0, 10, 16])
        assertEq(bytes.join(), [3, 0, 0, 0, 97, 0, 98, 0, 99, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 100, 0, 101, 0, 102, 0, 103, 0].join())
    },
    // A block is laid out as the encoding says: its length in so many bytes and each unit in so many, low first.
    // A literal with a unit that a unit's bytes do not hold is no block: the maker makes it at the start from its
    // UTF-16 units, as one of a type with no encoding, so a narrow block loses no unit of a string. The maker's
    // units stand at an even byte, also after a block of an odd count of bytes, so a host reads them as units.
    laid: () => {
        const narrow = /** @type {const} */ ({ header: 8n, length: 8n, unit: 1n, most: 0xFFFFn })
        const { list, bytes } = literalsOf(encodedAs(narrow), ['abc', 'ab\u0142', 'xy', 'de\u00ff'])
        assertStructurallySame(list.map(x => x.block), [true, false, false, true])
        assertStructurallySame(list.map(x => x.bits), [0x1_0000_0007n, null, 3n | (120n << 4n) | (121n << 20n), 0x1_0000_0007n])
        // the block of three units ends at 11, and the maker's units begin at 12
        assertStructurallySame(list.map(x => x.offset), [0, 12, 18, 24])
        assertEq(bytes.join(), [3, 0, 0, 0, 0, 0, 0, 0, 97, 98, 99, 0, 97, 0, 98, 0, 0x42, 1, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 100, 101, 255].join())
        // the border of a unit of one byte: 0xff is the last that a block holds, and 0x100 is the maker's; a lone
        // surrogate is a unit as any other, the maker's here and a block's unit where a unit has two bytes
        const border = literalsOf(encodedAs(narrow), ['\u00ff\u00ff\u00ff', '\u00ff\u0100\u00ff', 'a\ud800b', 'a\udc00b'])
        assertStructurallySame(border.list.map(x => x.block), [true, false, false, false])
        assertStructurallySame(border.list.map(x => x.offset % 2), [0, 0, 0, 0])
        assertEq(border.bytes.slice(12, 18).join(), [0xff, 0, 0, 1, 0xff, 0].join())
        assertEq(border.bytes.slice(18, 24).join(), [97, 0, 0, 0xd8, 98, 0].join())
        // a header of 8 bytes with a length of 4: the four bytes past the length are zero, and the units follow them
        const slotted = literalsOf(encodedAs({ header: 8n, length: 4n, unit: 1n, most: 0xFFFFn }), ['abc', 'defgh'])
        assertStructurallySame(slotted.list.map(x => x.offset), [0, 16])
        assertEq(slotted.bytes.join(), [3, 0, 0, 0, 0, 0, 0, 0, 97, 98, 99, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 100, 101, 102, 103, 104].join())
        // An encoding with a wide block beside its block: a literal with a unit that fits no byte lies in a block
        // of the wide layout, its count's word with the mark, and the maker makes none; a literal that fits is
        // as it was. A count past the encoding's most, which is below the mark, is in neither, and is the maker's.
        const two = encodedAs({ header: 8n, length: 4n, unit: 1n, most: 0xFFFFn, wide: { header: 4n, length: 4n, unit: 2n, mark: 0x8000_0000n } })
        const both = literalsOf(two, ['abc', 'ab\u0142', 'xy', 'a\ud800b', '\u00ff\u00ff\u00ff'])
        assertStructurallySame(both.list.map(x => x.block), [true, true, false, true, true])
        assertStructurallySame(both.list.map(x => x.bits), [0x1_0000_0007n, 0x1_0000_0007n, 3n | (120n << 4n) | (121n << 20n), 0x1_0000_0007n, 0x1_0000_0007n])
        assertStructurallySame(both.list.map(x => x.offset), [0, 16, 26, 32, 48])
        assertEq(both.bytes.join(), [
            3, 0, 0, 0, 0, 0, 0, 0, 97, 98, 99, 0, 0, 0, 0, 0,
            3, 0, 0, 0x80, 97, 0, 98, 0, 0x42, 1, 0, 0, 0, 0, 0, 0,
            3, 0, 0, 0x80, 97, 0, 0, 0xd8, 98, 0, 0, 0, 0, 0, 0, 0,
            3, 0, 0, 0, 0, 0, 0, 0, 255, 255, 255,
        ].join())
        const marked = literalsOf(encodedAs({ header: 8n, length: 4n, unit: 1n, most: 3n, wide: { header: 4n, length: 4n, unit: 2n, mark: 4n } }), ['abc', 'abcd', 'ab\u0142', 'abc\u0142'])
        assertStructurallySame(marked.list.map(x => x.block), [true, false, true, false])
        assertStructurallySame(marked.list.map(x => x.offset), [0, 12, 24, 34])
        assertEq(marked.bytes.slice(24, 34).join(), [3 | 4, 0, 0, 0, 97, 0, 98, 0, 0x42, 1].join())
        // a count of 8 bytes whose mark is its highest bit: the word is past what a number holds exactly, and
        // each of its bytes is written exactly, the mark in the last
        const long = literalsOf(encodedAs({ header: 8n, length: 8n, unit: 1n, most: 0xFFFFn, wide: { header: 8n, length: 8n, unit: 2n, mark: 1n << 63n } }), ['abc', 'ab\u0142', 'abcde\u0142'])
        assertStructurallySame(long.list.map(x => x.block), [true, true, true])
        assertEq(long.bytes.join(), [
            3, 0, 0, 0, 0, 0, 0, 0, 97, 98, 99, 0, 0, 0, 0, 0,
            3, 0, 0, 0, 0, 0, 0, 0x80, 97, 0, 98, 0, 0x42, 1, 0, 0,
            6, 0, 0, 0, 0, 0, 0, 0x80, 97, 0, 98, 0, 99, 0, 100, 0, 101, 0, 0x42, 1,
        ].join())
        // the most units of a block is the provider's, whatever its count's word could hold: a literal of one
        // unit more is the maker's, in a block of either layout
        for (const block of [{ header: 4n, length: 4n, unit: 2n, most: 4n }, { header: 8n, length: 4n, unit: 1n, most: 4n, wide: { header: 4n, length: 4n, unit: 2n, mark: 0x8000_0000n } }]) {
            const bounded = literalsOf(encodedAs(block), ['abcd', 'abcde', 'abc\u0142', 'abcd\u0142'])
            assertStructurallySame(bounded.list.map(x => x.block), [true, false, true, false])
        }
        // the same literals in units of two bytes are blocks, the wide ones too
        const wide = literalsOf(encodedAs({ header: 4n, length: 4n, unit: 2n, most: 0xFFFFn }), ['abc', 'ab\u0142', 'xy', 'de\u00ff', 'a\ud800b'])
        assertStructurallySame(wide.list.map(x => x.block), [true, true, false, true, true])
        assertEq(wide.bytes.slice(16, 26).join(), [3, 0, 0, 0, 97, 0, 98, 0, 0x42, 1].join())
        assertEq(wide.bytes.slice(48, 58).join(), [3, 0, 0, 0, 97, 0, 0, 0xd8, 98, 0].join())
        // with no encoding every literal is the maker's and its units are two bytes each, so each stands at an even
        // byte as it did: nothing pads them
        assertStructurallySame(literalsOf(l0, ['a', 'bc', '', 'd']).list.map(x => x.offset), [0, 2, 6, 6])
    },
    // The key holds the type's module and name and the spelling, and no type but a sealed one has one.
    key: {
        sealed: () => assertEq(literalKey(string, 'a'), 'Any\u0000any\u0000a'),
        throw: () => literalKey(u(32), 'a'),
    },
}
