/**
 * Lexical dependencies at generated helper boundaries. One
 * explicit-stack traversal preserves operand order without crossing ordinary
 * function bodies. Resolved identities remain distinct from printed indices.
 *
 * Free bindings describe dependencies, not eager capture placement. A free
 * lazy binding keeps its first-demand lifetime; graph construction threads
 * that invocation's memo state through helpers separately.
 *
 * @module
 *
 * @import { BindingId, Block, Exit, Loop, LoopTarget, Statement, Value } from '../types.ts'
 * @import { _Bound as Bound, _ById as ById, _Context as Context, _LargeBound as LargeBound, _Link as Link, _Task as Task } from './private.ts'
 * @import { Rebuild, Rebuilt } from './types.ts'
 * @import { Stack } from '../../../types/stack_walk/types.ts'
 * @import { Sign } from '../../../types/function/compare/types.ts'
 * @import { PersistentMap } from '../../../types/map/types.ts'
 */

import { prepend } from '../../../types/list/module.f.js'
import { mapOperator, operatorOperands } from '../module.f.js'
import { bind as taskBind, call, done as taskDone, run } from '../task/module.f.js'
import { ok, unwrap } from '../../../types/result/module.f.js'
import { fromBottom } from '../../../types/stack_walk/module.f.js'
import { search } from '../../../types/btree/find/module.f.js'
import { put } from '../../../types/btree/set/module.f.js'
import { bsearch, cmp } from '../../../types/function/compare/module.f.js'
import { empty as noGroups, mapGet, mapSet } from '../../../types/map/module.f.js'

/** The empty answer of a walk: one array, since most of what it asks gives none. @type {readonly never[]} */
const nothing = []

/**
 * Up to this many identities, a scan of the few there are is cheaper than a
 * tree; the work it does is bounded by this number squared.
 *
 * @type {number}
 */
const smallList = 32

/**
 * Up to this many local bindings a scope keeps no tree: a lookup reads the
 * array. Past it the tree is built once and kept.
 *
 * @type {number}
 */
const smallBound = 64

/** Order of an identity and that of an entry, whatever it maps to. @type {(id: BindingId, entry: readonly [BindingId, any]) => Sign} */
const byId = (id, [other]) => id < other ? -1 : id > other ? 1 : 0

/** Order by the identities of two entries. @type {(a: readonly [BindingId, any], b: readonly [BindingId, any]) => Sign} */
const byIds = ([id], entry) => byId(id, entry)

/** @type {<T>(map: ById<T>, id: BindingId) => readonly [BindingId, T] | null} */
const idGet = (map, id) => search(byId, id, map)

/** Whether `map` holds `id`. A non-number is never a binding: `undefined` is neither below nor above any number. @type {(map: ById<true>, id: BindingId) => boolean} */
const idHas = (map, id) => typeof id === 'number' && idGet(map, id) !== null

/** A non-number is left out: `undefined` is neither below nor above any number, so inserting one would replace a numeric entry. @type {<T>(map: ById<T>, id: BindingId, value: T) => ById<T>} */
const idSet = (map, id, value) => typeof id === 'number'
    ? put(byIds, /** @type {const} */ ([id, value]), map)
    : map

/** @type {(ids: readonly BindingId[]) => ById<true>} */
const idFrom = ids => ids.reduce(
    /** @type {(map: ById<true>, id: BindingId) => ById<true>} */
    ((map, id) => idSet(map, id, true)),
    null)

/** Whether `ids` holds `id`, newest first. @type {(ids: Stack<BindingId>, id: BindingId) => boolean} */
const holdsStack = (ids, id) => {
    let rest = ids
    while (rest !== null) {
        if (rest.top === id) { return true }
        rest = rest.rest
    }
    return false
}

/** @type {(bound: Bound) => bound is readonly BindingId[]} */
const listed = bound => bound instanceof Array

