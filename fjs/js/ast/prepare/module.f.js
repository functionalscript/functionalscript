/**
 * Common physical preparation of normalized FAST.
 *
 * Loop state and result slots are private. Every transfer first establishes
 * all of its values, then writes slots, so a swapped state and captures of an
 * iteration use the old values. A new immutable parameter snapshot is bound
 * inside the loop each round. Memo storage is declared where its normalized
 * lazy definition occurs, keeping first-demand evaluation and invocation life.
 *
 * The pass trusts normalized producer invariants. It performs neither source
 * admission nor graph analysis, and it introduces no function boundaries for
 * result blocks. Eligible single-result statement joins use a private
 * parameterized continuation; expression conditionals retain their value shape.
 * Owning returns in member and optional-chain operands use the same logical
 * return normalizer as graph construction. Physical lowering preserves its
 * receiver snapshots and selected regions. Other outward chain transfers
 * retain an explicit refusal.
 *
 * @module
 * @import { BindingId, Block as NormalBlock, Exit as NormalExit, Function as NormalFunction, LoopTarget, Operator, Statement as NormalStatement, Value as NormalValue } from '../types.ts'
 * @import { Block, Exit, Function as PreparedFunction, Statement, Value } from './types.ts'
 * @import { ForOfLoop } from '../loop/for_of/types.ts'
 * @import { _Block, _BlockTask, _Completion, _Context, _Facts, _Flow, _Flows, _Loop, _Node, _Prepared, _Snapshot, _Statement, _Statements, _Task, _Value, _ValueTask, _Values, _Visit } from './private.ts'
 * @import { Stack } from '../../../types/stack_walk/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { Tree } from '../../../types/btree/types/types.ts'
 * @import { _Bag } from './private.ts'
 * @import { PersistentSet } from '../../../types/set/types.ts'
 */

import { isSpread, logicalChoice, mapOperator, operatorOperands } from '../module.f.js'
import { scalarLoopOf } from '../loop/module.f.js'
import { branchingPlainLoopOf, plainLoopOf } from '../loop/plain/module.f.js'
import { ends, forOfLoopOf, round } from '../loop/for_of/module.f.js'
import { countNodes, exitValues, reads, someBlock } from '../control/module.f.js'
import { _expandObjectSpread, _expandSpread, liftValueReturns } from '../returns/module.f.js'
import { bind, call, done, run } from '../task/module.f.js'
import { assert, assertNotNullish } from '../../../asserts/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { fromBottom, pushAll } from '../../../types/stack_walk/module.f.js'
import { contains } from '../../../types/btree/find/module.f.js'
import { set as btreeSet } from '../../../types/btree/set/module.f.js'
import { cmp } from '../../../types/function/compare/module.f.js'
import { _freshSelfFrom, normalizeLazyReturnsFrom } from '../memo/module.f.js'
import { _inlineLoop, _inlineOnce, _inlineOnceIn } from './inline/module.f.js'
import { _immutableJoin } from './joins/module.f.js'
import { _recoverOnePassJoin } from './one_pass/module.f.js'
import { returningRoot } from '../../../edag/from_fast/loop/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'
import { empty as emptyMap, mapGet, mapSet } from '../../../types/map/module.f.js'
import { add, empty as emptySet, values as setValues } from '../../../types/set/module.f.js'

/**
 * Up to this many items, a copy or a scan of the few there are is cheaper
 * than a stack or a tree; the work it does is bounded by this number squared.
 *
 * @type {number}
 */
const smallList = 32

/**
 * @template T
 * @returns {_Bag<T>}
 */
const noBag = () => ({ items: [], stack: null, length: 0, tree: null })

/**
 * @template T
 * @param {_Bag<T>} bag
 * @returns {readonly T[]}
 */
const bagItems = bag => bag.stack === null ? /** @type {readonly T[]} */ (bag.items) : fromBottom(bag.stack)

/** @type {(tree: Tree<number>, item: unknown) => Tree<number>} */
const remember = (tree, item) => typeof item !== 'number' || Number.isNaN(item) ? tree : btreeSet(cmp(item))(() => item)(tree)

/** @type {(items: readonly unknown[]) => Tree<number>} */
const treeOf = items => {
    /** @type {Tree<number>} */
    let tree = null
    for (const item of items) { tree = remember(tree, item) }
    return tree
}

/**
 * @template T
 * @param {_Bag<T>} bag
 * @param {readonly T[]} items
 * @returns {_Bag<T>}
 */
const pushBag = (bag, items) => {
    if (items.length === 0) { return bag }
    const length = bag.length + items.length
    if (bag.stack === null && length <= smallList) {
        return { items: [.../** @type {readonly T[]} */ (bag.items), ...items], stack: null, length, tree: null }
    }
    let stack = bag.stack
    if (stack === null) {
        for (const item of /** @type {readonly T[]} */ (bag.items)) {
            stack = { top: item, rest: stack }
        }
    }
    for (const item of items) { stack = { top: item, rest: stack } }
    let tree = bag.tree
    // A pair or a loop is not a number, so that bag never builds a tree.
    // Rebuilding one from the stack on every later push would copy the list.
    if (tree === null && bag.stack === null) {
        const held = /** @type {readonly T[]} */ (bag.items)
        if (held.every(item => typeof item === 'number' && !Number.isNaN(item))
            && items.every(item => typeof item === 'number' && !Number.isNaN(item))) {
            tree = treeOf(held)
            for (const item of items) { tree = remember(tree, item) }
        }
    } else if (tree !== null) {
        for (const item of items) { tree = remember(tree, item) }
    }
    return { items: null, stack, length, tree }
}

/**
 * @template T
 * @param {_Bag<T>} bag
 * @param {(item: T) => boolean} pred
 * @returns {boolean}
 */
const bagSome = (bag, pred) => {
    if (bag.stack === null) {
        for (const item of /** @type {readonly T[]} */ (bag.items)) {
            if (pred(item)) { return true }
        }
        return false
    }
    /** @type {Stack<T>} */
    let stack = bag.stack
    while (stack !== null) {
        if (pred(stack.top)) { return true }
        stack = stack.rest
    }
    return false
}

/** @type {(bag: _Bag<BindingId>, id: BindingId) => boolean} */
const bagHas = (bag, id) => bag.tree === null || typeof id !== 'number' || Number.isNaN(id)
    ? bagSome(bag, item => item === id || typeof item === 'number' && typeof id === 'number' && Number.isNaN(item) && Number.isNaN(id))
    : contains(cmp(id))(bag.tree)

/** Slot writes were matched with `===`, which does not treat `NaN` as written. @type {(bag: _Bag<BindingId>, id: BindingId) => boolean} */
const bagWrote = (bag, id) => bag.tree === null || typeof id !== 'number' || Number.isNaN(id)
    ? bagSome(bag, item => item === id)
    : contains(cmp(id))(bag.tree)

/**
 * @template T
 * @param {_Bag<T>} bag
 * @returns {T | undefined}
 */
const bagLast = bag => bag.stack === null ? /** @type {readonly T[]} */ (bag.items).at(-1) : bag.stack.top

