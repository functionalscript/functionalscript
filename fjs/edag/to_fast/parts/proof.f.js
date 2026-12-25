/**
 * Proofs of the parts of a region.
 *
 * @import { Exp } from '../../types.ts'
 * @import { Analysis } from '../../analysis/types.ts'
 * @import { _Arm, _Heavy, _Parts } from './private.ts'
 * @import { Ids } from '../../../js/ast/by_id/types.ts'
 */

import { assert, assertEq, assertNotNullish, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { values } from '../../../types/btree/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { idGet, idsOf, idsWith } from '../../../js/ast/by_id/module.f.js'
import { identityAnalysis } from '../../analysis/module.f.js'
import { toFast } from '../module.f.js'
import { heavyOf, nodeRef, noPlaces, partsOf, placesOf, reachable, reachedFrom } from './module.f.js'

/** @type {(root: Exp) => { readonly a: Analysis, readonly nodeOf: (exp: Exp) => number }} */
const analysed = root => {
    const a = assertOk(identityAnalysis(root))
    return { a, nodeOf: exp => a.exps.findIndex(other => Object.is(other, exp)) }
}

/** @type {(a: Analysis, bound?: Ids) => _Parts} */
const rootParts = (a, bound = null) => partsOf(a, bound, placesOf(a, bound, null, [a.root]), [a.root])

/** The arm left, its places taken by subtraction being the ones a walk counts. @type {(a: Analysis, bound: Ids, available: Ids) => _Heavy} */
const subtracted = (a, bound, available) => {
    const places = placesOf(a, bound, null, [a.root])
    const heavy = assertNotNullish(heavyOf(a, bound, places, [a.root], partsOf(a, bound, places, [a.root]), available))
    const counted = placesOf(a, available, null, [nodeRef(heavy.root)])
    assertEq(heavy.places.repeats, counted.repeats)
    assertStructurallySame(toArray(values(heavy.places.counts)), toArray(values(counted.counts)))
    return heavy
}

/** @type {(parts: _Parts, root: number) => _Arm} */
const armOf = (parts, root) => assertNotNullish(parts.arms.find(arm => arm.root === root))

/** What is tested, called or read: no node. @type {Exp} */
const tested = 'x'

/** @type {(depth: number, end: Exp) => Exp} */
const nested = (depth, end) => {
    let result = end
    for (let i = 0; i < depth; i += 1) { result = ['?:', ['===', tested, i], ['[]', [i]], result] }
    return result
}

/** @type {(value: Exp) => readonly Exp[]} */
const lazyKinds = value => [
    ['?:', tested, value, 1],
    ['&&', tested, value],
    ['||', tested, value],
    ['??', tested, value],
    ['.', tested, 'a', ['|?.()', [value]]],
    ['?.', tested, 'a', ['|()', [value]]],
    ['?.()', tested, [value]],
]

const kinds = () => {
    for (const exp of lazyKinds(['[]', []])) {
        const { a } = analysed(exp)
        // the operand repeats nothing, so no arm is told from another
        assertStructurallySame(rootParts(a).arms, [])
        // the value is lazy: the region does not evaluate it
        assertEq(rootParts(a).eager === null, false)
        assertOk(toFast(exp))
    }
    for (const exp of lazyKinds(['[]', []])) {
        assertEq(rootParts(analysed(['[]', [exp, exp]]).a).repeated.length, 1)
    }
    // a call's arguments and a member's are evaluated
    /** @type {Exp} */
    const value = ['[]', []]
    /** @type {readonly Exp[]} */
    const eager = [['()', tested, [value]], ['.', tested, 'a', ['|()', [value]]], ['.', tested, ['Number', value]]]
    for (const exp of eager) {
        const { a, nodeOf } = analysed(exp)
        assert(idsOf(rootParts(a).eager).includes(nodeOf(value)))
    }
}

/** The larger of two arms is left, and holds what the other does not. */
const twoArms = () => {
    /** @type {Exp} */
    const twice = ['[]', [1]]
    /** @type {Exp} */
    const own = ['[]', [twice, twice]]
    /** @type {Exp} */
    const small = ['{}', [[':', 'a', own]]]
    const large = nested(8, ['[]', [['!', ['[]', []]]]])
    const { a, nodeOf } = analysed(['?:', tested, small, large])
    const parts = rootParts(a)
    assertStructurallySame(parts.repeated, [])
    const light = armOf(parts, nodeOf(small))
    assertEq(light.repeats, true)
    assertEq(assertNotNullish(light.nodes).length, 3)
    const left = armOf(parts, nodeOf(large))
    assertEq(left.nodes, null)
    assertEq(left.repeats, false)
    const heavy = subtracted(a, null, null)
    assertEq(heavy.root, nodeOf(large))
    // the region of the other arm does not take them
    assertEq(placesOf(a, null, heavy, [nodeRef(nodeOf(small))]).repeats, 1)
    // nor does one around the arm count its nodes again
    assertStructurallySame(placesOf(a, null, heavy, [['#', nodeOf(large)], ['#', nodeOf(large)]]), heavy.places)
}

/** A value of two arms belongs to the region, with all it reaches. */
const between = () => {
    /** @type {Exp} */
    const inner = ['[]', []]
    /** @type {Exp} */
    const shared = ['[]', [inner]]
    /** @type {Exp} */
    const second = ['[]', [inner, 2]]
    const large = nested(6, ['[]', [shared, second, shared]])
    const { a, nodeOf } = analysed(['[]', [
        ['?:', tested, ['[]', [shared]], 1],
        ['?:', tested, ['[]', [second, second]], large],
    ]])
    const parts = rootParts(a)
    assertStructurallySame(parts.repeated, [nodeOf(inner), nodeOf(shared), nodeOf(second)].toSorted((x, y) => x - y))
    // every arm names the nodes of the region it reaches
    assertStructurallySame(armOf(parts, nodeOf(large)).reaches, [nodeOf(shared), nodeOf(second)].toSorted((x, y) => x - y))
    assertStructurallySame(parts.own(nodeOf(large)), armOf(parts, nodeOf(large)).reaches.map(nodeRef))
    assertEq(idsOf(reachable(parts.own, null)([nodeRef(nodeOf(large))])).length, 4)
    // whether the shared values are bound for the arm or not
    subtracted(a, null, null)
    subtracted(a, null, idsWith(null, [nodeOf(shared)]))
    subtracted(a, null, idsWith(null, [nodeOf(shared), nodeOf(second)]))
    subtracted(a, idsWith(null, [nodeOf(inner)]), idsWith(null, [nodeOf(inner), nodeOf(second)]))
}

/** An evaluated node of an arm, and an operand two selections take, are in more than one. */
const evaluated = () => {
    /** @type {Exp} */
    const below = ['[]', []]
    /** @type {Exp} */
    const read = ['?:', tested, below, 0]
    /** @type {Exp} */
    const both = ['[]', [3]]
    const { a, nodeOf } = analysed(['[]', [read, ['?:', tested, both, both], ['&&', tested, nested(3, read)], ['||', tested, ['[]', [4]]]]])
    const parts = rootParts(a)
    const known = idsOf(parts.known)
    assert(known.includes(nodeOf(below)))
    assert(known.includes(nodeOf(both)))
    assertStructurallySame(parts.repeated, [nodeOf(read), nodeOf(both)].toSorted((x, y) => x - y))
    subtracted(a, null, null)
    // both arms are done at once: none is left
    const pair = analysed(['[]', [read, read, ['&&', tested, ['[]', []]], ['&&', tested, ['[]', []]]]]).a
    const pairParts = rootParts(pair)
    assert(pairParts.arms.every(({ nodes }) => nodes !== null))
    assertEq(heavyOf(pair, null, placesOf(pair, null, null, [pair.root]), [pair.root], pairParts, null), null)
}

/** The region of a computed key starts at what its conversion takes. */
const computedKey = () => {
    /** @type {Exp} */
    const twice = ['[]', []]
    /** @type {Exp} */
    const key = ['[]', [twice, twice]]
    const { a, nodeOf } = analysed(['?.', tested, ['Number', key]])
    const parts = rootParts(a)
    assertStructurallySame(parts.arms.map(({ root }) => root), [nodeOf(key)])
    // the way there is the conversion
    assertStructurallySame(parts.own(nodeOf(key) + 1), [nodeRef(nodeOf(key))])
    assertEq(subtracted(a, null, null).root, nodeOf(key))
    // a key which is a node of the region is not the arm's
    const reused = analysed(['[]', [key, ['?.', tested, ['Number', key]]]])
    assertStructurallySame(armOf(rootParts(reused.a), reused.nodeOf(key) + 1).reaches, [reused.nodeOf(key)])
}

/** Without a repeated node there is nothing to tell apart. */
const unrepeated = () => {
    const { a } = analysed(nested(3, ['[]', []]))
    const parts = partsOf(a, null, noPlaces, [a.root])
    assertStructurallySame(parts.arms, [])
    // the condition, its conditional and, not looked into, the two operands
    assertEq(idsOf(parts.eager).length, 2)
    assertEq(idsOf(reachable(parts.own, null)([a.root])).length, 4)
    assertEq(heavyOf(a, null, noPlaces, [a.root], parts, null), null)
}

/** A read has no place, evaluated or not, and is no arm. */
const reads = () => {
    /** @type {Exp} */
    const read = ['undefined']
    /** @type {Exp} */
    const unread = ['undefined']
    /** @type {Exp} */
    const shared = ['.', tested, 'a']
    const { a, nodeOf } = analysed(['[]', [read, shared, shared, ['&&', tested, read], ['&&', tested, unread], ['&&', tested, ['[]', [shared]]], ['&&', tested, nested(3, shared)]]])
    const parts = rootParts(a)
    assertStructurallySame(parts.repeated, [nodeOf(shared)])
    assertEq(parts.arms.length, 2)
    for (const { reaches } of parts.arms) { assertStructurallySame(reaches, [nodeOf(shared)]) }
    assertStructurallySame(parts.own(nodeOf(unread)), [])
    subtracted(a, null, null)
    subtracted(a, null, idsWith(null, [nodeOf(shared)]))
}

/** A value of three arms, two of them walked. */
const threeArms = () => {
    /** @type {Exp} */
    const shared = ['[]', []]
    const large = nested(5, ['[]', [shared]])
    const { a, nodeOf } = analysed(['[]', [['&&', tested, ['[]', [shared, 1]]], ['&&', tested, ['[]', [shared, 2]]], ['&&', tested, large]]])
    const parts = rootParts(a)
    assertStructurallySame(parts.repeated, [nodeOf(shared)])
    assertEq(subtracted(a, null, null).root, nodeOf(large))
}

const operandReached = () => {
    /** @type {Exp} */
    const shared = ['[]', []]
    /** @type {Exp} */
    const one = ['[]', [5]]
    /** @type {Exp} */
    const first = ['[]', [shared, one, one, 7]]
    const { a, nodeOf } = analysed(['[]', [first, shared, 1]])
    const from = reachedFrom(rootParts(a).own, null, [nodeRef(nodeOf(first)), nodeRef(nodeOf(shared)), 1])
    assertEq(idGet(from, nodeOf(one)), 0)
    assertEq(idGet(from, nodeOf(shared)), null)
}

/** Deep branches: a walk of all below at every depth is quadratic. */
const deep = () => {
    /** @type {Exp} */
    const shared = ['[]', []]
    assertOk(toFast(nested(400, ['[]', [shared, shared]])))
}

export const proof = { kinds, twoArms, between, evaluated, computedKey, unrepeated, reads, threeArms, operandReached, deep }