/**
 * The tree after one more identity: none while the collection is small;
 * built from every identity once it outgrows that; else the old tree with
 * the new identity added.
 *
 * @type {(known: ById<true> | undefined, ids: Stack<BindingId>, count: number, id: BindingId, limit: number) => ById<true> | undefined}
 */
const knownOf = (known, ids, count, id, limit) => known !== undefined
    ? idSet(known, id, true)
    : count <= limit
    ? undefined
    : idFrom(fromBottom(ids))

/** A large scope of `ids`, in that order. @type {(ids: readonly BindingId[]) => LargeBound} */
const largeOf = ids => {
    /** @type {Stack<BindingId>} */
    let stack = null
    for (const id of ids) { stack = { top: id, rest: stack } }
    return { ids: stack, count: ids.length, known: ids.length <= smallBound ? undefined : idFrom(ids), extra: undefined }
}

/** The scope a walk of `bound` starts from. @type {(bound: readonly BindingId[]) => Bound} */
const boundOf = bound => bound.length <= smallBound ? bound : largeOf(bound)

/** @type {(bound: LargeBound, id: BindingId) => LargeBound} */
const withId = (bound, id) => {
    /** @type {Stack<BindingId>} */
    const ids = { top: id, rest: bound.ids }
    const count = bound.count + 1
    return { ids, count, known: knownOf(bound.known, ids, count, id, smallBound), extra: bound.extra }
}

/** @type {(bound: LargeBound, ids: readonly BindingId[]) => LargeBound} */
const withIds = (bound, ids) => ids.reduce(withId, bound)

/** Whether `id` is local to `bound`. @type {(bound: Bound, id: BindingId) => boolean} */
const holds = (bound, id) => listed(bound)
    ? bound.includes(id)
    : (bound.extra !== undefined && idHas(bound.extra, id))
        || (bound.known === undefined ? holdsStack(bound.ids, id) : idHas(bound.known, id))

/**
 * Whether `group` names `id`. A short group is searched; a longer one is
 * sorted once and looked up.
 *
 * @type {(group: readonly BindingId[]) => (id: BindingId) => boolean}
 */
const inGroup = group => {
    if (group.length <= smallList) { return id => group.includes(id) }
    const sorted = group.toSorted((a, b) => a - b)
    return id => {
        const place = bsearch(sorted.length)(middle => cmp(id)(sorted[Number(middle)]))
        return place < sorted.length && sorted[Number(place)] === id
    }
}

/** Define ids of `statements`. @type {(statements: Block['statements']) => readonly BindingId[]} */
const defineIds = statements => statements.flatMap(statement => statement[0] === 'define' ? [statement[1]] : [])

/**
 * `scope` with the group peers this block declares: a helper may scan a
 * slice of a block, and only peers declared in that slice are local to its
 * member initializers. A short peer list is added to the scope; a longer one
 * is the tree {@link peerExtra} built once for the group.
 *
 * @type {(scope: LargeBound, peers: readonly BindingId[], extra: ById<true> | undefined) => LargeBound}
 */
const withPeers = (scope, peers, extra) => extra === undefined
    ? withIds(scope, peers)
    : { ...scope, extra }

/**
 * The peer tree of a long group. A nested group keeps the peers its incoming
 * scope already held, united once rather than once per member.
 *
 * @type {(scope: LargeBound, peers: readonly BindingId[]) => ById<true> | undefined}
 */
const peerExtra = (scope, peers) => {
    if (peers.length <= smallList) { return undefined }
    const own = idFrom(peers)
    return scope.extra === undefined ? own : peers.reduce(
        /** @type {(map: ById<true>, id: BindingId) => ById<true>} */
        ((map, id) => idSet(map, id, true)),
        scope.extra)
}

/**
 * The peers of `group` declared in `statements`.
 *
 * @type {(group: readonly BindingId[], statements: Block['statements'], declared: ById<true> | undefined) => readonly BindingId[]}
 */
