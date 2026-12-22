import { assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { add, among, either, has, holding, inOrder, list, none, noRow, of, put, rowOf, take, takenSince, without } from './module.f.js'
import { generate } from '../../types/array/module.f.js'

export const proof = /** @type {const} */ ({
    // A name is in a set once, and the size counts the names.
    adds: () => {
        const s = add(add(add(none, 'b'), 'a'), 'b')
        assertEq(s.size, 2)
        assertStructurallySame([has(s, 'a'), has(s, 'b'), has(s, 'c'), has(none, 'a')], [true, true, false, false])
        assertStructurallySame(list(s).toSorted(), ['a', 'b'])
    },
    // Removing a name that is not there changes nothing, and a set stays as it was.
    removes: () => {
        const s = of(['a', 'b', 'c'])
        const t = without(s, 'b')
        assertEq(without(s, 'x'), s)
        assertStructurallySame([list(t).toSorted(), t.size, list(s).toSorted(), s.size], [['a', 'c'], 2, ['a', 'b', 'c'], 3])
    },
    // Either set's names, whichever is larger.
    joins: () => {
        const a = of(['a', 'b', 'c'])
        const b = of(['c', 'd'])
        assertStructurallySame([list(either(a, b)).toSorted(), list(either(b, a)).toSorted(), either(a, b).size], [['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd'], 4])
        assertEq(either(a, none), a)
        assertEq(either(none, b), b)
    },
    // A set past a few names answers as one of a few does, and comes back to no name.
    many: () => {
        const xs = generate(100, k => `n${k}`)
        const s = of(xs)
        assertEq(s.size, 100)
        assertStructurallySame(xs.map(x => has(s, x)).includes(false), false)
        assertStructurallySame([has(s, 'n100'), add(s, 'n7') === s, either(s, of(['n3', 'z'])).size], [false, true, 101])
        assertStructurallySame(list(s).toSorted(), xs.toSorted())
        assertEq(xs.reduce(without, s).size, 0)
    },
    // A row keeps the order in which its names came, whatever is taken from it.
    rows: () => {
        const r = put(put(put(noRow, 'b'), 'a'), 'b')
        assertStructurallySame([inOrder(r), r.size, holding(r, 'a'), holding(r, 'c')], [['b', 'a'], 2, true, false])
        const t = take(put(r, 'c'), 'a')
        assertStructurallySame([inOrder(t), t.size, inOrder(r)], [['b', 'c'], 2, ['b', 'a']])
        assertEq(take(r, 'x'), r)
        assertStructurallySame(among(put(t, 'a'), of(['a', 'b', 'x'])), ['b', 'a'])
    },
    // What was taken since an earlier row, the last first, with what came and went meanwhile.
    taken: () => {
        const from = take(rowOf(['a', 'b', 'c', 'd']), 'a')
        const now = take(take(put(take(from, 'c'), 'e'), 'e'), 'b')
        assertStructurallySame([takenSince(now, from), takenSince(from, from), takenSince(from, noRow)], [['b', 'e', 'c'], [], ['a']])
    },
    // A row past a few names answers as one of a few does.
    longRow: () => {
        const xs = generate(100, k => `n${99 - k}`)
        const r = rowOf(xs)
        assertStructurallySame([inOrder(r), r.size], [xs, 100])
        const t = put(take(take(r, 'n50'), 'n7'), 'n50')
        assertStructurallySame(inOrder(t), [...xs.filter(x => x !== 'n50' && x !== 'n7'), 'n50'])
        assertStructurallySame([holding(t, 'n7'), holding(t, 'n8'), takenSince(t, r)], [false, true, ['n7', 'n50']])
        assertStructurallySame(among(t, of(['n50', 'n3', 'n98', 'n7', 'z'])), ['n98', 'n3', 'n50'])
        assertEq(inOrder(xs.reduce(take, t)).length, 0)
    },
})
