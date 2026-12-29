/**
 * EDAG to normalized Foundation AST. Identity analysis runs once at admission;
 * this conversion owns value placement and reconstruction of structured loops.
 * A serializer receives prepared instructions, never a graph to analyze.
 *
 * @module
 * @import { Analysis, Node, Operand, Step as GraphStep } from '../analysis/types.ts'
 * @import { Exp } from '../types.ts'
 * @import { Context, Done, Work, _Ordered, _Plan } from './private.ts'
 * @import { FastParts, Invocation, _FunctionBody } from './types.ts'
 * @import { RefMap } from '../../types/ref_map/types.ts'
 * @import { Stack } from '../../types/stack_walk/types.ts'
 * @import { Ids } from '../../js/ast/by_id/types.ts'
 * @import { BindingId, Block, Function as FastFunction, FunctionTarget, Key, LoopTarget, Operator, Statement, Step, Value } from '../../js/ast/types.ts'
 */

import { assertNotNullish } from '../../asserts/module.f.js'
import { argumentsRead, checked, identityAnalysis, mergeable, scopeHolds } from '../analysis/module.f.js'
import { keepsRecursion, loopOf } from '../loop/module.f.js'
import { fixed } from '../module.f.js'
import { isSpread, mapOperator, operatorOperands } from '../../js/ast/module.f.js'
import { mapOk, okThen } from '../../types/result/module.f.js'
import { idFrom, idGet, idHas, idRemove, idSet, idsOf, idsWith } from '../../js/ast/by_id/module.f.js'
import { freeBindings } from '../../js/ast/control/module.f.js'
import { demandWalk, demandedIn, establish, passed } from '../demand/module.f.js'
import { empty as noNodes } from '../../types/ref_map/module.f.js'
import { _tailCalls } from './tail/module.f.js'
import { _joinResults } from './join/module.f.js'
import { eagerOperands, heavyOf, isRead, nodeRef, noPlaces, partsOf, placesOf, reachable, reachedFrom } from './parts/module.f.js'
import { generate } from '../../types/array/generate/module.f.js'
import { fromBottom } from '../../types/stack_walk/module.f.js'

/** What a node names where it stands: a function's captures, a call's callee. @type {(node: Node) => readonly Operand[]} */
const namedOperands = node => node[0] === '=>' ? node[2] : node[0] === '()' || node[0] === '?.()' ? [node[1]] : []

/** What a scope's outermost region has around it. */
const outermost = /** @type {const} */ ({ regions: null, deferred: null, established: noNodes, heavy: null })

/**
 * For each value, everything established but for it: what its own regions have.
 * Halves, so that each value is established a logarithm of times.
 *
 * @type {(established: RefMap, values: readonly Exp[]) => readonly RefMap[]}
 */
const establishedWithout = (established, values) => {
    if (values.length < 2) { return values.map(() => established) }
    const half = values.length >> 1
    const first = values.slice(0, half)
    const second = values.slice(half)
    return [...establishedWithout(establish(established, second), first), ...establishedWithout(establish(established, first), second)]
}

/** A graph key's conversion is metadata, not a second Number operation. @type {(a: Analysis, key: Operand) => Key<Operand>} */
const graphKey = (a, key) => key instanceof Array
    ? ['Number', /** @type {Extract<Node, readonly ['Number', Operand]>} */ (a.nodes[Number(key[1])])[1]]
    : /** @type {string | number} */ (key)

/** @type {(a: Analysis, step: GraphStep) => Step<Operand>} */
const graphStep = (a, step) => {
    /** @type {readonly Extract<GraphStep, readonly [unknown, unknown, unknown]>[]} */
    let before = []
    let current = step
    while (current.length === 3) {
        before = [current, ...before]
        current = current[2]
    }
    /** @type {Step<Operand>} */
    let result = current[0] === '|.' ? ['|.', graphKey(a, current[1])] : current
    for (const previous of before) {
        result = previous[0] === '|.' ? ['|.', graphKey(a, previous[1]), result]
            : [previous[0], previous[1], result]
    }
    return result
}

/** Preserve ordinary operation spelling while changing operand vocabulary. @type {(a: Analysis, node: Node) => Operator<Operand>} */
const graphOperator = (a, node) => {
    switch (node[0]) {
        case 'fn': { return ['.', node[1], node[2]] }
        case '[]': { return ['array', node[1]] }
        case '{}': { return ['object', node[1]] }
        case 'memberPresent': { return ['memberPresent', node[1], graphKey(a, node[2])] }
        case '.': case '?.': {
            const key = graphKey(a, node[2])
            return node.length === 3 ? [node[0], node[1], key] : [node[0], node[1], key, graphStep(a, node[3])]
        }
        case '?.()': { return node.length === 3 ? node : ['?.()', node[1], node[2], graphStep(a, node[3])] }
        default: { return /** @type {Operator<Operand>} */ (node) }
    }
}


/** A final result block has no invocation boundary to retain. @type {(block: Block) => Block} */
const terminal = block => {
    let current = block
    while (current.exit[0] === 'yield' && current.exit[1].length === 1) {
        const value = current.exit[1][0]
        if (!(value instanceof Array) || value[0] !== 'block') { return current }
        current = { statements: [...current.statements, ...value[1].statements], exit: value[1].exit }
    }
    return current
}