const peersOf = (group, statements, declared) => declared === undefined
    ? defineIds(statements).filter(inGroup(group))
    : group.filter(id => idHas(declared, id))

/** Tasks pushed in order. @type {(tasks: Stack<Task>, items: readonly Task[]) => Stack<Task>} */
const pushed = (tasks, items) => {
    let result = tasks
    for (const item of items) { result = { top: item, rest: result } }
    return result
}

/** @type {(values: readonly Value[], context: Context) => readonly Task[]} */
const valueTasks = (values, context) => values.map(value => ({ kind: 'value', value, bound: context.bound }))

/** @type {(block: Block, context: Context) => Task} */
const blockTask = (block, context) => ({ kind: 'block', block, bound: context.bound })

/** Direct exit operands; a terminal loop's body is a separate lexical region. @type {(exit: Exit) => readonly Value[]} */
export const exitValues = exit => exit[0] === 'yield' ? exit[1]
    : exit[0] === 'loop' ? exit[1].initial
    : exit[0] === 'break' || exit[0] === 'continue' ? exit[2]
    : exit[0] === 'throw' ? [exit[1]] : [exit[2]]

/** An exit that is no loop with other values, as many as {@link exitValues} answers. @type {(exit: Exclude<Exit, readonly ['loop', Loop]>, values: readonly Value[]) => Exit} */
export const withExitValues = (exit, values) => exit[0] === 'yield' ? ['yield', values]
    : exit[0] === 'break' || exit[0] === 'continue' ? [exit[0], exit[1], values]
    : exit[0] === 'throw' ? ['throw', values[0]] : ['return', exit[1], values[0]]

/**
 * A node's direct children in lexical order, the one table the walkers over
 * FAST share. A value's are its operands; a function's are its captures
 * alone, since its body runs in another invocation; a block's are each
 * statement's values and regions, then its exit's values and a terminal
 * loop's body. A primitive has none.
 *
 * @type {(node: Value | Block) => readonly (Value | Block)[]}
 */
export const children = node => {
    if (node === null || typeof node !== 'object') { return nothing }
    if (node instanceof Array) {
        return node[0] === 'ref' ? nothing : node[0] === 'function' ? node[1].captures.map(capture => capture.value)
            : node[0] === 'block' ? [node[1]] : node[0] === 'if' ? [node[1], node[2], node[3]] : operatorOperands(node)
    }
    const { exit } = node
    return [...node.statements.flatMap(/** @returns {readonly (Value | Block)[]} */ statement => statement[0] === 'define' ? [statement[2]]
        : statement[0] === 'loop' ? [...statement[1].initial, statement[1].body]
            : statement[0] === 'block' ? [statement[2]] : [statement[2], statement[3], statement[4]]), ...exitValues(exit),
        ...exit[0] === 'loop' ? [exit[1].body] : nothing]
}

/**
 * Whether `found` holds of a block reached from `root` through
 * {@link children}, in preorder over an explicit stack, so depth is bounded
 * by memory and not by the host's call stack.
 *
 * @type {(found: (block: Block) => boolean) => (root: Value | Block) => boolean}
 */
export const someBlock = found => root => {
    /** @type {Link<Value | Block> | null} */
    let work = { first: root, tail: null }
    while (work !== null) {
        const { first: node, tail } = /** @type {Link<Value | Block>} */ (work)
        if (node !== null && typeof node === 'object' && !(node instanceof Array) && found(node)) { return true }
        work = prepend(children(node), tail)
    }
    return false
}

/**
 * `f` folded over every node reached from `root` through {@link children},
 * `root` first, in preorder over an explicit stack, as {@link someBlock}
 * walks: for a walker that collects rather than asks.
 *
 * @template A
 * @param {(acc: A, node: Value | Block) => A} f
 * @param {A} init
 * @returns {(root: Value | Block) => A}
 */
