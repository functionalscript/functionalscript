/** @import { Interface, Module } from '../types.ts' */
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
                encoding: { carrier: 'i64', staticTag: 0n, shortTags: [], unitShift: 0n } },
        }]] })), "Bad: label's literal encoding requires an i64 carrier")
        /** @type {(shortTags: readonly bigint[], unitShift: bigint, staticTag?: bigint) => Module} */
        const packed = (shortTags, unitShift, staticTag = staticOk) => importing({ abi: 'test', functions: [], types: [['label', {
            variants: ['text'], carrier: 'i64', literal: { variant: 'text', module: 'Maker', member: 'make',
                encoding: { carrier: 'i64', staticTag, shortTags, unitShift } },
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
                    encoding: { carrier: 'i64', staticTag, shortTags: [], unitShift: 0n } },
            }]] })), "Bad: label's static literal tag does not fit i64")
        }
        assertOk(check(importing({ abi: 'test', functions: [], types: [['label', {
            variants: ['text'], carrier: 'i64', literal: { variant: 'text', module: 'Maker', member: 'make',
                encoding: { carrier: 'i64', staticTag: 0x1_0000_0000n, shortTags: [], unitShift: 0n } },
        }]] })))
        for (const staticTag of [0x8n, 0x8000_0000n]) {
            assertEq(why(importing({ abi: 'test', functions: [], types: [['label', {
                variants: ['text'], carrier: 'i64', literal: { variant: 'text', module: 'Maker', member: 'make',
                    encoding: { carrier: 'i64', staticTag, shortTags: [], unitShift: 0n } },
            }]] })), "Bad: label's static literal tag overlaps the data address")
        }
    },
}
