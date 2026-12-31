/**
 * Recover a `for…of` loop from its cursor helper. Older graphs represent
 * source `for…of` as a function of one state array, `[count, ...variables]`,
 * called once and answering the variables in an array. Where every reading
 * of that shape holds, the helper dissolves into the statements source
 * normalization made of the loop: the guard, then a loop of one parameter
 * for the count and one for each variable. Anything else stays as it was,
 * so a helper that is not such a loop keeps its meaning and its spelling.
 *
 * The source writer runs this, after its other loop preparation, and the
 * IR's lowering runs {@link forOfLoops}, whose loops need not be source.
 *
 * @module
 *
 * @import { BindingId, Block, Capture, Function as FastFunction, Statement, Value, _Call as Call, _TryFold } from '../../../../js/ast/types.ts'
 * @import { Task } from '../../../../js/ast/task/types.ts'
 * @import { Result } from '../../../../types/result/types.ts'
 * @import { _Facts, _Gathered, _Helper, _HelperParts, _Link, _Places, _Scope } from './types.ts'
 * @import { PersistentMap } from '../../../../types/map/types.ts'
 * @import { Stack } from '../../../../types/stack_walk/types.ts'
 */

import { assert } from '../../../../asserts/module.f.js'
import { established, firstFold, foldHelper, guardOf, held, ref, substituted } from './fold.f.js'
import { exited } from './exits.f.js'
import { hoisted } from './hoist.f.js'
import { isSpread, operatorOperands, unskipped } from '../../../../js/ast/module.f.js'
import { children, countNodes, exitValues, foldNodes, mapValues, reads, rebuild } from '../../../../js/ast/control/module.f.js'
import { ends, forOfLoopOf, mapEnds } from '../../../../js/ast/loop/for_of/module.f.js'
import { bind, call, done, fresh, runFrom } from '../../../../js/ast/task/module.f.js'
import { after, pastNode } from '../../../../js/ast/unique/module.f.js'
import { generate } from '../../../../types/array/generate/module.f.js'
import { empty, mapGet, mapHas, mapSet } from '../../../../types/map/module.f.js'
import { structurallySame } from '../../../../types/object/structurally_same/module.f.js'
import { ok, unwrap } from '../../../../types/result/module.f.js'
import { pushAll } from '../../../../types/stack_walk/module.f.js'

/** A binding that can disappear when its last reader is removed. @type {(value: Value) => boolean} */
const inert = value => !(value instanceof Array) || value[0] === 'ref'
    || value[0] === 'array' && value[1].every(item => !isSpread(item) && established(item))
    || value[0] === 'function' && value[1].captures.every(capture => established(capture.value))

/** An exit whose first value is `value`, or null for a terminal loop, whose initial values its own statement makes. @type {(exit: Block['exit'], value: Value) => Block['exit'] | null} */
const withFirst = (exit, value) => {
    switch (exit[0]) {
        case 'yield': { return ['yield', [value, ...exit[1].slice(1)]] }
        case 'continue':
        case 'break': { return [exit[0], exit[1], [value, ...exit[2].slice(1)]] }
        case 'return': { return ['return', exit[1], value] }
        case 'throw': { return ['throw', value] }
        case 'loop': { return null }
    }
}

/** @type {(block: Block, index: number) => Block} */
const without = ({ statements, exit }, index) => ({ statements: statements.filter((_, at) => at !== index), exit })

/** The state an end continues with, out of the one array that it is written in, which holds no spread: no end {@link misstates}. @type {(values: readonly Value[]) => readonly Value[]} */
const unpacked = ([state]) => {
    assert(state instanceof Array && state[0] === 'array', state)
    return /** @type {readonly Value[]} */ (state[1])
}

/**
 * Whether a node is a block that continues a loop with anything but one
 * array of `count` items, written there with no spread: a state that the
 * next round cannot read by position.
 *
 * @type {(target: _Helper['target'], count: number) => (node: Value | Block) => boolean}
 */
const misstates = (target, count) => node => {
    if (node === null || typeof node !== 'object' || node instanceof Array || node.exit[0] !== 'continue' || node.exit[1] !== target) { return false }
    const [state, ...more] = node.exit[2]
    return more.length !== 0 || !(state instanceof Array) || state[0] !== 'array' || state[1].length !== count || state[1].some(isSpread)
}

/**
 * The parts that {@link helperOf} reads of a function of its shape, or
 * null: a function of at most one parameter whose one statement is a loop
 * of a parameter and a result, whose round ends in a conditional.
 *
 * @type {(fn: FastFunction) => _HelperParts | null}
 */