/** Deliver a result through the worklist, never through the host call stack. @type {<T>(done: Done<T>, value: T) => Work} */
const deliver = (done, value) => () => done(value)

/** The count a function names: its `length`, where that is not all its parameters. @type {(length: number, parameters: readonly BindingId[]) => { readonly length?: number }} */
const counted = (length, parameters) => length === parameters.length ? {} : { length }

/** @type {<T, U>(items: readonly T[], visit: (item: T, index: number, done: Done<U>) => Work, done: Done<readonly U[]>, index?: number, values?: Stack<U>) => Work} */
const gather = (items, visit, done, index = 0, values = null) => () => index === items.length
    ? done(fromBottom(values))
    : visit(items[Number(index)], index, value => gather(items, visit, done, index + 1, { top: value, rest: values }))

/** What a worklist ends with. @type {(work: Work) => any} */
const finish = work => {
    /** @type {ReturnType<Work>} */
    let current = work
    while (typeof current === 'function') { current = current() }
    return current
}

/**
 * The conversion of a trusted identity table, in parts. A function's body
 * reads nothing of the scope around it but its captures, so the functions
 * that no other holds are converted each alone, with the ones inside it:
 * `part(k)` answers for the `k`th of `count`, and `last` places them all in
 * the root's region.
 *
 * A binding is its number, and every
 * binding made here has one no other has. Required definitions remain in
 * their execution region. A value shared between lazy regions has one lazy
 * definition in their common region, including its shared dependencies.
 *
 * @type {(a: Analysis, external?: readonly (readonly [number, BindingId])[], invocation?: Invocation) => FastParts}
 */
