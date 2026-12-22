/**
 * Plan a loop that the admitted plain while grammar can express.
 * Condition-only work retains its iteration lifetime; copied body and result
 * dependencies are restricted to established, identity-free projections.
 *
 * @module
 * @import { Block, Definition, Loop, LoopTarget, Value } from '../../types.ts'
 * @import { ScalarLoop } from '../types.ts'
 * @import { PlainLoop } from './types.ts'
 * @import { Task } from '../../task/types.ts'
 * @import { BindingId } from '../../types.ts'
 * @import { Stack } from '../../../../types/stack_walk/types.ts'
 * @import { TNode, Tree } from '../../../../types/btree/types/types.ts'
 * @import { PersistentMap } from '../../../../types/map/types.ts'
 */

import { freeBindings } from '../../control/module.f.js'
import { run } from '../../task/module.f.js'
import { terminalTree } from '../terminal/module.f.js'
import { fromBottom, fromTop } from '../../../../types/stack_walk/module.f.js'
import { contains } from '../../../../types/btree/find/module.f.js'
import { remove as btreeRemove } from '../../../../types/btree/remove/module.f.js'
import { set as btreeSet } from '../../../../types/btree/set/module.f.js'
import { cmp } from '../../../../types/function/compare/module.f.js'
import { empty as emptyMap, mapGet, mapSet } from '../../../../types/map/module.f.js'

/**
 * Up to this many bindings, a scan of the few there are is cheaper than a
 * tree; the work it does is bounded by this number squared.
 *
 * @type {number}
 */
const smallList = 32

/** @type {(ids: readonly BindingId[], id: BindingId, tree: Tree<BindingId>) => boolean} */
const hasId = (ids, id, tree) => tree === null || typeof id !== 'number'
    ? ids.includes(id)
    : contains(cmp(id))(tree)

/** @type {(tree: Tree<BindingId>, id: BindingId) => Tree<BindingId>} */
const remember = (tree, id) => typeof id !== 'number' ? tree : btreeSet(cmp(id))(() => id)(tree)

/**
 * Grow a definition list. While it stays short, the array holds it; past
 * {@link smallList}, the stack holds it with the first definition at the bottom.
 *
 * @type {(items: readonly Definition[], stack: Stack<Definition>, definition: Definition) => readonly [readonly Definition[], Stack<Definition>]}
 */
const appendDefinition = (items, stack, definition) => {
    if (stack === null && items.length < smallList) { return [[...items, definition], null] }
    let next = stack
    if (next === null) {
        for (const item of items) { next = { top: item, rest: next } }
    }
    return [items, { top: definition, rest: next }]
}

/** @type {(ids: readonly BindingId[]) => Tree<BindingId>} */
const treeOf = ids => {
    /** @type {Tree<BindingId>} */
    let tree = null
    for (const id of ids) { tree = remember(tree, id) }
    return tree
}

/** @type {{ readonly ids: readonly BindingId[], readonly tree: Tree<BindingId> }} */
const noTaken = { ids: [], tree: null }

/** @type {(taken: { readonly ids: readonly BindingId[], readonly tree: Tree<BindingId> }, id: BindingId) => boolean} */
const takenHas = (taken, id) => hasId(taken.ids, id, taken.tree)

/** @type {(taken: { readonly ids: readonly BindingId[], readonly tree: Tree<BindingId> }, id: BindingId) => { readonly ids: readonly BindingId[], readonly tree: Tree<BindingId> }} */
const take = (taken, id) => {
    if (takenHas(taken, id)) { return taken }
    if (taken.tree === null && taken.ids.length < smallList) {
        return { ids: [...taken.ids, id], tree: null }
    }
    const tree = taken.tree === null ? treeOf(taken.ids) : taken.tree
    return {
        ids: typeof id !== 'number' ? [...taken.ids, id] : taken.ids,
        tree: remember(tree, id),
    }
}

/** @type {(prefix: readonly Definition[]) => PersistentMap<BindingId, Stack<number>>} */
const indexPrefix = prefix => {
    /** @type {PersistentMap<BindingId, Stack<number>>} */
    let index = emptyMap
    for (let i = 0; i < prefix.length; i += 1) {
        const definition = prefix[Number(i)]
        const previous = mapGet(index, definition[1])
        index = mapSet(index, definition[1], { top: i, rest: previous === undefined ? null : previous })
    }
    return index
}

