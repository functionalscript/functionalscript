import { assert, assertEq, assertStructurallySame } from '../../../../../asserts/module.f.js'
import { pack, unpack } from './module.f.js'

/** @type {(value: unknown) => void} */
const round = value => assertStructurallySame(unpack(pack(value)), value)

export const proof = {
    text: () => {
        const { text, literals } = pack(['a', -7, { x: null, y: [] }, 0.5])
        assertEq(text, 'sa\ni-7\nn\na0\nox,y\nl0\na4')
        assertStructurallySame(literals, [0.5])
    },
    values: () => {
        for (const value of ['', 's', '@1', 'a\r', 'a\nb', 0, 2 ** 53, 5e-324, Infinity, null, undefined, true, false, [], {}, [[[]], [1, [2]]], { a: undefined, 'b c': { d: [{}] } }]) { round(value) }
        assert(Object.is(unpack(pack(-0)), -0))
        assert(Object.is(unpack(pack(NaN)), NaN))
    },
    // A node that is shared stays shared, and an equal one stays apart.
    shared: () => {
        const a = /** @type {const} */ ({ k: 1 })
        const b = /** @type {const} */ ([a])
        const [x, y, z, w] = /** @type {readonly any[]} */ (unpack(pack([a, b, b, { k: 1 }])))
        assertEq(y, z)
        assertEq(y[0], x)
        assert(x !== w)
        assertStructurallySame(w, x)
    },
    throw: {
        comma: () => pack({ 'a,b': 1 }),
        line: () => pack({ 'a\nb': 1 }),
        empty: () => pack({ '': 1 }),
    },
}