const helperParts = fn => {
    const [first, second] = fn.body.statements
    if (first === undefined || second !== undefined || first[0] !== 'loop' || fn.parameters.length > 1 || fn.rest !== null || fn.self !== null) { return null }
    const [, loop] = first
    const [state] = loop.parameters
    const [result] = loop.results
    const branch = loop.body.statements.at(-1)
    return state === undefined || result === undefined || branch === undefined || branch[0] !== 'if' ? null : { loop, state, result, branch }
}

/**
 * The loop a defined helper is, or null: a function of one state array
 * whose body is one loop over that array and the return of its result. A
 * round reads the state by position alone, each position once, and ends by
 * continuing with an array of the next state, at each of its ends, or by
 * breaking with an array of the variables, written there or, having no
 * variable to hold, held by what the round names. Captures hold
 * established values, which the loop's statements read in their place.
 *
 * @type {(holds: _Facts['holds']) => (statement: Statement) => _Helper | null}
 */
const helperOf = holds => statement => {
    if (statement[0] !== 'define' || statement[3] !== 'required') { return null }
    const value = statement[2]
    if (!(value instanceof Array) || value[0] !== 'function') { return null }
    const fn = value[1]
    const parts = helperParts(fn)
    if (parts === null) { return null }
    const { loop, state, result, branch } = parts
    const { target, body } = loop
    const projections = body.statements.slice(0, -1)
    const names = generate(projections.length, k => projections.flatMap(projection =>
        projection[0] === 'define' && structurallySame(projection, ['define', projection[1], ['.', ref(state), k], 'required']) ? [projection[1]] : []))
    const [cursor, ...variables] = names.flat()
    if (cursor === undefined) { return null }
    /** @type {FastFunction} */
    const expected = { target: fn.target, parameters: fn.parameters.slice(0, 1), rest: null, self: null, captures: fn.captures, body: {
        statements: [['loop', { target, parameters: [state], initial: fn.parameters.map(ref), results: [result], body: {
            statements: [...projections, ['if', [], branch[2], branch[3], { statements: [], exit: ['break', target, exitValues(branch[4].exit).slice(0, 1)] }]],
            exit: ['yield', []],
        } }]],
        exit: ['return', fn.target, ref(result)],
    } }
    const inline = substituted(fn.captures.map(capture => capture.binding), fn.captures.map(capture => capture.value))
    const answer = inline({ statements: [], exit: ['yield', exitValues(branch[4].exit)] }).exit
    if (!structurallySame(fn, expected) || branch[4].exit[1] !== target || names.some(found => found.length !== 1)
        || !structurallySame(exitValues(answer).map(value => held(holds, value)), [['array', variables.map(ref)]])
        || reads(state)(body) !== projections.length || !fn.captures.every(capture => established(capture.value))) { return null }
    // Every round continues with the whole state, written out: a state that is spread or of another size stays a call.
    if (countNodes(misstates(target, names.length))(branch[3]) !== 0) { return null }
    return {
        id: statement[1], target, test: exitValues(inline({ statements: [], exit: ['yield', [branch[2]]] }).exit)[0],
        cursor, variables, round: mapEnds(target, unpacked)(inline(branch[3])),
    }
}

/**
 * The call of `id` a value makes whenever it completes, or null: a call
 * in a conditional's arm, a region or a function may never be made.
 *
 * @type {(id: BindingId, value: Value) => Call<Value> | null}
 */
const callOf = (id, value) => {
    /** @type {readonly Value[]} */
    let pending = [value]
    while (pending.length !== 0) {
        const [node, ...rest] = pending
        pending = rest
        if (!(node instanceof Array) || node[0] === 'ref' || node[0] === 'function' || node[0] === 'block' || node[0] === 'if') { continue }
        if (node[0] === '()' && structurallySame(node[1], ref(id))) { return node }
        pending = [...operatorOperands(node).slice(0, unskipped(node)), ...rest]
    }
    return null
}

/** Whether a node is a block that exits by a `break` of a loop. @type {(target: _Helper['target']) => (node: Value | Block) => boolean} */
const leaves = target => node => node !== null && typeof node === 'object' && !(node instanceof Array) && node.exit[0] === 'break' && node.exit[1] === target