/** The greatest index a non-empty tree of indices holds. @type {(tree: TNode<number>) => number} */
const greatest = tree => {
    let node = tree
    while (node.length === 3 || node.length === 5) {
        node = /** @type {TNode<number>} */ (node[Number(node.length - 1)])
    }
    return node.length === 1 ? node[0] : node[1]
}

/**
 * The definitions a reverse walk of `prefix` copies for `starts`, skipping
 * bindings already taken. Each definition is offered once, when its binding
 * becomes needed, and the walk always takes the latest offered index still
 * earlier than the definitions it has not yet passed.
 *
 * @type {(prefix: readonly Definition[], index: PersistentMap<BindingId, Stack<number>>, starts: readonly BindingId[], taken: { readonly ids: readonly BindingId[], readonly tree: Tree<BindingId> }) => readonly Definition[]}
 */
const selectPrefix = (prefix, index, starts, taken) => {
    /** @type {(id: BindingId, bound: number, pending: Tree<number>) => Tree<number>} */
    const offer = (id, bound, pending) => {
        if (takenHas(taken, id)) { return pending }
        let places = mapGet(index, id)
        let next = pending
        while (places !== undefined && places !== null) {
            const at = places.top
            places = places.rest
            if (at < bound) { next = btreeSet(cmp(at))(() => at)(next) }
        }
        return next
    }
    /** @type {(id: BindingId, bound: number, needed: readonly BindingId[], neededTree: Tree<BindingId>, pending: Tree<number>) => readonly [readonly BindingId[], Tree<BindingId>, Tree<number>]} */
    const need = (id, bound, needed, neededTree, pending) => {
        if (hasId(needed, id, neededTree)) { return [needed, neededTree, pending] }
        const offered = offer(id, bound, pending)
        if (neededTree === null && needed.length < smallList) {
            return [[...needed, id], null, offered]
        }
        const tree = neededTree === null ? treeOf(needed) : neededTree
        return [
            typeof id !== 'number' ? [...needed, id] : needed,
            remember(tree, id),
            offered,
        ]
    }
    /** @type {readonly BindingId[]} */
    let needed = []
    /** @type {Tree<BindingId>} */
    let neededTree = null
    /** @type {Tree<number>} */
    let pending = null
    for (const id of starts) {
        const step = need(id, prefix.length, needed, neededTree, pending)
        needed = step[0]
        neededTree = step[1]
        pending = step[2]
    }
    /** @type {Stack<Definition>} */
    let selected = null
    while (pending !== null) {
        const at = greatest(pending)
        pending = btreeRemove(cmp(at))(pending)
        const definition = prefix[Number(at)]
        selected = { top: definition, rest: selected }
        for (const id of freeBindings({ statements: [], exit: ['yield', [definition[2]]] })) {
            const step = need(id, at, needed, neededTree, pending)
            needed = step[0]
            neededTree = step[1]
            pending = step[2]
        }
    }
    return selected === null ? [] : fromTop(selected)
}

/**
 * Fixed numeric reads preserve established values. Named properties can mint
 * bound native methods, and continued accesses can execute calls.
 * @type {(value: Value) => boolean}
 */
const projection = value => {
    let current = value
    while (current instanceof Array && current[0] === '.' && current.length === 3 && typeof current[2] === 'number') {
        current = current[1]
    }
    return !(current instanceof Array) || current[0] === 'ref'
}

/**
 * The condition already executes every required prefix definition. Copy only
 * dependencies another region reads, including their earlier prefix inputs.
 * @type {(prefix: readonly Definition[], block: Block) => readonly Definition[]}
 */
const prefixFor = (prefix, block) => {
    if (prefix.length > smallList) {
        return selectPrefix(prefix, indexPrefix(prefix), freeBindings(block), noTaken)
    }
    let needed = freeBindings(block)
    /** @type {readonly Definition[]} */
    let selected = []
    for (const definition of prefix.toReversed()) {
        if (!needed.includes(definition[1])) { continue }
        selected = [definition, ...selected]
        needed = [...needed, ...freeBindings({ statements: [], exit: ['yield', [definition[2]]] })]
    }
    return selected
}

/**
 * The same copies, leaving out bindings `taken` already holds. A short
 * prefix keeps the scan; a longer one reads the index.
 *
 * @type {(prefix: readonly Definition[], block: Block, taken: { readonly ids: readonly BindingId[], readonly tree: Tree<BindingId> }, index: PersistentMap<BindingId, Stack<number>> | null) => readonly Definition[]}
 */
