import { assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { add, either, has, list, none, of, without } from './module.f.js'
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
})
