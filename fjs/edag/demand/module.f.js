/**
 * Ordered first demands before intervening unowned graph work. A matched or
 * completed node establishes its guaranteed eager dependencies, including
 * operands past execution barriers it has already crossed.
 * Function bodies and conditionally selected operands retain their boundaries.
 *
 * @module
 * @import { Exp, ExpOp, Items } from '../types.ts'
 * @import { DemandWalk, Established, _Before, _Step, _Work } from './types.ts'
 * @import { RefMap } from '../../types/ref_map/types.ts'
 */

import { isSpread } from '../../js/ast/module.f.js'
import { eagerOperandsOf } from '../sharing/module.f.js'
import { prepend } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { empty } from '../../types/ref_map/module.f.js'

/** Only graph-node references can name established computations. @type {(value: unknown) => (available: RefMap) => boolean} */
const known = value => available => value instanceof Array && available(value)[0] === true

/**
 * The items in order, a spread as its operand. Expansion is no barrier: once
 * it completes, the items after it are evaluated, so establishing one of them
 * first changes only which failure is met first
 * ([spec: failure is one outcome](../../../spec/principles/failure/README.md)).
 *
 * @type {(items: readonly Items[]) => readonly _Step[]}
 */
const itemPrefix = items => items.map(item => [isSpread(item) ? item[1] : item])

/** Eager operands precede each operation's own execution barrier. @type {(node: ExpOp, selected: readonly (readonly [Exp, boolean])[]) => readonly _Step[]} */
const prefix = (node, selected) => {
    /** @type {(values: readonly Exp[]) => readonly _Step[]} */
    const values = values => values.map(value => [value])
    if (node.length === 1 || node[0] === 'arg' || node[0] === 'frame' || node[0] === 'self') { return [] }
    if (node[0] === 'fn') { return [[node[1]]] }
    if (node[0] === 'group') { return values(node[1]) }
    if (node[0] === '=>') { return values(node[2]) }
    if (node[0] === ',') { return values(node[1]) }
    if (node[0] === '[]') { return itemPrefix(node[1]) }
    if (node[0] === '{}') {
        // a spread and a computed key's conversion are no barriers, as an
        // array's expansion is none
        return node[1].flatMap(entry => entry[0] === '...' ? values([entry[1]])
            : entry[1] instanceof Array ? values([entry[1], entry[2]]) : values([entry[2]]))
    }
    if (node[0] === '()') { return [[node[1]], ...itemPrefix(node[2]), null] }
    // a member call's arguments follow its lookup whenever the lookup
    // completes, so the lookup is no barrier before them
    if (node[0] === '.' && node.length === 4 && node[3][0] === '|()' && node[3].length === 2) { return [[node[1]], [node[2]], ...itemPrefix(node[3][1]), null] }
    if (node[0] === '.' || node[0] === 'memberPresent') { return [[node[1]], [node[2]], null] }
    if (node[0] === '?:') {
        const known = selected.findLast(([test]) => Object.is(test, node[1]))
        return known === undefined ? [[node[1]], null] : [[node[1]], [node[Number(known[1] ? 2 : 3)]]]
    }
    if (node[0] === '?.' || node[0] === '?.()' || node[0] === '&&' || node[0] === '||' || node[0] === '??') { return [[node[1]], null] }
    if (node[0] === 'instanceof') { return [[node[1]]] }
    // the key is a spelling; the check can throw, on a primitive
    if (node[0] === 'in') { return [[node[2]], null] }
    if (['!', 'typeof', '===', '!=='].includes(node[0])) { return values(/** @type {readonly Exp[]} */ (node.slice(1))) }
    return [...values(/** @type {readonly Exp[]} */ (node.slice(1))), null]
}

/** Completed parents establish their guaranteed eager dependencies. @type {(available: RefMap, values: readonly unknown[]) => RefMap} */
export const establish = (available, values) => {
    let pending = prepend(values, null)
    while (pending !== null) {
        const { first: node, tail } = pending
        pending = tail
        if (!(node instanceof Array) || known(node)(available)) { continue }
        available = available(node, true)[1]
        pending = prepend(eagerOperandsOf(node), pending)
    }
    return available
}

/** Nothing established, over `closures`: what some values establish alone, an `Established` under each. @type {(closures: RefMap) => Established} */
export const establishedNone = closures => ({ nodes: empty, size: 0, given: null, closures })

/**
 * {@link establish} over values established before. Establishing a value
 * whose closure is known and larger than what is established starts from that
 * closure and adds the other values to it: what is established is one set
 * whatever order it is built in, and a graph that many modules import is
 * then not walked again for each of them.
 *
 * @type {(established: Established, values: readonly Exp[]) => Established}
 */
export const establishOver = ({ nodes, size, given, closures }, added) => {
    const all = added.reduce((/** @type {Established['given']} */ tail, first) => ({ first, tail }), given)
    let pending = prepend(/** @type {readonly unknown[]} */ (added), null)
    while (pending !== null) {
        const { first: node, tail } = pending
        pending = tail
        if (!(node instanceof Array) || known(node)(nodes)) { continue }
        const closure = /** @type {Established | undefined} */ (closures(node)[0])
        if (closure !== undefined && closure.size > size) {
            nodes = closure.nodes
            size = closure.size
            pending = prepend(/** @type {readonly unknown[]} */ (toArray(all)), null)
            continue
        }
        nodes = nodes(node, true)[1]
        size += 1
        pending = prepend(eagerOperandsOf(node), pending)
    }
    return { nodes, size, given: all, closures }
}

