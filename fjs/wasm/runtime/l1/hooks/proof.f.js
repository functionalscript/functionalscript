import { assert, assertEq, assertStructurallySame } from '../../../../asserts/module.f.js'
import { runtime } from '../../../../js/runtime/module.f.js'
import { entry, hasEntry } from '../../../../types/object/entry/module.f.js'
import { structEq } from '../../../../types/object/struct_eq/module.f.js'
import { structurallySame } from '../../../../types/object/structurally_same/module.f.js'
import { empty } from '../../../../types/ref_map/module.f.js'
import { error } from '../error/module.f.js'
import { inOperator, entry as l1Entry, hasEntry as l1HasEntry, refMapRead, refMapWrite, structEq as l1StructEq, tryFold } from './module.f.js'
import { f } from '../testlib.f.js'

/** A fold step that adds the item to the state. @type {(x: unknown, s: unknown) => readonly [boolean, unknown]} */
const sum = (x, s) => [false, /** @type {number} */ (s) + /** @type {number} */ (x)]

/** A fold step that stops at the first item above 2, else counts. @type {(x: unknown, s: unknown) => readonly [boolean, unknown]} */
const firstBig = (x, s) => /** @type {number} */ (x) > 2 ? [true, ['found', x, s]] : [false, /** @type {number} */ (s) + 1]

/** A fold's completion that tags its last state. @type {(s: unknown) => unknown} */
const done = s => ['done', s]

/** A fold step that appends the item to the state. @type {(x: unknown, s: unknown) => readonly [boolean, unknown]} */
const collect = (x, s) => [false, [.../** @type {unknown[]} */ (s), x]]