const partsFromAnalysis = (a, external = [], invocation = {}) => {
    const count = a.nodes.length
    const holdsRest = scopeHolds(a, 'rest')
    const holdsSelf = scopeHolds(a, 'self')
    const reads = argumentsRead(a)
    /**
     * How many parameters a function has: its `length`, and as many as the
     * arguments it reads where it reads one past them. A function with a
     * rest array has its `length` and the ones its `option` counts, and
     * reads an argument past them from the array, which starts there.
     *
     * @type {(length: number, option: number | undefined, i: number, member?: number) => number}
     */
    const positional = (length, option, i, member) => holdsRest(i, member) ? fixed(length, option) : Math.max(length, reads(i, member))
    // What the caller supplies it has numbered, with any numbers: every
    // binding made here is above all of them, from `origin`, but for the
    // root's own, which are below all of them, from `floor`.
    const supplied = [
        ...external.map(([, id]) => id), ...(invocation.parameters ?? []), ...(invocation.captures ?? []),
        ...[invocation.rest, invocation.self, invocation.args].flatMap(id => id === undefined ? [] : [id]),
    ]
    const origin = supplied.reduce((origin, id) => id >= origin ? Math.floor(id) + 1 : origin, 0)
    const floor = supplied.reduce((floor, id) => id < floor ? Math.floor(id) : floor, 0)
    const ids = a.nodes.map((_, index) => external.find(([node]) => node === index)?.[1] ?? origin + index)
    const loops = a.nodes.map((node, i) => node[0] === '=>' ? loopOf(a, i) : null)
    // Every binding made here has an index no other has. The nodes take the
    // first `count`. Each node then has a range `width` wide for a
    // function's parameters, at most `maxLength`, its rest, self, loop and
    // result, and its captures, or a group's peers and captures, however
    // many: more than there are nodes where the captures are literals.
    // What does not fit that range follows all of
    // them, a part for each node as wide as the widest needs: a loop's
    // entry parameters and rest, the roots before the last of a comma or a
    // loop, and the members of a group, each a function's range of its own.
    const width = 32 + a.nodes.reduce((most, node) => {
        const held = node[0] === '=>' ? node[2].length : node[0] === 'group' ? node[2].length + node[1].length : 0
        return held > most ? held : most
    }, count)
    /** Where a node's range starts. @type {(index: number) => number} */
    const range = index => origin + count + index * width
    /** What a function takes after its range: entry parameters, entry rest, anchors. @type {(length: number, anchors: number) => number} */
    const entryNeed = (length, anchors) => length + 1 + anchors
    /** A member's range and what follows it. @type {(length: number, slots: number) => number} */
    const memberNeed = (length, slots) => 32 + slots + entryNeed(length, 0)
    const needs = a.nodes.map((node, i) => node[0] === '=>' ? entryNeed(positional(node[1], node[4], i), loops[Number(i)]?.asserts.length ?? 0)
        : node[0] === 'group' ? node[2].reduce((sum, [length, , option], k) => sum + memberNeed(positional(length, option, i, k), node[1].length), 0)
        : node[0] === ',' ? node[1].length : 0)
    const widest = needs.reduce((widest, need) => need > widest ? need : widest, 0)
    /** Where a node's part after the ranges starts; `count` is the root's. @type {(index: number) => number} */
    const extra = index => range(count) + index * widest
    // After every part, each function has what a later conversion of its
    // body makes: the bindings of one function a stride apart, so that
    // they never run out and never meet another function's. A function is
    // a node or a member of a group, a group's members numbered after the
    // nodes; of one function's bindings the tail conversion takes every
    // other one and the joins the ones between.
    const mostMembers = a.nodes.reduce((most, node) => node[0] === 'group' && node[2].length > most ? node[2].length : most, 0)
    const functions = count + count * mostMembers
    /** The `k`th binding `part` of the conversion of a function's body makes: `0` the tail's, `1` the joins'. @type {(index: number, part: 0 | 1, member?: number) => (k: number) => BindingId} */
    const freshOf = (index, part, member) => k =>
        extra(count + 1) + (2 * k + part) * functions + (member === undefined ? index : count + index * mostMembers + member)
    /** @type {(base: number, extra: number, index: number, length: number, slots: number, peers: readonly BindingId[], member?: number) => Omit<Context, 'functions' | 'regions' | 'deferred' | 'established' | 'heavy'>} */
    const contextOf = (base, extra, index, length, slots, peers, member) => ({
        target: member === undefined ? { kind: 'function', index } : { kind: 'function', index, member },
        parameters: generate(length, k => base + k),
        rest: base + 16,
        self: base + 17,
        captures: generate(slots, k => base + 32 + k),
        peers,
        loop: base + 18,
        result: base + 19,
        entry: generate(length, k => extra + k),
        entryRest: extra + length,
        anchors: extra + length + 1,
    })
    /** The context of the function at `i`. @type {(i: number, node: Extract<Node, readonly ['=>', ...readonly unknown[]]>) => ReturnType<typeof contextOf>} */
    const contextAt = (i, node) => contextOf(range(i), extra(i), i, positional(node[1], node[4], i), node[2].length, [])
    // All projections in this region refer to the same declarations.
    const groups = a.nodes.map((node, i) => {
        if (node[0] !== 'group') { return null }
        const peers = node[2].map((_, k) => range(i) + k)
        const slots = node[1].map((_, k) => range(i) + peers.length + k)
        // each member's range follows the one before it
        const starts = node[2].reduce((/** @type {readonly number[]} */ starts, [length, , option], k) =>
            [...starts, starts[Number(starts.length - 1)] + memberNeed(positional(length, option, i, k), slots.length)], [extra(i)])
        return { peers, slots, members: node[2].map(([length, , option], k) => contextOf(starts[Number(k)], starts[Number(k)] + 32 + slots.length, i, positional(length, option, i, k), slots.length, peers, k)) }
    })
    const rootContext = { peers: [], target: /** @type {FunctionTarget} */ ({ kind: 'function', index: -1 }), parameters: invocation.parameters ?? generate(a.nodes.reduce((count, node) => node[0] === 'arg' && node[1] >= count ? node[1] + 1 : count, 0), index => floor - 32 - index), rest: invocation.rest ?? floor - 1, self: invocation.self ?? floor - 2, captures: invocation.captures ?? generate(a.nodes.reduce((count, node) => node[0] === 'frame' && node[1] >= count ? node[1] + 1 : count, 0), index => floor - 64 - index), loop: floor - 3, result: floor - 4, entry: [], entryRest: floor - 5, anchors: extra(count) }
    /** What a node names where it stands. @type {(index: number) => readonly Operand[]} */
    const named = i => namedOperands(a.nodes[Number(i)])
    /** `anchors` is where the indices of the roots before the last start. @type {(context: Context, bound: Ids, roots: readonly Operand[], done: Done<Block>, anchors?: number) => Work} */
    const region = (context, bound, given, done, anchors = context.anchors) => () => {
        // A root before the last is evaluated for what it does, and a read
        // of a node already bound required does nothing. A deferred one is
        // evaluated by its read, and a literal is kept as written.
        const roots = given.filter((root, position) => position === given.length - 1
            || !(root instanceof Array) || !idHas(bound, root[1]) || idHas(context.deferred, root[1]))
        /** @type {(context: Context, bound: Ids, value: Operand, done: Done<Value>) => Work} */
        const valueOf = (context, bound, value, done) => () => {
            if (!(value instanceof Array)) { return deliver(done, value) }
            const i = value[1]
            if (idHas(bound, i)) { return deliver(done, ['ref', ids[Number(i)]]) }
            if (idHas(context.regions, i)) {
                return region(context, bound, [value], block => deliver(done, block.statements.length === 0 && block.exit[0] === 'yield'
                    ? block.exit[1][0] : ['block', block]))
            }
            const node = a.nodes[Number(i)]
            switch (node[0]) {
                case 'undefined': { return deliver(done, undefined) }
                // every argument a function reads is a parameter, but
                // where it has a rest array, which holds the ones past
                // its `length` and what its `option` counts
                case 'arg': { return deliver(done, node[1] < context.parameters.length ? ['ref', context.parameters[Number(node[1])]]
                    : ['.', ['ref', context.rest], node[1] - context.parameters.length]) }
                case 'rest': { return deliver(done, ['ref', context.rest]) }
                case 'args': { return deliver(done, ['ref', invocation.args ?? rootContext.rest]) }
                case 'self': { return deliver(done, ['ref', node.length === 1 ? context.self : context.peers[Number(node[1])]]) }
                case 'frame': { return deliver(done, ['ref', context.captures[Number(node[1])]]) }
                case 'group': {
                    const group = assertNotNullish(groups[Number(i)])
                    /** @type {(entry: readonly [number, Operand] | readonly [number, Operand, number], k: number, next: Done<Statement>) => Work} */
                    const defineMember = ([length, body], k, next) => {
                        const member = group.members[Number(k)]
                        return region({ ...member, functions: context.functions, ...outermost }, null, [body], raw => {
                            const placed = _joinResults(terminal(raw), freshOf(i, 1, k))
                            const exit = /** @type {Extract<Block['exit'], readonly ['yield', readonly Value[]]>} */ (placed.exit)
                            const uses = freeBindings(placed, [])
                            /** @type {FastFunction} */
                            const fn = {
                                target: member.target, group: group.peers,
                                parameters: member.parameters, ...counted(length, member.parameters), rest: uses.includes(member.rest) ? member.rest : null, self: null,
                                captures: [
                                    ...group.slots.map((slot, j) => ({ binding: member.captures[Number(j)], value: /** @type {const} */ (['ref', slot]) })),
                                    ...group.peers.filter(peer => uses.includes(peer)).map(peer => ({ binding: peer, value: /** @type {const} */ (['ref', peer]) })),
                                ],
                                body: placed.exit[0] === 'throw' ? placed : { statements: placed.statements, exit: ['return', member.target, exit[1][0]] },
                            }
                            return deliver(next, ['define', group.peers[Number(k)], ['function', fn], 'required'])
                        })
                    }
                    const peers = group.peers.map(peer => /** @type {const} */ (['ref', peer]))
                    return gather(node[1], (slot, k, next) => valueOf(context, bound, slot, value =>
                        deliver(next, /** @type {Statement} */ (['define', group.slots[Number(k)], value, 'required']))), captures =>
                        gather(node[2], defineMember, members => deliver(done, ['block', {
                            statements: [...captures, ...members], exit: ['yield', [['array', peers]]],
                        }])))
                }
                case 'fn': {
                    const owner = /** @type {import('../analysis/types.ts').Ref} */ (node[1])[1]
                    const peer = assertNotNullish(groups[Number(owner)]).peers[Number(node[2])]
                    if (idHas(bound, owner)) {
                        // A deferred or externally supplied group has one bundle
                        // of members. An ordinary group has lexical declarations.
                        return idHas(context.deferred, owner) || external.some(([i]) => i === owner)
                            ? deliver(done, ['.', ['ref', ids[Number(owner)]], node[2]])
                            : deliver(done, ['ref', peer])
                    }
                    return valueOf(context, bound, node[1], value => {
                        const group = terminal(/** @type {readonly ['block', Block]} */ (value)[1])
                        return deliver(done, ['block', { statements: group.statements, exit: ['yield', [['ref', peer]]] }])
                    })
                }
                case '=>': {
                    /** @type {(outer: Context, bound: Ids, i: number, done: Done<FastFunction>) => Work} */
                    const functionOf = (outer, bound, i, done) => () => {
                        const node = /** @type {Extract<Node, readonly ['=>', number, readonly Operand[], Operand]>} */ (a.nodes[Number(i)])
                        const context = contextAt(i, node)
                        const body = assertNotNullish(idGet(outer.functions, i))
                        return gather(node[2], (value, k, next) => valueOf(outer, bound, value, value => deliver(next, { binding: context.captures[Number(k)], value })), captures =>
                            deliver(done, { parameters: body.parameters, ...counted(node[1], body.parameters), rest: body.rest, self: body.self, body: body.body, target: body.target, captures }))
                    }
                    const captures = node[2].flatMap(value => value instanceof Array && !idHas(bound, value[1]) && !isRead(a.nodes[Number(value[1])]) ? [value[1]] : [])
                    return gather(captures, (capture, _, next) => valueOf(context, bound, ['#', capture], value => deliver(next, /** @type {Statement} */ (['define', ids[Number(capture)], value, 'required']))), statements =>
                        functionOf(context, idsWith(bound, captures), i, fn => deliver(done, statements.length === 0 ? ['function', fn]
                            : ['block', { statements, exit: ['yield', [['function', fn]]] }])))
                }
                case ',': { return region(context, bound, node[1], block => deliver(done, block.statements.length === 0 && block.exit[0] === 'yield' ? block.exit[1][0] : ['block', block]), extra(i)) }
                case 'throw': { return valueOf(context, bound, node[1], value => deliver(done, ['block', { statements: [], exit: ['throw', value] }])) }
                case '?:': {
                    return valueOf(context, bound, node[1], condition => region(context, bound, [node[2]], then => region(context, bound, [node[3]], otherwise => deliver(done, ['if', condition, then, otherwise]))))
                }
                default: {
                    const operator = graphOperator(a, node)
                    const operands = operatorOperands(operator)
                    const eagerCount = eagerOperands(node).length - (node[0] === '.' && !(node[2] instanceof Array) ? 1 : 0)
                    /** @type {(context: Context, available: Ids, statements: readonly Statement[]) => Work} */
                    const construct = (context, available, statements) => gather(operands, (operand, position, next) => position >= eagerCount
                        ? region(context, available, [operand], block => deliver(next, /** @type {Value} */ (['block', block])))
                        : valueOf(context, available, operand, next), values => {
                        const value = mapOperator((_, index) => values[Number(index)])(operator)
                        return deliver(done, statements.length === 0 ? value : ['block', { statements, exit: ['yield', [value]] }])
                    })
                    const callee = node[0] === '()' || node[0] === '?.()' ? node[1] : null
                    return callee instanceof Array && !idHas(bound, callee[1]) && !isRead(a.nodes[Number(callee[1])])
                        ? valueOf(context, bound, callee, value => construct(
                            // only an optional call has regions after its callee
                            node[0] === '()' ? context : { ...context, established: establish(context.established, [a.exps[Number(callee[1])]]) },
                            idSet(bound, callee[1], true), [['define', ids[Number(callee[1])], value, 'required']]))
                        : construct(context, bound, [])
                }
            }
        }
        const only = roots.length === 1 ? roots[0] : undefined
        const single = only instanceof Array && !idHas(bound, only[1]) ? only[1] : null
        const node = single === null ? null : a.nodes[Number(single)]
        if (single !== null && node !== null && node[0] === ',') { return region(context, bound, node[1], done, extra(single)) }
        const places = context.heavy !== undefined ? placesOf(a, bound, context.heavy, roots) : noPlaces
        const parts = partsOf(a, bound, places, roots)
        const { own } = parts
        const eager = idsOf(parts.eager)
        // A value used only within one operand belongs to that operand's
        // region, after the preceding operands and their implicit work.
        const operands = node === null ? [] : node[0] === 'group' ? node[1] : node[0] === '=>' ? node[2] : operatorOperands(graphOperator(a, node))
        // An arm with a repeated node of its own stands for all of those.
        const repeatedHere = [...parts.repeated, ...parts.arms.flatMap(({ root, repeats }) => repeats ? [root] : [])]
        const from = repeatedHere.length === 0 ? null : reachedFrom(own, bound, operands)
        const uses = repeatedHere.map(i => idGet(from, i) ?? null)
        // A function that reads itself is named here, at the region's start,
        // and its captures with it. What they hold is then needed here too,
        // before any operand: a value repeated inside one operand and held
        // by such a function is this region's, not that operand's, or the
        // capture would be written with a copy of it. So is a callee or a
        // capture the root names through its operand: it is named here, not
        // in that operand's region, and what it holds with it.
        const recursive = eager.filter(i => a.nodes[Number(i)][0] === '=>' && assertNotNullish(idGet(context.functions, i)).named)
        const below = idsOf(reachable(named, bound)(roots)).filter(i => i !== single && !operands.some(operand => operand instanceof Array && operand[1] === i))
        const held = reachable(own, bound)([...recursive.flatMap(i =>
            /** @type {Extract<Node, readonly ['=>', number, readonly Operand[], Operand]>} */ (a.nodes[Number(i)])[2]), ...below.map(nodeRef)])
        const within = repeatedHere.map((i, index) => uses[Number(index)] !== null && !idHas(held, i))
        const local = uses.flatMap((position, index) => {
            const operand = within[Number(index)] ? operands[Number(position)] : undefined
            return operand instanceof Array ? [operand[1]] : []
        })
        const sharedHere = parts.repeated.filter((_, index) => !within[Number(index)])
        const regions = idsWith(roots.reduce((/** @type {Ids} */ ids, root) => root instanceof Array ? idRemove(ids, root[1]) : ids, context.regions), local)
        const crosses = sharedHere.filter(i => !idHas(parts.eager, i))
        const settled = crosses.length === 0 ? bound : idsWith(bound, eager)
        const splits = idsWith(null, crosses.filter(i => idsOf(reachable(own, settled)([nodeRef(i)])).every(j => mergeable(a.nodes[Number(j)]) && a.nodes[Number(j)][0] !== ',')))
        const shared = sharedHere.filter(i => !idHas(splits, i))
        const promoted = reachable(own, bound)(crosses.filter(i => !idHas(splits, i)).map(nodeRef))
        // Region roots and established owners can name their callees and
        // captures immediately. A name needed only inside a later operand
        // stays in that operand's value block.
        const owners = [...shared.filter(i => idHas(parts.eager, i)), ...recursive]
        const prefix = reachable(named, bound)([...roots, ...owners.map(nodeRef)])
        const namedHere = eager.flatMap(i => {
            const node = a.nodes[Number(i)]
            return node[0] === '=>'
                ? node[2].flatMap(value => value instanceof Array && !isRead(a.nodes[Number(value[1])]) ? [value[1]] : [])
                : (node[0] === '()' || node[0] === '?.()') && node[1] instanceof Array && !isRead(a.nodes[Number(node[1][1])])
                    ? [node[1][1]] : []
        })
        const movable = (/** @type {number} */ i, /** @type {Ids} */ established) => {
            const node = a.nodes[Number(i)]
            const stable = (/** @type {Operand} */ value) => !(value instanceof Array) || idHas(bound, value[1]) || idHas(established, value[1]) || isRead(a.nodes[Number(value[1])])
            if (node[0] === '[]') { return node[1].every(item => !isSpread(item) && stable(item)) }
            if (node[0] === '{}') { return node[1].every(entry => entry[0] === ':' && !(entry[1] instanceof Array) && stable(entry[2])) }
            return node.length === 1 || node[0] === 'group' && node[1].every(stable) || node[0] === '=>' && node[2].every(stable)
        }
        const ownersHere = idsWith(null, owners)
        const candidates = idsOf(idsWith(null, [...owners, ...namedHere.filter(i => idHas(prefix, i) || movable(i, ownersHere))])).filter(i => !idHas(bound, i))
        let ownedHere = idsWith(null, [...candidates, ...shared.filter(i => idHas(promoted, i))])
        const ownedFirst = idsOf(ownedHere)
        /** The owners found on the way. @type {Stack<number>} */
        let ownedLater = null
        /** @type {Ids} */
        let requiredHere = null
        /** @type {Ids} */
        let reached = null
        /** @type {Stack<_Ordered>} */
        let ordered = null
        // What the bindings and this region's required owners establish, but
        // for the `unproved` owners: they are added only where an owner's
        // placement has to be proved.
        let established = context.established
        /** @type {Stack<Exp>} */
        let unproved = null
        // what the ordered plans reach, but for the `latest` ones
        /** @type {Ids} */
        let prior = null
        /** @type {Stack<Operand>} */
        let latest = null
        for (const [position, root] of roots.map((root, position) => /** @type {const} */ ([position, root]))) {
            const exp = root instanceof Array ? a.exps[Number(root[1])] : root
            // without a candidate nothing asks what a root reaches
            const asked = candidates.length === 0 ? [] : [root]
            const eagerHere = reachable(i => eagerOperands(a.nodes[Number(i)]), bound)(asked)
            const allHere = reachable(own, bound)(asked)
            for (const i of candidates) {
                if (idHas(requiredHere, i) || idHas(reached, i) || !idHas(allHere, i)) { continue }
                const stable = movable(i, requiredHere)
                if (!stable && !idHas(eagerHere, i)) { continue }
                if (!stable) {
                    established = establish(established, fromBottom(unproved))
                    unproved = null
                    // one walk answers for all asked over the same established nodes
                    let walk = demandWalk(exp, established)
                    const [atOnce, first] = demandedIn(walk, a.exps[Number(i)])
                    walk = first
                    let demanded = atOnce
                    if (!demanded) {
                        // Establish complete earlier computations before this owner.
                        // Implicit lookup, key conversion and spread barriers have
                        // no separate graph node and retain first-demand storage.
                        // Earlier initializers may already have demanded these
                        // dependencies. A new snapshot must not rebind them to a
                        // declaration that follows their first demand.
                        prior = reachable(own, bound, prior)(fromBottom(latest))
                        latest = null
                        const before = prior
                        const priorOwned = ownedHere
                        for (const j of idsOf(eagerHere).filter(j => j < i && !idHas(priorOwned, j) && !idHas(bound, j) && !idHas(before, j) && !isRead(a.nodes[Number(j)]))) {
                            const [next, after] = demandedIn(walk, a.exps[Number(j)])
                            walk = after
                            if (!next) { continue }
                            ownedHere = idSet(ownedHere, j, true)
                            ownedLater = { top: j, rest: ownedLater }
                            requiredHere = idSet(requiredHere, j, true)
                            ordered = { top: { binding: ids[Number(j)], value: ['#', j], own: j }, rest: ordered }
                            latest = { top: ['#', j], rest: latest }
                            walk = passed(walk, a.exps[Number(j)])
                            established = walk.available
                            const [now, onward] = demandedIn(walk, a.exps[Number(i)])
                            walk = onward
                            demanded = now
                            if (demanded) { break }
                        }
                        if (!demanded) { continue }
                    }
                }
                unproved = { top: a.exps[Number(i)], rest: unproved }
                requiredHere = idSet(requiredHere, i, true)
                ordered = { top: { binding: ids[Number(i)], value: ['#', i], own: i }, rest: ordered }
                latest = { top: ['#', i], rest: latest }
            }
            if (position < roots.length - 1 && !(root instanceof Array && idHas(requiredHere, root[1]))) {
                ordered = { top: { binding: anchors + position, value: root, own: null }, rest: ordered }
                latest = { top: root, rest: latest }
            }
            reached = idsWith(reached, idsOf(allHere))
        }
        const regionOwned = [...ownedFirst, ...fromBottom(ownedLater)]
        const regionRequired = requiredHere
        const lazy = idsWith(null, regionOwned.filter(i => !idHas(regionRequired, i)))
        const available = idsWith(bound, regionOwned)
        // Declarations precede their first use and follow their dependencies.
        // Initializers stay deferred; required work follows the actual roots.
        /** @type {Stack<_Plan>} */
        let planned = null
        let placed = bound
        for (const plan of [...fromBottom(ordered), { binding: null, value: roots[Number(roots.length - 1)], own: null }]) {
            const needed = lazy === null ? [] : idsOf(reachable(own, placed)([plan.value])).filter(i => idHas(lazy, i))
            for (const i of needed) { planned = { top: { binding: ids[Number(i)], value: ['#', i], own: i, mode: 'lazy' }, rest: planned } }
            if (plan.binding !== null) { planned = { top: { ...plan, binding: plan.binding, mode: 'required' }, rest: planned } }
            placed = idsWith(placed, [...needed, ...plan.own === null ? [] : [plan.own]])
        }
        /** @type {Context} */
        const inner = {
            ...context, regions, deferred: idsWith(context.deferred, idsOf(lazy)),
            established: establish(context.established, regionOwned.map(i => a.exps[Number(i)])),
            heavy: places.repeats === 0 ? undefined : heavyOf(a, bound, places, roots, parts, available),
        }
        /** Whether an owner is a function of names alone, which proves no placement in it. @type {(i: number) => boolean} */
        const isPlain = i => {
            const node = a.nodes[Number(i)]
            return node[0] === '=>' && !idHas(regions, i) && node[2].every(value => !(value instanceof Array) || idHas(available, value[1]) || isRead(a.nodes[Number(value[1])]))
        }
        const proving = regionOwned.filter(i => !isPlain(i))
        const plain = proving.length === 0 ? context.established : establish(context.established, regionOwned.filter(isPlain).map(i => a.exps[Number(i)]))
        const withoutOwn = idFrom(establishedWithout(plain, proving.map(i => a.exps[Number(i)])).map((established, k) => [proving[Number(k)], established]))
        return gather(fromBottom(planned), (plan, _, next) => valueOf(plan.own === null ? inner : { ...inner, established: idGet(withoutOwn, plan.own) ?? inner.established }, plan.own === null ? available : idRemove(available, plan.own), plan.value, value => {
            // The group itself is never a language value. A required group is
            // established by declaring its members; its projections name them.
            if (plan.mode === 'required' && plan.own !== null && groups[Number(plan.own)] !== null) {
                return deliver(next, terminal(/** @type {readonly ['block', Block]} */ (value)[1]).statements)
            }
            return deliver(next, [/** @type {Statement} */ (['define', plan.binding, value, plan.mode])])
        }), parts => {
            const statements = parts.flat()
            return roots.length === 0 ? deliver(done, { statements, exit: ['yield', [undefined]] })
                : valueOf(inner, available, roots[Number(roots.length - 1)], value => deliver(done, { statements, exit: ['yield', [value]] }))
        })
    }

    /** Placement and terminal eligibility are shared by naming and emission. @type {(i: number, functions: Context['functions'], done: Done<_FunctionBody>) => Work} */
    const functionBody = (i, functions, done) => () => {
        const node = /** @type {Extract<Node, readonly ['=>', number, readonly Operand[], Operand]>} */ (a.nodes[Number(i)])
        const context = /** @type {Context} */ ({ ...contextAt(i, node), functions, ...outermost })
        const parts = loops[Number(i)]
        const loop = parts !== null && !keepsRecursion(a, i, parts) ? parts : null
        if (loop !== null) {
            const target = /** @type {LoopTarget} */ ({ kind: 'loop', index: i })
            const iteration = { ...context, parameters: [context.loop] }
            return region(iteration, null, [loop.condition], condition => region(iteration, null, [...loop.asserts, loop.next], arm => {
                /** @type {Block} */
                const body = {
                    statements: [['if', [], ['block', condition], { statements: arm.statements, exit: ['continue', target, /** @type {Extract<Block['exit'], readonly ['yield', readonly Value[]]>} */ (arm.exit)[1]] }, { statements: [], exit: ['break', target, [['ref', context.loop]]] }]],
                    exit: ['continue', target, [['ref', context.loop]]],
                }
                return deliver(done, {
                    target: context.target, parameters: context.parameters, rest: null, self: null, named: false,
                    body: { statements: [['loop', { target, parameters: [context.loop], initial: [['ref', context.parameters[0]]], results: [context.result], body }]], exit: ['return', context.target, ['ref', context.result]] },
                })
            }))
        }
        return region(context, null, [node[3]], raw => {
            const body = terminal(raw)
            const rest = holdsRest(i) ? context.rest : null
            const target = /** @type {LoopTarget} */ ({ kind: 'loop', index: i })
            const rawTail = _tailCalls(body, context.parameters, context.self, target, rest, freshOf(i, 0))
            const tail = rawTail === null ? null : _joinResults(rawTail, freshOf(i, 1))
            if (tail !== null) {
                // Entry parameters and current iteration values are different
                // bindings, each with an index of its own.
                const parameters = context.entry
                const entryRest = rest === null ? null : context.entryRest
                const iteration = /** @type {readonly BindingId[]} */ ([...context.parameters, ...(rest === null ? [] : [rest])])
                const inputs = /** @type {readonly BindingId[]} */ ([...parameters, ...(entryRest === null ? [] : [entryRest])])
                return deliver(done, {
                    target: context.target, parameters, rest: entryRest, named: true,
                    self: freeBindings(tail, iteration).includes(context.self) ? context.self : null,
                    body: {
                        statements: [['loop', { target, parameters: iteration, initial: inputs.map(binding => /** @type {const} */ (['ref', binding])), results: [context.result], body: tail }]],
                        exit: ['return', context.target, ['ref', context.result]],
                    },
                })
            }
            // An ordinary body has no joins to recover, and its recipes are
            // placed all the same.
            const placedBody = _joinResults(body, freshOf(i, 1))
            const exit = /** @type {Extract<Block['exit'], readonly ['yield', readonly Value[]]>} */ (placedBody.exit)
            return deliver(done, {
                target: context.target, parameters: context.parameters, rest, named: holdsSelf(i),
                self: holdsSelf(i) ? context.self : null,
                body: placedBody.exit[0] === 'throw' ? placedBody : { statements: placedBody.statements, exit: ['return', context.target, exit[1][0]] },
            })
        })
    }
    const rootScope = a.root instanceof Array ? a.scope[Number(a.root[1])] : -1
    // The functions that no other function in the root's scope holds: only
    // groups may be between. The entry that opens a scope comes after those in
    // it, so a pass from the end knows of each group before what it holds.
    /** @type {Stack<number>} */
    let found = null
    /** The groups that no function holds. @type {Ids} */
    let outerGroups = null
    for (let i = count - 1; i >= 0; i -= 1) {
        const owner = a.scope[Number(i)]
        if (owner !== rootScope && !idHas(outerGroups, owner)) { continue }
        const [tag] = a.nodes[Number(i)]
        if (tag === 'group') { outerGroups = idSet(outerGroups, i, true) }
        if (tag === '=>') { found = { top: i, rest: found } }
    }
    const outer = fromBottom(found).toReversed()
    /**
     * The functions from `index` to `end`, which holds all of them. Graph
     * entries are in operand postorder, including nested function bodies.
     *
     * @type {(index: number, end: number, functions: Context['functions']) => Work}
     */
    const nestedFunctions = (index, end, functions) => () =>
        index === end ? functionBody(end, functions, body => body)
        : a.nodes[Number(index)][0] === '=>' ? functionBody(index, functions, body => nestedFunctions(index + 1, end, idSet(functions, index, body)))
        : nestedFunctions(index + 1, end, functions)
    return {
        count: outer.length,
        part: k => finish(nestedFunctions(k === 0 ? 0 : outer[Number(k - 1)] + 1, outer[Number(k)], null)),
        last: bodies => finish(region(
            { ...rootContext, functions: idFrom(bodies.map((body, k) => [outer[Number(k)], body])), ...outermost, established: establish(noNodes, external.map(([index]) => a.exps[Number(index)])) },
            idsWith(null, external.map(([index]) => index)), [a.root], terminal)),
    }
}