/**
 * A requested suffix after already completed values.
 *
 * A shared node is walked again only after a request matched since its last
 * walk began. The established values grow only with a match, so a walk with
 * none since repeats the last one step for step: it meets no request, and it
 * meets no barrier, for the last one met none. That bounds a trial by the
 * graph's nodes times the requests, not by its paths.
 *
 * @type {(exp: Exp, required: readonly Exp[], index: number, established: Established, selected: readonly (readonly [Exp, boolean])[]) => boolean}
 */
const demandsFrom = (exp, required, index, established, selected) => {
    let available = established
    /** @type {_Work | null} */
    let pending = { first: [exp], tail: null }
    // each walked node's request index when its last walk began
    let walked = empty
    while (index < required.length && known(required[Number(index)])(available.nodes)) { index += 1 }
    if (index === required.length) { return true }
    while (pending !== null) {
        const current = /** @type {_Work} */ (pending)
        const first = current.first
        pending = current.tail
        if (first === null) { return false }
        const node = first[0]
        if (Object.is(node, required[Number(index)])) {
            available = establishOver(available, [node])
            while (index < required.length && known(required[Number(index)])(available.nodes)) { index += 1 }
            if (index === required.length) { return true }
        } else if (!known(node)(available.nodes) && node instanceof Array && walked(node)[0] !== index) {
            walked = walked(node, index)[1]
            pending = prepend(prefix(node, selected), pending)
        }
    }
    return false
}

/**
 * Whether graph-node identities are established in the requested order before
 * any intervening unowned work. Already established values stop traversal and
 * satisfy repeated requested identities, including their guaranteed eager
 * dependencies. Primitive occurrences cannot name a required computation,
 * so a nonempty request containing one is refused.
 *
 * Selected facts name tests already evaluated on the current control path.
 * They permit only that exact conditional's selected operand, not other lazy
 * operations or a condition with merely equal structure.
 *
 * @type {(exp: Exp, required: readonly Exp[], established?: readonly Exp[], selected?: readonly (readonly [Exp, boolean])[]) => boolean}
 */
export const demandsInOrder = (exp, required, established = [], selected = []) => {
    if (required.length === 0) { return true }
    if (required.some(value => !(value instanceof Array))) { return false }
    return demandsFrom(exp, required, 0, establishOver(establishedNone(empty), [...established, ...selected.map(([test]) => test)]), selected)
}

/**
 * Whether `exp` demands `required` before any unowned work, once `available`
 * is established: demandsInOrder of one request, for a caller that keeps the
 * established nodes from one request to the next.
 *
 * @type {(exp: Exp, required: Exp, available: Established, selected?: readonly (readonly [Exp, boolean])[]) => boolean}
 */
export const demandedAfter = (exp, required, available, selected = []) =>
    required instanceof Array && demandsFrom(exp, [required], 0, available, selected)

/** A walk of what `exp` demands before any unowned work, once `available` is established, for {@link demandedIn}. @type {(exp: Exp, available: RefMap) => DemandWalk} */
export const demandWalk = (exp, available) => ({ available, met: empty, pending: { first: [exp], tail: null } })

/**
 * Whether the walk demands `required`: demandsInOrder of one request. What a
 * walk meets does not depend on the request, so the walk comes back as far as
 * it went, and the next request over the same established nodes goes on from
 * there.
 *
 * @type {(walk: DemandWalk, required: Exp) => readonly [boolean, DemandWalk]}
 */
export const demandedIn = (walk, required) => {
    if (!(required instanceof Array)) { return [false, walk] }
    const { available } = walk
    let { met, pending } = walk
    if (known(required)(available) || met(required)[0] !== undefined) { return [true, walk] }
    while (pending !== null) {
        const { first, tail } = /** @type {_Work} */ (pending)
        if (first === null) { return [false, { available, met, pending: null }] }
        pending = tail
        const [node] = first
        if (!(node instanceof Array) || known(node)(available) || met(node)[0] !== undefined) { continue }
        /** @type {_Before} */
        const before = { met, pending }
        met = met(node, before)[1]
        pending = prepend(prefix(node, []), pending)
        if (Object.is(node, required)) { return [true, { available, met, pending }] }
    }
    return [false, { available, met, pending }]
}

/**
 * The walk with one more value established, which it demands: a new walk
 * would meet the same nodes up to that one and pass it, so this one goes on
 * from there.
 *
 * @type {(walk: DemandWalk, value: Exp) => DemandWalk}
 */
export const passed = ({ available, met, pending }, value) => {
    const before = /** @type {_Before | undefined} */ (value instanceof Array ? met(value)[0] : undefined)
    return { ...before ?? { met, pending }, available: establish(available, [value]) }
}

/**
 * Length of the shortest required prefix whose remaining suffix is demanded in
 * order by the result. `before` has, for each required value, what is
 * established before it: the caller's own values, and the required ones ahead
 * of it with their eager dependencies. Unsuccessful demand trials keep their
 * newly matched values local. Primitive occurrences remain in the prefix
 * because they cannot name computations.
 *
 * @type {(exp: Exp, required: readonly Exp[], before: readonly Established[], selected?: readonly (readonly [Exp, boolean])[]) => number}
 */
export const requiredPrefixLength = (exp, required, before, selected = []) => {
    let index = required.reduce((/** @type {number} */ start, value, at) => value instanceof Array ? start : at + 1, 0)
    while (index < required.length && !demandsFrom(exp, required, index, before[Number(index)], selected)) { index += 1 }
    return index
}
