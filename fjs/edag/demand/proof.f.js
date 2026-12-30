/** Ordered demands retain eager work, lazy selection and established identity.
 * @import { Exp } from '../types.ts'
 * @import { RefMap } from '../../types/ref_map/types.ts'
 * @import { Established } from './types.ts'
 */

import { assertEq } from '../../asserts/module.f.js'
import { demandWalk, demandedAfter, demandedIn, demandsInOrder, passed, establish, establishOver, establishedNone, requiredPrefixLength as prefixLength } from './module.f.js'
import { empty } from '../../types/ref_map/module.f.js'
import { generate } from '../../types/array/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { stateScan } from '../../types/list/module.f.js'

const first = /** @type {const} */ (['.', null, 'first'])
const second = /** @type {const} */ (['.', null, 'second'])
const fn = /** @type {const} */ (['=>', 0, [], 0])

/** What `values` establish, no closure known. @type {(values: readonly Exp[]) => Established} */
const after = values => establishOver(establishedNone(empty), values)

/** What is established before `value`, and with it. @type {(value: Exp, before: Established) => readonly [Established, Established]} */
const establishNext = (value, before) => [before, establishOver(before, [value])]

/**
 * {@link prefixLength} where what is established before each required value is `established`, the tests of `selected`
 * and the required values ahead of it.
 *
 * @type {(exp: Exp, required: readonly Exp[], established?: readonly Exp[], selected?: readonly (readonly [Exp, boolean])[]) => number}
 */
const requiredPrefixLength = (exp, required, established = [], selected = []) => {
    const base = after([...established, ...selected.map(([test]) => test)])
    const before = toArray(stateScan(establishNext)(base)(required))
    return prefixLength(exp, required, before, selected)
}

