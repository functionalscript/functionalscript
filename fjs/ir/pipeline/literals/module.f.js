/**
 * The string literals of a checked module and the data segment that holds
 * them, which the `ready` stage of the [pass pipeline](../module.f.js)
 * answers and every emitter reads, so that no two lay the segment out in
 * two ways.
 *
 * A literal is made once for its type and its spelling: the checker types
 * a string literal as a sealed type, and two that differ only in the
 * variants they hold are one literal. They stand in the order that they
 * first stand in the module, functions first, then constants.
 *
 * A literal has one of three forms, by the `literal` of its type's
 * definition:
 *
 * - with no `encoding`, the function that the type names makes it at
 *   start-up from its UTF-16 units, which the segment holds as two bytes
 *   each, low first, not aligned;
 * - with an `encoding` that has a tag for its count of units, it is short:
 *   its bits hold its units, and the segment holds nothing of it;
 * - otherwise it is a block: four bytes of its count of units, low first,
 *   then its units, eight-aligned in the segment, and its value is its
 *   address ORed with the encoding's `staticTag`.
 *
 * The collection is one walk of the terms and one ordered map, so its
 * time does not grow with the square of the count of literals.
 *
 * @module
 *
 * @import { List } from '../../../types/list/types.ts'
 * @import { Checked, Sealed, Type, Typed } from '../../types.ts'
 * @import { Literal, Literals, MakerOf } from './types.ts'
 */

import { assert, assertNotNullish } from '../../../asserts/module.f.js'
import { concat } from '../../../types/list/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { at, fromEntries } from '../../../types/ordered_map/module.f.js'
import { stringToList } from '../../../text/utf16/module.f.js'
import { inside, interfacesOf } from '../../module.f.js'

/**
 * The key of a string literal: its type's module and name, and its
 * spelling. It refuses a type that is not sealed, which the checker gives
 * no string literal.
 *
 * @type {(t: Type, s: string) => string}
 */
export const literalKey = (t, s) => {
    assert(t[0] === 'sealed', t)
    const [, module, name] = t
    return `${module}\u0000${name}\u0000${s}`
}

/** The place of a literal of a type and a spelling among a module's, or `null`. @type {(literals: Literals, t: Type, s: string) => number | null} */
export const placeOf = ({ places }, t, s) => at(literalKey(t, s))(places)

/** The `width` bytes of the number `x`, low first. @type {(width: number) => (x: number) => readonly number[]} */
const lowFirst = width => x => [0, 1, 2, 3, 4, 5, 6, 7].slice(0, width).map(k => Math.floor(x / 2 ** (8 * k)) % 0x100)

/** The `width` bytes of the word `x`, low first, each exact: a count with a mark may be past what a number holds. @type {(width: number) => (x: bigint) => readonly number[]} */
const wordOf = width => x => [0n, 1n, 2n, 3n, 4n, 5n, 6n, 7n].slice(0, width).map(k => Number((x >> (8n * k)) & 0xFFn))

/** The bytes of UTF-16 units, two each, low first. @type {(units: readonly number[]) => readonly number[]} */
const bytesOf = units => units.flatMap(lowFirst(2))

/** The string literals of a typed term, each with its type, as a list. @type {(x: Typed) => List<readonly [Type, string]>} */
const written = ([type, t]) => t[0] === 'lit' && typeof t[2] === 'string'
    ? [[type, t[2]]]
    : inside(t).reduce((list, x) => concat(list)(written(x)), /** @type {List<readonly [Type, string]>} */ (null))

