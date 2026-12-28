/**
 * Proofs of the shapes that a sealed type declares
 * ([declared-shapes.md](../../../doc/sasha-gil/ir/declared-shapes.md)),
 * beside [proof.f.js](./proof.f.js), which holds the rest of the
 * checker's: a declaration is well formed, and a seal that the rules of
 * today take is taken only where the declared shapes hold its word too.
 *
 * @import { Module, SealedDef, Shapes, Term, Type } from '../types.ts'
 */

import { assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { call, countsBits, fn, int, make, n, only, or, seal, sealed, signature, u, unit } from '../module.f.js'
import { checkPlain } from './module.f.js'

/** A counted type of two variants, which its module defines. */
const word = sealed('W', 'word')

/** `word` narrowed to its strings. */
const text = only(word, 'string')

/** The one-unit short string's tag, and the two-unit one's. */
const s1 = /** @type {const} */ (0x7FF0_0000_0000_0018n)

const s2 = /** @type {const} */ (0x7FF0_0000_0000_0028n)

/** A dynamic reference's tag. */
const ref = /** @type {const} */ (0x7FF9_0000_0000_0002n)

/** The shapes of `word`: an owner is a dynamic reference, and a string with no address is the one-unit short string. @type {Shapes} */
const shapes = {
    owners: [[0xFFF0_0000_0000_0003n, 0x7FF0_0000_0000_0002n]],
    free: [['string', 0xFFFF_FFFF_FF00_00FFn, s1]],
}

/** An interface whose `fresh` answers a new owner's bits. */
const cells = /** @type {const} */ (['Cells', {
    abi: 'test:cells',
    types: [],
    functions: [['fresh', countsBits('new', signature([['n', u(8)]], u(32)))]],
}])

/** The bits of a new owner. */
const fresh = call('Cells', 'fresh', [n(8n)])

/** A module that defines `word` with the shapes `s`, if any, and a function `f` of the result `t`. @type {(s: Shapes | undefined, t: Type, body: Term) => Module} */
const defining = (s, t, body) => ({
    imports: [cells],
    defines: {
        name: 'W',
        types: [['word', { variants: ['string', 'block'], kind: 'tag', carrier: 'i64', dup: 'dup', drop: 'drop', ...(s === undefined ? {} : { shapes: s }) }]],
    },
    functions: [
        ['tag', fn([['v', word]], int(0n, 1n), () => n(0n))],
        ['dup', fn([['b', u(64)]], u(64), b => b)],
        ['drop', fn([['b', u(64)]], unit, () => make([]))],
        ['f', fn([], t, () => body)],
    ],
    exports: [],
})

/** Whether the checker takes `f`. @type {(s: Shapes | undefined, t: Type, body: Term) => boolean} */
const takes = (s, t, body) => { assertOk(checkPlain(defining(s, t, body))); return true }

/** Why the checker refuses the module. @type {(s: Shapes | undefined, t: Type, body: Term) => string} */
const why = (s, t, body) => assertError(checkPlain(defining(s, t, body)))

/** A module that defines `word` as `def` with the hooks `hooks`, and uses no value of it. @type {(def: Omit<SealedDef, 'variants' | 'carrier'>, hooks: readonly string[]) => Module} */
const hookedWord = (def, hooks) => ({
    imports: [],
    defines: { name: 'W', types: [['word', { variants: ['string', 'block'], carrier: 'i64', ...def }]] },
    functions: [
        ['tag', fn([['v', word]], int(0n, 1n), () => n(0n))],
        ...(hooks.includes('dup') ? [/** @type {const} */ (['dup', fn([['b', u(64)]], u(64), b => b)])] : []),
        ...(hooks.includes('drop') ? [/** @type {const} */ (['drop', fn([['b', u(64)]], unit, () => make([]))])] : []),
    ],
    exports: [],
})

/** `word` over a carrier of 32 bits, whose one owner has the tag 1, sealed from a word of 64 bits. @type {(body: Term) => Module} */
const narrowWord = body => ({
    imports: [['Cells', { abi: 'test:cells', types: [], functions: [['wide', countsBits('new', signature([['n', u(8)]], u(64)))]] }]],
    defines: { name: 'W', types: [['word', { variants: ['string', 'block'], kind: 'tag', carrier: 'i32', dup: 'dup', drop: 'drop', shapes: { owners: [[7n, 1n]], free: [] } }]] },
    functions: [
        ['tag', fn([['v', word]], int(0n, 1n), () => n(0n))],
        ['dup', fn([['b', u(32)]], u(32), b => b)],
        ['drop', fn([['b', u(32)]], unit, () => make([]))],
        ['f', fn([], word, () => body)],
    ],
    exports: [],
})

export const proof = {
    // a type's tests are well formed, or the module that defines it is refused
    tests: () => {
        assertOk(checkPlain(hookedWord({ kind: 'tag', tests: [['string', 3n, 0n, true]] }, [])))
        assertEq(assertError(checkPlain(hookedWord({ kind: 'tag', tests: [['text', 3n, 0n, true]] }, []))), "W.word's tests: text is no variant of the type")
        // and so is one that imports it, whose emitters would read them
        /** @type {(def: SealedDef) => Module} */
        const importing = def => ({ imports: [['W', { abi: 'test:w', types: [['word', def]], functions: [] }]], functions: [], exports: [] })
        assertOk(checkPlain(importing({ variants: ['string'], carrier: 'i64', tests: [['string', 3n, 0n, true]] })))
        assertEq(assertError(checkPlain(importing({ variants: ['string'], carrier: 'i32', tests: [['string', 1n, 0n, true]] }))), "W: word's tests: a test reads a word of 64 bits")
    },
    // a pack that the rule of today takes is taken where the shapes hold its word, and refused where they do not
    packs: () => {
        assertEq(takes(shapes, text, seal(text, n(s1))), true)
        assertEq(takes(undefined, text, seal(text, n(s2))), true)
        assertEq(why(shapes, text, seal(text, n(s2))), 'f: seal of word.only(string): its shapes hold no such word of string without an address')
    },
    // a new owner's word is one of the declared owners, by its tag and with none
    owners: () => {
        assertEq(takes(shapes, word, seal(word, or(n(ref), fresh))), true)
        assertEq(takes(undefined, word, seal(word, fresh)), true)
        assertEq(takes(undefined, word, seal(word, or(n(4n), fresh))), true)
        assertEq(why(shapes, word, seal(word, or(n(4n), fresh))), 'f: seal of word: its shapes hold no owner of the tag 0x4 over 32 bits of address')
        assertEq(why(shapes, word, seal(word, fresh)), 'f: seal of word: its shapes hold no owner of the tag 0x0 over 32 bits of address')
    },
    // an owner with no tag is taken where the type's own patterns hold it: the rule reads the declaration and knows
    // no layout of a NaN box
    untagged: () => {
        /** An owner is an address of 32 bits, aligned to 8, and nothing above it. @type {Shapes} */
        const plain = { owners: [[0xFFFF_FFFF_0000_0007n, 0n]], free: [] }
        assertEq(takes(plain, word, seal(word, fresh)), true)
        assertEq(why(plain, word, seal(word, or(n(ref), fresh))), 'f: seal of word: its shapes hold no owner of the tag 0x7ff9000000000002 over 32 bits of address')
        assertEq(why(plain, word, seal(word, or(n(4n), fresh))), 'f: seal of word: its shapes hold no owner of the tag 0x4 over 32 bits of address')
        // a tag in the address's three low bits, where the patterns name it
        assertEq(takes({ owners: [[0xFFFF_FFFF_0000_0007n, 4n]], free: [] }, word, seal(word, or(n(4n), fresh))), true)
    },
    // what a type owes by its hooks, through the whole checker: a linear type declares no shapes, a counted type
    // whose variants are all copy owes no owner, and a type of one hook is refused by its hooks
    resources: () => {
        const none = /** @type {const} */ ({ owners: [], free: [] })
        const linear = /** @type {const} */ ("W.word's shapes: the type is linear, and only the seal of a counted type reads shapes")
        assertOk(checkPlain(hookedWord({ kind: 'tag' }, [])))
        assertEq(assertError(checkPlain(hookedWord({ kind: 'tag', shapes: none }, []))), linear)
        assertEq(assertError(checkPlain(hookedWord({ kind: 'tag', shapes }, []))), linear)
        assertOk(checkPlain(hookedWord({ kind: 'tag', dup: 'dup', drop: 'drop', copy: ['string', 'block'], shapes: none }, ['dup', 'drop'])))
        assertEq(assertError(checkPlain(hookedWord({ kind: 'tag', dup: 'dup', drop: 'drop', copy: ['string'], shapes: none }, ['dup', 'drop']))),
            "W.word's shapes: a counted type with a variant that is not copy declares an owner")
        assertEq(assertError(checkPlain(hookedWord({ kind: 'tag', dup: 'dup', shapes: none }, ['dup']))), 'W.word names a dup and no drop, and a counted type names both')
        assertEq(assertError(checkPlain(hookedWord({ kind: 'tag', drop: 'drop', shapes: none }, ['drop']))), 'W.word names a drop and no dup, and a counted type names both')
        assertEq(assertError(checkPlain(hookedWord({ kind: 'tag', drop: 'drop', shapes }, ['drop']))), 'W.word names a drop and no dup, and a counted type names both')
    },
    // bits that the carrier does not hold are refused as they were before a type declared shapes, ahead of the shapes
    order: () => {
        const wide = call('Cells', 'wide', [n(8n)])
        assertEq(assertError(checkPlain(narrowWord(seal(word, wide)))), 'f: seal of u(64): word is made of u(32)')
        assertEq(assertError(checkPlain(narrowWord(seal(word, or(n(1n), wide))))), 'f: seal of u(64): word is made of u(32)')
    },
    // a declaration that is not well formed is refused with the type that makes it
    declarations: () => {
        assertEq(why({ ...shapes, free: [['string', 0n, 0n]] }, text, seal(text, n(s1))), "W.word's shapes: string's 0x0/0x0 does not exclude the owner 0xfff0000000000003/0x7ff0000000000002")
        assertEq(why({ owners: [], free: [] }, text, seal(text, n(s1))), "W.word's shapes: a counted type with a variant that is not copy declares an owner")
    },
}