export const foldNodes = (f, init) => root => {
    /** @type {Link<Value | Block> | null} */
    let work = { first: root, tail: null }
    let acc = init
    while (work !== null) {
        const { first: node, tail } = /** @type {Link<Value | Block>} */ (work)
        acc = f(acc, node)
        work = prepend(children(node), tail)
    }
    return acc
}

/** How many nodes {@link foldNodes} meets that `found` holds of. @type {(found: (node: Value | Block) => boolean) => (root: Value | Block) => number} */
export const countNodes = found => foldNodes(/** @type {(n: number, node: Value | Block) => number} */ ((n, node) => found(node) ? n + 1 : n), 0)

/** How often a tree reads a binding, a function's captures counted and its body not. @type {(id: BindingId) => (root: Value | Block) => number} */
export const reads = id => countNodes(node => node instanceof Array && node[0] === 'ref' && node[1] === id)

const bodyBindings = (/** @type {Loop} */ loop) => loop.fold === undefined ? loop.parameters : [...loop.parameters, loop.fold.active, loop.fold.item]

/**
 * A short block whose incoming scope is still an array: the same copies and
 * scans as before, bounded by {@link smallList} and {@link smallBound}.
 *
 * @type {(block: Block, scope: readonly BindingId[]) => readonly Task[]}
 */
const listedTasks = (block, scope) => {
    let bound = scope
    /** @type {readonly Task[]} */
    let tasks = []
    for (const statement of block.statements) {
        const inner = { bound }
        if (statement[0] === 'define') {
            const value = statement[2]
            const group = value instanceof Array && value[0] === 'function' ? value[1].group : undefined
            // A helper may scan a slice of a block. Only peers declared in
            // that slice are local to its member initializers.
            const local = group === undefined ? bound : [...bound, ...block.statements.flatMap(peer =>
                peer[0] === 'define' && group.includes(peer[1]) ? [peer[1]] : [])]
            tasks = [...tasks, ...valueTasks([value], { bound: local })]
            bound = [...bound, statement[1]]
            continue
        }
        if (statement[0] === 'loop') {
            const loop = statement[1]
            tasks = [...tasks, ...valueTasks(loop.fold === undefined ? loop.initial : [['ref', loop.fold.source], ...loop.initial], inner), blockTask(loop.body, { bound: [...bound, ...bodyBindings(loop)] })]
            bound = [...bound, ...loop.results]
            continue
        }
        tasks = [...tasks, ...(statement[0] === 'block' ? [blockTask(statement[2], inner)]
            : [...valueTasks([statement[2]], inner), blockTask(statement[3], inner), blockTask(statement[4], inner)])]
        bound = [...bound, ...statement[1]]
    }
    const exit = block.exit
    return [...tasks, ...valueTasks(exitValues(exit), { bound }),
        ...exit[0] === 'loop' ? [blockTask(exit[1].body, { bound: [...bound, ...exit[1].parameters] })] : []]
}

/**
 * Expand statements in lexical order. Each work item holds its immutable
 * scope snapshot, so sibling block locals never become caller bindings.
 *
 * @type {(block: Block, context: Context) => readonly Task[]}
 */
