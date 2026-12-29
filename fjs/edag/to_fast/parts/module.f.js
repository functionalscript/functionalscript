/**
 * The parts of a region: the nodes it evaluates whatever is selected, the ones
 * more than one of its lazy operands reach, and the arms, each a lazy operand
 * with the nodes it alone reaches.
 *
 * A region is asked about its shared nodes at every depth of nested branches,
 * and a walk of everything below at every depth is quadratic. So the arms are
 * walked in turn, a node each, until one is left, and that one is not walked:
 * what it holds follows from the {@link _Places} of the whole region. Its own
 * places are then the region's without the others' ({@link heavyOf}), so its
 * region starts with them. A node is walked again only as part of an arm no
 * larger than the one left, which is at most a logarithm of times.
 *
 * @module
 * @import { Analysis, Node, Operand } from '../../analysis/types.ts'
 * @import { _Met, _Pending, _Walking } from './private.ts'
 * @import { _Arm, _Children, _Heavy, _Parts, _Places } from './types.ts'
 * @import { ById, Ids } from '../../../js/ast/by_id/types.ts'
 * @import { Stack } from '../../../types/stack_walk/types.ts'
 */

import { itemOperand, ownOperandsOf, stepOperands } from '../../analysis/module.f.js'
import { idGet, idHas, idRemove, idSet, idsOf, idsWith } from '../../../js/ast/by_id/module.f.js'
import { values } from '../../../types/btree/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { fromBottom, pushAll } from '../../../types/stack_walk/module.f.js'

/** Conditionally evaluated operands, including optional-chain regions. @type {(node: Node) => readonly Operand[]} */
const lazyOperands = node => {
    switch (node[0]) {
        case '?:': { return [node[2], node[3]] }
        case '&&': case '||': case '??': { return [node[2]] }
        case '.': { return node.length === 4 && node[3][0] === '|?.()' ? stepOperands(node[3]) : [] }
        case '?.': { return [node[2], ...stepOperands(node[3])] }
        case '?.()': { return [...node[2].map(itemOperand), ...stepOperands(node[3])] }
        default: { return [] }
    }
}

/** @type {(node: Node) => readonly Operand[]} */
export const eagerOperands = node => {
    switch (node[0]) {
        case '?:': case '&&': case '||': case '??': case '?.': case '?.()': { return [node[1]] }
        case '.': { return [node[1], node[2], ...node.length === 4 && node[3][0] === '|()' ? node[3][1].map(itemOperand) : []] }
        default: { return ownOperandsOf(node) }
    }
}

/** Reads already have a stable invocation value. @type {(node: Node) => boolean} */
export const isRead = node => ['arg', 'rest', 'frame', 'self', 'undefined'].includes(node[0])

/** What the roots reach, themselves included, with what is `known` to be reached; a binding stops traversal. @type {(children: _Children, stops: Ids, known?: Ids) => (roots: readonly Operand[]) => Ids} */
export const reachable = (children, stops, known = null) => roots => {
    let seen = known
    let pending = pushAll(roots, null)
    while (pending !== null) {
        const { top: value, rest } = pending
        pending = rest
        if (!(value instanceof Array) || idHas(stops, value[1]) || idHas(seen, value[1])) { continue }
        seen = idSet(seen, value[1], true)
        pending = pushAll(children(value[1]), pending)
    }
    return seen
}

/** @type {(from: ById<number | null>, values: readonly Operand[], position: number | null) => ById<number | null>} */
const withPosition = (from, values, position) => values.reduce((from, value) => {
    if (!(value instanceof Array)) { return from }
    const before = idGet(from, value[1])
    return before === undefined || before !== position ? idSet(from, value[1], before === undefined ? position : null) : from
}, from)

/**
 * Where each node the operands reach is reached from: the position of the one
 * operand, or `null` for more. An operand is before the node it is of, so the
 * nodes are taken from the last.
 *
 * @type {(children: _Children, stops: Ids, operands: readonly Operand[]) => ById<number | null>}
 */
export const reachedFrom = (children, stops, operands) => {
    /** @type {ById<number | null>} */
    let from = null
    /** @type {readonly (readonly [readonly Operand[], number | null])[]} */
    const given = operands.map((operand, position) => [[operand], position])
    for (const [values, position] of given) { from = withPosition(from, values, position) }
    for (const i of idsOf(reachable(children, stops)(operands)).toReversed()) { from = withPosition(from, children(i), idGet(from, i) ?? null) }
    return from
}

/** @type {(index: number) => Operand} */
export const nodeRef = index => ['#', index]

