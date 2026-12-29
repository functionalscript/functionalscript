/** @import { Interface, Module, StaticBlock } from '../types.ts' */
import { assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { check } from './module.f.js'

/** @type {(i: Interface) => Module} */
const importing = i => ({ imports: [['Bad', i]], functions: [], exports: [] })

/** @type {(m: Module) => string} */
const why = m => assertError(check(m))

/** A static tag clear of the address field and of the short forms below. */
const staticOk = 0xFFF9_0000_0000_0002n

export const proof = {
    literalEncoding: () => {
        assertEq(why(importing({ abi: 'test', functions: [], types: [['label', {
            variants: ['text'], carrier: 'i32', literal: { variant: 'text', module: 'Maker', member: 'make',
                encoding: { carrier: 'i64', staticTag: 0n, shortTags: [], unitShift: 0n, block: { header: 4n, length: 4n, unit: 2n, most: 0xFFFFn } } },
        }]] })), "Bad: label's literal encoding requires an i64 carrier")
        /** @type {(shortTags: readonly bigint[], unitShift: bigint, staticTag?: bigint) => Module} */
        const packed = (shortTags, unitShift, staticTag = staticOk) => importing({ abi: 'test', functions: [], types: [['label', {
            variants: ['text'], carrier: 'i64', literal: { variant: 'text', module: 'Maker', member: 'make',
                encoding: { carrier: 'i64', staticTag, shortTags, unitShift, block: { header: 4n, length: 4n, unit: 2n, most: 0xFFFFn } } },
        }]] })
        const fourUnits = [0n, 0n, 0n, 0n, 0n]
        // Three units at shift 0 leave the top 16 bits for tags that keep the forms apart.
        assertOk(check(packed([0n, 1n << 48n, 2n << 48n, 3n << 48n], 0n)))
        assertOk(check(packed([0xFFFF_FFFF_FFFF_FFFFn], 64n)))
        assertOk(check(packed([0n, 0x7FF0_0000_0000_0018n], 8n)))
        for (const invalid of [packed(fourUnits, 8n), packed(fourUnits, 1n), packed([0n, 0n], -1n),
            packed([0n, 0n, 0n], 49n), packed([-1n], 0n), packed([0x1_0000_0000_0000_0000n], 0n)]) {
            assertEq(why(invalid), "Bad: label's short literal encoding does not fit i64")
        }
        assertEq(why(packed([0n, 0x100n], 8n)), "Bad: label's short literal tag overlaps its packed units")
        assertEq(why(packed([0n, 0n], 8n)), "Bad: label's literal forms collide")
        assertEq(why(packed([0x100n], 8n, 0n)), "Bad: label's literal forms collide")
        for (const staticTag of [-1n, 0x1_0000_0000_0000_0000n]) {
            assertEq(why(importing({ abi: 'test', functions: [], types: [['label', {
                variants: ['text'], carrier: 'i64', literal: { variant: 'text', module: 'Maker', member: 'make',
                    encoding: { carrier: 'i64', staticTag, shortTags: [], unitShift: 0n, block: { header: 4n, length: 4n, unit: 2n, most: 0xFFFFn } } },
            }]] })), "Bad: label's static literal tag does not fit i64")
        }
        assertOk(check(importing({ abi: 'test', functions: [], types: [['label', {
            variants: ['text'], carrier: 'i64', literal: { variant: 'text', module: 'Maker', member: 'make',
                encoding: { carrier: 'i64', staticTag: 0x1_0000_0000n, shortTags: [], unitShift: 0n, block: { header: 4n, length: 4n, unit: 2n, most: 0xFFFFn } } },
        }]] })))
        // a block's header is its length, written in 4 or 8 bytes, and a unit has 1 byte or 2: the emitters lay
        // out no other, and a header with bytes that are not the length's is one that nothing says how to write
        /** The module of a type whose encoding's block is `block`, with a most count where it says none. @type {(block: Omit<StaticBlock, 'most' | 'wide'> & { readonly most?: bigint, readonly wide?: NonNullable<StaticBlock['wide']> }) => Module} */
        const laid = block => importing({ abi: 'test', functions: [], types: [['label', {
            variants: ['text'], carrier: 'i64', literal: { variant: 'text', module: 'Maker', member: 'make',
                encoding: { carrier: 'i64', staticTag: staticOk, shortTags: [], unitShift: 0n, block: { most: 0xFFFFn, ...block } } },
        }]] })
        for (const [length, unit] of /** @type {const} */ ([[4n, 2n], [4n, 1n], [8n, 2n], [8n, 1n]])) { assertOk(check(laid({ header: length, length, unit }))) }
        // a header of 8 bytes takes a length of 4, and its other four bytes are zero
        for (const unit of /** @type {const} */ ([1n, 2n])) { assertOk(check(laid({ header: 8n, length: 4n, unit }))) }
        const unlaid = "Bad: label's static literal block has a length of 4 or 8 bytes in a header of as many or of 8, and units of 1 or 2"
        for (const [length, unit] of /** @type {const} */ ([[3n, 2n], [0n, 2n], [16n, 2n], [4n, 0n], [4n, 4n], [4n, 3n], [-4n, 2n]])) {
            assertEq(why(laid({ header: length, length, unit })), unlaid)
        }
        // no other header: one that is shorter than its length, and one that is longer than 8 bytes or than its length by other than four
        for (const [header, length] of /** @type {const} */ ([[4n, 8n], [12n, 4n], [16n, 4n], [16n, 8n], [6n, 4n], [0n, 4n], [-8n, 4n], [0x1_0000_0008n, 4n]])) {
            assertEq(why(laid({ header, length, unit: 2n })), unlaid)
        }
        // A wide block beside the block: laid out as a block is, with wider units and a count of as many bytes,
        // and its mark one bit of the count's word.
        const narrow = /** @type {const} */ ({ header: 8n, length: 4n, unit: 1n })
        const wide = /** @type {const} */ ({ header: 4n, length: 4n, unit: 2n, mark: 0x8000_0000n })
        assertOk(check(laid({ ...narrow, wide })))
        assertOk(check(laid({ ...narrow, most: 0n, wide: { ...wide, header: 8n, mark: 1n } })))
        assertOk(check(laid({ header: 8n, length: 8n, unit: 1n, most: 0xFFFFn, wide: { header: 8n, length: 8n, unit: 2n, mark: 1n << 63n } })))
        const unmarked = /** @type {const} */ ("Bad: label's wide static literal block is laid out as a block is, with wider units and a count of as many bytes, and its mark is one bit of the count's word")
        for (const other of [
            { ...wide, header: 6n }, { ...wide, length: 8n, header: 8n }, { ...wide, unit: 1n }, { ...wide, unit: 4n },
            { ...wide, mark: 0n }, { ...wide, mark: -2n }, { ...wide, mark: 3n }, { ...wide, mark: 0x1_0000_0000n }, { ...wide, mark: 0xC000_0000n },
        ]) {
            assertEq(why(laid({ ...narrow, wide: other })), unmarked)
        }
        // The most units of a block is a count that its count's word holds, below the wide block's mark where there
        // is one, so that the word of no block reads as one of the other layout.
        const unbounded = /** @type {const} */ ("Bad: label's static literal block holds at most a count of units that its count's word holds, below its wide block's mark")
        assertOk(check(laid({ ...narrow, most: 0xFFFF_FFFFn })))
        assertOk(check(laid({ ...narrow, most: 0x7FFF_FFFFn, wide })))
        assertOk(check(laid({ header: 8n, length: 8n, unit: 1n, most: (1n << 63n) - 1n, wide: { header: 8n, length: 8n, unit: 2n, mark: 1n << 63n } })))
        for (const most of [-1n, 0x1_0000_0000n]) { assertEq(why(laid({ ...narrow, most })), unbounded) }
        for (const most of [0x8000_0000n, 0xFFFF_FFFFn]) { assertEq(why(laid({ ...narrow, most, wide })), unbounded) }
        assertEq(why(laid({ header: 8n, length: 8n, unit: 1n, most: 1n << 63n, wide: { header: 8n, length: 8n, unit: 2n, mark: 1n << 63n } })), unbounded)
        assertEq(why(laid({ header: 8n, length: 8n, unit: 1n, most: 1n << 64n })), unbounded)
        // the layouts are asked first
        assertEq(why(laid({ ...narrow, most: -1n, wide: { ...wide, mark: 3n } })), unmarked)
        // units of two bytes leave none wider
        assertEq(why(laid({ header: 4n, length: 4n, unit: 2n, most: 0xFFFFn, wide })), unmarked)
        // and the block's own layout is asked first
        assertEq(why(laid({ header: 6n, length: 4n, unit: 1n, most: 0xFFFFn, wide })), unlaid)
        for (const staticTag of [0x8n, 0x8000_0000n]) {
            assertEq(why(importing({ abi: 'test', functions: [], types: [['label', {
                variants: ['text'], carrier: 'i64', literal: { variant: 'text', module: 'Maker', member: 'make',
                    encoding: { carrier: 'i64', staticTag, shortTags: [], unitShift: 0n, block: { header: 4n, length: 4n, unit: 2n, most: 0xFFFFn } } },
            }]] })), "Bad: label's static literal tag overlaps the data address")
        }
    },
}