const blockTasks = (block, context) => {
    if (listed(context.bound) && context.bound.length <= smallBound && block.statements.length <= smallList) {
        return listedTasks(block, context.bound)
    }
    let scope = listed(context.bound) ? largeOf(context.bound) : context.bound
    /** @type {Stack<Task>} */
    let tasks = null
    const declared = block.statements.length <= smallList ? undefined : idFrom(defineIds(block.statements))
    /** @type {PersistentMap<readonly BindingId[], readonly [readonly BindingId[], ById<true> | undefined]>} */
    let cached = noGroups
    for (const statement of block.statements) {
        const inner = { bound: scope }
        if (statement[0] === 'define') {
            const value = statement[2]
            const group = value instanceof Array && value[0] === 'function' ? value[1].group : undefined
            let bound = scope
            if (group !== undefined) {
                const known = mapGet(cached, group)
                const peers = known === undefined ? peersOf(group, block.statements, declared) : known[0]
                const extra = known === undefined ? peerExtra(scope, peers) : known[1]
                if (known === undefined) { cached = mapSet(cached, group, [peers, extra]) }
                bound = withPeers(scope, peers, extra)
            }
            tasks = pushed(tasks, valueTasks([value], { bound }))
            scope = withId(scope, statement[1])
            continue
        }
        if (statement[0] === 'loop') {
            const loop = statement[1]
            tasks = pushed(tasks, valueTasks(loop.fold === undefined ? loop.initial : [['ref', loop.fold.source], ...loop.initial], inner))
            tasks = pushed(tasks, [blockTask(loop.body, { bound: withIds(scope, bodyBindings(loop)) })])
            scope = withIds(scope, loop.results)
            continue
        }
        tasks = pushed(tasks, statement[0] === 'block' ? [blockTask(statement[2], inner)]
            : [...valueTasks([statement[2]], inner), blockTask(statement[3], inner), blockTask(statement[4], inner)])
        scope = withIds(scope, statement[1])
    }
    const exit = block.exit
    tasks = pushed(tasks, valueTasks(exitValues(exit), { bound: scope }))
    if (exit[0] === 'loop') { tasks = pushed(tasks, [blockTask(exit[1].body, { bound: withIds(scope, exit[1].parameters) })]) }
    return fromBottom(tasks)
}

/**
 * Complete lexical facts in first-occurrence order. Nested functions expose
 * captures alone; loop entry values belong to the caller, parameters to the
 * loop body, and results to following statements. Syntactically present
 * branches remain represented without constant evaluation or liveness work.
 *
 * @type {(block: Block, bound?: readonly BindingId[]) => readonly BindingId[]}
 */
export const freeBindings = (block, bound = []) => {
    /** @type {Link<Task> | null} */
    let pending = { first: blockTask(block, { bound: boundOf(bound) }), tail: null }
    /** @type {readonly BindingId[]} */
    let listedFree = []
    /** @type {Stack<BindingId>} */
    let stacked = null
    /** @type {ById<true> | undefined} */
    let seen = undefined
    /** Non-number free refs already emitted once the free list left the array. @type {Stack<BindingId>} */
    let other = null
    let listing = true
    while (pending !== null) {
        const { first: task, tail: rest } = /** @type {Link<Task>} */ (pending)
        if (task.kind === 'block') { pending = prepend(blockTasks(task.block, task), rest); continue }
        const { value } = task
        if (value === null || typeof value !== 'object') { pending = rest; continue }
        if (value[0] === 'ref') {
            const id = value[1]
            const already = listing ? listedFree.includes(id)
                : typeof id === 'number' ? idHas(/** @type {ById<true>} */ (seen), id)
                : holdsStack(other, id)
            if (!holds(task.bound, id) && !already) {
                if (listing && listedFree.length < smallList) { listedFree = [...listedFree, id] }
                else {
                    if (listing) {
                        listing = false
                        for (const free of listedFree) {
                            stacked = { top: free, rest: stacked }
                            if (typeof free !== 'number') { other = { top: free, rest: other } }
                        }
                        seen = idFrom(listedFree)
                    }
                    stacked = { top: id, rest: stacked }
                    if (typeof id === 'number') { seen = idSet(/** @type {ById<true>} */ (seen), id, true) }
                    else { other = { top: id, rest: other } }
                }
            }
            pending = rest
            continue
        }
        if (value[0] === 'function') { pending = prepend(valueTasks(value[1].captures.map(capture => capture.value), task), rest); continue }
        if (value[0] === 'block') { pending = { first: blockTask(value[1], task), tail: rest }; continue }
        if (value[0] === 'if') { pending = prepend([...valueTasks([value[1]], task), blockTask(value[2], task), blockTask(value[3], task)], rest); continue }
        pending = prepend(valueTasks(operatorOperands(value), task), rest)
    }
    if (listing) { return listedFree }
    /** The first free binding is at the bottom of `stacked`. */
    return fromBottom(stacked)
}