/**
 * A block whose helper at `index` is dissolved into the loop it is, or
 * null where a reading fails. The helper is read once, as the callee of a
 * call the block makes whenever it reaches the call's statement or exit;
 * the call is handed the state at entry, an array written there or held by
 * what it names; and the answer is read by position alone. The guard
 * moves to the loop, which is why only definitions may lie between them
 * and nothing else may read the guard's array. A variable no round changes
 * leaves the state: it is read as its value at entry, or as one definition
 * of that value where reading it twice would evaluate it twice. The
 * results are numbered from `first`, and the definitions of initial values
 * of changed variables follow them.
 *
 * For `asSource`, the block is one that source can write: the guard stands
 * right before the loop, after the definitions of variables no round
 * changes, so it must read as a source `for…of`. Otherwise every statement
 * keeps its place, the guard before what followed it, and the loop and
 * those definitions stand where the call stood, so the values are made in
 * the order the fold made them, and the loop need not read as source.
 *
 * @type {(values: _Facts['holds'], asSource: boolean) => (block: Block, index: number, helper: _Helper, first: BindingId) => Block | null}
 */
const dissolved = (values, asSource) => (block, index, { id, target, test, cursor, variables, round }, first) => {
    const rest = without(block, index)
    const calls = [...rest.statements.map(statement => statement[0] === 'define' && statement[3] === 'required' ? callOf(id, statement[2]) : null),
        exitValues(rest.exit).reduce(/** @type {(found: ReturnType<typeof callOf>, value: Value) => ReturnType<typeof callOf>} */ ((found, value) => found ?? callOf(id, value)), null)]
    const site = calls.flatMap((made, place) => made === null ? [] : [{ made, place }])[0]
    const items = rest.statements.flatMap(statement => statement[0] === 'define' && structurallySame(test, ['<', ref(cursor), ['.', ref(statement[1]), 'length']]) ? [statement[1]] : [])[0]
    const guard = rest.statements.findIndex(statement => statement[0] === 'define' && statement[1] === items)
    // A round that leaves the loop early hands it the helper's answer, an array, where the loop's end hands
    // its variables: the helper stays.
    if (site === undefined || countNodes(leaves(target))(round) !== 0) { return null }
    const { made, place } = site
    if (items === undefined || guard >= place || reads(id)(rest) !== 1 || made[2].length !== 1
        || rest.statements.slice(guard + 1, place).some(statement => statement[0] !== 'define')) { return null }
    const argument = made[2][0]
    const tuple = isSpread(argument) ? null : held(values, argument)
    if (!(tuple instanceof Array) || tuple[0] !== 'array' || tuple[1].length !== variables.length + 1 || tuple[1].some(isSpread)) { return null }
    const [zero, ...initial] = /** @type {readonly Value[]} */ (tuple[1]).map((element, k) => tuple === argument || !(element instanceof Array) ? element : /** @type {Value} */ (['.', argument, k]))
    // The state makes the first cursor before the first values of the variables, and a loop makes it after the
    // definitions of those: where making it evaluates something, the helper stays.
    if (!established(zero)) { return null }
    const calling = rest.statements[Number(place)]
    const named = calling !== undefined && calling[0] === 'define' && calling[2] === made ? calling[1] : null
    /** Which variable a node reads of the helper's answer, or -1. @type {(node: Value | Block) => number} */
    const answered = node => node instanceof Array && node[0] === '.' && node.length === 3 && typeof node[2] === 'number' && variables[Number(node[2])] !== undefined
        && (named === null ? node[1] === made : structurallySame(node[1], ref(named))) ? node[2] : -1
    if (reads(items)(rest) !== 0 || (named === null ? 1 : reads(named)(rest)) !== countNodes(node => answered(node) !== -1)(rest)) { return null }
    // a definition that only names a result is that result
    const aliases = rest.statements.flatMap(statement => statement[0] === 'define' && statement[3] === 'required' && answered(statement[2]) !== -1
        ? [/** @type {const} */ ([answered(statement[2]), statement[1]])] : [])
    const changed = variables.map((variable, k) => ends(target)(round).some(end => !structurallySame(exitValues(end.exit)[Number(k + 1)], ref(variable))))
    /** @type {<T>(items: readonly T[]) => readonly T[]} */
    const kept = items => items.filter((_, k) => changed[Number(k)])
    const results = generate(variables.length, k => changed[Number(k)] ? aliases.find(([variable]) => variable === k)?.[1] ?? first + k : first + k)
    const outcome = variables.map((variable, k) => changed[Number(k)] ? ref(results[Number(k)]) : established(initial[Number(k)]) ? initial[Number(k)] : ref(variable))
    const counted = mapEnds(target, next => [...next.slice(0, 1), ...kept(next.slice(1))])(
        substituted(variables, variables.map((variable, k) => changed[Number(k)] ? ref(variable) : outcome[Number(k)]))(round))
    // Where every statement keeps its place, each initial value that is
    // made is defined before the loop, in the order the state tuple makes
    // them, and a changed variable starts from its definition.
    const entry = asSource ? initial : initial.map((value, k) => changed[Number(k)] && !established(value) ? ref(first + variables.length + k) : value)
    /** @type {Statement} */
    const loop = ['loop', { target, parameters: [cursor, ...kept(variables)], initial: [zero, ...kept(entry)], results: kept(results), body: {
        statements: [['if', [], test, counted, { statements: [], exit: ['break', target, kept(variables).map(ref)] }]],
        exit: ['yield', []],
    } }]
    const constants = variables.flatMap((variable, k) => established(initial[Number(k)]) || changed[Number(k)] && asSource ? []
        : [/** @type {Statement} */ (['define', changed[Number(k)] ? first + variables.length + k : variable, initial[Number(k)], 'required'])])
    const moved = mapValues(value => answered(value) === -1 ? value : outcome[Number(answered(value))])(rest)
    const following = moved.statements.slice(named === null ? place : place + 1).filter(statement => statement[0] !== 'define' || !results.includes(statement[1]))
    if (!asSource) { return { statements: [...moved.statements.slice(0, place), ...constants, loop, ...following], exit: moved.exit } }
    /** @type {Block} */
    const candidate = { statements: [
        ...moved.statements.slice(0, guard), ...moved.statements.slice(guard + 1, place), ...constants,
        moved.statements[Number(guard)], loop, ...following,
    ], exit: moved.exit }
    return forOfLoopOf(candidate, place - 1 + constants.length) === null ? null : candidate
}

