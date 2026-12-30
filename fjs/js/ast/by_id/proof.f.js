/** Proofs of the maps and sets of binding identities. */

import { assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { idEntry, idFrom, idGet, idHas, idRemove, idSet, idsOf, idsWith } from './module.f.js'

const emptyMap = () => {
    assertEq(idGet(null, 1), undefined)
    assertEq(idHas(null, 1), false)
    assertStructurallySame(idsOf(null), [])
}

const lookup = () => {
    const map = idFrom([[7, 'a'], [-3, 'b'], [7, 'c'], [12, 'd']])
    assertEq(idGet(map, 7), 'c')
    assertStructurallySame(idEntry(map, -3), [-3, 'b'])
    assertEq(idEntry(map, 5), null)
    assertEq(idGet(map, 5), undefined)
    // numeric order, where a string order would put 12 before 7
    assertStructurallySame(idsOf(map), [-3, 7, 12])
}

const persistent = () => {
    const before = idFrom([[1, 'a']])
    const after = idSet(before, 2, 'b')
    assertEq(idHas(before, 2), false)
    assertEq(idGet(after, 2), 'b')
    assertStructurallySame(idsOf(idRemove(after, 1)), [2])
    assertStructurallySame(idsOf(after), [1, 2])
}

/** A present identity stays present, whatever its value. */
const undefinedValue = () => assertEq(idHas(idFrom([[1, undefined]]), 1), true)

const sets = () => {
    const ids = idsWith(idsWith(null, [5, 1, 5]), [3])
    assertStructurallySame(idsOf(ids), [1, 3, 5])
    assertEq(idHas(ids, 3), true)
    assertEq(idHas(ids, 4), false)
}

/** `NaN` is an identity as any other: it takes the place of none. */
const notANumber = () => {
    const map = idFrom([[1, 'a'], [2, 'b'], [3, 'c']])
    assertEq(idHas(map, NaN), false)
    assertStructurallySame(idsOf(idRemove(map, NaN)), [1, 2, 3])
    const more = idSet(map, NaN, 'x')
    assertEq(idGet(more, 2), 'b')
    assertEq(idGet(more, NaN), 'x')
    assertStructurallySame(idsOf(idSet(more, NaN, 'y')), [1, 2, 3, NaN])
    assertStructurallySame(idsOf(idSet(more, 4, 'd')), [1, 2, 3, 4, NaN])
    assertStructurallySame(idsOf(idRemove(more, NaN)), [1, 2, 3])
}

export const proof = /** @type {const} */ ({ emptyMap, lookup, persistent, undefinedValue, notANumber, sets })