/** The string literals of a checked module and their data segment. @type {(m: Checked) => Literals} */
export const literalsIn = m => {
    const all = toArray([...m.functions.map(([, f]) => f.body), ...m.constants.map(([, c]) => c.value)].reduce(
        (list, x) => concat(list)(written(x)), /** @type {List<readonly [Type, string]>} */ (null)))
    const keys = all.map(([t, s]) => literalKey(t, s))
    // The first of each key: a later entry of the reversed list replaces an earlier one.
    const firsts = fromEntries(keys.map((k, j) => /** @type {const} */ ([k, j])).toReversed())
    const unique = all.flatMap(([t, s], j) => at(keys[Number(j)])(firsts) === j ? [/** @type {const} */ ([/** @type {Sealed} */ (t), s, keys[Number(j)]])] : [])
    const interfaces = fromEntries(interfacesOf(m).map(([name, { abi, types }]) => /** @type {const} */ ([name, { abi, types: fromEntries(types) }])))
    const shapes = unique.map(([type, spelling]) => {
        const [, module, name] = type
        const { literal } = assertNotNullish(at(name)(assertNotNullish(at(module)(interfaces)).types))
        const { encoding, module: makerModule, member } = assertNotNullish(literal)
        const units = toArray(stringToList(spelling))
        const tag = encoding?.shortTags[Number(units.length)]
        // a block of the encoding holds the literal where each unit is one that a unit's bytes hold and its count
        // is at most the encoding's most, which is the provider's, and which the checker takes below the wide
        // block's mark; the wide block holds one that the block does not, by the same rule, with its mark in the
        // count's word. Any other literal is the
        // maker's, as every literal of a type with no encoding is
        const wide = encoding?.block.wide
        /** @type {(layout: import('../../types.ts').BlockLayout) => boolean} */
        const holds = layout => units.every(x => x < 2 ** (8 * Number(layout.unit))) && BigInt(units.length) <= assertNotNullish(encoding).block.most
        const layout = encoding === undefined || tag !== undefined ? null
            : holds(encoding.block) ? { ...encoding.block, mark: 0n }
            : wide !== undefined && holds(wide) ? wide
            : null
        const made = encoding === undefined || (tag === undefined && layout === null)
        const block = layout !== null
        /** @type {readonly number[]} */
        const payload = made ? bytesOf(units)
            // the bytes of the header past its length are zero: the checker takes a header of the length's bytes or of 8
            : layout !== null ? [...wordOf(Number(layout.length))(BigInt(units.length) | layout.mark), ...lowFirst(Number(layout.header - layout.length))(0), ...units.flatMap(lowFirst(Number(layout.unit)))]
            : []
        const bits = made ? null
            : tag === undefined ? assertNotNullish(encoding).staticTag
            : units.reduce((box, x, k) => box | (BigInt(x) << (encoding.unitShift + BigInt(16 * k))), tag)
        /** @type {MakerOf} */
        const maker = { abi: assertNotNullish(at(makerModule)(interfaces)).abi, module: makerModule, member }
        return { type, spelling, units: units.length, maker, bits, block, payload }
    })
    // Each literal's offset in the segment: past the one before, eight-aligned where it is a block, and at an
    // even byte where it is the maker's, whose units a host may read as units of two bytes.
    const placed = shapes.reduce(({ end, offsets, bytes }, { block, bits, payload }) => {
        const offset = block ? Math.ceil(end / 8) * 8 : bits === null ? Math.ceil(end / 2) * 2 : end
        // A block is eight-aligned, so fewer than 8 bytes pad it, and one pads the maker's units.
        /** @type {readonly number[]} */
        const padded = [.../** @type {const} */ ([0, 0, 0, 0, 0, 0, 0]).slice(0, offset - end), ...payload]
        return { end: offset + payload.length, offsets: { first: offset, tail: offsets }, bytes: concat(bytes)(padded) }
    }, { end: 0, offsets: /** @type {List<number>} */ (null), bytes: /** @type {List<number>} */ (null) })
    const offsets = toArray(placed.offsets).toReversed()
    /** @type {readonly Literal[]} */
    const list = shapes.map(({ type, spelling, units, maker, bits, block }, j) => ({ type, spelling, units, maker, bits, block, offset: offsets[Number(j)] }))
    return { list, places: fromEntries(unique.map(([, , key], j) => /** @type {const} */ ([key, j]))), bytes: toArray(placed.bytes) }
}