export const proof = /** @type {const} */ ({
    emptyAndPrimitiveRequests: () => {
        assertEq(demandsInOrder(['throw', 1], []), true)
        for (const primitive of [0, null, 1n, 'value', false]) {
            assertEq(demandsInOrder(primitive, [primitive]), false)
        }
        assertEq(demandsInOrder(first, [first]), true)
        assertEq(demandsInOrder(0, [first]), false)
    },
    oneRequestAfterEstablishedNodes: () => {
        const available = after([first])
        for (const exp of /** @type {readonly Exp[]} */ ([['[]', [first, second]], ['[]', [second, first]], second, ['()', first, [second]]])) {
            for (const required of /** @type {readonly Exp[]} */ ([first, second, fn, 0])) {
                assertEq(demandedAfter(exp, required, after([])), demandsInOrder(exp, [required]))
                assertEq(demandedAfter(exp, required, available), demandsInOrder(exp, [required], [first]))
            }
        }
        assertEq(demandedAfter(['[]', [first, second]], second, after([])), false)
        assertEq(demandedAfter(['[]', [first, second]], second, available), true)
    },
    // one walk answers each request as a walk of its own does, whatever was asked before
    requestsOfOneWalk: () => {
        for (const values of /** @type {readonly (readonly Exp[])[]} */ ([[], [first]])) {
            const available = establish(empty, values)
            for (const exp of /** @type {readonly Exp[]} */ ([['[]', [first, second]], ['[]', [second, first]], second, ['()', first, [second]], ['[]', [['()', first, []], second]]])) {
                let walk = demandWalk(exp, available)
                for (const required of /** @type {readonly Exp[]} */ ([second, fn, first, 0, second, first])) {
                    const [demanded, further] = demandedIn(walk, required)
                    walk = further
                    assertEq(demanded, demandedAfter(exp, required, after(values)))
                }
            }
        }
    },
    // a value that the walk has not met leaves it where it is
    walkPastUnmet: () => {
        const walk = demandWalk(['[]', [first, second]], empty)
        for (const value of /** @type {readonly Exp[]} */ ([0, fn])) {
            const next = passed(walk, value)
            assertEq(next.pending, walk.pending)
            assertEq(next.met, walk.met)
        }
    },
    // a walk past an established value answers as a new one does
    walkPastEstablished: () => {
        /** @type {Exp} */
        const holder = ['.', first, 'f', ['|()', [second]]]
        for (const exp of /** @type {readonly Exp[]} */ ([['[]', [holder, second]], ['[]', [second, holder, fn]], ['()', holder, [second]], [',', [['()', fn, [first]], second]]])) {
            for (const asked of /** @type {readonly Exp[]} */ ([0, first, second, holder])) {
                for (const value of /** @type {readonly Exp[]} */ ([first, second, holder])) {
                    const [, walk] = demandedIn(demandWalk(exp, empty), asked)
                    const [demanded, further] = demandedIn(walk, value)
                    if (!demanded) { continue }
                    const next = passed(further, value)
                    for (const required of [first, second, fn, holder]) {
                        assertEq(demandedIn(next, required)[0], demandedAfter(exp, required, after([value])))
                    }
                }
            }
        }
    },
    // known closures change how the established set is built and not what is in it
    knownClosures: () => {
        /** @type {(count: number, last: Exp) => Exp} */
        const chain = (count, last) => count === 0 ? last : chain(count - 1, ['!', last])
        const [small, large, own] = [chain(2, first), chain(9, first), chain(3, second)]
        const nodes = [first, second, fn, small, large, own, ...generate(9, k => chain(k, first))]
        /** @type {readonly Exp[]} */
        const roots = [small, 0, large, ['[]', [large, own]], ['&&', own, small], large]
        const closures = [small, large].reduce((/** @type {RefMap} */ map, value) => value instanceof Array ? map(value, after([value]))[1] : map, empty)
        for (const from of roots.map((_, index) => index)) {
            const values = [...roots.slice(from), ...roots.slice(0, from)]
            const plain = after(values)
            const known = values.reduce((/** @type {Established} */ all, value) => establishOver(all, [value]), establishedNone(closures))
            for (const all of [known, establishOver(establishedNone(closures), values)]) {
                assertEq(all.size, plain.size)
                for (const node of [...nodes, ...values]) {
                    if (!(node instanceof Array)) { continue }
                    assertEq(all.nodes(node)[0], plain.nodes(node)[0])
                }
            }
        }
    },
    orderedEagerContainers: () => {
        for (const exp of /** @type {readonly Exp[]} */ ([
            ['[]', [first, second]],
            [',', [first, second]],
            ['=>', 0, [first, second], 0],
            ['fn', ['group', [first, second], [[0, ['self', 1]], [0, ['self', 0]]]], 0],
            ['{}', [[':', 'a', first], [':', 'b', second]]],
            ['()', fn, [first, second]],
            ['===', first, second],
            ['!==', first, second],
            ['[]', [['undefined'], ['arg', 0], ['frame', 0], ['self', 1], first, second]],
        ])) {
            assertEq(demandsInOrder(exp, [first, second]), true)
        }
        for (const exp of /** @type {readonly Exp[]} */ ([['!', first], ['typeof', first], ['instanceof', first, 'Array'], ['in', 'x', first]])) {
            assertEq(demandsInOrder(exp, [first]), true)
        }
        assertEq(demandsInOrder(['[]', [second, first]], [first, second]), false)
        assertEq(demandsInOrder(['[]', [first, first, second]], [first, second, first]), true)
        assertEq(demandsInOrder(['[]', [first]], [first, second]), false)
    },
    implicitAndUnownedWork: () => {
        for (const exp of /** @type {readonly Exp[]} */ ([
            ['[]', [['()', fn, []], first]],
            ['[]', [['+', 1, 2], first]],
            ['[]', [['Boolean', false], first]],
            ['[]', [['throw', 1], first]],
        ])) {
            assertEq(demandsInOrder(exp, [first]), false)
        }
    },
    // Once an expansion, a key's conversion or a member lookup completes,
    // what follows it in the same operation is evaluated: establishing that
    // first changes only which failure is met first.
    expansionConversionAndLookupAreNoBarriers: () => {
        const key = /** @type {const} */ (['String', second])
        // the operand expanded or converted is established: reaching it is
        // not the question, crossing what is done with it is
        for (const exp of /** @type {readonly Exp[]} */ ([
            ['[]', [['...', second], first]],
            ['{}', [['...', second], [':', 'a', first]]],
            ['{}', [[':', key, first]]],
            ['()', fn, [['...', second], first]],
            ['.', null, 'x', ['|()', [first]]],
            ['.', null, 'x', ['|()', [['...', second], first]]],
        ])) {
            assertEq(demandsInOrder(exp, [first], [second, key]), true)
        }
        assertEq(demandsInOrder(['{}', [[':', first, second]]], [first, second]), true)
        assertEq(demandsInOrder(['.', first, 'x', ['|()', [second]]], [first, second]), true)
        // the call itself stays a barrier, as any call is
        assertEq(demandsInOrder(['[]', [['.', null, 'x', ['|()', []]], first]], [first]), false)
    },
    operandsBeforeImplicitWork: () => {
        for (const exp of /** @type {readonly Exp[]} */ ([
            ['+', first, second], ['-', first], ['Number', first], ['String', first], ['Boolean', first], ['throw', first],
            ['[]', [first, ['...', second]]],
            ['[]', [['...', first], second]],
            ['()', fn, [first, ['...', second]]],
            ['()', fn, [['...', first], second]],
            ['{}', [[':', 'a', first], ['...', second]]],
            ['{}', [['...', first], [':', 'a', second]]],
            ['{}', [[':', first, second]]],
            ['{}', [[':', 1, first]]],
            ['.', first, ['Number', second]],
            ['memberPresent', first, 'x'],
        ])) {
            assertEq(demandsInOrder(exp, [first]), true)
        }
        const key = /** @type {const} */ (['Number', first])
        assertEq(demandsInOrder(['.', null, key], [key]), true)
        assertEq(demandsInOrder(['.', null, key], [first]), true)
        assertEq(demandsInOrder(['+', first, second], [first, second]), true)
        assertEq(demandsInOrder(['[]', [first, ['...', second]]], [first, second]), true)
        assertEq(demandsInOrder(['{}', [[':', 1, first], [':', false, second]]], [first, second]), true)
        assertEq(demandsInOrder(['{}', []], [first]), false)
        assertEq(demandsInOrder(['[]', [['+', first, 1], second]], [first, second]), false)
    },
    lazyAndFunctionBoundaries: () => {
        for (const exp of /** @type {readonly Exp[]} */ ([
            ['?.()', first, [second]],
            ['?.', first, ['Number', second]],
            ['?:', first, second, 0],
        ])) {
            assertEq(demandsInOrder(exp, [first]), true)
            assertEq(demandsInOrder(exp, [first, second]), false)
        }
        assertEq(demandsInOrder(['=>', 0, [], first], [first]), false)
        assertEq(demandsInOrder(['[]', [['?:', true, second, 0], first]], [first]), false)
    },
    establishedValues: () => {
        assertEq(demandsInOrder(0, [first], [first]), true)
        assertEq(demandsInOrder(second, [first, second], [first]), true)
        assertEq(demandsInOrder(second, [first, second, first], [first]), true)
        assertEq(demandsInOrder(['[]', [first, second]], [second], [first]), true)
        assertEq(demandsInOrder(['[]', [first, second]], [second]), false)
        const read = /** @type {const} */ (['()', fn, []])
        assertEq(demandsInOrder(['[]', [read, second]], [second], [read]), true)
        assertEq(demandsInOrder(['[]', [first, second]], [second], [['.', null, 'first']]), false)
    },
    completedParentsEstablishEagerDependencies: () => {
        /** @type {Exp} */
        const state = ['arg', 0]
        /** @type {Exp} */
        const read = ['.', state, 0]
        /** @type {Exp} */
        const predicate = ['>', read, 0]
        assertEq(demandsInOrder(['[]', [read, second]], [second], [predicate]), true)
        /** @type {Exp} */
        const owner = ['[]', [first]]
        assertEq(demandsInOrder(['[]', [owner, second]], [owner, first, second]), true)
        /** @type {Exp} */
        const key = ['String', first]
        /** @type {readonly Exp[]} */
        const parents = [
            ['[]', [['...', first], second]],
            ['()', fn, [['...', first], second]],
            ['{}', [[':', key, second]]],
        ]
        for (const parent of parents) {
            assertEq(demandsInOrder(0, [first, second], [parent]), true)
            assertEq(demandsInOrder(['[]', [parent, second]], [parent, first, second]), true)
        }
        assertEq(demandsInOrder(0, [key], [parents[2]]), true)
    },
    completedParentsKeepLazyAndFunctionBoundaries: () => {
        /** @type {Exp} */
        const test = ['===', first, 0]
        /** @type {readonly ['Number', Exp]} */
        const key = ['Number', second]
        /** @type {readonly (readonly [Exp, readonly Exp[], readonly Exp[]])[]} */
        const cases = [
            [['?:', test, second, fn], [test, first], [second, fn]],
            [['=>', 0, [first], second], [first], [second]],
            [['?.', first, key], [first], [key, second]],
            [['?.()', first, [second]], [first], [second]],
            [['.', first, 'method', ['|()', [second]]], [first], [second]],
        ]
        for (const [parent, reached, skipped] of cases) {
            for (const value of reached) { assertEq(demandsInOrder(0, [value], [parent]), true) }
            for (const value of skipped) { assertEq(demandsInOrder(0, [value], [parent]), false) }
        }
        /** @type {Exp} */
        const other = ['.', null, 'first']
        assertEq(demandsInOrder(0, [other], [['[]', [first]]]), false)
    },
    deepSharedCompletedParents: () => {
        /** @type {Exp} */
        let parent = first
        for (let depth = 0; depth < 20_000; depth += 1) { parent = ['[]', [parent, parent]] }
        assertEq(demandsInOrder(0, [first], [parent]), true)
    },
    deepContainers: () => {
        /** @type {Exp} */
        let exp = first
        for (let depth = 0; depth < 20_000; depth += 1) { exp = ['[]', [exp]] }
        assertEq(demandsInOrder(exp, [first]), true)
    },
    shortestRequiredPrefixes: () => {
        /** @type {Exp} */
        const owner = ['[]', [first]]
        /** @type {Exp} */
        const other = ['.', null, 'first']
        /** @type {readonly (readonly [Exp, readonly Exp[], number])[]} */
        const cases = [
            [0, [], 0],
            [first, [first], 0],
            [second, [first, second], 1],
            [0, [first, second], 2],
            [['[]', [second, first]], [first, second], 1],
            [['[]', [first, second]], [first, second, first], 0],
            [first, [other, first], 1],
            [second, [owner, first, second], 1],
            [second, [first, 0, second], 2],
            [second, [first, 0, second, 0], 4],
            [['[]', [first, second]], [first, null, first, second], 2],
            [0, [0, null, 1n, 'value', false], 5],
            [['[]', [owner, second]], [owner, second, other], 3],
        ]
        for (const [exp, required, expected] of cases) {
            assertEq(requiredPrefixLength(exp, required), expected)
            assertEq(demandsInOrder(exp, required.slice(expected), required.slice(0, expected)), true)
            for (let at = 0; at < expected; at += 1) {
                assertEq(demandsInOrder(exp, required.slice(at), required.slice(0, at)), false)
            }
        }
    },
    requiredPrefixesKeepCompletionBoundaries: () => {
        /** @type {readonly ['Number', Exp]} */
        const key = ['Number', second]
        /** @type {readonly (readonly [Exp, readonly Exp[], readonly Exp[]])[]} */
        const cases = [
            [['?:', first, second, fn], [first], [second, fn]],
            [['=>', 0, [first], second], [first], [second]],
            [['?.', first, key], [first], [key, second]],
            [['?.()', first, [second]], [first], [second]],
            [['.', first, 'method', ['|()', [second]]], [first], [second]],
        ]
        for (const [parent, reached, skipped] of cases) {
            assertEq(requiredPrefixLength(0, [parent, ...reached]), 1)
            for (const value of skipped) { assertEq(requiredPrefixLength(0, [parent, value]), 2) }
        }
        /** @type {readonly Exp[]} */
        const completed = [
            ['[]', [['...', first], second]],
            ['()', fn, [['...', first], second]],
            ['{}', [[':', key, first]]],
        ]
        for (const parent of completed) { assertEq(requiredPrefixLength(0, [parent, first, second]), 1) }
        assertEq(requiredPrefixLength(['[]', [['+', first, 1], second]], [first, second]), 2)
    },
    manyUnusedRequiredValues: () => {
        /** @type {readonly Exp[]} */
        const required = generate(3_000, () => ['[]', []])
        assertEq(requiredPrefixLength(0, required), required.length)
        assertEq(requiredPrefixLength(required[Number(required.length - 1)], required), required.length - 1)
    },
    // a trial walks a shared node again only after a request matched: the
    // chain below has 2^64 paths and 65 nodes
    sharedNodesAreWalkedOncePerMatch: () => {
        /** @type {Exp} */
        const a = ['[]', [['arg', 0]]]
        /** @type {Exp} */
        const b = ['[]', [['arg', 1]]]
        /** @type {Exp} */
        let chain = ['!', ['arg', 2]]
        for (let depth = 0; depth < 64; depth += 1) { chain = ['===', chain, chain] }
        assertEq(demandsInOrder(['[]', [chain, a]], [b]), false)
        assertEq(demandsInOrder(['[]', [chain, a]], [a]), true)
        assertEq(requiredPrefixLength(['[]', [chain, a]], [b, a]), 1)
        // a request met inside a shared node before an earlier request
        // matched is met when the node is walked again after that match
        /** @type {Exp} */
        const shared = ['!', b]
        assertEq(demandsInOrder(['[]', [shared, a, shared]], [a, b]), true)
        assertEq(demandsInOrder(['[]', [shared, a]], [a, b]), false)
    },
    requiredPrefixesUseOnlyCompletedContext: () => {
        /** @type {Exp} */
        const read = ['.', ['arg', 0], 0]
        /** @type {Exp} */
        const test = ['>', read, 0]
        /** @type {Exp} */
        const a = ['+', ['arg', 1], 1]
        /** @type {Exp} */
        const b = ['+', ['arg', 2], 1]
        /** @type {Exp} */
        const exp = ['[]', [read, a, b]]
        assertEq(requiredPrefixLength(exp, [a, b]), 2)
        assertEq(requiredPrefixLength(exp, [a, b], [test]), 0)
        assertEq(requiredPrefixLength(exp, [read, 0, a, b], [test]), 2)
        assertEq(requiredPrefixLength(exp, [a, b], [['>', ['.', ['arg', 0], 0], 0]]), 2)
        assertEq(requiredPrefixLength(['[]', [a, b]], [b], [['=>', 0, [read], a]]), 1)
        assertEq(requiredPrefixLength(exp, [a, b], [['?:', true, test, 0]]), 2)
        assertEq(requiredPrefixLength(exp, [a, b], [['?.()', null, [test]]]), 2)
    },
    selectedConditionalsDemandOnlyTheirActualArm: () => {
        /** @type {Exp} */
        const test = ['===', ['arg', 0], 0]
        /** @type {Exp} */
        const sameText = ['===', ['arg', 0], 0]
        /** @type {Exp} */
        const exp = ['?:', test, first, second]
        assertEq(demandsInOrder(exp, [first], [], [[test, true]]), true)
        assertEq(demandsInOrder(exp, [second], [], [[test, true]]), false)
        assertEq(demandsInOrder(exp, [second], [], [[test, false]]), true)
        assertEq(demandsInOrder(exp, [first], [], [[test, false]]), false)
        assertEq(demandsInOrder(exp, [first], [], [[sameText, true]]), false)
        assertEq(requiredPrefixLength(exp, [first], [], [[test, true]]), 0)
        assertEq(requiredPrefixLength(exp, [second], [], [[test, false]]), 0)
        assertEq(requiredPrefixLength(exp, [first], [], [[test, false]]), 1)
        // Knowing the test does not establish a selected operand by itself.
        assertEq(demandsInOrder(0, [first], [], [[test, true]]), false)
        assertEq(requiredPrefixLength(0, [first], [], [[test, true]]), 1)
        assertEq(demandsInOrder(0, [test], [], [[test, false]]), true)
        assertEq(requiredPrefixLength(0, [test], [], [[test, true]]), 0)
    },
    selectedConditionalsKeepWorkAndInvocationBoundaries: () => {
        /** @type {Exp} */
        const test = ['arg', 0]
        /** @type {Exp} */
        const other = ['arg', 1]
        /** @type {Exp} */
        const call = ['()', fn, []]
        /** @type {readonly (readonly [Exp, boolean])[]} */
        const selected = [[test, true], [other, false]]
        assertEq(demandsInOrder(['?:', test, ['?:', other, second, first], 0], [first], [], selected), true)
        assertEq(demandsInOrder(['?:', test, ['[]', [call, first]], second], [first], [], selected), false)
        assertEq(demandsInOrder(['?:', test, ['throw', first], second], [first], [], selected), true)
        assertEq(demandsInOrder(['?:', test, ['throw', first], second], [first, second], [], selected), false)
        assertEq(demandsInOrder(['=>', 0, [], ['?:', test, first, second]], [first], [], selected), false)
        assertEq(demandsInOrder(['()', ['=>', 0, [], first], []], [first], [], selected), false)
        assertEq(demandsInOrder(['?.()', test, [first]], [first], [], selected), false)
        assertEq(demandsInOrder(['?.', test, ['Number', first]], [first], [], selected), false)
        assertEq(requiredPrefixLength(['?:', test, ['[]', [call, first]], second], [first], [], selected), 1)
        assertEq(requiredPrefixLength(['?:', test, ['[]', [first, second]], 0], [first, second], [], selected), 0)
        assertEq(requiredPrefixLength(['?:', test, first, second], [0, first], [], selected), 1)
    },
})