/** @type {(loop: Loop) => readonly BindingId[]} */
export const freeLoopBindings = loop => freeBindings(loop.body, bodyBindings(loop))

/**
 * Find a transfer to one exact loop target through values and statement
 * regions, including nested loops. Ordinary function bodies remain opaque;
 * their captures still execute in the constructing region.
 * An optional kind distinguishes an invocation backedge from a normal break.
 * @type {(root: Value | Block, target: LoopTarget, kind?: 'break' | 'continue') => boolean}
 */
export const hasLoopTransfer = (root, target, kind = undefined) => someBlock(({ exit }) =>
    (exit[0] === 'continue' || exit[0] === 'break') && exit[1] === target && (kind === undefined || exit[0] === kind))(root)

/** @type {<T>(value: T) => Rebuilt<T>} */
const rebuilt = value => taskDone(ok(value))

/** The first refusal ends the walk. @type {<T, U>(task: Rebuilt<T>, then: (value: T) => Rebuilt<U>) => Rebuilt<U>} */
const then = (task, next) => taskBind(task, result => result[0] === 'error' ? taskDone(result) : next(result[1]))

/**
 * Each item in order; the same array where no item changed. A short list
 * grows by copying; a longer one is stacked and read once.
 *
 * @template T
 * @param {readonly T[]} items
 * @param {(item: T) => Rebuilt<T>} visit
 * @returns {Rebuilt<readonly T[]>}
 */
const each = (items, visit) => {
    if (items.length <= smallList) {
        /** @type {(index: number, values: readonly T[]) => Rebuilt<readonly T[]>} */
        const next = (index, values) => call(() => index === items.length
            ? rebuilt(values.every((value, index) => Object.is(value, items[Number(index)])) ? items : values)
            : then(visit(items[Number(index)]), value => next(index + 1, [...values, value])))
        return next(0, [])
    }
    /** @type {(index: number, values: Stack<T>, same: boolean) => Rebuilt<readonly T[]>} */
    const next = (index, values, same) => call(() => index === items.length
        ? rebuilt(same ? items : fromBottom(values))
        : then(visit(items[Number(index)]), value => next(index + 1, { top: value, rest: values }, same && Object.is(value, items[Number(index)]))))
    return next(0, null, true)
}

/**
 * A block rebuilt from its leaves up, an ordinary function's body with it
 * unless the hooks keep the walk to the block's `own` regions. Each value is handed to `value` once its operands, regions, captures and
 * body are rebuilt, and each statement and block to its own hook the same
 * way; a node nothing changed is handed on, and answered, as the node it
 * was. A hook's refusal ends the walk and is the answer. The walk is a
 * task, so depth is bounded by memory and not by the host's call stack.
 *
 * @type {(hooks: Rebuild) => (block: Block) => Rebuilt<Block>}
 */
