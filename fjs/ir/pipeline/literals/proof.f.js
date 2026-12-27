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

/** L0 with an encoding for the literals of `any`: up to two units are short. @type {Module['imports']} */
const encoded = l0.map(([k, x]) => [k, k !== 'Any' ? x : {
    ...x,
    types: x.types.map(([t, d]) => [t, d.literal === undefined ? d : {
        ...d, literal: { ...d.literal, encoding: { carrier: 'i64', staticTag: 0x1_0000_0007n, shortTags: [1n, 2n, 3n], unitShift: 4n } },
    }]),
}])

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
    // The key holds the type's module and name and the spelling, and no type but a sealed one has one.
    key: {
        sealed: () => assertEq(literalKey(string, 'a'), 'Any\u0000any\u0000a'),
        throw: () => literalKey(u(32), 'a'),
    },
}