/** The first pair whose binding is `id`. @type {(bag: _Bag<readonly [BindingId, BindingId]>, id: BindingId) => BindingId | undefined} */
const bagRead = (bag, id) => {
    if (bag.stack === null) {
        for (const [from, to] of /** @type {readonly (readonly [BindingId, BindingId])[]} */ (bag.items)) {
            if (from === id) { return to }
        }
        return undefined
    }
    /** @type {BindingId | undefined} */
    let found = undefined
    /** @type {Stack<readonly [BindingId, BindingId]>} */
    let stack = bag.stack
    while (stack !== null) {
        const [from, to] = stack.top
        if (from === id) { found = to }
        stack = stack.rest
    }
    return found
}

/** The first loop whose target is `target`. @type {(bag: _Bag<_Loop>, target: LoopTarget) => _Loop | undefined} */
const bagLoop = (bag, target) => {
    if (bag.stack === null) {
        for (const loop of /** @type {readonly _Loop[]} */ (bag.items)) {
            if (loop.target === target) { return loop }
        }
        return undefined
    }
    /** @type {_Loop | undefined} */
    let found = undefined
    /** @type {Stack<_Loop>} */
    let stack = bag.stack
    while (stack !== null) {
        if (stack.top.target === target) { found = stack.top }
        stack = stack.rest
    }
    return found
}

/** @type {(...lists: readonly (readonly LoopTarget[])[]) => readonly LoopTarget[]} */
const unionTargets = (...lists) => {
    /** @type {PersistentSet<LoopTarget>} */
    let set = emptySet
    for (const list of lists) {
        for (const target of list) { set = add(target)(set) }
    }
    return setValues(set)
}

/** @type {(node: _Node) => _Facts} */
const facts = node => {
    /** @type {_Facts} */
    const empty = { children: [], ids: [], returns: false, loops: [] }
    switch (node[0]) {
        case 'value': {
            const value = node[1]
            if (!(value instanceof Array)) { return empty }
            if (value[0] === 'ref') { return { ...empty, ids: [value[1]] } }
            if (value[0] === 'function') { return { ...empty, children: [['function', value[1]]] } }
            if (value[0] === 'block') { return { ...empty, children: [['block', value[1]]] } }
            if (value[0] === 'if') { return { ...empty, children: [['value', value[1]], ['block', value[2]], ['block', value[3]]] } }
            return { ...empty, children: operatorOperands(value).map(value => ['value', value]) }
        }
        case 'function': {
            const fn = node[1]
            return {
                ...empty,
                ids: [...fn.parameters, ...fn.captures.map(capture => capture.binding), ...fn.rest === null ? [] : [fn.rest], ...fn.self === null ? [] : [fn.self]],
                children: [...fn.captures.map(capture => /** @type {_Node} */ (['value', capture.value])), ['block', fn.body]],
            }
        }
        case 'block': { return { ...empty, children: [...node[1].statements.map(statement => /** @type {_Node} */ (['statement', statement])), ['exit', node[1].exit]] } }
        case 'loop': { return { ...empty, ids: [...node[1].parameters, ...node[1].results], children: [...node[1].initial.map(value => /** @type {_Node} */ (['value', value])), ['block', node[1].body]] } }
        case 'statement': {
            const statement = node[1]
            switch (statement[0]) {
                case 'define': { return { ...empty, ids: [statement[1]], children: [['value', statement[2]]] } }
                case 'block': { return { ...empty, ids: statement[1], children: [['block', statement[2]]] } }
                case 'if': { return { ...empty, ids: statement[1], children: [['value', statement[2]], ['block', statement[3]], ['block', statement[4]]] } }
                case 'loop': { return { ...empty, children: [['loop', statement[1]]] } }
                default: { throw ['not a statement', statement] }
            }
        }
        // `'exit'`, the one tag left: every `_Node` is built in this function
        default: {
            const exit = node[1]
            if (exit[0] === 'loop') { return { ...empty, children: [['loop', exit[1]]] } }
            return exit[0] === 'yield' ? { ...empty, children: exit[1].map(value => ['value', value]) }
                : exit[0] === 'break' || exit[0] === 'continue' ? { ...empty, loops: [exit[1]], children: exit[2].map(value => ['value', value]) }
                    : { ...empty, returns: exit[0] === 'return', children: [['value', exit[0] === 'return' ? exit[2] : exit[1]]] }
        }
    }
}

/** Only reached sequential children contribute an outward break. @type {(children: readonly _Completion[]) => _Completion} */
const sequential = children => {
    let normal = true
    /** @type {PersistentSet<LoopTarget>} */
    let breaks = emptySet
    for (const child of children) {
        if (!normal) { break }
        for (const target of child.breaks) { breaks = add(target)(breaks) }
        normal = child.normal
    }
    return { normal, breaks: setValues(breaks) }
}

/**
 * Structural completion is independent of outward-transfer refusal facts.
 * Ordinary operations remain conservative about whether they can complete;
 * explicit regions, branches and loops retain their reached transfer owners.
 * @type {(node: _Node, children: readonly _Flow[]) => _Completion}
 */
const completion = (node, children) => {
    if (node[0] === 'function') { return { normal: true, breaks: children.slice(0, -1).flatMap(child => child.breaks) } }
    if (node[0] === 'loop') {
        const initial = sequential(children.slice(0, -1))
        const body = children[Number(children.length - 1)]
        return {
            normal: body.breaks.includes(node[1].target),
            breaks: unionTargets(initial.breaks, body.breaks.filter(target => target !== node[1].target)),
        }
    }
    if (node[0] === 'value' || node[0] === 'statement' && node[1][0] === 'define') {
        return { normal: true, breaks: node[0] === 'statement' && node[1][3] === 'lazy' ? [] : unionTargets(...children.map(child => child.breaks)) }
    }
    if (node[0] === 'statement' && node[1][0] === 'if') {
        const [condition, then, otherwise] = children
        return {
            normal: then.normal || otherwise.normal,
            breaks: unionTargets(condition.breaks, then.breaks, otherwise.breaks),
        }
    }
    const reached = sequential(children)
    if (node[0] !== 'exit' || node[1][0] === 'yield') { return reached }
    return {
        normal: false,
        breaks: node[1][0] === 'break' ? unionTargets(reached.breaks, [node[1][1]]) : reached.breaks,
    }
}

/**
 * One postorder scan records outward transfers and the highest diagnostic
 * index, and answers the known summary with what the scan adds: the map is
 * persistent, so the entries it holds are shared and not set again. Repeated
 * block queries do not rescan their descendants. Function bodies own returns, and loops own their
 * transfer targets, while construction captures and initial values stay out.
 *
 * @type {(root: _Node, known?: _Flows) => _Flows}
 */
