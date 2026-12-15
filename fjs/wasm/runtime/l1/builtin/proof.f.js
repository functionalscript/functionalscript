import { assertEq } from '../../../../asserts/module.f.js'
import { slice } from './module.f.js'

/** Strings with an empty one and a surrogate pair. */
const strings = ['', 'a', 'abc', '\u{1F600}x']

/** Positions and counts of every kind that converts to a number. */
const numbers = /** @type {readonly unknown[]} */ ([
    0, 1, 2, 3, -1, -2, -9, -0, 0.5, 1.9, -1.5, NaN, Infinity, -Infinity,
    '1', '', 'x', true, false, null, undefined, [1], [], { valueOf: () => 2 },
])

export const proof = {
    // `slice` answers what the host's `slice` answers, `undefined` ends
    // included.
    slice: () => {
        for (const s of strings) {
            for (const start of numbers) {
                for (const end of numbers) {
                    const e = /** @type {number} */ (end)
                    assertEq(slice(s, start, end), s.slice(/** @type {number} */ (start), e), `${s} ${String(start)} ${String(end)}`)
                }
            }
        }
    },
    throw: {
        sliceNotString: () => { slice(1, 0, 1) },
    },
}