/** Whether a conditional is the guard of such a value. @type {(value: readonly ['if', Value, Block, Block]) => boolean} */
export const isGuard = value => {
    const test = value[1]
    return test instanceof Array && test[0] === 'instanceof' && established(test[1]) && structurallySame(value, guardOf(test[1]))
}

/** The block whose fold at `place` is its loop, for `asSource` as {@link dissolved} says, or null. @type {(values: _Facts['holds'], block: Block, place: number, fold: _TryFold<Value>, first: number, asSource: boolean) => Block | null} */
const folded = (values, block, place, fold, first, asSource) => {
    const items = first + 1
    const helper = foldHelper(values, fold, first, items, first + 2, first + 3)
    const tuple = held(values, fold[4])
    if (helper === null || !(tuple instanceof Array) || tuple[0] !== 'array' || tuple[1].some(isSpread)) { return null }
    // A native loop initializes its variables before entering the iterable.
    // Only inert initial values may cross that admission. A loop that need
    // not be source makes them after the iterable, where the fold does.
    if (asSource && tuple === fold[4] && /** @type {readonly Value[]} */ (tuple[1]).some(value => !inert(value))) { return null }
    const initial = /** @type {readonly Value[]} */ (tuple[1]).map((value, k) => tuple === fold[4] || !(value instanceof Array) ? value : /** @type {Value} */ (['.', fold[4], k]))
    const invoke = /** @type {Value} */ (['()', ref(first), [['array', [0, ...initial]]]])
    const mapped = mapValues(value => value === fold ? invoke : value)(block)
    const source = fold[3]
    const sourceBlock = source instanceof Array && source[0] === 'block' && source[1].exit[0] === 'yield' ? source[1] : null
    const unpacked = sourceBlock === null ? source : exitValues(sourceBlock.exit)[0]
    const old = block.statements.findIndex((s, k) => s[0] === 'define' && structurallySame(source, ref(s[1])) && reads(s[1])(block) === 1 && s[2] instanceof Array && s[2][0] === 'if'
        && block.statements.slice(k + 1, place).every(s => s[0] === 'define' && s[2] instanceof Array && s[2][0] === 'function' && s[2][1].captures.every(c => established(c.value))))
    const prior = block.statements[Number(old)]
    const input = old === -1 ? unpacked : /** @type {import('../../../../js/ast/types.ts').Definition} */ (prior)[2]
    if (!established(input) && !(input instanceof Array && input[0] === 'if')) { return null }
    // A conditional is the guard only where it is one: any other conditional may give what is not an array, which
    // the loop would index, where the fold iterates it or refuses it. The source writer checks that as it reads the
    // loop, and where the loop need not read as source the helper stays.
    if (!asSource && input instanceof Array && input[0] === 'if' && !isGuard(input)) { return null }
    const guard = input instanceof Array && input[0] === 'if' ? input : guardOf(input)
    const before = /** @type {readonly Statement[]} */ ([...sourceBlock?.statements ?? [], ['define', items, guard, 'required'], ['define', first, undefined, 'required']])
    /** @type {Block} */
    const staged = { statements: [...mapped.statements.slice(0, place).filter((_, k) => k !== old), ...before, ...mapped.statements.slice(place)], exit: mapped.exit }
    return dissolved(values, asSource)(staged, place - (old === -1 ? 0 : 1) + before.length - 1, helper, Math.max(first + 3, after(helper.round)))
}