/**
 * {@link partsFromAnalysis}, one part after another.
 *
 * @type {(a: Analysis, external?: readonly (readonly [number, BindingId])[], invocation?: Invocation) => Block}
 */
export const fromAnalysis = (a, external = [], invocation = {}) => {
    const { count, part, last } = partsFromAnalysis(a, external, invocation)
    return last(generate(count, part))
}

/** {@link toFast} in parts that depend on nothing of each other: `last` of the answers of `part(0)` to `part(count - 1)` is the FAST. @type {(root: Exp) => import('../../types/result/types.ts').Result<FastParts, string>} */
export const toFastParts = root => mapOk(partsFromAnalysis)(okThen(checked)(identityAnalysis(root)))

/** Validate separately supplied graph data once, then construct normalized FAST. @type {(root: Exp) => import('../../types/result/types.ts').Result<Block, string>} */
export const toFast = root => mapOk(fromAnalysis)(okThen(checked)(identityAnalysis(root)))

/**
 * Select an already admitted function for code-only text. Its captures are
 * external values to that text, so no surrounding invocation is evaluated.
 *
 * @type {(a: Analysis, index: number) => FastFunction}
 */
export const functionFromAnalysis = (a, index) => {
    const block = fromAnalysis({ ...a, root: ['#', index] })
    const node = a.nodes[Number(index)]
    const found = block.statements.find(statement => {
        if (statement[0] !== 'define' || !(statement[2] instanceof Array) || statement[2][0] !== 'function') { return false }
        const fn = statement[2][1]
        return node[0] === 'fn' ? fn.target.index === /** @type {import('../analysis/types.ts').Ref} */ (node[1])[1] && fn.target.member === node[2] : fn.target.index === index
    })
    return found !== undefined
        ? /** @type {readonly ['function', FastFunction]} */ (/** @type {Extract<Statement, readonly ['define', unknown, unknown, unknown]>} */ (found)[2])[1]
        : /** @type {readonly ['function', FastFunction]} */ (/** @type {Extract<Block['exit'], readonly ['yield', readonly Value[]]>} */ (block.exit)[1][0])[1]
}