const flows = (root, known = emptyMap) => {
    /** @type {Stack<_Visit>} */
    let work = { top: ['enter', root], rest: null }
    /** @type {Stack<_Flow>} */
    let results = null
    /** @type {List<readonly [_Node[1], _Flow]>} */
    let entries = null
    while (work !== null) {
        const visit = work.top
        work = work.rest
        if (visit[0] === 'enter') {
            const previous = mapGet(known, visit[1][1])
            if (previous !== undefined) { results = { top: previous, rest: results }; continue }
            const own = facts(visit[1])
            work = pushAll(own.children.map(node => /** @type {_Visit} */ (['enter', node])), { top: ['finish', visit[1], own], rest: work })
            continue
        }
        const [, node, own] = visit
        let next = own.ids.reduce((next, id) => Math.max(next, id + 1), 0)
        let returns = own.returns
        /** @type {PersistentSet<LoopTarget>} */
        let loops = emptySet
        for (const target of own.loops) { loops = add(target)(loops) }
        /** @type {List<_Flow>} */
        let children = null
        for (let index = 0; index < own.children.length; index += 1) {
            const child = assertNotNullish(results)
            results = child.rest
            children = { first: child.top, tail: children }
            next = Math.max(next, child.top.next)
            // The last child is the function body or loop body. Only that
            // region owns the boundary; capture and initial expressions do not.
            if (node[0] !== 'function' || index !== 0) {
                returns ||= child.top.returns
                const added = node[0] === 'loop' && index === 0 ? child.top.loops.filter(target => target !== node[1].target) : child.top.loops
                for (const target of added) { loops = add(target)(loops) }
            }
        }
        const loopList = setValues(loops)
        const flow = /** @type {_Flow} */ ({ next, returns, loops: loopList, ...completion(node, toArray(children)) })
        results = { top: flow, rest: results }
        entries = { first: [node[1], flow], tail: entries }
    }
    /** @type {_Flows} */
    let summary = known
    for (const [key, flow] of toArray(entries)) { summary = mapSet(summary, key, flow) }
    return summary
}

/** @type {(next: number, count: number) => readonly BindingId[]} */
const fresh = (next, count) => generate(count, index => next + index)

/** The slots this region writes, including nested blocks and not nested functions. @type {(block: Block) => _Bag<BindingId>} */
const writtenSlots = block => {
    /** @type {Stack<Block>} */
    let work = { top: block, rest: null }
    /** @type {_Bag<BindingId>} */
    let written = noBag()
    while (work !== null) {
        /** @type {Block} */
        const current = work.top
        work = work.rest
        for (const statement of current.statements) {
            switch (statement[0]) {
                case 'write': { written = pushBag(written, [statement[1]]); break }
                case 'block': { work = { top: statement[1], rest: work }; break }
                case 'if': { work = pushAll([statement[2], statement[3]], work); break }
                case 'loop': { work = { top: statement[2], rest: work }; break }
                case 'while': case 'for-of': { work = { top: statement[1].body, rest: work }; break }
            }
        }
        if (current.exit[0] === 'loop') { work = { top: current.exit[2], rest: work } }
    }
    return written
}

/** Slot mutability is a common preparation fact, including zero-transition loops. @type {(block: Block) => Block} */
const withSlots = block => {
    const written = writtenSlots(block)
    return {
        ...block,
        statements: block.statements.map(statement => statement[0] === 'slot'
            ? ['slot', statement[1], statement[2], bagWrote(written, statement[1])]
            : statement),
    }
}

/** @type {(node: _Node, context: _Context) => boolean} */
const nonlocal = (node, context) => {
    const flow = mapGet(context.flows, node[1]) ?? assertNotNullish(mapGet(flows(node, context.flows), node[1]))
    return flow.returns || flow.loops.length !== 0
}

/** @type {(value: NormalValue, context: _Context) => boolean} */
const nonlocalValue = (value, context) => nonlocal(['value', value], context)

/** @type {(block: NormalBlock, context: _Context) => boolean} */
const nonlocalBlock = (block, context) => nonlocal(['block', block], context)

/** A snapshot completes its key coercion or spread copy before later statements. @type {(value: Value, kind: _Snapshot | undefined) => Value} */
const snapshot = (value, kind) => kind === 'array' ? _expandSpread(value)
    : kind === 'object' ? _expandObjectSpread(value) : kind === 'key' ? ['String', value] : value

/** A prepared reference reads an established value; memo reads remain demands. @type {(value: Value) => boolean} */
const established = value => !(value instanceof Array) || value[0] === 'ref'

/** @param {Value} value @returns {value is readonly ['ref' | 'demand', BindingId]} */
const preparedRead = value => value instanceof Array && (value[0] === 'ref' || value[0] === 'demand')

/** Total construction can precede earlier operands without running their work. @type {(value: Value) => boolean} */
const totalConstructor = value => {
    if (!(value instanceof Array) || value[0] === 'ref') { return true }
    if (value[0] === 'array') { return value[1].every(item => !isSpread(item) && established(item)) }
    if (value[0] === 'object') { return value[1].every(entry => entry[0] === ':' && typeof entry[1] === 'string' && established(entry[2])) }
    return value[0] === 'function' && value[1].captures.every(capture => established(capture.value))
}

/**
 * Expose only leading total constructor recipes in reached eager operands.
 * Retained definitions form a lexical barrier; demands and effects stay put.
 * Bare calls retain their detached value semantics; explicit member-call
 * chains keep their receiver, with later chain operands left in their region.
 * @type {(value: Value) => _Task<{ readonly value: Value, readonly statements: readonly Statement[] }>}
 */
const constructorTask = value => call(() => {
    if (!(value instanceof Array) || preparedRead(value)) {
        return done({ value, statements: [] })
    }
    if (value[0] === 'function' || value[0] === 'if' || value[0] === '?:' || value[0] === '?.()') {
        return done({ value, statements: [] })
    }
    if (value[0] === 'block') {
        const block = value[1]
        if (block.exit[0] !== 'yield' || block.exit[1].length !== 1) { return done({ value, statements: [] }) }
        const barrier = block.statements.findIndex(statement => statement[0] !== 'define' || !totalConstructor(statement[2]))
        const count = barrier === -1 ? block.statements.length : barrier
        const remaining = block.statements.slice(count)
        const prefix = block.statements.slice(0, count)
        if (remaining.length === 0) {
            return bind(constructorTask(block.exit[1][0]), result => done({ value: result.value, statements: [...prefix, ...result.statements] }))
        }
        const first = remaining[0]
        if (first[0] !== 'define') { return done({ value: count === 0 ? value : ['block', { ...block, statements: remaining }], statements: prefix }) }
        // The first retained initializer is reached before this block's work.
        // Its total recipes may cross the boundary; the initializer stays put.
        return bind(constructorTask(first[2]), result => done({
            value: count === 0 && result.value === first[2] ? value : ['block', { ...block, statements: [
                ['define', first[1], result.value], ...remaining.slice(1),
            ] }],
            statements: [...prefix, ...result.statements],
        }))
    }
    const input = operatorOperands(value)
    /** @type {(index: number, values: _Bag<Value>, statements: _Bag<Statement>) => _Task<{ readonly value: Value, readonly statements: readonly Statement[] }>} */
    const each = (index, values, statements) => call(() => {
        if (index === input.length) {
            const items = bagItems(values)
            return done({
                value: items.every((item, index) => item === input[Number(index)]) ? value : mapOperator((_, index) => items[Number(index)])(value),
                statements: bagItems(statements),
            })
        }
        return bind(['?.', '&&', '||', '??'].includes(value[0]) && index !== 0 || value[0] === '.' && value.length === 4 && index >= 1 + (value[2] instanceof Array ? 1 : 0)
            ? done({ value: input[Number(index)], statements: [] }) : constructorTask(input[Number(index)]), result =>
            each(index + 1, pushBag(values, [result.value]), pushBag(statements, result.statements)))
    })
    return each(0, noBag(), noBag())
})