/** The nodes the operands name which have places: neither a binding nor a read. @type {(a: Analysis, bound: Ids, operands: readonly Operand[]) => readonly number[]} */
const placedIn = (a, bound, operands) => operands.flatMap(value =>
    value instanceof Array && !idHas(bound, value[1]) && !isRead(a.nodes[Number(value[1])]) ? [value[1]] : [])

/** The places of a region known to repeat no node, which is all it asks. @type {_Places} */
export const noPlaces = { counts: null, repeats: 0 }

/** Add the places the roots give to the ones known, and whether the heavy arm is among them. @type {(a: Analysis, bound: Ids, places: _Places, heavy: number | null, roots: readonly Operand[]) => { readonly places: _Places, readonly met: boolean }} */
const withRoots = (a, bound, places, heavy, roots) => {
    let { counts, repeats } = places
    let met = false
    let pending = pushAll(placedIn(a, bound, roots), null)
    while (pending !== null) {
        const { top: i, rest } = pending
        pending = rest
        if (i === heavy) {
            met = true
            continue
        }
        const count = idGet(counts, i) ?? 0
        counts = idSet(counts, i, count + 1)
        if (count === 1) { repeats += 1 }
        if (count === 0) { pending = pushAll(placedIn(a, bound, ownOperandsOf(a.nodes[Number(i)])), pending) }
    }
    return { places: { counts, repeats }, met }
}

/**
 * The places of the region of these roots. Where they reach the heavy arm of
 * the region around them its places are taken as they are.
 *
 * @type {(a: Analysis, bound: Ids, heavy: _Heavy | null, roots: readonly Operand[]) => _Places}
 */
export const placesOf = (a, bound, heavy, roots) => {
    if (heavy !== null) {
        const { places, met } = withRoots(a, bound, heavy.places, heavy.root, roots)
        if (met) { return places }
    }
    return withRoots(a, bound, noPlaces, null, roots).places
}

/** How often each node is named. @type {(names: readonly number[]) => ById<number>} */
const counted = names => names.reduce((/** @type {ById<number>} */ counts, i) => idSet(counts, i, (idGet(counts, i) ?? 0) + 1), null)

/**
 * Walk the arms in turn until one is left. A node is an arm's own once all its
 * places are met in that arm, and is then walked as one of it. The nodes met in
 * more than one arm come back as `between`. So does one with places not met:
 * they are in the arm left, or below another such node.
 *
 * @type {(named: (index: number) => readonly number[], places: _Places, shared: Ids, roots: readonly number[]) => { readonly walked: readonly _Walking[], readonly left: number | null, readonly between: readonly number[] }}
 */
const inTurn = (named, places, shared, roots) => {
    /** @type {ById<_Met>} */
    let met = null
    /** @type {Stack<_Walking>} */
    let walked = null
    /** @type {readonly _Walking[]} */
    let active = roots.map(root => ({ root, pending: { top: root, rest: null }, nodes: null }))
    while (active.length > 1) {
        /** @type {Stack<_Walking>} */
        let next = null
        for (const { root, pending, nodes } of active) {
            if (pending === null) {
                walked = { top: { root, pending, nodes }, rest: walked }
                continue
            }
            /** @type {_Pending} */
            let rest = pending.rest
            for (const i of named(pending.top)) {
                if (idHas(shared, i)) { continue }
                /** @type {_Met | undefined} */
                const before = idGet(met, i)
                /** @type {number} */
                const count = (before?.count ?? 0) + 1
                /** @type {number | null} */
                const arm = before === undefined || before.arm === root ? root : null
                met = idSet(met, i, { count, arm })
                if (arm !== null && count === idGet(places.counts, i)) { rest = { top: i, rest } }
            }
            next = { top: { root, pending: rest, nodes: { top: pending.top, rest: nodes } }, rest: next }
        }
        active = fromBottom(next)
    }
    const left = active.length === 0 ? null : active[0].root
    return {
        walked: fromBottom(walked),
        left,
        between: met === null ? [] : toArray(values(met)).flatMap(([i, { count, arm }]) =>
            arm === null || arm !== left && count !== idGet(places.counts, i) ? [i] : []),
    }
}

/**
 * The parts of the region of these roots. A region without a repeated node has
 * no arm to tell from another, and nothing of its lazy operands is known.
 * Neither has one without lazy operands.
 *
 * @type {(a: Analysis, bound: Ids, places: _Places, roots: readonly Operand[]) => _Parts}
 */