/** What the walks of a tree have gathered so far, and nothing yet. @type {_Gathered} */
const nothing = { holds: empty, handed: null, folds: null, made: null }

/** The bindings handed so far, with the one that `value` names, where it names one. @type {(handed: _Gathered['handed'], value: Value | readonly ['...', Value]) => _Gathered['handed']} */
const handing = (handed, value) => value instanceof Array && value[0] === 'ref' ? { first: value[1], tail: handed } : handed

/** Whether a capture is a peer that a group's member takes as the peer's own binding. @type {(capture: Capture) => boolean} */
const isPeer = ({ binding, value }) => value instanceof Array && value[0] === 'ref' && value[1] === binding

/**
 * What a walk has gathered, with one node more: what a definition
 * holds, the binding a call or a break was handed, a fold, and
 * a function, whose body is walked after the tree that makes it.
 * Each list grows at its front, so a node costs what it holds and not what
 * was gathered before it.
 *
 * @type {(acc: _Gathered, node: Value | Block) => _Gathered}
 */
const gathered = (acc, node) => {
    if (node === null || typeof node !== 'object') { return acc }
    if (!(node instanceof Array)) {
        const { statements, exit } = node
        const holds = statements.reduce((holds, statement) => statement[0] === 'define' ? mapSet(holds, statement[1], statement[2]) : holds, acc.holds)
        return { ...acc, holds, handed: exit[0] === 'break' ? exit[2].reduce(handing, acc.handed) : acc.handed }
    }
    switch (node[0]) {
        case 'function': { return { ...acc, made: { first: node[1], tail: acc.made } } }
        case 'tryFold': { return { ...acc, folds: { first: node, tail: acc.folds } } }
        case '()': { return { ...acc, handed: node[2].reduce(handing, acc.handed) } }
        default: { return acc }
    }
}

/** Which references a fold consumes when its adapters are inlined. Shared
 * aliases contribute their outgoing reference once. Other readers keep the
 * original callback and its local binding identities in their own function.
 * @type {(holds: _Facts['holds'], fold: _TryFold<Value>) => readonly (readonly ['ref', BindingId])[]}
 */
const callbackRefs = (holds, fold) => {
    /** @type {readonly (readonly ['ref', BindingId])[]} */
    let references = []
    for (const operand of [fold[1], fold[2]]) {
        const wrapper = held(holds, operand)
        for (const root of [operand, ...wrapper instanceof Array && wrapper[0] === 'function' ? wrapper[1].captures.map(c => c.value) : []]) {
            let value = root
            while (value instanceof Array && value[0] === 'ref' && mapHas(holds, value[1]) && !references.includes(value)) {
                references = [...references, value]
                value = mapGet(holds, value[1])
            }
        }
    }
    return references
}

/** One reading more of a binding, where `counts` has it. @type {(counts: PersistentMap<BindingId, number>, id: BindingId) => PersistentMap<BindingId, number>} */
const counting = (counts, id) => {
    const count = mapGet(counts, id)
    return count === undefined ? counts : mapSet(counts, id, count + 1)
}

/**
 * How often a tree reads each of the bindings that `counts` has, added to
 * what it has. A peer that a group's member captures is read in the
 * member's body as the peer's own binding: the capture counts for that too,
 * since the body need not be walked.
 *
 * @type {(counts: PersistentMap<BindingId, number>) => (root: Value | Block) => PersistentMap<BindingId, number>}
 */