/** Source-packed steps expose total recipes before projection placement can drift. @type {(statements: readonly Statement[]) => _Task<readonly Statement[]>} */
const packedStatements = statements => {
    /** @type {(index: number, output: _Bag<Statement>) => _Task<readonly Statement[]>} */
    const each = (index, output) => call(() => {
        if (index === statements.length) { return done(bagItems(output)) }
        const statement = statements[Number(index)]
        return statement[0] === 'define'
            ? bind(constructorTask(statement[2]), value => each(index + 1, pushBag(output, [...value.statements,
                value.value === statement[2] ? statement : ['define', statement[1], value.value]])))
            : each(index + 1, pushBag(output, [statement]))
    })
    return each(0, noBag())
}

/** @type {(prepareValue: _ValueTask, input: readonly NormalValue[], context: _Context, snapshots?: readonly _Snapshot[]) => _Task<_Values & { readonly statements: readonly Statement[] }>} */
const values = (prepareValue, input, context, snapshots = []) => {
    /** @type {(index: number, next: number, previous: List<_Value>) => _Task<_Values & { readonly statements: readonly Statement[] }>} */
    const each = (index, next, previous) => call(() => {
        if (index < input.length) {
            return bind(prepareValue(input[Number(index)], { ...context, next }), result => each(index + 1, result.next, { first: result, tail: previous }))
        }
        const prepared = toArray(previous).toReversed()
        const lastPrelude = prepared.findLastIndex(result => result.statements.length !== 0)
        if (lastPrelude === -1) { return done({ value: prepared.map(result => result.value), statements: [], next }) }
        const temporaries = fresh(next, lastPrelude)
        /** @type {_Bag<Statement>} */
        let statements = noBag()
        for (let index = 0; index < prepared.length; index += 1) {
            const result = prepared[Number(index)]
            statements = pushBag(statements, result.statements)
            if (index < lastPrelude) {
                statements = pushBag(statements, [['define', temporaries[Number(index)], snapshot(result.value, snapshots[Number(index)])]])
            }
        }
        return done({
            value: prepared.map((result, index) => index < lastPrelude ? ['ref', temporaries[Number(index)]] : result.value),
            statements: bagItems(statements),
            next: next + temporaries.length,
        })
    })
    return each(0, context.next, null)
}

/** The context of a function prepared alone, for its code or for its text. @type {(value: NormalFunction, text: boolean) => _Context} */
const alone = (value, text) => {
    const summary = flows(['function', value])
    return { sourceLoops: false, sourceBranchTarget: null, flows: summary, owner: null, next: assertNotNullish(mapGet(summary, value)).next, memos: noBag(), loops: noBag(), yields: null, reads: noBag(), slots: [], text }
}

/** @type {(prepareBlock: _BlockTask, prepareValue: _ValueTask, input: NormalFunction, context: _Context) => _Task<_Prepared<PreparedFunction> & { readonly statements: readonly Statement[] }>} */
const functionValue = (prepareBlock, prepareValue, source, context) => call(() => {
    // A function that took in what one it captured did answers with the
    // text it had: the function it was, prepared alone as function text is.
    const own = context.text ? undefined : source.text
    const text = own === undefined ? {} : { text: run(functionValue(prepareBlock, prepareValue, own, alone(own, true))).value }
    // A loop helper a source function calls once, at its exit, is its own
    // loop. Code preparation has inlined every function of one use already.
    const input = context.sourceLoops ? _inlineLoop(source) : source
    // One count runs through a preparation: the fresh self, the memo cells
    // and the two joins' continuations are numbered from this region's
    // count, and its slots after them.
    const [fresh, afterSelf] = _freshSelfFrom(input, context.next)
    const [lazy, afterLazy] = normalizeLazyReturnsFrom(fresh.body, fresh.target, fresh.self, afterSelf)
    /** @type {NormalFunction} */
    const logical = { ...fresh, body: lazy }
    const joined = _immutableJoin(logical, afterLazy)
    const recovered = _recoverOnePassJoin(joined, context.sourceLoops, afterLazy + 1)
    // A source function returning its last loop's result at once writes that
    // loop terminal: its exits return. A `for…of` keeps its own spelling.
    const value = context.sourceLoops && forOfLoopOf(recovered.body, recovered.body.statements.length - 2) === null
        ? returningRoot(recovered) ?? recovered : recovered
    const normalized = value.body
    const root = normalized.statements.at(-1)
    const sourceBranchTarget = context.sourceLoops && value.parameters.length === 0 && value.rest !== null
        && root !== undefined && root[0] === 'loop' ? root[1].target : null
    const summary = normalized === source.body ? context.flows : flows(['block', normalized], context.flows)
    /** @type {_Context} */
    const local = { ...context, flows: summary, next: Math.max(afterLazy + 2, assertNotNullish(mapGet(summary, normalized)).next) }
    return bind(values(prepareValue, value.captures.map(capture => capture.value), local), prepared => {
    const captures = value.captures.map((capture, index) => ({ binding: capture.binding, value: prepared.value[Number(index)] }))
    return bind(prepareBlock(normalized, { ...local, sourceBranchTarget, owner: value.target, next: prepared.next, memos: noBag(), loops: noBag(), yields: null, reads: noBag(), slots: [] }), body => {
        // Source functions require a terminal return even after a loop that
        // cannot complete. Retaining its result keeps invocation roots exact.
        const last = body.value.statements.at(-1)
        const result = /** @type {Value} */ (last !== undefined && last[0] === 'while' ? ['ref', last[1].result] : undefined)
        const completed = context.sourceLoops && !assertNotNullish(mapGet(summary, normalized)).normal
            && body.value.exit[0] === 'yield'
            ? { ...body.value, exit: /** @type {Exit} */ (['return', value.target, result]) } : body.value
        // field by field: the normalized function may carry the one its
        // text is written from, which is not this prepared function's
        const { group, target, parameters, length, rest, self } = value
        return done({ value: { ...group === undefined ? {} : { group }, target, parameters, ...length === undefined ? {} : { length }, rest, self, captures, body: completed, ...text }, statements: prepared.statements, next: body.next })
    })
    })
})

/**
 * Establish every transfer value before writing the first destination slot.
 * The temporaries also retain failures and allocations of values overwritten
 * by the same transition.
 * @type {(prepareValue: _ValueTask, input: readonly NormalValue[], slots: readonly BindingId[], context: _Context) => _Task<_Statements>}
 */
const transfer = (prepareValue, input, slots, context) => call(() => bind(values(prepareValue, input, context), prepared => {
    const temporaries = fresh(prepared.next, prepared.value.length)
    return done({
        value: [
            ...prepared.statements,
            ...prepared.value.map((value, index) => /** @type {Statement} */ (['define', temporaries[Number(index)], value])),
            // An abrupt-only normalized region can retain an unreachable
            // empty yield. There are no normal values to distribute there.
            ...slots.slice(0, temporaries.length).map((slot, index) => /** @type {Statement} */ (['write', slot, ['ref', temporaries[Number(index)]]])),
        ],
        next: prepared.next + temporaries.length,
    })
}))