export const partsOf = (a, bound, places, roots) => {
    /** @type {_Children} */
    const own = i => ownOperandsOf(a.nodes[Number(i)])
    const eager = reachable(i => eagerOperands(a.nodes[Number(i)]), bound)(roots)
    const eagerNodes = idsOf(eager)
    /** @type {(index: number) => number} */
    const count = i => idGet(places.counts, i) ?? 0
    const open = places.repeats === 0 ? [] : eagerNodes.flatMap(i => placedIn(a, bound, lazyOperands(a.nodes[Number(i)])))
    if (open.length === 0) { return { eager, known: eager, repeated: eagerNodes.filter(i => count(i) > 1), arms: [], ways: null, own: i => idHas(eager, i) ? own(i) : [] } }
    /** @type {(index: number) => readonly number[]} */
    const named = i => placedIn(a, bound, own(i))
    // An eager node with a place in a lazy operand is in that operand, and so
    // is all it reaches, which is in a lazy operand of the node itself too.
    const eagerPlaces = counted([...placedIn(a, bound, roots), ...eagerNodes.flatMap(i => placedIn(a, bound, eagerOperands(a.nodes[Number(i)])))])
    const lazy = open.filter(i => !idHas(eager, i))
    const reach = reachable(own, bound)
    const shared = reach([...eagerNodes.filter(i => count(i) > (idGet(eagerPlaces, i) ?? 0)), ...lazy.filter(i => count(i) > 1)].map(nodeRef))
    const { walked, left, between } = inTurn(named, places, idsWith(shared, eagerNodes), lazy.filter(i => !idHas(shared, i)))
    const known = idsWith(idsWith(eager, idsOf(shared)), idsOf(reach(between.map(nodeRef))))
    const knownNodes = idsOf(known)
    const repeated = knownNodes.filter(i => count(i) > 1)
    // A computed key is spelled by what its conversion takes, so that is where
    // the region of one starts: the conversion itself is the arm's only way in.
    /** @type {(root: number) => number} */
    const face = root => {
        const inner = a.nodes[Number(root)][0] === 'Number' ? named(root).filter(i => !idHas(known, i)) : []
        return inner.length === 0 ? root : inner[0]
    }
    const light = walked.map(({ root, nodes }) => {
        const list = fromBottom(nodes)
        return { root: face(root), nodes: list, reaches: list.flatMap(named).filter(i => idHas(known, i)), repeats: list.filter(i => count(i) > 1).length }
    })
    const lightNodes = light.flatMap(({ nodes }) => nodes)
    const met = left === null ? null : counted([...placedIn(a, bound, roots), ...[...knownNodes, ...lightNodes].flatMap(named)])
    /** @type {readonly _Arm[]} */
    const arms = [
        ...light.map(arm => ({ ...arm, repeats: arm.repeats > 0 })),
        // what the arm left holds is what the others do not account for
        ...left === null ? [] : [{
            root: face(left), nodes: null,
            reaches: knownNodes.filter(i => count(i) > (idGet(met, i) ?? 0)),
            repeats: places.repeats > light.reduce((sum, { repeats }) => sum + repeats, repeated.length),
        }],
    ]
    const entries = arms.reduce((/** @type {ById<readonly Operand[]>} */ map, arm) => idSet(map, arm.root, arm.reaches.map(nodeRef)), null)
    const faces = idsWith(null, arms.map(({ root }) => root))
    // the way to an arm from a root that is not its face
    const ways = idsWith(null, lazy.filter(i => !idHas(known, i) && !idHas(faces, i)))
    return { eager, known, repeated, arms, ways, own: i => idHas(known, i) || idHas(ways, i) ? own(i) : idGet(entries, i) ?? [] }
}

/**
 * The places of the arm that was not walked, once `available` is bound for it:
 * the region's without the ones the nodes outside of it give.
 *
 * @type {(a: Analysis, bound: Ids, places: _Places, roots: readonly Operand[], parts: _Parts, available: Ids) => _Heavy | null}
 */
export const heavyOf = (a, bound, places, roots, { known, arms, ways, own }, available) => {
    const heavy = arms.find(({ nodes }) => nodes === null)
    if (heavy === undefined) { return null }
    const { root } = heavy
    const inside = reachable(own, available)(heavy.reaches.map(nodeRef))
    const outside = idsOf(idsWith(ways, [...idsOf(known).filter(i => !idHas(inside, i)), ...arms.flatMap(({ nodes }) => nodes ?? [])]))
    let { counts, repeats } = places
    for (const i of outside) {
        if ((idGet(counts, i) ?? 0) > 1) { repeats -= 1 }
        counts = idRemove(counts, i)
    }
    for (const i of [...placedIn(a, bound, roots), ...outside.flatMap(i => placedIn(a, bound, ownOperandsOf(a.nodes[Number(i)])))]) {
        const count = idGet(counts, i)
        // the arm keeps the one place it has
        if (count === undefined || i === root) { continue }
        if (count === 2) { repeats -= 1 }
        counts = idSet(counts, i, count - 1)
    }
    return { root, places: { counts, repeats } }
}
