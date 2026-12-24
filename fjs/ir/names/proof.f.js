import { assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { add, among, changedBetween, changedSince, countOf, either, has, holding, inOrder, less, list, minus, more, namesIn, newSince, noCounts, none, noRow, numbers, of, once, plus, put, rowOf, take, without } from './module.f.js'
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
        assertStructurallySame([has(s, 'n100'), add(s, 'n7') === s, either(s, of(['n3', 'z'])).size, either(of(['n3', 'z']), s).size], [false, true, 101, 101])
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
    // Two sets of a few names join in the order of the first, then the second.
    joinsInOrder: () => {
        assertStructurallySame(list(either(of(['b', 'a']), of(['c', 'a', 'd']))), ['b', 'a', 'c', 'd'])
        const a = of(['a'])
        assertEq(either(a, of(['a'])), a)
    },
    // What changed since an earlier row, the last first, with what came and went meanwhile.
    changed: () => {
        const from = take(rowOf(['a', 'b', 'c', 'd']), 'a')
        const now = take(take(put(take(from, 'c'), 'e'), 'e'), 'b')
        assertStructurallySame([changedSince(now, from), changedSince(from, from), changedSince(from, noRow)], [['b', 'e', 'e', 'c'], [], ['a', 'd', 'c', 'b', 'a']])
    },
    // What changed in either of two rows since they parted, or nothing to say where that is too much.
    parted: () => {
        const from = rowOf(['a', 'b', 'c', 'd'])
        const one = take(take(from, 'a'), 'b')
        const other = put(take(from, 'c'), 'e')
        const names = changedBetween(one, other, 10)
        assertStructurallySame([names === null ? null : list(names).toSorted(), changedBetween(one, other, 3), changedBetween(one, one, 0)?.size, changedBetween(from, one, 2)?.size], [['a', 'b', 'c', 'e'], null, 0, 2])
    },
    // What a row holds that the row it was made from does not, by name: a name taken and put again is not new.
    newcomers: () => {
        const from = rowOf(['a', 'b'])
        const now = put(put(take(put(from, 'x'), 'a'), 'y'), 'a')
        assertStructurallySame([inOrder(now), newSince(now, from), newSince(from, from), newSince(take(now, 'x'), from)], [['b', 'x', 'y', 'a'], ['x', 'y'], [], ['y']])
    },
    // A row past a few names answers as one of a few does.
    longRow: () => {
        const xs = generate(100, k => `n${99 - k}`)
        const r = rowOf(xs)
        assertStructurallySame([inOrder(r), r.size], [xs, 100])
        const t = put(take(take(r, 'n50'), 'n7'), 'n50')
        assertStructurallySame(inOrder(t), [...xs.filter(x => x !== 'n50' && x !== 'n7'), 'n50'])
        assertStructurallySame([holding(t, 'n7'), holding(t, 'n8'), changedSince(t, r)], [false, true, ['n50', 'n7', 'n50']])
        assertStructurallySame(among(t, of(['n50', 'n3', 'n98', 'n7', 'z'])), ['n98', 'n3', 'n50'])
        assertStructurallySame([newSince(put(put(t, 'p'), 'q'), r), newSince(t, r), newSince(put(take(put(t, 'p'), 'n3'), 'n3'), r)], [['p', 'q'], [], ['p']])
        assertEq(inOrder(xs.reduce(take, t)).length, 0)
        // a row grown past a few names keeps the places that its names came at
        const start = rowOf(['a', 'b', 'c'])
        const grown = xs.reduce(put, take(start, 'b'))
        assertStructurallySame([inOrder(grown), newSince(grown, start).length, newSince(put(grown, 'b'), start).length], [['a', 'c', ...xs], 100, 100])
    },
    // A name is counted as many times as it was counted more, and is there no more once that comes to none.
    counts: () => {
        const c = more(more(once('a'), 'b', 2), 'a', 3)
        assertStructurallySame([countOf(c, 'a'), countOf(c, 'b'), countOf(c, 'c'), c.size, countOf(noCounts, 'a')], [4, 2, 0, 2, 0])
        assertEq(more(c, 'a', 0), c)
        const d = more(more(c, 'a', -1), 'b', -2)
        assertStructurallySame([countOf(d, 'a'), countOf(d, 'b'), d.size, namesIn(d), numbers(d)], [3, 0, 1, ['a'], [['a', 3]]])
        assertStructurallySame([less(c, 'a').size, countOf(less(c, 'a'), 'a'), less(c, 'x') === c], [1, 0, true])
    },
    // Counts together, whichever has more names, and one without the other again.
    sums: () => {
        const a = more(once('a'), 'b', 2)
        const b = more(more(once('b'), 'c', 5), 'd', 1)
        const both = /** @type {const} */ ([['a', 1], ['b', 3], ['c', 5], ['d', 1]])
        assertStructurallySame([numbers(plus(a, b)).toSorted(), numbers(plus(b, a)).toSorted()], [both, both])
        assertEq(plus(a, noCounts), a)
        assertEq(plus(noCounts, b), b)
        assertStructurallySame([numbers(minus(plus(a, b), a)).toSorted(), numbers(minus(plus(a, b), b)).toSorted()], [[['b', 1], ['c', 5], ['d', 1]], [['a', 1], ['b', 2]]])
    },
    // Counts past a few names answer as those of a few do, and come back to none.
    manyCounts: () => {
        const xs = generate(100, k => `n${k}`)
        const c = xs.reduce((r, x, k) => more(r, x, k + 1), noCounts)
        assertEq(c.size, 100)
        assertStructurallySame(xs.map((x, k) => countOf(c, x) === k + 1).includes(false), false)
        assertStructurallySame([countOf(c, 'n100'), countOf(more(c, 'n7', 2), 'n7'), more(c, 'n7', 2).size, more(c, 'z', 1).size, more(c, 'n7', -8).size], [0, 10, 100, 101, 99])
        assertStructurallySame(namesIn(c).toSorted(), xs.toSorted())
        assertStructurallySame([plus(c, once('n3')).size, plus(once('z'), c).size, countOf(plus(c, once('n3')), 'n3')], [100, 101, 5])
        assertEq(minus(c, c).size, 0)
        assertEq(xs.reduce(less, c).size, 0)
        assertStructurallySame([less(c, 'z').size, less(c, 'n7').size, countOf(less(c, 'n7'), 'n7')], [100, 99, 0])
    },
})