const countAmong = counts => foldNodes(
    /** @type {(counts: PersistentMap<BindingId, number>, node: Value | Block) => PersistentMap<BindingId, number>} */
    ((counts, node) => {
        if (!(node instanceof Array)) { return counts }
        if (node[0] === 'function') { return node[1].captures.reduce((counts, capture) => isPeer(capture) ? counting(counts, capture.binding) : counts, counts) }
        return node[0] === 'ref' ? counting(counts, node[1]) : counts
    }), counts)

/** Whether a function has the shape of a fold's shared step: three parameters, and a body that chooses by the first. @type {(fn: FastFunction) => boolean} */
const isStep = ({ parameters, body: { exit } }) => {
    const [active] = parameters
    const dispatch = exit[0] === 'return' ? exit[2] : null
    return parameters.length === 3 && dispatch instanceof Array && dispatch[0] === 'if' && structurallySame(dispatch[1], ref(active))
}

/** `places` with the function of `scope` and every function around it. @type {(places: _Places['entered'], scope: _Scope | null) => _Places['entered']} */
const around = (places, scope) => {
    let all = places
    let at = scope
    while (at !== null && !mapHas(all, at.index)) {
        all = mapSet(all, at.index, true)
        at = at.outer
    }
    return all
}

/**
 * Where a tree has something to recover, or null where it has nothing: one
 * walk of the whole tree, which finds each fold and each function of a
 * helper's shape. The rest of the pass reads only the places it finds, and
 * most functions of a program are none.
 *
 * @type {(root: Block) => _Places | null}
 */
const placesOf = root => {
    /** @type {_Link<{ readonly body: Block, readonly scope: _Scope | null }> | null} */
    let pending = { first: { body: root, scope: null }, tail: null }
    let next = 0
    let found = false
    let entered = /** @type {_Places['entered']} */ (empty)
    let read = /** @type {_Places['read']} */ (empty)
    while (pending !== null) {
        const { first: { body, scope }, tail } = /** @type {NonNullable<typeof pending>} */ (pending)
        pending = tail
        let here = false
        /** @type {Stack<Value | Block>} */
        let work = { top: body, rest: null }
        while (work !== null) {
            /** @type {NonNullable<Stack<Value | Block>>} */
            const { top: node, rest } = work
            next = pastNode(next, node)
            if (node instanceof Array && node[0] === 'function') {
                const [, fn] = node
                const { index } = fn.target
                const helper = helperParts(fn) !== null
                pending = { first: { body: fn.body, scope: { index, outer: scope } }, tail: pending }
                read = helper || isStep(fn) ? mapSet(read, index, true) : read
                here = here || helper
            }
            here = here || node instanceof Array && node[0] === 'tryFold'
            work = pushAll(children(node), rest)
        }
        found = found || here
        entered = here ? around(entered, scope) : entered
    }
    return found ? { entered, read, next } : null
}

/** What bindings hold, with what a capture does. @type {(holds: _Facts['holds'], capture: Capture) => _Facts['holds']} */
const capturing = (holds, capture) => isPeer(capture) ? holds : mapSet(holds, capture.binding, capture.value)

/**
 * What a tree's bindings hold, and the bindings a call or a break was
 * handed with those that only name one of them: a state at entry and an
 * empty answer are among these, and the last reader of each can be the
 * helper this pass dissolves. Only the root and the functions of `places`
 * are walked: what a fold or a helper is read through is defined around it
 * or in the step itself.
 *
 * @type {(root: Block, places: _Places) => _Facts}
 */