/** @type {(prepareBlock: _BlockTask, prepareValue: _ValueTask, statement: NormalStatement, context: _Context) => _Task<_Statements>} */
const statementTask = (prepareBlock, prepareValue, statement, context) => call(() => {
    if (statement[0] === 'define') {
        if (statement[3] === 'lazy' && nonlocalValue(statement[2], context)) { throw ['unsupported FAST preparation', 'a nonlocal transfer in a lazy definition'] }
        return bind(prepareValue(statement[2], context), result => {
            if (statement[3] === 'required') {
                // a variable's next value is written where it is made
                const slot = context.slots.find(([id]) => id === statement[1])?.[1]
                return done({ value: [...result.statements, slot === undefined ? ['define', statement[1], result.value] : ['write', slot, result.value]], next: result.next })
            }
            const [valueSlot, doneSlot] = fresh(result.next, 2)
            return done({
                value: [['memo', { binding: statement[1], valueSlot, doneSlot, initializer: withSlots({ statements: result.statements, exit: ['yield', [result.value]] }) }]],
                next: result.next + 2,
            })
        })
    }
    if (statement[0] === 'loop') {
        const loop = statement[1]
        const scalar = scalarLoopOf(loop)
        if (scalar !== null && !nonlocalValue(scalar.condition, context) && !nonlocalValue(scalar.next, context)
            && scalar.step.statements.every(statement => !nonlocalValue(statement[2], context))) {
            return bind(prepareValue(loop.initial[0], context), initial => {
                const [slot, conditionParameter] = fresh(initial.next, 2)
                return bind(prepareValue(scalar.condition, {
                    ...context,
                    next: initial.next + 2,
                    reads: pushBag(context.reads, [[loop.parameters[0], conditionParameter]]),
                }), condition => {
                    const mutable = !(scalar.next instanceof Array && scalar.next[0] === 'ref' && scalar.next[1] === loop.parameters[0])
                    return bind(prepareBlock({ statements: scalar.step.statements, exit: ['yield', mutable ? [scalar.next] : []] }, {
                        ...context,
                        next: condition.next,
                        yields: mutable ? [slot] : null,
                    }), body => done({
                        value: [...initial.statements, ['while', {
                            target: loop.target,
                            slot,
                            initial: initial.value,
                            condition: ['block', { statements: [['define', conditionParameter, ['ref', slot]], ...condition.statements], exit: ['yield', [condition.value]] }],
                            body: { statements: [['define', loop.parameters[0], ['ref', slot]], ...body.value.statements], exit: body.value.exit },
                            result: loop.results[0],
                            mutable,
                        }]],
                        next: body.next,
                    }))
                })
            })
        }
        const plain = plainLoopOf(loop) ?? (context.sourceLoops
            && (loop.parameters.length !== 1 || loop.target === context.sourceBranchTarget) ? branchingPlainLoopOf(loop) : null)
        if (plain !== null && (loop.parameters.length <= 1 || context.sourceLoops)
            && !nonlocalValue(plain.iteration.condition, context) && !nonlocalValue(plain.iteration.next, context)
            && !nonlocalValue(plain.result, context) && plain.prefix.every(statement => !nonlocalValue(statement[2], context))
            && plain.iteration.step.statements.every(statement => !nonlocalValue(statement[2], context))) {
            const { iteration } = plain
            // Source packs several semantic inputs into one private slot;
            // empty input uses that scalar while's unchanged undefined slot.
            const hasState = loop.parameters.length !== 0
            const packed = loop.parameters.length > 1
            const width = Math.max(1, loop.parameters.length)
            /** @param {BindingId} binding @param {number} index */
            const snapshot = (binding, index) => packed
                ? /** @type {const} */ (['.', ['ref', binding], index])
                : /** @type {const} */ (['ref', binding])
            return bind(prepareValue(packed ? ['array', loop.initial] : loop.initial[0], context), initial => {
                const computed = packed || !hasState || !(plain.result instanceof Array && plain.result[0] === 'ref' && plain.result[1] === loop.parameters[0])
                const bindings = fresh(initial.next, computed ? 2 * width + 2 : 2)
                const slot = bindings[0]
                const conditionParameters = bindings.slice(1, width + 1)
            const finalState = bindings[Number(width + 1)]
                const finalParameters = bindings.slice(width + 2)
                const conditionBlock = /** @type {NormalValue} */ (['block', { statements: plain.prefix, exit: ['yield', [iteration.condition]] }])
                return bind(prepareValue(conditionBlock, {
                    ...context,
                    next: initial.next + bindings.length,
                    reads: pushBag(context.reads, loop.parameters.map((parameter, index) => /** @type {const} */ ([parameter, conditionParameters[Number(index)]]))),
                }), condition => {
                    const mutable = hasState ? packed || !(iteration.next instanceof Array && iteration.next[0] === 'ref' && iteration.next[1] === loop.parameters[0]) : iteration.next !== undefined
                    const step = /** @type {NormalBlock} */ ({ statements: iteration.step.statements, exit: ['yield', mutable ? [iteration.next] : []] })
                    return bind(prepareBlock(step, {
                        ...context,
                        next: condition.next,
                        yields: mutable ? [slot] : null,
                    }), body => bind(packed ? packedStatements(body.value.statements) : done(body.value.statements), statements => {
                        const physical = /** @type {Statement} */ (['while', {
                            target: loop.target,
                            slot,
                            initial: initial.value,
                            condition: ['block', { statements: [...loop.parameters.map((_, index) => /** @type {Statement} */ (['define', conditionParameters[Number(index)], snapshot(slot, index)])), ...condition.statements], exit: ['yield', [condition.value]] }],
                            body: { statements: [...loop.parameters.map((parameter, index) => /** @type {Statement} */ (['define', parameter, snapshot(slot, index)])), ...statements], exit: body.value.exit },
                            result: computed ? finalState : loop.results[0],
                            mutable,
                        }])
                        if (!computed) { return done({ value: [...initial.statements, physical], next: body.next }) }
                        const normal = /** @type {NormalBlock} */ ({ statements: [], exit: ['yield', [plain.result]] })
                        const resultBlock = /** @type {NormalValue} */ (['block', {
                            statements: [...loop.parameters.map((_, index) => /** @type {NormalStatement} */ (['define', finalParameters[Number(index)], snapshot(finalState, index), 'required'])), ...plain.resultPrefix],
                            exit: normal.exit,
                        }])
                        // Expose a scalar source result's leading total recipes
                        // before reparsing introduces its ordinary loop helper.
                        // Calls and lookups retain their existing lexical barrier.
                        return bind(prepareValue(resultBlock, {
                            ...context,
                            next: body.next,
                            reads: pushBag(context.reads, loop.parameters.map((parameter, index) => /** @type {const} */ ([parameter, finalParameters[Number(index)]]))),
                        }), result => bind(context.sourceLoops && loop.parameters.length === 1
                            && plain.result instanceof Array && plain.result[0] === 'block'
                            ? constructorTask(result.value) : done({ value: result.value, statements: [] }), exposed => done({
                            value: [...initial.statements, physical, ...result.statements, ...exposed.statements, ['define', loop.results[0], exposed.value]],
                            next: result.next,
                        })))
                    }))
                })
            })
        }
        // Structured one-result source loops use the existing private state
        // and result slot. This lowers transfers, without reusing source locals.
        const normal = assertNotNullish(mapGet(context.flows, loop.body)).breaks.includes(loop.target)
        const packed = context.sourceLoops && loop.parameters.length > 1 && loop.results.length === 1
        const empty = context.sourceLoops && loop.parameters.length === 0 && loop.results.length === 1 && normal
        return bind(values(prepareValue, packed ? [['array', loop.initial]] : loop.initial, context), initial => {
            const temporaries = fresh(initial.next, initial.value.length)
            const parameters = fresh(initial.next + temporaries.length, packed || empty ? 1 : loop.parameters.length)
            // Source loop re-entry preserves one private state/result slot.
            // Empty semantic state uses it only for completion; continue has
            // no input destinations and a break writes immediately before exit.
            const shared = context.sourceLoops && parameters.length === 1 && loop.results.length === 1
            const resultCount = shared ? 0 : normal ? loop.results.length : 0
            const results = shared ? parameters : fresh(initial.next + temporaries.length + parameters.length, resultCount)
            return bind(prepareBlock(loop.body, {
                ...context,
                next: initial.next + temporaries.length + parameters.length + resultCount,
                loops: pushBag(context.loops, [{ target: loop.target, parameters: empty ? [] : parameters, results, packed }]),
                yields: null,
            }), body => {
                const block = /** @type {Block} */ ({
                    statements: [...loop.parameters.map((id, index) => /** @type {Statement} */ (['define', id, packed
                        ? ['.', ['ref', parameters[0]], index] : ['ref', parameters[Number(index)]]])), ...body.value.statements],
                    exit: body.value.exit,
                })
                const physical = /** @type {Statement} */ (shared ? ['while', {
                    target: loop.target, slot: parameters[0], initial: empty ? undefined : ['ref', temporaries[0]], condition: true,
                    body: block, result: loop.results[0], mutable: true,
                }] : ['loop', loop.target, block])
                return done({
                    value: [
                        ...initial.statements,
                        ...initial.value.map((value, index) => /** @type {Statement} */ (['define', temporaries[Number(index)], value])),
                        ...shared ? [] : parameters.map((id, index) => /** @type {Statement} */ (['slot', id, ['ref', temporaries[Number(index)]], false])),
                        ...shared ? [] : results.map(id => /** @type {Statement} */ (['slot', id, undefined, false])),
                        physical,
                        ...shared ? [] : loop.results.slice(0, results.length).map((id, index) => /** @type {Statement} */ (['define', id, ['ref', results[Number(index)]]])),
                    ],
                    next: body.next,
                })
            })
        })
    }
    const slots = fresh(context.next, statement[1].length)
    const inner = { ...context, next: context.next + slots.length, yields: slots }
    /** @type {_Task<_Statements>} */
    const prepared = statement[0] === 'block'
        ? bind(prepareBlock(statement[2], inner), result => done({ value: [['block', result.value]], next: result.next }))
        : bind(prepareValue(statement[2], inner), condition =>
            bind(prepareBlock(statement[3], { ...inner, next: condition.next }), then =>
                bind(prepareBlock(statement[4], { ...inner, next: then.next }), otherwise =>
                    done({ value: [...condition.statements, ['if', condition.value, then.value, otherwise.value]], next: otherwise.next }))))
    return bind(prepared, prepared => done({
        value: [
            ...slots.map(id => /** @type {Statement} */ (['slot', id, undefined, false])),
            ...prepared.value,
            ...statement[1].map((id, index) => /** @type {Statement} */ (['define', id, ['ref', slots[Number(index)]]])),
        ],
        next: prepared.next,
    }))
})

