import { assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { mapGet, mapHas } from '../../../types/map/module.f.js'
import { f64, fn, lit } from '../../module.f.js'
import { firstRound, limitIn, loweringOf, madeName, verdict } from './module.f.js'

const f = fn([], f64, lit(f64, 1))

const g = fn([], f64, lit(f64, 2))

export const proof = {
    // The first round lowers everything at the one limit.
    first: () => {
        const { inlineLimit, reuse } = loweringOf(100, firstRound)
        assertEq(inlineLimit('a'), 100)
        assertEq(reuse('a'), undefined)
    },
    // An export's body is made under its own name, and linked in its bracket.
    madeName: () => {
        assertEq(madeName('bracket.body.main'), 'main')
        assertEq(madeName('main'), 'main')
    },
    // Where nothing passes the budget, the build is done: a size at the budget does not pass it.
    done: () => assertStructurallySame(verdict(100, 10, firstRound, [['a', f]], [['a', 10], ['b', 3]]), ['done']),
    // A function over the budget is lowered again, alone, with half its limit, and the others are kept as they were made.
    again: () => {
        const next = verdict(101, 10, firstRound, [['a', f], ['main', g]], [['a', 11], ['bracket.body.main', 12], ['b', 3]])
        assertEq(next[0], 'again')
        if (next[0] !== 'again') { return }
        const [, over, round] = next
        assertStructurallySame(over, [['a', 11], ['main', 12]])
        const { inlineLimit, reuse } = loweringOf(101, round)
        assertEq(inlineLimit('a'), 50)
        assertEq(inlineLimit('main'), 50)
        assertEq(inlineLimit('b'), 101)
        assertEq(reuse('a'), undefined)
        assertEq(mapHas(round.again, 'main'), true)
        // The round after it halves again from where the function is, keeps what is not over, and lowers again only what is.
        const third = verdict(101, 10, round, [['a', g]], [['a', 11], ['bracket.body.main', 9]])
        assertEq(third[0], 'again')
        if (third[0] !== 'again') { return }
        assertEq(limitIn(101, third[2])('a'), 25)
        assertEq(limitIn(101, third[2])('main'), 50)
        assertEq(mapGet(third[2].made, 'a'), g)
        assertEq(loweringOf(101, third[2]).reuse('main'), g)
        assertEq(loweringOf(101, third[2]).reuse('a'), undefined)
    },
    // A function that passes the budget with nothing more to outline stops the build: at the limit 0, or where the lowering did not make it.
    stuck: () => {
        assertStructurallySame(verdict(0, 10, firstRound, [['a', f]], [['a', 11]]), ['stuck', 'a'])
        assertStructurallySame(verdict(100, 10, firstRound, [['a', f]], [['a', 9], ['runtime', 11]]), ['stuck', 'runtime'])
        // A limit of 1 halves to 0, and the round after is stuck.
        const next = verdict(1, 10, firstRound, [['a', f]], [['a', 11]])
        assertEq(next[0], 'again')
        if (next[0] !== 'again') { return }
        assertStructurallySame(verdict(1, 10, next[2], [['a', f]], [['a', 11]]), ['stuck', 'a'])
    },
}
