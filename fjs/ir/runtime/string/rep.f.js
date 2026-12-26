/**
 * How a long string lies in a block of the IR heap, as term builders: a
 * block of type `0x40` that holds the length in units in its first 4
 * bytes and then the units, 2 bytes each
 * ([declared-shapes.md](../../../../doc/sasha-gil/ir/declared-shapes.md), decision 4).
 * String's own functions are written with them, and so are those of
 * Containers, BigInt and Number that make or read a string's block, so
 * that the layout is spelled here and nowhere else. A builder answers a
 * term and no more: what it builds is checked where it lands, in the
 * function that uses it, as any term of that function is.
 *
 * @module
 *
 * @import { Term } from '../../types.ts'
 * @import { StringRep } from './types.ts'
 */

import { string } from '../../l0/module.f.js'
import { add, and, call, n, or, seal, shl } from '../../module.f.js'
import { IR_STRING, isIrStringTerm, isStaticStringTerm } from '../box/module.f.js'
import { block } from './claim.f.js'

/** The type of a long string's block, which `alloc` takes: L0's kind 4 in the high nibble and form 0 in the low, as String claims it. */
const type = block.type

/** The bytes of a block before its units: its length. */
const header = /** @type {const} */ (4n)

/** L0's `Memory`'s function `name` of `args`, which the emitter writes as an instruction. @type {(name: string, args: readonly Term[]) => Term} */
const memoryOf = (name, args) => call('Memory', name, args)

/** The bytes of `units` units. @type {(units: Term) => Term} */
const bytes = units => shl(units, n(1n))

/**
 * The representation of a long string in 16-bit units.
 *
 * @type {StringRep}
 */
export const rep = {
    most: 0x1FFF_FFE8n,
    header,
    unit: 2n,
    isBlock: isIrStringTerm,
    isStatic: isStaticStringTerm,
    fresh: units => seal(string, or(n(IR_STRING), call('Heap', 'alloc', [n(type), add(bytes(units), n(header))]))),
    length: p => memoryOf('load32', [p]),
    setLength: (p, units) => memoryOf('store32', [p, units]),
    first: p => or(p, n(header)),
    bytes,
    unitAt: (p, i) => and(add(p, add(n(header), bytes(i))), n(0xFFFF_FFFFn)),
    load: at => memoryOf('load16', [at]),
    store: (at, unit) => memoryOf('store16', [at, unit]),
}