export const proof = {
    // `entry` and `hasEntry` answer what the language's helpers answer: a
    // missing key and a key holding `undefined` both read `undefined`, and
    // only `hasEntry` tells them apart.
    entryHelpers: () => {
        const receivers = /** @type {readonly unknown[]} */ ([
            [], [1, undefined, 'x'], '', 'ab', '\u{1F600}', {}, { a: 1, u: undefined, 0: 2 }, { 1: 'b', a: 2, 0: 'a' },
            0, 1, true, 0n, 1n, f,
        ])
        const keys = /** @type {readonly unknown[]} */ ([
            0, 1, 2, -0, 1.5, -1, '0', '1', '01', '-1', 'a', 'u', 'length', '', [0], { toString: () => 'a' }, true, null, undefined,
        ])
        for (const r of receivers) {
            for (const k of keys) {
                const name = `${String(r)} ${String(k)}`
                assert(structurallySame(l1Entry(r, k), entry(r, k)), name)
                assertEq(l1HasEntry(r, k), hasEntry(r, k), name)
            }
        }
        const held = /** @type {const} */ ({ u: undefined })
        assertEq(l1Entry(held, 'u'), undefined)
        assertEq(l1HasEntry(held, 'u'), true)
        assertEq(l1HasEntry(held, 'v'), false)
    },
    // `inOperator` answers what the common runtime's `in` body answers, and
    // throws its text (in `throw` below) of a value that is not an object,
    // an array or a function.
    inOperator: () => {
        const receivers = /** @type {readonly unknown[]} */ ([[], [1, undefined, 'x'], {}, { a: 1, u: undefined, 0: 2 }, { length: 0 }, f])
        for (const r of receivers) {
            for (const k of ['a', 'u', '0', '1', '2', 'length', '']) {
                assertEq(inOperator(k, r), runtime.in(k, r), `${String(r)} ${k}`)
            }
        }
        assertEq(error.inNotAnObject, 'in: not an object')
    },
    // `structEq` answers what the language's helper answers: `0` is not `-0`, `NaN` is itself, keys are equal in
    // order, a missing key differs from `undefined`, and functions are equal by identity.
    structEq: () => {
        const g = () => 1
        const values = /** @type {readonly (() => unknown)[]} */ ([
            () => undefined, () => null, () => 0, () => -0, () => NaN, () => 'a', () => 1n, () => f, () => g, () => [], () => ({}),
            () => [undefined], () => [0], () => [-0], () => [NaN], () => [f], () => ['a', 1n], () => ({ 0: 0 }), () => ({ a: 1, b: 2 }),
            () => ({ b: 2, a: 1 }), () => ({ a: undefined }), () => ({ b: undefined }), () => [[1, [2, {}]], { a: [3] }, 4],
            () => [[1, [2, {}]], { a: [3] }, 5], () => [[1, [2, []]], { a: [3] }, 4], () => [[1, [2, {}]], { a: [3, 3] }, 4],
        ])
        for (const a of values) {
            for (const b of values) { assertEq(l1StructEq(a(), b()), structEq(a(), b()), `${a.toString()} ${b.toString()}`) }
        }
    },
    // A map read and set through `refMapRead` and `refMapWrite` answers as the reference map of
    // `fjs/types/ref_map` does, each older map unchanged, as a program's `refMap` calls them.
    refMap: () => {
        /** @type {(root: unknown) => (key: unknown, value?: unknown) => readonly [unknown, unknown]} */
        const mapOf = root => {
            /** @type {(key: unknown, value?: unknown) => readonly [unknown, unknown]} */
            const self = (key, value) => [refMapRead(root, key), value === undefined ? self : mapOf(refMapWrite(root, key, value))]
            return self
        }
        /** @type {readonly unknown[]} */
        let keys = [f]
        // keys whose lengths, their addresses on a JavaScript host, are in different eights take each child of a node,
        // and those of one length make a list
        for (let i = 0; i < 40; i = i + 1) { keys = [...keys, i % 2 === 0 ? ' '.repeat(i * 2).split('') : { i, ...i % 3 === 0 ? { j: 0 } : {} }] }
        /** @type {readonly unknown[]} */
        const primitives = [undefined, null, true, 0, 'a', 1n]
        const first = mapOf(undefined)
        let ours = first
        /** @type {import('../../../../types/ref_map/types.ts').RefMap} */
        let theirs = empty
        /** @type {(m: (key: unknown, value?: unknown) => readonly [unknown, unknown], key: unknown) => unknown} */
        const read = (m, key) => m(key)[0]
        for (let j = 0; j < keys.length; j = j + 1) {
            const key = keys[Number(j)]
            const [mine, next] = ours(key, j)
            const [other, after] = theirs(/** @type {never} */ (key), j)
            assertEq(mine, other)
            ours = /** @type {typeof ours} */ (next)
            theirs = after
            // a key set again keeps its value in the map before
            const [again, sets] = ours(keys[Number(j >> 1)], `${j}`)
            assertEq(again, theirs(/** @type {never} */ (keys[Number(j >> 1)]))[0])
            assertEq(read(/** @type {typeof ours} */ (sets), keys[Number(j >> 1)]), `${j}`)
        }
        for (let j = 0; j < keys.length; j = j + 1) {
            const key = keys[Number(j)]
            assertEq(read(ours, key), j)
            assertEq(read(first, key), undefined)
            assertEq(read(ours, [j]), undefined)
        }
        for (const p of primitives) { assertEq(read(ours, p), undefined) }
        // a read answers the map it reads
        assertEq(ours(f)[1], ours)
    },
    // `tryFold` answers as the common runtime's body: a stop's result at once, else `complete` of the last state.
    tryFold: () => {
        assertStructurallySame(tryFold(sum, done, [1, 2, 3], 0), ['done', 6])
        assertStructurallySame(tryFold(firstBig, done, [1, 5, 7], 0), ['found', 5, 1])
        assertStructurallySame(tryFold(firstBig, done, [], 9), ['done', 9])
        assertStructurallySame(tryFold(collect, done, 'a\u{1F600}', []), ['done', ['a', '\u{1F600}']])
        // a truthy tag stops, as the runtime's `if` reads it
        assertEq(tryFold(() => [1, 'one'], done, [0], 0), 'one')
    },
    // Each throw is JavaScript's, with NaNVM's text.
    throw: {
        entryUndefined: () => { l1Entry(undefined, 'a') },
        refMapKey: () => { refMapWrite(undefined, 1, 'a') },
        tryFoldSource: () => { tryFold(f, f, 1, 0) },
        tryFoldStep: () => { tryFold(1, f, [1], 0) },
        entryNull: () => { l1Entry(null, 'a') },
        hasEntryNull: () => { l1HasEntry(null, 'a') },
        entryKey: () => { l1Entry({}, { toString: () => ({}), valueOf: () => ({}) }) },
        // `in` of a value that is not an object, an array or a function
        inString: () => { inOperator('length', 'ab') },
        inNull: () => { inOperator('a', null) },
    },
}