const prefixForUsesFrom = (prefix, block, taken, index) => {
    /** @type {readonly Definition[]} */
    let selected = []
    /** @type {Stack<Definition>} */
    let stacked = null
    let held = taken
    const places = prefix.length <= smallList ? null : index
    for (const id of freeBindings(block)) {
        const current = held
        const copied = places === null
            ? prefixFor(prefix.filter(definition => !takenHas(current, definition[1])), { statements: [], exit: ['yield', [['ref', id]]] })
            : selectPrefix(prefix, places, [id], current)
        for (const definition of copied) {
            const grown = appendDefinition(selected, stacked, definition)
            selected = grown[0]
            stacked = grown[1]
            held = take(held, definition[1])
        }
    }
    return stacked === null ? selected : fromBottom(stacked)
}

/**
 * Independent copies follow the body's first reads, while each read keeps its
 * transitive prerequisites in dependency order. The condition has already
 * established these projections; its own required prefix stays unchanged.
 * @type {(prefix: readonly Definition[], block: Block) => readonly Definition[]}
 */
const prefixForUses = (prefix, block) => prefixForUsesFrom(prefix, block, noTaken, null)

/**
 * Copies read values already established by the condition. Keep them beside
 * their first body use so they do not acquire required anchors ahead of
 * unrelated initializers or selected branch results during a source parse.
 * @type {(prefix: readonly Definition[], step: ScalarLoop['step']) => ScalarLoop['step']}
 */
const withPrefix = (prefix, step) => {
    let held = noTaken
    /** @type {readonly Definition[]} */
    let statements = []
    /** @type {Stack<Definition>} */
    let stacked = null
    const places = prefix.length <= smallList ? null : indexPrefix(prefix)
    for (const statement of step.statements) {
        const current = held
        const needed = prefix.length <= smallList
            ? prefixForUses(prefix.filter(definition => !takenHas(current, definition[1])), { statements: [statement], exit: ['yield', []] })
            : prefixForUsesFrom(prefix, { statements: [statement], exit: ['yield', []] }, current, places)
        for (const definition of needed) {
            const grown = appendDefinition(statements, stacked, definition)
            statements = grown[0]
            stacked = grown[1]
            held = take(held, definition[1])
        }
        const grown = appendDefinition(statements, stacked, statement)
        statements = grown[0]
        stacked = grown[1]
    }
    for (const definition of prefix) {
        if (takenHas(held, definition[1])) { continue }
        const grown = appendDefinition(statements, stacked, definition)
        statements = grown[0]
        stacked = grown[1]
    }
    return { statements: stacked === null ? statements : fromBottom(stacked), exit: step.exit }
}

/**
 * The terminal conditional continues one exact target or supplies its computed
 * normal result. Only projection dependencies may cross from the condition's
 * prefix into the continuing body or final-result region.
 * @type {(loop: Loop) => PlainLoop | null}
 */
export const plainLoopOf = loop => {
    if (loop.results.length !== 1 || loop.body.statements.length === 0) { return null }
    const statement = loop.body.statements[Number(loop.body.statements.length - 1)]
    const before = loop.body.statements.slice(0, -1)
    if (statement[0] !== 'if' || statement[1].length !== 0
        || !before.every(statement => statement[0] === 'define' && statement[3] === 'required')) { return null }
    const [, , test, then, alternative] = statement
    const reversed = loop.parameters.length !== 1 && then.exit[0] === 'break'
    const step = reversed ? alternative : then
    const otherwise = reversed ? then : alternative
    /** @type {Value} */
    const condition = reversed ? ['!', test] : test
    const next = step.exit
    const done = otherwise.exit
    if (next[0] !== 'continue' || next[1] !== loop.target || done[0] !== 'break' || done[1] !== loop.target
        || otherwise.statements.length !== 0 || !step.statements.every(statement => statement[0] === 'define')) { return null }
    const prefix = /** @type {readonly Definition[]} */ (before)
    const stepPrefix = prefixFor(prefix, step)
    const resultPrefix = prefixFor(prefix, { statements: [], exit: ['yield', done[2]] })
    if (![...stepPrefix, ...resultPrefix].every(statement => projection(statement[2]))) { return null }
    return {
        prefix, resultPrefix,
        iteration: {
            condition,
            step: withPrefix(stepPrefix, { statements: /** @type {readonly Definition[]} */ (step.statements), exit: step.exit }),
            next: loop.parameters.length > 1 ? ['array', next[2]] : next[2][0],
        },
        result: done[2][0],
    }
}

/**
 * Reorient a base-first single-input plain loop for source preparation.
 * The existing planner validates the candidate without changing its default
 * orientation domain. Prefixes, targets and selected regions keep their owners.
 * @type {(loop: Loop) => Loop | null}
 */