const factsOf = (root, { entered, read }) => {
    /** @type {_Link<Block> | null} */
    let pending = { first: root, tail: null }
    let all = nothing
    /** @type {_Link<Block> | null} */
    let walked = null
    while (pending !== null) {
        const { first: block, tail } = /** @type {_Link<Block>} */ (pending)
        walked = { first: block, tail: walked }
        all = foldNodes(gathered, { ...all, made: null })(block)
        // the functions that the block makes are walked next, in their order
        let rest = tail
        let made = all.made
        let { holds } = all
        while (made !== null) {
            const { body, captures, target: { index } } = made.first
            if (mapHas(entered, index) || mapHas(read, index)) {
                rest = { first: body, tail: rest }
                holds = captures.reduce(capturing, holds)
            }
            made = made.tail
        }
        all = { ...all, holds }
        pending = rest
    }
    const { holds: values } = all
    let { handed } = all
    let passed = /** @type {_Facts['passed']} */ (empty)
    let privateFolds = /** @type {_Facts['privateFolds']} */ (empty)
    // Only the bindings that a fold's callbacks are read through are counted, so a tree of no fold is not walked again.
    let asked = /** @type {PersistentMap<BindingId, number>} */ (empty)
    let each = all.folds
    while (each !== null) {
        for (const [, id] of callbackRefs(values, each.first)) { asked = mapSet(asked, id, 0) }
        each = each.tail
    }
    let counted = asked
    while (all.folds !== null && walked !== null) {
        counted = countAmong(counted)(walked.first)
        walked = walked.tail
    }
    const counts = counted
    let folds = all.folds
    while (folds !== null) {
        const fold = folds.first
        const refs = callbackRefs(values, fold)
        if (refs.every(([, id]) => mapGet(counts, id) === refs.filter(([, other]) => id === other).length)) {
            privateFolds = mapSet(privateFolds, fold, true)
            const seed = fold[4]
            for (const [, id] of refs) { handed = { first: id, tail: handed } }
            if (seed instanceof Array && seed[0] === 'ref') { handed = { first: seed[1], tail: handed } }
        }
        folds = folds.tail
    }
    while (handed !== null) {
        /** @type {Value} */
        let current = ref(handed.first)
        while (current instanceof Array && current[0] === 'ref' && mapHas(values, current[1]) && !mapHas(passed, current[1])) {
            passed = mapSet(passed, current[1], true)
            current = mapGet(values, current[1])
        }
        handed = handed.tail
    }
    return { holds: values, passed, privateFolds }
}

/** Which of some bindings a tree reads, a function's captures looked at and its body not. @type {(ids: _Facts['passed']) => (root: Value | Block) => _Facts['passed']} */
const readAmong = ids => foldNodes(
    /** @type {(read: _Facts['passed'], node: Value | Block) => _Facts['passed']} */
    ((read, node) => node instanceof Array && node[0] === 'ref' && mapHas(ids, node[1]) ? mapSet(read, node[1], true) : read), empty)

/**
 * Which of some bindings that held a call's argument nothing in `scope` reads now: the scope is walked once
 * for all of them, and not at all for none.
 *
 * @type {(ids: readonly BindingId[], scope: Block) => _Facts['passed']}
 */
const spent = (ids, scope) => {
    if (ids.length === 0) { return empty }
    const all = ids.reduce((all, id) => mapSet(all, id, true), /** @type {_Facts['passed']} */ (empty))
    const read = readAmong(all)(scope)
    return ids.reduce((idle, id) => mapHas(read, id) ? idle : mapSet(idle, id, true), /** @type {_Facts['passed']} */ (empty))
}

/**
 * Every `for…of` helper of a tree dissolved into its loop, inner loops
 * first, and with it each binding that held nothing but a dissolved
 * helper's state at entry. Bindings the pass makes are numbered after the
 * tree's own. Each loop is one that source can write where `asSource`
 * holds, as {@link dissolved} says.
 *
 * Only the root's region and the functions of `entered` are walked: any
 * other function has nothing to recover, so it is the function it was. The
 * bindings the pass makes are numbered from `next`, and the first number
 * after them is answered with the tree.
 *
 * @type {(block: Block, facts: _Facts, inherited: _Facts['passed'], entered: _Places['entered'], next: number, asSource: boolean) => readonly [Block, number]}
 */