/** Whether a value is the plain read of a binding. @type {(value: NormalValue | undefined, id: BindingId) => boolean} */
const isRef = (value, id) => value instanceof Array && value[0] === 'ref' && value[1] === id

/** Whether a function a tree makes captures a binding: such a binding is never reassigned in source. @type {(id: BindingId, root: NormalValue | NormalBlock) => boolean} */
const captured = (id, root) => countNodes(node => node instanceof Array && node[0] === 'function'
    && node[1].captures.some(capture => reads(id)(capture.value) !== 0))(root) !== 0

/** Whether a block defines lazily what reads a binding. @type {(id: BindingId) => (block: NormalBlock) => boolean} */
const readLazily = id => ({ statements }) => statements.some(statement => statement[0] === 'define' && statement[3] === 'lazy' && reads(id)(statement[2]) !== 0)

/**
 * Where a block that ends a round writes each variable, and the binding
 * that is the variable's next value there: a definition the round reads
 * once, as that value, or the result of a `for…of` loop that takes the
 * variable itself at entry and reads it nowhere else. A variable with no
 * such statement is written after the block's statements, in order.
 *
 * @type {(block: NormalBlock, variables: readonly BindingId[], body: NormalBlock) => readonly { readonly index: number, readonly result: BindingId | null }[]}
 */
const placesOf = (block, variables, body) => exitValues(block.exit).map((value, k) => {
    const { statements } = block
    const once = value instanceof Array && value[0] === 'ref' && reads(value[1])(body) === 1 ? value[1] : null
    const index = statements.findIndex((statement, index) => {
        const counted = statement[0] === 'loop' ? forOfLoopOf(block, index - 1) : null
        return statement[0] === 'define' ? statement[3] === 'required' && statement[1] === once
            : counted !== null && once !== null && counted.results.some((result, j) => result === once
                && isRef(counted.initial[Number(j)], variables[Number(k)])
                && reads(variables[Number(k)])({ statements: [statement], exit: ['yield', [/** @type {NormalValue} */ (counted.initial[Number(j)])]] }) === 2)
    })
    return index === -1 ? { index: statements.length + k, result: null } : { index, result: once }
})

/** Whether a block reads a binding after `place`, its exit's values counted after its statements. @type {(id: BindingId, place: number, block: NormalBlock) => boolean} */
const readAfter = (id, place, { statements, exit }) => statements.some((statement, index) => index > place && reads(id)({ statements: [statement], exit: ['yield', []] }) !== 0)
    || exitValues(exit).some((value, other) => statements.length + other > place && reads(id)(value) !== 0)

/**
 * A `for…of` loop as source spells it: a slot for each variable, then the
 * statement, whose rounds write the slots. `after` is what follows the
 * loop in its block.
 *
 * A round ends at its end, or at each `continue` of its own, and writes
 * there the variables that end changes. It writes a variable where its
 * next value is made, when the round reads that value nowhere else: at a
 * definition of the ending block, which becomes the write, or at a loop
 * of that block that takes the variable itself at entry and answers its
 * next value, which then counts in the variable's own slot. The other
 * writes close the block, in order, before its `continue`. A variable
 * reads as its slot, unless that would read a round's own write or let a
 * function capture a reassigned binding: where a function of the round
 * captures it, a lazy definition reads it or anything reads it after its
 * write, the round names it first. A result is its slot under the same
 * condition: one a later function captures is named after the loop.
 *
 * @type {(prepareBlock: _BlockTask, prepareValue: _ValueTask, loop: ForOfLoop, after: NormalBlock, context: _Context) => _Task<_Statements>}
 */
