/**
 * Proofs of the known bits of typed terms and of the patterns that they
 * prove, on words of this file's own: no runtime's layout is read here.
 *
 * @import { Module, Term, Type, Typed } from '../../types.ts'
 * @import { Known, Shapes } from './types.ts'
 */

import { assert, assertEq, assertError, assertOk } from '../../../asserts/module.f.js'
import { add, and, block, bool, br, fn, get, i, if_, int, let_, loop, n, next, or, shl, shr, trap, u, xor } from '../../module.f.js'
import { checkPlain } from '../module.f.js'
import { excludes, inside, isFree, isOwner, known, malformed, matches, ofRange, sameShapes, undeclared, unfree, unknown, unowned, untestable } from './module.f.js'

/** All 64 bits. @type {bigint} */
const all = 0xFFFF_FFFF_FFFF_FFFFn

/** A module of one function of `x: u(16)`, `w: u(64)`, `s: i(8)` and `c: bool`. @type {(result: Type, body: Term) => Module} */
const module = (result, body) => ({
    imports: [],
    functions: [['f', fn([['x', u(16)], ['w', u(64)], ['s', i(8)], ['c', bool]], result, body)]],
    exports: [],
})

/** The typed body of that function, as the checker answers it. @type {(result: Type, body: Term) => Typed} */
const typed = (result, body) => assertOk(checkPlain(module(result, body))).functions[0][1].body

/** What is known is as told. @type {(k: Known, told: Known) => void} */
const is = ([zero, one], [z, o]) => {
    assertEq(zero, z)
    assertEq(one, o)
}

const x = get('x')
const w = get('w')
const c = get('c')

/** The literals 1 and 2 and a local `t`, typed by hand as bytes: the checker binds no name twice, and this module reads a term that does. @type {Typed} */
const one = [u(8), ['lit', u(8), 1n]]

/** @type {Typed} */
const two = [u(8), ['lit', u(8), 2n]]

/** @type {Typed} */
const t8 = [u(8), ['get', 't']]

/** A tag of a word that holds two 16-bit fields at bits 8 and 24. @type {bigint} */
const tag = 0x7FF0_0000_0000_0028n

/** The pattern of that word: every bit but its fields'. @type {bigint} */
const mask = 0xFFFF_FF00_0000_00FFn

/** Shapes of a type of this file: an owner by its two low bits and its top twelve, and the word above as its `pair`. @type {Shapes} */
const shapes = {
    owners: [[0xFFF0_0000_0000_0003n, 0x7FF0_0000_0000_0002n]],
    free: [['pair', mask, tag], ['one', all, 0x7FF0_0000_0000_0010n]],
}

const of = /** @type {const} */ ({ variants: ['pair', 'one', 'ref'], bits: 64, owns: true })

/** The pair of two terms. @type {(a: Term, b: Term) => Term} */
const pair = (a, b) => or(or(n(tag), shl(a, n(8n))), shl(b, n(24n)))

/** Whether the term is provably a `pair`. @type {(body: Term) => boolean} */
const isPair = body => isFree(shapes, ['pair'], typed(u(64), body))

