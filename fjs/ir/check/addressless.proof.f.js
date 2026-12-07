/**
 * Proofs of address-free pack seals (String short-box and short-BigInt), beside
 * [proof.f.js](./proof.f.js), which holds the rest of the checker's.
 *
 * @import { Module, Param, Term, Type } from '../types.ts'
 */

import { assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { any, string } from '../l0/module.f.js'
import {
    add, and, code_unit_of, eq, extractsCodeUnits, fn, get, if_, int, le, lt, make, n, only, or, seal, sealed, shl, shr, u, unit, unseal, xor,
} from '../module.f.js'
import { counting } from '../testlib.f.js'
import { check, checkPlain } from './module.f.js'

export const proof = /** @type {const} */ ({
    // Address-free seals are typed packs: String short-box (branded leaves) or short-BigInt
    // (tag + normalized sign). Range ≤16 and free or/shl no longer seal an arbitrary counted type.
    addressless: () => {
        const cell = sealed('C', 'cell')
        const big = only(any, 'bigint')
        const anyDef = /** @type {const} */ ({
            name: 'Any',
            types: [['any', {
                variants: ['undefined', 'null', 'boolean', 'number', 'string', 'bigint', 'array', 'object', 'function'],
                carrier: 'i64',
                kind: 'tag',
                dup: 'dup',
                drop: 'drop',
                copy: ['undefined', 'null', 'boolean'],
            }]],
        })
        /** A module that defines counted Any, with one more function `f`. @type {(params: readonly Param[], result: Type, body: Term | ((...xs: readonly Term[]) => Term)) => Module} */
        const packing = (params, result, body) => ({
            imports: [],
            defines: anyDef,
            functions: [
                ['tag', fn([['v', any]], int(0n, 8n), () => n(0n))],
                ['dup', fn([['b', u(64)]], u(64), b => b)],
                ['drop', fn([['b', u(64)]], unit, () => make([]))],
                ['f', extractsCodeUnits(fn(params, result, body))],
            ],
            exports: [],
        })
        /** `counting` with one more function, `f`. @type {(body: Term) => Module} */
        const plus = body => ({
            ...counting,
            functions: [...counting.functions, ['f', fn([['v', cell], ['b', u(64)], ['c', u(16)], ['d', int(-1n, 0n)], ['w', u(17)]], cell, () => body)]],
        })
        /** `plus`, with only the hooks, in its owned stage. @type {(body: Term) => ReturnType<typeof check>} */
        const owned = body => check({ ...plus(body), functions: [...counting.functions.filter(([k]) => ['tag', 'dup', 'drop'].includes(k)), ...plus(body).functions.slice(-1)], exports: [] })
        const [b, c] = [get('b'), get('c')]
        const s1 = n(0x7FF0_0000_0000_0018n)
        const s2 = n(0x7FF0_0000_0000_0028n)
        const empty = n(0x7FF0_0000_0000_0008n)
        const shortTag = n(0x7FF0_0000_0000_0001n)
        /** Whether both stages take `f`'s seal. @type {(body: Term) => boolean} */
        const takes = body => checkPlain(plus(body))[0] === 'ok' && owned(body)[0] === 'ok'
        /** Why the plain stage of `f` is refused. @type {(body: Term) => string} */
        const why = body => assertError(checkPlain(plus(body)))
        const refused = 'f: seal of cell: a counted cell is sealed from a new owner, seal(t, f(…)) or seal(t, or(c, f(…))) where f counts new, or from an address-free pack (a String short box of branded leaves, or a short BigInt with a normalized sign), or let the pass copy'
        // Cross-type: a String/short tag is not address-free for an arbitrary counted cell.
        assertEq(takes(seal(cell, s1)), false)
        assertEq(why(seal(cell, s1)), refused)
        assertEq(why(seal(cell, or(s1, shl(c, n(8n))))), refused)
        assertEq(why(seal(cell, or(or(s1, shl(c, n(8n))), shl(c, n(24n))))), refused)
        assertEq(why(seal(cell, or(s1, shl(and(shr(b, n(8n)), n(0xFFFFn)), n(8n))))), refused)
        assertEq(why(seal(cell, and(b, n(0xFFFFn)))), refused)
        assertEq(why(seal(cell, c)), refused)
        assertEq(why(seal(cell, get('w'))), refused)
        assertEq(why(seal(cell, get('d'))), refused)
        assertEq(why(seal(cell, b)), refused)
        assertEq(why(seal(cell, or(s1, b))), refused)
        assertEq(why(seal(cell, or(s1, unseal(get('v'))))), refused)
        assertEq(why(seal(cell, add(c, n(1n)))), refused)
        assertEq(why(seal(cell, xor(s1, shl(c, n(8n))))), refused)
        assertEq(assertError(owned(seal(cell, or(s1, b)))), refused)
        assertEq(why(seal(cell, n(-1n))), 'f: seal of int(-1, -1): cell is made of u(64)')
        assertEq(why(seal(cell, get('x'))), 'f: no local x')
        // String pack: empty/tag literal, and branded CodeUnit leaves.
        /** @type {(body: Term) => boolean} */
        const takesString = body => checkPlain(packing([], string, () => body))[0] === 'ok'
        assertEq(takesString(seal(string, empty)), true)
        assertEq(takesString(seal(string, s1)), true)
        assertEq(takesString(seal(string, or(s1, shl(code_unit_of(n(0x41n)), n(8n))))), true)
        assertEq(takesString(seal(string, or(or(s2, shl(code_unit_of(n(0x41n)), n(8n))), shl(code_unit_of(n(0x42n)), n(24n))))), true)
        // Plain / masked int as a String pack leaf is refused.
        assertEq(assertError(checkPlain(packing([['c', u(16)]], string, c => seal(string, or(s1, shl(c, n(8n))))))).includes('address-free pack'), true)
        assertEq(assertError(checkPlain(packing([['b', u(64)]], string, b => seal(string, or(s1, shl(and(shr(b, n(8n)), n(0xFFFFn)), n(8n))))))).includes('address-free pack'), true)
        // Short-BigInt pack: tag alone, and normalized sign; unrestricted sign refused.
        /** @type {(body: Term) => boolean} */
        const takesBig = body => checkPlain(packing([], big, () => body))[0] === 'ok'
        assertEq(takesBig(seal(big, shortTag)), true)
        assertEq(takesBig(seal(big, or(or(or(or(or(
            shortTag,
            shl(n(1n), n(1n))),
            shl(n(0n), n(17n))),
            shl(n(0n), n(33n))),
            shl(n(0n), n(49n))),
            shl(if_(eq(n(1n), n(0n)), n(0n), n(1n)), n(63n))))), true)
        // Zero magnitude with a normalizing `eq(0, 0)` (true arm forces sign 0).
        assertEq(takesBig(seal(big, or(or(or(or(or(
            shortTag,
            shl(n(0n), n(1n))),
            shl(n(0n), n(17n))),
            shl(n(0n), n(33n))),
            shl(n(0n), n(49n))),
            shl(if_(eq(n(0n), n(0n)), n(0n), n(1n)), n(63n))))), true)
        // Negative zero: m = 0 with sign = 1, no normalization.
        assertEq(assertError(checkPlain(packing([], big, () => seal(big, or(or(or(or(or(
            shortTag,
            shl(n(0n), n(1n))),
            shl(n(0n), n(17n))),
            shl(n(0n), n(33n))),
            shl(n(0n), n(49n))),
            shl(n(1n), n(63n))))))).includes('address-free pack'), true)
        // Negative zero via a forged condition: chunks are 0 but `eq` is not of that magnitude.
        assertEq(assertError(checkPlain(packing([], big, () => seal(big, or(or(or(or(or(
            shortTag,
            shl(n(0n), n(1n))),
            shl(n(0n), n(17n))),
            shl(n(0n), n(33n))),
            shl(n(0n), n(49n))),
            shl(if_(eq(n(1n), n(0n)), n(0n), n(1n)), n(63n))))))).includes('address-free pack'), true)
        // Negative zero via a magnitude past SHORT_MOST: bit 51 is outside the chunks,
        // so they are all zero while `eq(m, 0)` is false and the false arm can emit sign 1.
        assertEq(assertError(checkPlain(packing([], big, () => seal(big, or(or(or(or(or(
            shortTag,
            shl(n(0n), n(1n))),
            shl(n(0n), n(17n))),
            shl(n(0n), n(33n))),
            shl(n(0n), n(49n))),
            shl(if_(eq(n(1n << 51n), n(0n)), n(0n), n(1n)), n(63n))))))).includes('address-free pack'), true)
        // Structural `chunk(m, …)` leaves tied to the sign's `eq(m, 0)` (shortOf shape).
        /** @type {(x: Term, from: bigint, width: bigint) => Term} */
        const chunk = (x, from, width) => and(shr(x, n(from)), n((1n << width) - 1n))
        const shortMost = int(0n, 0x7_FFFF_FFFF_FFFFn)
        /** @type {(m: Term, s: Term) => Term} */
        const shortOfPack = (m, s) => or(or(or(or(or(
            shortTag,
            shl(chunk(m, 0n, 16n), n(1n))),
            shl(chunk(m, 16n, 16n), n(17n))),
            shl(chunk(m, 32n, 16n), n(33n))),
            shl(chunk(m, 48n, 3n), n(49n))),
            shl(if_(eq(m, n(0n)), n(0n), s), n(63n)))
        assertEq(checkPlain(packing([['m', shortMost], ['s', int(0n, 1n)]], big, (m, s) => seal(big, shortOfPack(m, s))))[0], 'ok')
        // Sign's `m` must be the same term the chunks slice; a different local refuses.
        assertEq(assertError(checkPlain(packing(
            [['m', shortMost], ['n', shortMost], ['s', int(0n, 1n)]],
            big,
            (m, n_, s) => seal(big, or(or(or(or(or(
                shortTag,
                shl(chunk(m, 0n, 16n), n(1n))),
                shl(chunk(m, 16n, 16n), n(17n))),
                shl(chunk(m, 32n, 16n), n(33n))),
                shl(chunk(m, 48n, 3n), n(49n))),
                shl(if_(eq(n_, n(0n)), n(0n), s), n(63n)))),
        ))).includes('address-free pack'), true)
        // Cross-type: String pack as bigint, short-BigInt pack as string.
        assertEq(assertError(checkPlain(packing([], big, () => seal(big, empty)))).includes('address-free pack'), true)
        assertEq(assertError(checkPlain(packing([], string, () => seal(string, shortTag)))).includes('address-free pack'), true)
        // Pack shape edges the checker must refuse (coverage of the pack predicates).
        /** @type {(result: Type, body: Term | ((...xs: readonly Term[]) => Term)) => boolean} */
        const refusesPack = (result, body) => assertError(checkPlain(packing([], result, body))).includes('address-free pack')
        /** A short-BigInt pack with the given sign leaf and optional magnitude chunks. @type {(sign: Term, chunks?: readonly [bigint, bigint, bigint, bigint]) => Term} */
        const bigPack = (sign, chunks = [1n, 0n, 0n, 0n]) => or(or(or(or(or(
            shortTag,
            shl(n(chunks[0]), n(1n))),
            shl(n(chunks[1]), n(17n))),
            shl(n(chunks[2]), n(33n))),
            shl(n(chunks[3]), n(49n))),
            shl(sign, n(63n)))
        // Non-literal shift; unknown tag; two tags; empty tag with a field; non-or/shl junk.
        assertEq(assertError(checkPlain(packing([['k', int(8n, 8n)]], string, k => seal(string, or(s1, shl(code_unit_of(n(0x41n)), k)))))).includes('address-free pack'), true)
        assertEq(refusesPack(string, () => seal(string, or(s1, shl(code_unit_of(n(0x41n)), add(n(8n), n(0n)))))), true)
        assertEq(refusesPack(string, () => seal(string, or(n(0x1234n), shl(code_unit_of(n(0x41n)), n(8n))))), true)
        assertEq(refusesPack(string, () => seal(string, or(s1, s2))), true)
        assertEq(refusesPack(string, () => seal(string, or(empty, shl(code_unit_of(n(0x41n)), n(8n))))), true)
        assertEq(refusesPack(string, () => seal(string, or(s1, add(n(1n), n(2n))))), true)
        // Short-BigInt: missing shift; junk part; sign not eq-to-zero; sign not eq; plain sign leaf.
        assertEq(refusesPack(big, () => seal(big, or(or(or(or(
            shortTag,
            shl(n(1n), n(1n))),
            shl(n(0n), n(17n))),
            shl(n(0n), n(33n))),
            shl(if_(eq(n(1n), n(0n)), n(0n), n(1n)), n(63n))))), true)
        assertEq(refusesPack(big, () => seal(big, or(or(shortTag, shl(n(1n), n(1n))), add(n(1n), n(2n))))), true)
        assertEq(refusesPack(big, () => seal(big, bigPack(if_(eq(n(1n), n(2n)), n(0n), n(1n))))), true)
        assertEq(refusesPack(big, () => seal(big, bigPack(if_(lt(n(0n), n(1n)), n(0n), n(1n))))), true)
        assertEq(refusesPack(big, () => seal(big, bigPack(if_(eq(n(0n), n(0n)), n(1n), n(0n))))), true)
        assertEq(refusesPack(big, () => seal(big, bigPack(n(0n)))), true)
        // Five fields plus junk; five fields with a wrong shift (missing required shift).
        assertEq(refusesPack(big, () => seal(big, or(bigPack(if_(eq(n(1n), n(0n)), n(0n), n(1n))), add(n(1n), n(2n))))), true)
        assertEq(refusesPack(big, () => seal(big, or(or(or(or(or(
            shortTag,
            shl(n(1n), n(1n))),
            shl(n(0n), n(17n))),
            shl(n(0n), n(33n))),
            shl(n(0n), n(50n))),
            shl(if_(eq(n(1n), n(0n)), n(0n), n(1n)), n(63n))))), true)
        // Five fields but no sign shift (63): magnitude shifts only.
        assertEq(refusesPack(big, () => seal(big, or(or(or(or(or(
            shortTag,
            shl(n(1n), n(1n))),
            shl(n(0n), n(17n))),
            shl(n(0n), n(33n))),
            shl(n(0n), n(49n))),
            shl(n(0n), n(50n))))), true)
        // Non-chunk magnitude leaves with a normalizing sign refuse.
        assertEq(assertError(checkPlain(packing(
            [['m', shortMost], ['c', u(16)], ['s', int(0n, 1n)]],
            big,
            (m, c, s) => seal(big, or(or(or(or(or(
                shortTag,
                shl(c, n(1n))),
                shl(c, n(17n))),
                shl(c, n(33n))),
                shl(and(c, n(7n)), n(49n))),
                shl(if_(eq(m, n(0n)), n(0n), s), n(63n)))),
        ))).includes('address-free pack'), true)
        assertEq(refusesPack(big, () => seal(big, or(or(or(or(or(
            shortTag,
            shl(and(n(1n), n(0xFFFFn)), n(1n))),
            shl(n(0n), n(17n))),
            shl(n(0n), n(33n))),
            shl(n(0n), n(49n))),
            shl(if_(eq(n(1n), n(0n)), n(0n), n(1n)), n(63n))))), true)
        assertEq(refusesPack(big, () => seal(big, or(or(or(or(or(
            shortTag,
            shl(and(shr(n(1n), n(0n)), n(0xFFn)), n(1n))),
            shl(n(0n), n(17n))),
            shl(n(0n), n(33n))),
            shl(n(0n), n(49n))),
            shl(if_(eq(n(1n), n(0n)), n(0n), n(1n)), n(63n))))), true)
        assertEq(assertError(checkPlain(packing(
            [['m', shortMost], ['s', int(0n, 1n)]],
            big,
            (m, s) => seal(big, or(or(or(or(or(
                shortTag,
                shl(and(shr(m, n(1n)), n(0xFFFFn)), n(1n))),
                shl(chunk(m, 16n, 16n), n(17n))),
                shl(chunk(m, 32n, 16n), n(33n))),
                shl(chunk(m, 48n, 3n), n(49n))),
                shl(if_(eq(m, n(0n)), n(0n), s), n(63n)))),
        ))).includes('address-free pack'), true)
        // Pack shape ok but bits outside an i32 carrier: sealOf refuses after pack matches.
        const narrow = /** @type {const} */ ({
            name: 'Any',
            types: [['any', { ...anyDef.types[0][1], carrier: 'i32' }]],
        })
        assertEq(assertError(checkPlain({
            imports: [],
            defines: narrow,
            functions: [
                ['tag', fn([['v', any]], int(0n, 8n), () => n(0n))],
                ['dup', fn([['b', u(32)]], u(32), b => b)],
                ['drop', fn([['b', u(32)]], unit, () => make([]))],
                ['f', fn([], string, () => seal(string, empty))],
            ],
            exports: [],
        })).includes('made of u(32)'), true)
        // R2: a comparison-narrowed int(0, ≤0xFFFF) is still a plain int leaf —
        // range never implies address-free seal; pack validation stays here.
        assertEq(assertError(checkPlain(packing([['x', u(32)]], string, x =>
            if_(lt(x, n(0x1_0000n)), seal(string, or(s1, shl(x, n(8n)))), seal(string, empty))
        ))).includes('address-free pack'), true)
        assertEq(assertError(checkPlain(packing([['x', u(16)]], string, x =>
            if_(le(x, n(0xffn)), seal(string, or(s1, shl(x, n(8n)))), seal(string, empty))
        ))).includes('address-free pack'), true)
    },
})