const forOfTask = (prepareBlock, prepareValue, loop, after, context) => call(() => {
    const { variables, results } = loop
    const item = loop.item ?? context.next
    const body = round(loop, item)
    const ended = ends(loop.target)(body)
    const given = results.map(result => context.slots.find(([id]) => id === result)?.[1])
    const escaping = results.map(result => captured(result, after))
    const made = fresh(context.next + 1, escaping.filter(escapes => escapes).length)
    const slots = results.map((result, k) => given[Number(k)] ?? (escaping[Number(k)] ? made[Number(escaping.slice(0, k).filter(escapes => escapes).length)] : result))
    // the blocks a round ends at, and where each writes each variable
    const closing = ended.length === 0 ? [body] : ended
    const places = closing.map(block => placesOf(block, variables, body))
    const direct = variables.map((variable, k) => !captured(variable, body)
        && !(ended.length === 0 ? readLazily(variable)(body) : someBlock(readLazily(variable))(body))
        && !closing.some((block, at) => !isRef(exitValues(block.exit)[Number(k)], variable) && readAfter(variable, places[Number(at)][Number(k)].index, block)))
    return bind(values(prepareValue, [loop.source, ...loop.initial], { ...context, next: context.next + 1 + made.length }), entry => {
        const summary = flows(['block', body], context.flows)
        return bind(prepareBlock(body, {
            ...context, flows: summary, next: entry.next, yields: null,
            loops: ended.length === 0 ? context.loops : pushBag(context.loops, [{ target: loop.target, parameters: slots, results: [], packed: false, round: variables }]),
            reads: pushBag(context.reads, variables.flatMap((variable, k) => direct[Number(k)] ? [/** @type {const} */ ([variable, slots[Number(k)]])] : [])),
            slots: places.flatMap(written => written.flatMap(({ result }, k) => result === null ? [] : [/** @type {const} */ ([result, slots[Number(k)]])])),
        }), prepared => {
            const exit = prepared.value.exit
            assert(exit[0] !== 'yield' || ended.length !== 0 || exit[1].length === variables.length, 'a round yields every variable')
            const last = exit[0] === 'yield' ? exit[1] : []
            return done({
                value: [
                    ...entry.statements,
                    ...slots.flatMap((slot, k) => given[Number(k)] === undefined ? [/** @type {Statement} */ (['slot', slot, entry.value[Number(k + 1)], true])] : []),
                    ['for-of', { target: loop.target, item, source: entry.value[0], body: {
                        statements: [
                            ...variables.flatMap((variable, k) => direct[Number(k)] ? [] : [/** @type {Statement} */ (['define', variable, ['ref', slots[Number(k)]]])]),
                            ...prepared.value.statements,
                            ...last.flatMap((value, k) => places[0][Number(k)].result === null ? [/** @type {Statement} */ (['write', slots[Number(k)], value])] : []),
                        ],
                        exit: exit[0] === 'yield' ? ['yield', []] : exit,
                    } }],
                    ...results.flatMap((result, k) => given[Number(k)] === undefined && escaping[Number(k)] ? [/** @type {Statement} */ (['define', result, ['ref', slots[Number(k)]]])] : []),
                ],
                next: prepared.next,
            })
        })
    })
})

/** Result-bearing regions retain the destination layout used by expression lifting. @type {(prepareBlock: _BlockTask, prepareValue: _ValueTask, statement: NormalStatement, context: _Context) => _Task<_Statement>} */
const statementValue = (prepareBlock, prepareValue, statement, context) => bind(statementTask(prepareBlock, prepareValue, statement, context), result => done({
    ...result, normal: statement[0] === 'define' || statement[0] !== 'loop' && statement[1].length !== 0
        || assertNotNullish(mapGet(context.flows, statement)).normal,
}))

/** Prepare values through their containing block without forward references. @type {(prepareBlock: _BlockTask) => _ValueTask} */
const prepareValueWith = prepareBlock => {
    /** @type {_ValueTask} */
    const prepareValue = (value, context) => call(() => {
        if (!(value instanceof Array)) { return done({ value, statements: [], next: context.next }) }
        switch (value[0]) {
            case 'ref': {
                const id = bagRead(context.reads, value[1]) ?? value[1]
                return done({ value: [bagHas(context.memos, id) ? 'demand' : 'ref', id], statements: [], next: context.next })
            }
            case 'function': {
                return bind(functionValue(prepareBlock, prepareValue, value[1], context), result => done({ value: ['function', result.value], statements: result.statements, next: result.next }))
            }
            case 'block': {
                if (nonlocalBlock(value[1], context)) {
                    const [slot] = fresh(context.next, 1)
                    return bind(prepareBlock(value[1], { ...context, next: context.next + 1, yields: [slot] }), result =>
                        done({ value: ['ref', slot], statements: [['slot', slot, undefined, false], ['block', result.value]], next: result.next }))
                }
                return bind(prepareBlock(value[1], { ...context, yields: null }), result => done({ value: ['block', result.value], statements: [], next: result.next }))
            }
            case 'if': {
                return bind(prepareValue(value[1], context), condition => {
                    const lifted = nonlocalBlock(value[2], context) || nonlocalBlock(value[3], context)
                    const slots = lifted ? fresh(condition.next, 1) : null
                    return bind(prepareBlock(value[2], { ...context, next: condition.next + (slots?.length ?? 0), yields: slots }), then =>
                        bind(prepareBlock(value[3], { ...context, next: then.next, yields: slots }), otherwise =>
                            done(slots === null
                                ? { value: ['if', condition.value, then.value, otherwise.value], statements: condition.statements, next: otherwise.next }
                                : { value: ['ref', slots[0]], statements: [...condition.statements, ['slot', slots[0], undefined, false], ['if', condition.value, then.value, otherwise.value]], next: otherwise.next })))
                })
            }
            case '?:': { return prepareValue(['if', value[1], { statements: [], exit: ['yield', [value[2]]] }, { statements: [], exit: ['yield', [value[3]]] }], context) }
            case '&&': case '||': case '??': {
                const [tag, left, right] = value
                // A right operand that transfers outward keeps its statements
                // in the region of the conditional the operator selects with;
                // any other prepares to a value alone and stays the operand.
                if (nonlocalValue(right, context)) {
                    /** @type {NormalValue} */
                    const choice = ['block', logicalChoice(tag, left, right, context.next)]
                    const summary = flows(['value', choice], context.flows)
                    return prepareValue(choice, { ...context, flows: summary, next: Math.max(context.next + 1, assertNotNullish(mapGet(summary, choice)).next) })
                }
                return bind(prepareValue(right, context), lazy => {
                    assert(lazy.statements.length === 0, 'a right operand with no transfer prepares to a value alone')
                    return bind(prepareValue(left, { ...context, next: lazy.next }), eager => done({ value: [tag, eager.value, lazy.value], statements: eager.statements, next: eager.next }))
                })
            }
            default: {
                const memberCall = value[0] === '()' && value[1] instanceof Array && value[1][0] === '.' && value[1].length === 3
                // A direct property callee retains its receiver, just as graph
                // construction combines that shape into a member-call step.
                const operation = memberCall ? /** @type {Operator<NormalValue>} */ (['.', value[1][1], value[1][2], ['|()', value[2]]]) : value
                const input = operatorOperands(operation)
                /** @type {readonly _Snapshot[]} */
                const snapshots = operation[0] === 'object'
                    ? operation[1].flatMap(/** @returns {readonly _Snapshot[]} */ entry => entry[0] === '...' ? ['object'] : ['key', null])
                    : operation[0] === 'array' ? operation[1].map(item => isSpread(item) ? 'array' : null)
                        : operation[0] === '()' ? [null, ...operation[2].map(/** @returns {_Snapshot} */ item => isSpread(item) ? 'array' : null)] : []
                if ((memberCall || value[0] === '?.' || value[0] === '?.()' || (value[0] === '.' && value.length === 4))
                    && (memberCall ? input : input.slice(1)).some(child => nonlocalValue(child, context))) {
                    if (context.owner !== null || memberCall) {
                        const [destination] = fresh(context.next, 1)
                        const lifted = liftValueReturns(operation, destination, context.owner, memberCall ? bagItems(context.loops).map(loop => loop.target) : [], context.next + 1)
                        if (lifted.statement !== null) {
                            const summary = flows(['statement', lifted.statement], context.flows)
                            return bind(statementValue(prepareBlock, prepareValue, lifted.statement, {
                                ...context, flows: summary, next: Math.max(context.next + 1, assertNotNullish(mapGet(summary, lifted.statement)).next),
                            }), prepared => done({ value: ['ref', destination], statements: prepared.value, next: prepared.next }))
                        }
                    }
                    throw ['unsupported FAST preparation', 'a nonlocal transfer in a chain operand']
                }
                return bind(values(prepareValue, input, context, snapshots), prepared => done({ value: mapOperator((_, index) => prepared.value[Number(index)])(operation), statements: prepared.statements, next: prepared.next }))
            }
        }
    })
    return prepareValue
}