export const proof = {
    range: () => {
        // an exact value is known whole
        is(ofRange(5n, 5n), [all ^ 5n, 5n])
        is(ofRange(0n, 0n), [all, 0n])
        // of a range, the bits above the highest in which its ends differ
        is(ofRange(0n, 0xFFFFn), [all ^ 0xFFFFn, 0n])
        is(ofRange(0x100n, 0x1FFn), [all ^ 0x1FFn, 0x100n])
        // an integer that may be negative, or that needs more than 64 bits, is not known
        is(ofRange(-1n, 127n), unknown)
        is(ofRange(0n, all + 1n), unknown)
    },
    terms: () => {
        // a literal, and a literal that no word holds
        is(known(typed(u(64), n(tag))), [all ^ tag, tag])
        is(known([int(-1n, -1n), ['lit', int(-1n, -1n), -1n]]), unknown)
        is(known([['f64c'], ['lit', ['f64c'], 1]]), unknown)
        // a parameter by its type, and one that may be negative by nothing
        is(known(typed(u(16), x)), [all ^ 0xFFFFn, 0n])
        is(known(typed(i(8), get('s'))), unknown)
        // a value that is no integer
        is(known(typed(bool, c)), unknown)
        // or, and, and the two shifts
        is(known(typed(u(64), or(n(0xF0n), x))), [all ^ 0xFFFFn, 0xF0n])
        is(known(typed(u(64), and(w, n(0xF0n)))), [all ^ 0xF0n, 0n])
        is(known(typed(u(64), shl(x, n(8n)))), [all ^ 0xFF_FF00n, 0n])
        is(known(typed(u(64), shr(or(w, n(0xFF00n)), n(8n)))), [all ^ (all >> 8n), 0xFFn])
        // the counts at the edges of a word: 31, 32 and 63 are exact, and the checker refuses 64 before anything is known of it
        is(known(typed(u(64), shl(and(w, n(1n)), n(31n)))), [all ^ 0x8000_0000n, 0n])
        is(known(typed(u(64), shl(and(w, n(1n)), n(32n)))), [all ^ 0x1_0000_0000n, 0n])
        is(known(typed(u(64), shl(and(w, n(1n)), n(63n)))), [all ^ (1n << 63n), 0n])
        is(known(typed(u(64), or(shl(n(1n), n(63n)), shl(n(1n), n(31n))))), [all ^ 0x8000_0000_8000_0000n, 0x8000_0000_8000_0000n])
        is(known(typed(u(64), shr(w, n(63n)))), [all ^ 1n, 0n])
        assertEq(assertError(checkPlain(module(u(64), shl(n(2n), n(64n))))), 'f: shl of int(2, 2) by int(64, 64): a shift count is below 64')
        assertEq(assertError(checkPlain(module(u(64), shr(w, n(64n))))), 'f: shr of u(64) by int(64, 64): a shift count is below 64')
        assertEq(assertError(checkPlain(module(u(64), shl(w, n(1n))))).includes('needs more than one word'), true)
        assertEq(assertError(checkPlain(module(u(64), or(get('s'), n(1n))))).includes('a bit operator takes unsigned integers'), true)
        // a count that is a literal past a word, in a term typed by hand, is not read
        is(known([u(64), ['op', 'shl', [one, [u(8), ['lit', u(8), 64n]]]]]), unknown)
        // a shift by a count that is no literal is known by its type alone
        is(known(typed(u(64), shl(x, and(w, n(7n))))), [all ^ 0x7F_FFFFn, 0n])
        is(known(typed(u(64), shr(w, and(w, n(7n))))), unknown)
        // an operator that is not read, and one of one operand, by their types alone
        is(known(typed(u(64), xor(x, n(1n)))), [all ^ 0xFFFFn, 0n])
        is(known([u(8), ['op', 'or', [[u(8), ['get', 'q']]]]]), [all ^ 0xFFn, 0n])
        is(known([u(8), ['op', 'or', []]]), [all ^ 0xFFn, 0n])
        is(known([u(8), ['op', 'or', [one, one, one]]]), [all ^ 0xFFn, 0n])
        is(known(typed(int(0n, 0x1_FFFEn), add(x, x))), [all ^ 0x1_FFFFn, 0n])
        // a let binds what is known of its term, and the nearest binding of a name is read
        is(known(typed(u(64), let_('t', n(tag), t => or(t, shl(x, n(8n)))))), [all ^ tag ^ 0xFF_FF00n, tag])
        is(known([u(8), ['let', 't', one, [u(8), ['let', 't', two, t8]]]]), [all ^ 2n, 2n])
        is(known(typed(u(64), let_('t', n(1n), let_('r', n(2n), get('t'))))), [all ^ 1n, 1n])
        // a match knows what every arm that gives a value knows alike
        is(known(typed(u(64), if_(c, n(0x12n), n(0x16n)))), [all ^ 0x16n, 0x12n])
        is(known(typed(u(64), if_(c, n(0x12n), trap('no')))), [all ^ 0x12n, 0x12n])
        // an arm's binder hides a local of its name
        is(known([u(8), ['let', 't', one, [u(8), ['match', [bool, ['get', 'c']], [[['true'], 't', t8, ['true']], [['false'], null, t8, ['false']]]]]]]), [all ^ 0xFFn, 0n])
        is(known([u(8), ['let', 't', one, [u(8), ['match', [bool, ['get', 'c']], [[['true'], null, t8, ['true']], [['false'], null, t8, ['false']]]]]]]), [all ^ 1n, 1n])
        // a match of no arm that gives a value, a block and a loop are known by their types alone
        is(known([u(8), ['match', [bool, ['get', 'c']], []]]), [all ^ 0xFFn, 0n])
        is(known(typed(u(16), block('b', u(16), if_(c, br('b', x), n(tag & 0n))))), [all ^ 0xFFFFn, 0n])
        is(known(typed(u(16), loop('l', [['k', u(16), x]], k => if_(c, k, next('l', [['k', k]]))))), [all ^ 0xFFFFn, 0n])
    },
    patterns: () => {
        // every bit of the mask is known, and as the value has it
        assertEq(matches([all ^ tag, tag], [mask, tag]), true)
        assertEq(matches([0n, tag], [mask, tag]), false)
        assertEq(matches([all ^ tag ^ 8n, tag ^ 8n], [mask, tag]), false)
        // two patterns exclude each other by a bit that both read differently
        assertEq(excludes([mask, tag], [0xFFF0_0000_0000_0003n, 0x7FF0_0000_0000_0002n]), true)
        assertEq(excludes([0xFFn, 0x28n], [0xFF00n, 0x1200n]), false)
    },
    // Two declarations are one where their patterns are, in whatever order and however often a pattern is written,
    // and a declaration with no `made` says that a seal makes every owner.
    same: () => {
        /** @type {Shapes} */
        const a = { owners: [[0xF0n, 0x10n], [0xF0n, 0x20n]], made: [[0xF0n, 0x10n]], free: [['x', 0xFn, 1n], ['y', 0xFn, 2n]] }
        assert(sameShapes(a, a))
        assert(sameShapes(a, { owners: [[0xF0n, 0x20n], [0xF0n, 0x10n], [0xF0n, 0x20n]], made: [[0xF0n, 0x10n], [0xF0n, 0x10n]], free: [['y', 0xFn, 2n], ['x', 0xFn, 1n]] }))
        assert(sameShapes({ owners: a.owners, free: a.free }, { owners: a.owners, made: [[0xF0n, 0x20n], [0xF0n, 0x10n]], free: a.free }))
        assert(!sameShapes(a, { owners: a.owners, free: a.free }))
        assert(!sameShapes(a, { ...a, owners: [[0xF0n, 0x10n]] }))
        assert(!sameShapes({ ...a, owners: [[0xF0n, 0x10n]] }, a))
        assert(!sameShapes(a, { ...a, made: [[0xF0n, 0x20n]] }))
        assert(!sameShapes(a, { ...a, free: [['x', 0xFn, 1n]] }))
        assert(!sameShapes(a, { ...a, free: [['y', 0xFn, 1n], ['x', 0xFn, 2n]] }))
        assert(!sameShapes(a, { ...a, free: [['x', 0xFn, 1n], ['y', 0xFn, 3n]] }))
        assert(!sameShapes(a, { ...a, free: [['x', 0xFn, 1n], ['y', 0x1Fn, 2n]] }))
    },
    declarations: () => {
        assertEq(malformed(shapes, of), null)
        assertEq(malformed({ owners: [], free: [] }, { ...of, owns: false }), null)
        // a counted type with a variant that is not copy declares an owner, so no pattern of free is taken on trust
        assertEq(malformed({ owners: [], free: [['pair', 0n, 0n]] }, of), 'a counted type with a variant that is not copy declares an owner')
        // a pattern that reads no bit excludes no owner
        assertEq(malformed({ ...shapes, free: [['pair', 0n, 0n]] }, of), "pair's 0x0/0x0 does not exclude the owner 0xfff0000000000003/0x7ff0000000000002")
        assertEq(malformed({ ...shapes, free: [['two', mask, tag]] }, of), 'two is no variant of the type')
        // two variants may share no word, and one variant's patterns may
        assertEq(malformed({ ...shapes, free: [['pair', mask, tag], ['one', 0xFFn, 0x28n]] }, of), "pair's 0xffffff00000000ff/0x7ff0000000000028 does not exclude one's 0xff/0x28")
        assertEq(malformed({ ...shapes, free: [['pair', mask, tag], ['pair', 0xFFn, 0x28n]] }, of), null)
        assertEq(malformed({ ...shapes, free: [['pair', 0xFn, 0x10n]] }, of), 'the value of 0xf/0x10 sets a bit outside its mask')
        assertEq(malformed({ owners: [[1n << 32n, 0n]], free: [] }, { ...of, bits: 32 }), 'the mask of 0x100000000/0x0 does not fit 32 bits')
        assertEq(malformed({ owners: [[-1n, 0n]], free: [] }, of), 'the mask of 0x-1/0x0 does not fit 64 bits')
        // an owner that a seal makes is one that the type counts: its pattern is inside an owner's
        assertEq(malformed({ ...shapes, made: [[0xFFFF_0000_0000_0003n, 0x7FF9_0000_0000_0002n]] }, of), null)
        assertEq(malformed({ ...shapes, made: [] }, of), null)
        assertEq(malformed({ ...shapes, made: [[0xFFFF_0000_0000_0003n, 0xFFF9_0000_0000_0002n]] }, of), "the made owner 0xffff000000000003/0xfff9000000000002 is inside no owner's pattern")
        assertEq(malformed({ ...shapes, made: [[0x000F_0000_0000_0000n, 0x0009_0000_0000_0000n]] }, of), "the made owner 0xf000000000000/0x9000000000000 is inside no owner's pattern")
        assertEq(malformed({ ...shapes, made: [[0xFn, 0x10n]] }, of), 'the value of 0xf/0x10 sets a bit outside its mask')
        assert(inside([0xFFn, 0x12n], [0xFn, 0x2n]))
        assert(!inside([0xFn, 0x2n], [0xFFn, 0x12n]))
        assert(!inside([0xFFn, 0x13n], [0xFn, 0x2n]))
    },
    free: () => {
        // the tag with two fields at their places, whatever the fields came from
        assertEq(isPair(pair(x, x)), true)
        assertEq(isPair(pair(and(shr(w, n(8n)), n(0xFFFFn)), and(w, n(0xFFFFn)))), true)
        assertEq(isPair(n(tag)), true)
        // of a variant that the target does not hold
        assertEq(isFree(shapes, ['one'], typed(u(64), pair(x, x))), false)
        assertEq(isFree(shapes, ['one', 'pair'], typed(u(64), pair(x, x))), true)
        // with no tag nothing is known: the slices of a word, put back together
        assertEq(isPair(or(shl(and(shr(w, n(16n)), n(0xFFFF_FFFF_FFFFn)), n(16n)), and(w, n(0xFFFFn)))), false)
        assertEq(isPair(w), false)
        // a field wider than its place, and one at a wrong place, reach bits that the pattern reads
        assertEq(isPair(or(or(n(tag), shl(and(w, n(0x1_FFFFn)), n(8n))), shl(x, n(24n)))), true)
        assertEq(isPair(or(or(n(tag), shl(x, n(8n))), shl(and(w, n(0x1_FFFFn)), n(24n)))), false)
        assertEq(isPair(or(n(tag), shl(x, n(4n)))), false)
        assertEq(isPair(or(n(tag), x)), false)
        // arms that agree, and arms that do not
        assertEq(isPair(if_(c, pair(x, x), n(tag))), true)
        assertEq(isPair(if_(c, pair(x, x), w)), false)
        assertEq(isPair(if_(c, pair(x, x), n(0x7FF0_0000_0000_0010n))), false)
        // a 32-bit value in the word is known above its bits
        assertEq(isPair(or(n(tag), shl(and(w, n(0xFFFF_FFFFn)), n(8n)))), true)
    },
    owner: () => {
        // a tag with the two low bits of an owner, over an address of 32 and of 48 bits
        assertEq(isOwner(shapes, 0x7FF9_0000_0000_0002n, 32n), true)
        assertEq(isOwner(shapes, 0x7FF9_0000_0000_0002n, 48n), true)
        // a tag that is no owner's, no tag, and an address that fills the word
        assertEq(isOwner(shapes, 0x7FF9_0000_0000_0004n, 32n), false)
        assertEq(isOwner(shapes, 0n, 32n), false)
        assertEq(isOwner(shapes, 0x7FF9_0000_0000_0002n, 64n), false)
        assertEq(isOwner({ owners: [], free: [] }, 0x7FF9_0000_0000_0002n, 32n), false)
        // where the type names the owners that a seal makes, a new owner is one of those, and no other that it counts
        const strings = /** @type {const} */ ({ ...shapes, made: [[0xFFFF_0000_0000_0003n, 0x7FF9_0000_0000_0002n]] })
        assertEq(isOwner(strings, 0x7FF9_0000_0000_0002n, 32n), true)
        assertEq(isOwner(strings, 0x7FF8_0000_0000_0002n, 32n), false)
        assertEq(isOwner(shapes, 0x7FF8_0000_0000_0002n, 32n), true)
        assertEq(isOwner({ ...shapes, made: [] }, 0x7FF9_0000_0000_0002n, 32n), false)
        // a width that is no address's, and a tag with a bit in the address's place
        assertEq(isOwner(shapes, 0x7FF9_0000_0000_0002n, 3n), false)
        assertEq(isOwner(shapes, 0x7FF9_0000_0000_0002n, 65n), false)
        assertEq(isOwner(shapes, 0x7FF9_0000_0000_000An, 32n), false)
    },
    // a definition is asked through its own variants, carrier and hooks, and one that declares no shapes is asked nothing
    definitions: () => {
        const def = /** @type {const} */ ({ variants: ['pair', 'one', 'ref'], carrier: 'i64', dup: 'dup', drop: 'drop', shapes })
        const bare = /** @type {const} */ ({ variants: ['pair'], carrier: 'i32' })
        // a type's tests are of its variants and its carrier's 64 bits, and a type may declare none
        assertEq(untestable(bare), null)
        assertEq(untestable({ ...def, tests: [['pair', 3n, 1n, true], ['one', 3n, 1n, false]] }), null)
        assertEq(untestable({ ...bare, tests: [['pair', 3n, 1n, true]] }), 'a test reads a word of 64 bits')
        assertEq(untestable({ ...def, tests: [['pair', 3n, 1n, true], ['two', 3n, 1n, true]] }), 'two is no variant of the type')
        assertEq(untestable({ ...def, tests: [['pair', 1n << 64n, 0n, true]] }), 'the mask of 0x10000000000000000/0x0 does not fit 64 bits')
        assertEq(untestable({ ...def, tests: [['pair', 3n, 4n, true]] }), 'the value of 0x3/0x4 sets a bit outside its mask')
        assertEq(undeclared(def), null)
        assertEq(undeclared(bare), null)
        // a linear type's values are owners too, but no rule of a seal reads its shapes: a declaration on it is refused
        assertEq(undeclared({ ...bare, shapes: { owners: [], free: [] } }), 'the type is linear, and only the seal of a counted type reads shapes')
        assertEq(undeclared({ ...bare, shapes }), 'the type is linear, and only the seal of a counted type reads shapes')
        // a counted type owes an owner's pattern where a variant of it is not copy, and none where each is
        assertEq(undeclared({ ...def, copy: ['pair', 'one'], shapes: { owners: [], free: [] } }), 'a counted type with a variant that is not copy declares an owner')
        assertEq(undeclared({ ...def, copy: ['pair', 'one', 'ref'], shapes: { owners: [], free: [] } }), null)
        // a type of one hook is not this rule's to refuse: the checker refuses it by its hooks
        assertEq(undeclared({ variants: ['pair'], carrier: 'i64', drop: 'drop', shapes: { owners: [], free: [] } }), null)
        assertEq(undeclared({ variants: ['pair'], carrier: 'i64', dup: 'dup', shapes: { owners: [], free: [] } }), null)
        assertEq(undeclared({ ...def, shapes: { owners: [], free: [] } }), 'a counted type with a variant that is not copy declares an owner')
        assertEq(undeclared({ ...def, carrier: 'i32', shapes: { owners: [[1n << 32n, 0n]], free: [] } }), 'the mask of 0x100000000/0x0 does not fit 32 bits')
        const word = typed(u(64), pair(n(1n), n(2n)))
        assertEq(unfree(def, ['pair'], word), null)
        assertEq(unfree(bare, ['pair'], word), null)
        assertEq(unfree(def, ['one', 'ref'], word), 'its shapes hold no such word of one or ref without an address')
        assertEq(unowned(def, 0x7FF9_0000_0000_0002n, 32n), null)
        assertEq(unowned(bare, 0n, 32n), null)
        assertEq(unowned(def, 1.5, 32n), 'its shapes hold no owner of the tag 1.5 over 32 bits of address')
        assertEq(unowned(def, 0x7FF9_0000_0000_0004n, 48n), 'its shapes hold no owner of the tag 0x7ff9000000000004 over 48 bits of address')
    },
}
