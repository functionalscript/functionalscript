import { assert } from '../../../../asserts/module.f.js'
import { caseIgnorable, cased, lowerRuns, lowerSpecialMaps, lowerSpecialPoints, upperRuns, upperSpecialMaps, upperSpecialPoints } from './gen.module.f.js'

/** @type {(xs: readonly number[]) => boolean} */
const ascending = xs => xs.slice(1).every((x, i) => (xs.at(i) ?? x) < x)

/** @type {<T>(rows: readonly (readonly T[])[]) => boolean} */
const inRows = rows => rows.length > 0 && rows.slice(0, -1).every(row => row.length === 64) && (rows.at(-1)?.length ?? 0) > 0

/** Pairs `start, end`, each with `start <= end` and before the next pair's start. @type {(xs: readonly number[]) => boolean} */
const apart = xs => xs.every((x, i) => i % 2 === 0 ? x <= (xs.at(i + 1) ?? -1) : x < (xs.at(i + 1) ?? Infinity))

/** Each run's `start` and `end`, then the next run's. @type {(rows: readonly (readonly number[])[]) => readonly number[]} */
const runBounds = rows => {
    const xs = rows.flatMap(row => row)
    return xs.flatMap((x, i) => i % 4 < 2 ? [x] : [])
}

/** Each run's step divides its length, and its `start + delta` is a code point. @type {(rows: readonly (readonly number[])[]) => boolean} */
const runsFit = rows => {
    const xs = rows.flatMap(row => row)
    return xs.every((x, i) => i % 4 !== 0 || (() => {
        const end = xs.at(i + 1) ?? -1
        const delta = xs.at(i + 2) ?? 0
        const step = xs.at(i + 3) ?? 0
        return x <= end && step > 0 && (end - x) % step === 0 && x + delta >= 0 && end + delta <= 0x10_FFFF
    })())
}

export const proof = {
    // The tables are rows of 64, so that no literal is long: the last row may be shorter, but not empty.
    rows: () => {
        for (const rows of [upperRuns, lowerRuns, upperSpecialPoints, lowerSpecialPoints, cased, caseIgnorable]) { assert(inRows(rows)) }
        assert(inRows(upperSpecialMaps) && inRows(lowerSpecialMaps))
        assert(upperRuns.flatMap(row => row).length % 4 === 0 && lowerRuns.flatMap(row => row).length % 4 === 0)
        assert(cased.flatMap(row => row).length % 2 === 0 && caseIgnorable.flatMap(row => row).length % 2 === 0)
    },
    // A binary search reads them: runs and ranges sorted and apart, special points sorted, one map each.
    sorted: () => {
        assert(apart(runBounds(upperRuns)) && apart(runBounds(lowerRuns)))
        assert(runsFit(upperRuns) && runsFit(lowerRuns))
        assert(ascending(upperSpecialPoints.flatMap(row => row)) && ascending(lowerSpecialPoints.flatMap(row => row)))
        assert(upperSpecialPoints.flatMap(row => row).length === upperSpecialMaps.flatMap(row => row).length)
        assert(lowerSpecialPoints.flatMap(row => row).length === lowerSpecialMaps.flatMap(row => row).length)
        // Two adjacent ranges would be one: each range ends before the next one's start, with a gap.
        for (const rows of [cased, caseIgnorable]) {
            const xs = rows.flatMap(row => row)
            assert(xs.every((x, i) => i % 2 === 0 ? x <= (xs.at(i + 1) ?? -1) : x + 1 < (xs.at(i + 1) ?? Infinity)))
        }
    },
}