/** @type {(prepareBlock: _BlockTask, prepareValue: _ValueTask, exit: NormalExit, context: _Context) => _Task<_Prepared<{ readonly statements: readonly Statement[], readonly exit: Exit }>>} */
const exitValue = (prepareBlock, prepareValue, exit, context) => call(/** @returns {_Task<_Prepared<{ readonly statements: readonly Statement[], readonly exit: Exit }>>} */ () => {
    if (exit[0] === 'loop') {
        return bind(statementTask(prepareBlock, prepareValue, ['loop', exit[1]], context), result => {
            const terminal = assertNotNullish(result.value.at(-1))
            assert(terminal[0] === 'loop', 'a terminal loop has no result continuation')
            return done({ value: { statements: result.value.slice(0, -1), exit: terminal }, next: result.next })
        })
    }
    if (exit[0] === 'yield') {
        if (context.yields !== null) {
            return bind(transfer(prepareValue, exit[1], context.yields, context), result => done({ value: { statements: result.value, exit: ['yield', []] }, next: result.next }))
        }
        return bind(values(prepareValue, exit[1], context), result => done({ value: { statements: result.statements, exit: ['yield', result.value] }, next: result.next }))
    }
    if (exit[0] === 'continue' || exit[0] === 'break') {
        const loop = assertNotNullish(bagLoop(context.loops, exit[1]), ['FAST transfer outside its loop', exit[1]])
        const { round } = loop
        if (round !== undefined) {
            // a `for…of` round writes the variables an end changes where source does
            return bind(values(prepareValue, exit[2], context), result => done({
                value: {
                    statements: [...result.statements, ...result.value.flatMap((value, k) => {
                        const next = exit[2][Number(k)]
                        const slot = loop.parameters[Number(k)]
                        return isRef(next, round[Number(k)]) || context.slots.some(([id, written]) => written === slot && isRef(next, id)) ? []
                            : [/** @type {Statement} */ (['write', slot, value])]
                    })],
                    exit: ['continue', exit[1]],
                },
                next: result.next,
            }))
        }
        const input = exit[0] === 'continue' && loop.packed ? /** @type {readonly NormalValue[]} */ ([['array', exit[2]]]) : exit[2]
        return bind(transfer(prepareValue, input, exit[0] === 'continue' ? loop.parameters : loop.results, context), result => done({ value: { statements: result.value, exit: [exit[0], exit[1]] }, next: result.next }))
    }
    return bind(prepareValue(exit[0] === 'return' ? exit[2] : exit[1], context), result =>
        done({ value: { statements: result.statements, exit: exit[0] === 'return' ? ['return', exit[1], result.value] : ['throw', result.value] }, next: result.next }))
})

/** @type {Block} */
const nothing = { statements: [], exit: ['yield', []] }

/**
 * The block of statements whose last never completes. In a `for…of`
 * round, an `if` neither arm of which completes is followed by what its
 * second arm holds, as source follows an arm that ends in `continue`.
 *
 * @type {(statements: readonly Statement[], context: _Context) => Block}
 */
const closed = (statements, context) => {
    const last = statements[Number(statements.length - 1)]
    return bagLast(context.loops)?.round !== undefined && last[0] === 'if'
        ? { statements: [...statements.slice(0, -1), ['if', last[1], last[2], nothing], ...last[3].statements], exit: last[3].exit }
        : { statements, exit: ['yield', []] }
}

/** @type {(block: NormalBlock, context: _Context) => _Task<_Block>} */
const prepareBlock = (block, context) => {
    const prepareValue = prepareValueWith(prepareBlock)
    /** @type {(index: number, current: _Context, previous: List<Statement>) => _Task<_Block>} */
    const each = (index, current, previous) => call(() => {
        if (index === block.statements.length) {
            return bind(exitValue(prepareBlock, prepareValue, block.exit, current), result => done({
                value: withSlots({ statements: [...toArray(previous), ...result.value.statements], exit: result.value.exit }),
                next: result.next,
            }))
        }
        const statement = block.statements[Number(index)]
        const forOf = current.sourceLoops ? forOfLoopOf(block, index) : null
        if (forOf !== null) {
            return bind(forOfTask(prepareBlock, prepareValue, forOf, { statements: block.statements.slice(index + 2), exit: block.exit }, current), result =>
                each(index + 2, { ...current, next: result.next }, { head: previous, tail: result.value }))
        }
        return bind(statementValue(prepareBlock, prepareValue, statement, current), result => result.normal ? each(index + 1, {
            ...current,
            next: result.next,
            memos: statement[0] === 'define' && statement[3] === 'lazy' ? pushBag(current.memos, [statement[1]]) : current.memos,
        }, { head: previous, tail: result.value }) : done({
            value: withSlots(closed([...toArray(previous), ...result.value], current)), next: result.next,
        }))
    })
    return each(0, context, null)
}

const standaloneValue = prepareValueWith(prepareBlock)

/**
 * Prepare one normalized region, retaining its ordinary result signature.
 * Source loop spelling shares single-input/result storage so parsing does not
 * introduce another state component. Other consumers keep independent slots.
 * @type {(block: NormalBlock, options?: { readonly sourceLoops?: boolean }) => Block}
 */
export const prepare = (source, { sourceLoops = false } = {}) => {
    // A function the block defines and uses once is no function of code output.
    const block = sourceLoops ? source : _inlineOnceIn(source)
    const summary = flows(['block', block])
    return run(prepareBlock(block, { sourceLoops, sourceBranchTarget: null, flows: summary, owner: null, next: assertNotNullish(mapGet(summary, block)).next, memos: noBag(), loops: noBag(), yields: null, reads: noBag(), slots: [], text: false })).value
}

/**
 * Prepare one standalone function with normally completing captures. A
 * construction whose capture evaluation can transfer to an enclosing scope
 * is prepared as a value in that containing region via {@link prepare}.
 * @type {(value: NormalFunction) => PreparedFunction}
 */
export const prepareFunction = source => {
    const value = _inlineOnce(source)
    return run(functionValue(prepareBlock, standaloneValue, value, alone(value, false))).value
}