const pass = (block, { holds, passed, privateFolds }, inherited, entered, next, asSource) => {
    const dissolve = dissolved(holds, asSource)
    /** Whether a binding held a call's argument. @type {(id: BindingId) => boolean} */
    const handed = id => mapHas(passed, id) || mapHas(inherited, id)
    /** @type {(block: Block, index: number) => Task<Result<Block, string>>} */
    const each = (block, index) => call(() => {
        if (index === block.statements.length) {
            const idle = spent(block.statements.flatMap(statement => statement[0] === 'define' && inert(statement[2]) && handed(statement[1]) ? [statement[1]] : []), block)
            const read = block.statements.filter(statement => statement[0] !== 'define' || !mapHas(idle, statement[1]))
            return done(ok(read.length === block.statements.length ? block : { statements: read, exit: block.exit }))
        }
        const helper = helperOf(holds)(block.statements[Number(index)])
        return helper === null ? each(block, index + 1) : bind(fresh((asSource ? 1 : 2) * helper.variables.length), first => {
            const made = dissolve(block, index, helper, first)
            return made === null ? each(block, index + 1) : each(made, 0)
        })
    })
    /** A function without the captures that its body reads no more. @type {(value: readonly ['function', FastFunction]) => Task<Result<Value, string>>} */
    const released = value => {
        const idle = spent(value[1].captures.flatMap(capture => inert(capture.value) && handed(capture.binding) ? [capture.binding] : []), value[1].body)
        const kept = value[1].captures.filter(capture => !mapHas(idle, capture.binding))
        return done(ok(kept.length === value[1].captures.length ? value : ['function', { ...value[1], captures: kept }]))
    }
    /** @type {(block: Block) => Task<Result<Block, string>>} */
    const atSites = block => {
        /** @type {readonly Value[]} */
        const operands = [...block.statements.map(s => s[0] === 'define' && s[3] === 'required' ? s[2] : undefined), exitValues(block.exit)[0]]
        const sites = operands.flatMap((value, place) => {
            const fold = firstFold(value)
            return fold === null || !mapHas(privateFolds, fold) ? [] : [/** @type {const} */ ([fold, place])]
        })
        /** A fold named before the value at `place`, for loops that need not be source. @type {(place: number) => Task<Result<Block, string>>} */
        const lifting = place => place === operands.length ? each(block, 0) : bind(fresh(0), first => {
            const lifted = hoisted(fold => mapHas(privateFolds, fold), operands[Number(place)], first)
            const { statements, exit } = block
            const lastExit = lifted === null || place !== statements.length ? exit : withFirst(exit, lifted.value)
            if (lifted === null || lastExit === null) { return call(() => lifting(place + 1)) }
            const at = place + lifted.statements.length
            /** @type {Block} */
            const staged = place === statements.length
                ? { statements: [...statements, ...lifted.statements], exit: lastExit }
                : { statements: [...statements.slice(0, place), ...lifted.statements, ['define', /** @type {BindingId} */ (/** @type {Statement} */ (statements[Number(place)])[1]), lifted.value, 'required'], ...statements.slice(place + 1)], exit }
            const made = folded(holds, staged, at - 1, lifted.fold, lifted.next, false) ?? exited(holds, staged, at - 1, lifted.fold, lifted.next)
            return made === null ? call(() => lifting(place + 1)) : bind(fresh(after(made) - first), () => each(made, 0))
        })
        /** @type {(k: number) => Task<Result<Block, string>>} */
        const attempt = k => k === sites.length ? (asSource ? each(block, 0) : lifting(0)) : bind(fresh(0), first => {
            const [fold, place] = sites[Number(k)]
            const made = folded(holds, block, place, fold, first, asSource) ?? (asSource ? null : exited(holds, block, place, fold, first))
            return made === null ? call(() => attempt(k + 1)) : bind(fresh(after(made) - first), () => each(made, 0))
        })
        return attempt(0)
    }
    /** A function that the pass enters, its own region walked as the root's is. @type {(value: Value) => Task<Result<Value, string>>} */
    const inside = value => !(value instanceof Array) || value[0] !== 'function' || !mapHas(entered, value[1].target.index) ? done(ok(value))
        : bind(region(value[1].body), result => {
            const body = unwrap(result)
            return released(body === value[1].body ? value : ['function', { ...value[1], body }])
        })
    /** @type {(block: Block) => Task<Result<Block, string>>} */
    const region = block => rebuild({ value: inside, statement: statement => done(ok(statement)), block: atSites, own: true })(block)
    const [result, past] = runFrom(region(block), next)
    return [unwrap(result), past]
}

/** The recovered loops of a block, including loops exposed by inlining a callback, each one that source can write where `asSource` holds. @type {(block: Block, asSource: boolean) => Block} */
const recovered = (block, asSource) => {
    const places = placesOf(block)
    if (places === null) { return block }
    let facts = factsOf(block, places)
    const { passed } = facts
    let { next } = places
    let current = block
    while (true) {
        const [result, past] = pass(current, facts, passed, places.entered, next, asSource)
        if (result === current) { return result }
        current = result
        next = past
        facts = factsOf(result, places)
    }
}

/** The recovered loops of a source block, including loops exposed by inlining a callback. @type {(block: Block) => Block} */
export const _sourceForOf = block => recovered(block, true)

/**
 * The recovered loops of a block for a backend that lowers FAST loops
 * itself, such as the IR: each fold {@link _sourceForOf} recovers, and
 * those whose variables start at values that do something, which stay
 * after the iterable, where the fold makes them.
 *
 * @type {(block: Block) => Block}
 */
export const forOfLoops = block => recovered(block, false)