export const continueFirstPlainLoopOf = loop => {
    const last = loop.body.statements.at(-1)
    if (loop.parameters.length !== 1 || last === undefined || last[0] !== 'if'
        || last[3].exit[0] !== 'break') { return null }
    const oriented = /** @type {Loop} */ ({ ...loop, body: { ...loop.body,
        statements: [...loop.body.statements.slice(0, -1), ['if', last[1], ['!', last[2]], last[4], last[3]]],
    } })
    return plainLoopOf(oriented) === null ? null : oriented
}

/**
 * Turn exact transfers into one value region while preserving width-one lists.
 * @type {(block: Block, target: LoopTarget, kind: 'break' | 'continue', width: number) => Task<Block | null>}
 */
const transferResult = (block, target, kind, width) => terminalTree(block, block => {
    const exit = block.exit
    return exit[0] === kind && exit[1] === target && exit[2].length === width
        ? { statements: block.statements, exit: ['yield', width === 1 ? exit[2] : [width > 1 ? ['array', exit[2]] : undefined]] } : null
}, (prefix, test, then, otherwise) => ({ statements: prefix, exit: ['yield', [['if', test, then, otherwise]]] }))

/**
 * Keep required normal-arm definitions and terminal decisions in its result.
 * The value block runs once after the final test, with the same bindings and
 * reached order. Single-input base-first candidates use the existing orientation
 * helper; the unchanged planner validates every other plain restriction.
 * @type {(loop: Loop) => Loop | null}
 */
export const resultBlockPlainLoopOf = loop => {
    const last = loop.body.statements.at(-1)
    if (last === undefined || last[0] !== 'if') { return null }
    const baseFirst = last[4].exit[0] === 'continue'
    const normal = baseFirst ? last[3] : last[4]
    if (normal.statements.length === 0) { return null }
    const value = run(transferResult(normal, loop.target, 'break', 1))
    if (value === null) { return null }
    const result = /** @type {Block} */ ({ statements: [], exit: ['break', loop.target, [['block', value]]] })
    const retained = /** @type {Loop} */ ({ ...loop, body: { ...loop.body,
        statements: [...loop.body.statements.slice(0, -1), ['if', last[1], last[2], baseFirst ? result : last[3], baseFirst ? last[4] : result]],
    } })
    return loop.parameters.length === 1 && baseFirst ? continueFirstPlainLoopOf(retained)
        : plainLoopOf(retained) === null ? null : retained
}

/**
 * Plan a source transition whose selected leaf computes all next values once.
 * Required branch prefixes retain their lexical regions; the resulting value
 * block supplies one scalar or packed vector before any state slot changes.
 * Default plain planning keeps its existing domain and layout.
 * @type {(loop: Loop) => PlainLoop | null}
 */
export const branchingPlainLoopOf = loop => {
    const terminal = loop.body.statements.at(-1)
    const before = loop.body.statements.slice(0, -1)
    if (loop.results.length !== 1 || terminal === undefined || terminal[0] !== 'if' || terminal[1].length !== 0
        || !before.every(statement => statement[0] === 'define' && statement[3] === 'required')) { return null }
    const first = run(transferResult(terminal[3], loop.target, 'break', 1))
    const baseFirst = first !== null
    const normal = first ?? run(transferResult(terminal[4], loop.target, 'break', 1))
    const step = baseFirst ? terminal[4] : terminal[3]
    const last = step.statements.at(-1)
    if (normal === null || last === undefined || last[0] !== 'if') { return null }
    const next = run(transferResult(step, loop.target, 'continue', loop.parameters.length))
    if (next === null) { return null }
    const prefix = /** @type {readonly Definition[]} */ (before)
    const stepPrefix = prefixFor(prefix, step)
    const resultPrefix = prefixFor(prefix, normal)
    if (![...stepPrefix, ...resultPrefix].every(statement => projection(statement[2]))) { return null }
    const transition = withPrefix(stepPrefix, {
        statements: /** @type {readonly Definition[]} */ (next.statements), exit: next.exit,
    })
    return {
        prefix, resultPrefix,
        iteration: {
            condition: baseFirst ? ['!', terminal[2]] : terminal[2],
            step: { statements: [], exit: step.exit },
            next: ['block', transition],
        },
        result: normal.statements.length === 0 ? /** @type {Extract<Block['exit'], readonly ['yield', unknown]>} */ (normal.exit)[1][0] : ['block', normal],
    }
}
