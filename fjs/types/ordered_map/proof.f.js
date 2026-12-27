/**
 * @import { OrderedMap } from './types.ts'
 */

import { at, setReplace, setReduce, empty, entries, remove, fromEntries } from './module.f.js'
import { toArray } from '../list/alt/module.f.js'
import { assertEq } from '../../asserts/module.f.js'

/** The `k`th of names in order. @type {(k: number) => string} */
const nameOf = k => String.fromCharCode(0x100 + k)

export const proof = {
    main: [
        () => {
            let m = setReplace('a')(1)(null)

            assertEq(at('a')(m), 1)
            assertEq(at('b')(m), null)

            m = setReplace('b')(2)(m)

            assertEq(at('a')(m), 1)
            assertEq(at('b')(m), 2)
            assertEq(at('c')(m), null)

            m = setReplace('z')(3)(m)

            assertEq(at('a')(m), 1)
            assertEq(at('b')(m), 2)
            assertEq(at('z')(m), 3)
            assertEq(at('')(m), null)

            m = setReplace('')(4)(m)

            assertEq(at('a')(m), 1)
            assertEq(at('b')(m), 2)
            assertEq(at('z')(m), 3)
            assertEq(at('')(m), 4)
            assertEq(at('Hello world!')(m), null)

            m = setReplace('Hello world!')(42)(m)

            assertEq(at('a')(m), 1)
            assertEq(at('b')(m), 2)
            assertEq(at('z')(m), 3)
            assertEq(at('')(m), 4)
            assertEq(at('Hello world!')(m), 42)
            assertEq(at('x')(m), null)

            // console.log(Array.from(m.entries()))
            m = remove('Hello world!')(m)
            assertEq(at('Hello world!')(m), null)

            m = setReduce((/** @type {number} */a) => (/** @type {number} */b) => a + b)('a')(43)(m)
            assertEq(at('a')(m), 44)

            // a name that the map has not takes the value as it is
            m = setReduce((/** @type {number} */a) => (/** @type {number} */b) => a + b)('new')(5)(m)
            assertEq(at('new')(m), 5)
        },
        () => {
            let m = setReplace('x')(12)(null)
            m = setReplace('y')(44)(m)
            assertEq(at('x')(m), 12)
            assertEq(at('y')(m), 44)
            assertEq(at('a')(m), null)
            const e = toArray(entries(m))
            assertEq(e.length, 2)
        },
    ],
    fromEntries: () => {
        /** @type {readonly (readonly [string, number])[]} */
        const list = [['a', 1], ['b', 2], ['c', 3]]
        const m = fromEntries(list)
        assertEq(at('a')(m), 1)
        assertEq(at('b')(m), 2)
        assertEq(at('c')(m), 3)
        assertEq(at('d')(m), null)
        // duplicate key: last one wins
        const m2 = fromEntries(/** @type {const} */([['x', 10], ['x', 20]]))
        assertEq(at('x')(m2), 20)
    },
    // Every key of maps of each size up to 40, and every name between two of them, before the first and after the last.
    everyPlace: () => {
        /** @type {OrderedMap<number>} */
        let m = empty
        for (let n = 0; n <= 40; n += 1) {
            for (let k = 0; k <= 2 * n; k += 1) {
                assertEq(at(nameOf(k))(m), k % 2 === 1 ? k : null)
            }
            m = setReplace(nameOf(2 * n + 1))(2 * n + 1)(m)
        }
    },
    // a node of no B-tree
    throw: { node: () => { at('a')(/** @type {any} */ ([])) } },
    stress: () => {
        /** @type {OrderedMap<number>} */
        let m = empty
        for (let i = 0; i < 100_000; i += 1) {
            m = setReplace((i * i).toString())(i)(m)
            /*
            console.log()
            console.log(`# ${i}`)
            console.log()
            for (const e of m.struct()) {
                console.log(e)
            }
            */
        }
    }
}
