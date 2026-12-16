/**
 * @import { Result } from '../../../../types/result/types.ts'
 * @import { State } from './types.ts'
 */

import { mapGet } from '../../../../types/map/module.f.js'
import { assertEq, assertError, assertOk, assertStructurallySame } from '../../../../asserts/module.f.js'
import { begin, builders, cellOf, dropCell, dropOwned, dupCell, empty, hold, keep, live, newCell, ownKept, pin, pinKept, push, pushAll, pushProperty, recover, seal, take } from './module.f.js'

/** A state with cells of `values`, in order, each with one owner. @type {(values: readonly unknown[]) => State} */
const withCells = values => values.reduce((/** @type {State} */ s, v) => newCell(s, v)[0], empty)

/** The count of cell `h`. @type {(s: State, h: bigint) => number} */
const countOf = (s, h) => assertOk(cellOf(s, h)).count

/** The kept count of cell 0. @type {(s: State) => number | undefined} */
const mapGetKept = s => mapGet(s.kept, 0n)

/** The state that `r` answers. @type {(r: Result<State, string>) => State} */
const next = r => assertOk(r)

export const proof = /** @type {const} */ ({
    /** A count that `own` answered is kept until the host drops it: `recover` leaves it, a second drop is not kept. */
    owned: () => {
        const [s0, h] = newCell(empty, 'f')
        const s1 = ownKept(s0, h)
        assertEq(mapGetKept(s1), 1)
        const [s2, freed] = recover(s1)
        assertEq(freed.length, 0)
        assertEq(countOf(s2, h), 1)
        // two counts that `own` answered: the first drop leaves one kept
        const s3a = ownKept(next(dupCell(s2, h)), h)
        assertEq(mapGetKept(s3a), 2)
        const s3b = dropOwned(s3a, h)
        assertEq(mapGetKept(s3b), 1)
        const s3 = dropOwned(next(dupCell(s3b, h)), h)
        assertEq(mapGetKept(s3), undefined)
        assertEq(dropOwned(s3, h), s3)
        assertEq(recover(s3)[1].length, 1)
    },
    /** The last count of a cell, given back by another than the host, ends the owners that `own` answered: none stays kept. */
    ownedGiven: () => {
        const [s0, h] = newCell(empty, 'f')
        const s1 = ownKept(s0, h)
        assertEq(live(s1).length, 0)
        const s2 = next(dropCell(s1, h))
        assertEq(mapGet(s2.owned, h), undefined)
        assertEq(mapGetKept(s2), undefined)
        assertEq(live(s2).length, 0)
        // a cell that `keep` kept as well: its kept count stays, so `live` lists it gone
        const s3 = next(dropCell(ownKept(next(dupCell(keep(withCells(['g'])), 0n)), 0n), 0n))
        assertEq(mapGetKept(s3), 2)
        const s4 = next(dropCell(s3, 0n))
        assertEq(mapGetKept(s4), 1)
        assertEq(live(s4).length, 1)
    },
    /** A cell has one owner at first; dup adds one; the last drop frees it. */
    cells: () => {
        const [s0, h] = newCell(empty, 'x')
        assertEq(h, 0n)
        assertEq(newCell(s0, 'y')[1], 1n)
        assertEq(assertOk(cellOf(s0, h)).value, 'x')
        const s1 = next(dupCell(s0, h))
        assertEq(countOf(s1, h), 2)
        const s2 = next(dropCell(s1, h))
        assertEq(countOf(s2, h), 1)
        const s3 = next(dropCell(s2, h))
        assertEq(assertError(cellOf(s3, h)), 'fjs:l0 host: not a handle')
        assertEq(assertError(dupCell(s3, h)), 'fjs:l0 host: not a handle')
        assertEq(assertError(dropCell(s3, h)), 'fjs:l0 host: not a handle')
        // a freed handle is not reused
        assertEq(newCell(s3, 'z')[1], 1n)
    },
    /** `keep` measures from now: `live` lists what changed, with 0 for a kept cell that is gone. */
    kept: () => {
        const s0 = keep(withCells(['a', 'b', 'c']))
        assertStructurallySame(live(s0), [])
        const s1 = next(dropCell(next(dupCell(newCell(s0, 'd')[0], 0n)), 1n))
        assertStructurallySame(live(s1), [[0n, 2], [3n, 1], [1n, 0]])
        // keep again: what is kept now is the new count, and a gone cell's kept count stays until it comes back
        assertStructurallySame(live(keep(s1)), [[1n, 0]])
    },
    /** `recover` gives each cell back its kept count, frees the rest, and drops the held value and the builders. */
    recover: () => {
        const s0 = keep(withCells(['a', 'b']))
        const s1 = next(dupCell(next(dupCell(newCell(s0, 'c')[0], 0n)), 0n))
        const s2 = next(hold(begin(s1, 'array', 1)[0], 'e'))
        const [s3, freed] = recover(s2)
        assertStructurallySame(freed, [[0n, 2], [2n, 1]])
        assertEq(countOf(s3, 0n), 1)
        assertEq(countOf(s3, 1n), 1)
        assertError(cellOf(s3, 2n))
        assertEq(s3.held, null)
        assertStructurallySame(builders(s3), [])
        assertStructurallySame(live(s3), [])
        // a cell at or under its kept count is left
        assertStructurallySame(recover(next(dropCell(s0, 0n)))[1], [])
    },
    /** A pin raises a cell's kept count, so that `recover` leaves the owner it holds; the last unpin forgets it. */
    pins: () => {
        const s0 = keep(withCells(['a']))
        const s1 = next(dupCell(s0, 0n))
        const pinned = pinKept(s1, 0n, 1)
        assertStructurallySame(recover(pinned)[1], [])
        assertStructurallySame(live(pinKept(pinKept(s0, 0n, 1), 0n, -1)), [])
        assertStructurallySame(live(pinKept(s0, 0n, -1)), [[0n, 1]])
        assertStructurallySame(live(pinKept(empty, 5n, 1)), [[5n, 0]])
    },
    /** A reference counts once however many pinned values reach it: its first pin raises the kept count, its last lowers it. */
    references: () => {
        const s0 = keep(withCells(['a']))
        const s1 = pin(pin(s0, 'h:0', 0n, 1), 'g:1', 0n, 1)
        const s2 = pin(s1, 'h:0', 0n, 1)
        assertEq(mapGetKept(s2), 3)
        const s3 = pin(s2, 'h:0', 0n, -1)
        assertEq(mapGetKept(s3), 3)
        const s4 = pin(pin(s3, 'h:0', 0n, -1), 'g:1', 0n, -1)
        assertStructurallySame(live(s4), [])
    },
    /** An array builder takes its items one by one or all at once, up to its length, and seals once full. */
    arrays: () => {
        const [s0, b] = begin(empty, 'array', 3)
        assertEq(b, 0)
        assertEq(begin(s0, 'object', 0)[1], 1)
        const s1 = assertOk(push(s0, b))(1)
        const s2 = assertOk(assertOk(pushAll(s1, b))([2, 3]))
        assertStructurallySame(builders(s2), [0])
        assertEq(assertError(push(s2, b)), 'fjs:l0 host: push past the length of a builder')
        assertEq(assertError(assertOk(pushAll(s1, b))([2, 3, 4])), 'fjs:l0 host: push_all past the length of a builder')
        assertEq(assertError(assertOk(pushAll(s1, b))('23')), 'fjs:l0 host: push_all of a value that is not an array')
        assertEq(assertError(seal(s1, b)), 'fjs:l0 host: seal of a builder that is not full')
        const [s3, value] = assertOk(seal(s2, b))
        assertStructurallySame(value, [1, 2, 3])
        assertStructurallySame(builders(s3), [])
        assertEq(assertError(seal(s3, b)), 'fjs:l0 host: not a builder')
        assertEq(assertError(push(s3, b)), 'fjs:l0 host: not a builder')
        assertEq(assertError(pushAll(s3, b)), 'fjs:l0 host: not a builder')
        assertEq(assertError(pushProperty(s3, b)), 'fjs:l0 host: not a builder')
        assertEq(assertError(pushProperty(s0, b)), 'fjs:l0 host: push_property of an array builder')
    },
    /** An object builder takes string keys; a repeated key keeps its first position and its last value. */
    objects: () => {
        const [s0, b] = begin(empty, 'object', 3)
        assertEq(assertError(push(s0, b)), 'fjs:l0 host: push of an object builder')
        assertEq(assertError(pushAll(s0, b)), 'fjs:l0 host: push_all of an object builder')
        assertEq(assertError(assertOk(pushProperty(s0, b))(1)), 'fjs:l0 host: push_property of a key that is not a string')
        /** @type {(s: State, key: string, value: unknown) => State} */
        const put = (s, key, value) => assertOk(assertOk(pushProperty(s, b))(key))(value)
        const s1 = put(put(put(s0, 'a', 1), 'b', 2), 'a', 3)
        assertEq(assertError(pushProperty(s1, b)), 'fjs:l0 host: push_property past the length of a builder')
        const value = assertOk(seal(s1, b))[1]
        assertStructurallySame(Object.entries(/** @type {object} */ (value)), [['a', 3], ['b', 2]])
    },
    /** One value is held at a time; `take` gives it back and clears it. */
    held: () => {
        assertStructurallySame(take(empty), [empty, null])
        const s0 = next(hold(empty, 'e'))
        assertEq(assertError(hold(s0, 'f')), 'fjs:l0 host: a throw after a throw')
        const [s1, held] = take(s0)
        assertStructurallySame(held, ['e'])
        assertEq(s1.held, null)
        // undefined is a value that a throw holds too
        assertStructurallySame(take(next(hold(empty, undefined)))[1], [undefined])
    },
})