export const rebuild = hooks => {
    /** @type {(source: Value) => Rebuilt<Value>} */
    const valueTask = source => call(/** @type {() => Rebuilt<Value>} */ (() => {
        if (!(source instanceof Array) || source[0] === 'ref') { return hooks.value(source) }
        if (source[0] === 'block') { return then(blockTask(source[1]), block => hooks.value(block === source[1] ? source : ['block', block])) }
        if (source[0] === 'if') {
            return then(valueTask(source[1]), test => then(blockTask(source[2]), yes => then(blockTask(source[3]), no =>
                hooks.value(Object.is(test, source[1]) && yes === source[2] && no === source[3] ? source : ['if', test, yes, no]))))
        }
        if (source[0] === 'function') {
            const fn = source[1]
            return then(each(fn.captures, capture => then(valueTask(capture.value), value => rebuilt(Object.is(value, capture.value) ? capture : { ...capture, value }))), captures =>
                then(hooks.own === true ? rebuilt(fn.body) : blockTask(fn.body), body => hooks.value(captures === fn.captures && body === fn.body ? source : ['function', { ...fn, captures, body }])))
        }
        const values = operatorOperands(source)
        return then(each(values, valueTask), operands => hooks.value(operands === values ? source : mapOperator((_, index) => operands[Number(index)])(source)))
    }))
    /** Statement and terminal loops keep the same entry and body walk. @type {(loop: Loop) => Rebuilt<Loop>} */
    const loopTask = loop => then(each(loop.initial, valueTask), initial => then(blockTask(loop.body), body =>
        rebuilt(initial === loop.initial && body === loop.body ? loop : { ...loop, initial, body })))
    /** @type {(source: Statement) => Rebuilt<Statement>} */
    const statementTask = source => call(/** @type {() => Rebuilt<Statement>} */ (() => {
        if (source[0] === 'define') { return then(valueTask(source[2]), value => hooks.statement(Object.is(value, source[2]) ? source : ['define', source[1], value, source[3]])) }
        if (source[0] === 'block') { return then(blockTask(source[2]), block => hooks.statement(block === source[2] ? source : ['block', source[1], block])) }
        if (source[0] === 'if') {
            return then(valueTask(source[2]), test => then(blockTask(source[3]), yes => then(blockTask(source[4]), no =>
                hooks.statement(Object.is(test, source[2]) && yes === source[3] && no === source[4] ? source : ['if', source[1], test, yes, no]))))
        }
        return then(loopTask(source[1]), loop => hooks.statement(loop === source[1] ? source : ['loop', loop]))
    }))
    /** @type {(source: Block) => Rebuilt<Block>} */
    const blockTask = source => then(each(source.statements, statementTask), statements => {
        const exit = source.exit
        if (exit[0] === 'loop') {
            return then(loopTask(exit[1]), loop => hooks.block(statements === source.statements && loop === exit[1] ? source : { statements, exit: ['loop', loop] }))
        }
        const before = exitValues(exit)
        return then(each(before, valueTask), values => {
            if (statements === source.statements && values === before) { return hooks.block(source) }
            return hooks.block({ statements, exit: withExitValues(exit, values) })
        })
    })
    return blockTask
}

/**
 * `f` of every value of a block, leaves first: {@link rebuild} for a change
 * that is never refused.
 *
 * @type {(f: (value: Value) => Value) => (block: Block) => Block}
 */
export const mapValues = f => block => unwrap(run(rebuild({ value: value => rebuilt(f(value)), statement: rebuilt, block: rebuilt })(block)))

/**
 * `f` of every block of a block, the innermost first and the block itself
 * last, a function's body with them: {@link rebuild} for a change of
 * statements and exits that is never refused.
 *
 * @type {(f: (block: Block) => Block) => (block: Block) => Block}
 */
export const mapBlocks = f => block => unwrap(run(rebuild({ value: rebuilt, statement: rebuilt, block: block => rebuilt(f(block)) })(block)))

/**
 * {@link mapValues} over a block's own regions: a function's captures are
 * values of the block and its body, which runs in another invocation, is the
 * body it was.
 *
 * @type {(f: (value: Value) => Value) => (block: Block) => Block}
 */
export const mapOwnValues = f => block => unwrap(run(rebuild({ value: value => rebuilt(f(value)), statement: rebuilt, block: rebuilt, own: true })(block)))

/**
 * {@link mapBlocks} over a block's own regions, no function's body among
 * them.
 *
 * @type {(f: (block: Block) => Block) => (block: Block) => Block}
 */
export const mapOwnBlocks = f => block => unwrap(run(rebuild({ value: rebuilt, statement: rebuilt, block: block => rebuilt(f(block)), own: true })(block)))
