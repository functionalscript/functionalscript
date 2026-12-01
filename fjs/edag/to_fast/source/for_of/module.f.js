/**
 * Recover the `for…of` loop from its helper. Graph conversion answers a
 * source `for…of` as a function of one state array, `[count, ...variables]`,
 * called once and answering the variables in an array. Where every reading
 * of that shape holds, the helper dissolves into the statements source
 * normalization made of the loop: the guard, then a loop of one parameter
 * for the count and one for each variable. Anything else stays as it was,
 * so a helper that is not such a loop keeps its meaning and its spelling.
 *
 * Only the source writer runs this, after its other loop preparation.
 *
 * @module
 *
 * @import { BindingId, Block, Function as FastFunction, Statement, Value, _Call as Call } from '../../../../js/ast/types.ts'
 * @import { Task } from '../../../../js/ast/task/types.ts'
 * @import { Result } from '../../../../types/result/types.ts'
 * @import { _Facts, _Helper } from './private.ts'
 */

import { isSpread, operatorOperands, unskipped } from '../../../../js/ast/module.f.js'
import { countNodes, exitValues, foldNodes, mapValues, reads, rebuild } from '../../../../js/ast/control/module.f.js'
import { ends, forOfLoopOf, mapEnds } from '../../../../js/ast/loop/for_of/module.f.js'
import { bind, call, done, fresh, runFrom } from '../../../../js/ast/task/module.f.js'
import { after } from '../../../../js/ast/unique/module.f.js'
import { generate } from '../../../../types/array/generate/module.f.js'
import { empty, mapGet, mapHas, mapSet } from '../../../../types/map/module.f.js'
import { structurallySame } from '../../../../types/object/structurally_same/module.f.js'
import { ok, unwrap } from '../../../../types/result/module.f.js'

/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]

/** Whether a value is read without evaluating anything. @type {(value: Value) => boolean} */
const established = value => !(value instanceof Array) || value[0] === 'ref'

/** @type {(block: Block, index: number) => Block} */
const without = ({ statements, exit }, index) => ({ statements: statements.filter((_, at) => at !== index), exit })

/** `value` wherever a block reads one of `from`. @type {(from: readonly BindingId[], to: readonly Value[]) => (block: Block) => Block} */
const substituted = (from, to) => mapValues(value => {
    const at = value instanceof Array && value[0] === 'ref' ? from.indexOf(value[1]) : -1
    return at === -1 ? value : to[Number(at)]
})

/** What a reference holds, through the definitions and captures that only name it. @type {(values: _Facts['holds'], value: Value) => Value} */
const held = (values, value) => {
    let current = value
    while (current instanceof Array && current[0] === 'ref' && mapHas(values, current[1])) { current = mapGet(values, current[1]) }
    return current
}

/** The state an end continues with, out of the array it is written in. @type {(values: readonly Value[]) => readonly Value[]} */
const unpacked = values => {
    const [state] = values
    return values.length === 1 && state instanceof Array && state[0] === 'array' && !state[1].some(isSpread) ? /** @type {readonly Value[]} */ (state[1]) : values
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
    const first = fn.body.statements[0]
    if (first === undefined || first[0] !== 'loop') { return null }
    const loop = first[1]
    const { target, body } = loop
    const state = loop.parameters[0]
    const result = loop.results[0]
    const branch = body.statements.at(-1)
    if (state === undefined || result === undefined || branch === undefined || branch[0] !== 'if') { return null }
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
 * results are numbered from `first`.
 *
 * @type {(values: _Facts['holds']) => (block: Block, index: number, helper: _Helper, first: BindingId) => Block | null}
 */
const dissolved = values => (block, index, { id, target, test, cursor, variables, round }, first) => {
    const rest = without(block, index)
    const calls = [...rest.statements.map(statement => statement[0] === 'define' && statement[3] === 'required' ? callOf(id, statement[2]) : null),
        exitValues(rest.exit).reduce(/** @type {(found: ReturnType<typeof callOf>, value: Value) => ReturnType<typeof callOf>} */ ((found, value) => found ?? callOf(id, value)), null)]
    const site = calls.flatMap((made, place) => made === null ? [] : [{ made, place }])[0]
    const items = rest.statements.flatMap(statement => statement[0] === 'define' && structurallySame(test, ['<', ref(cursor), ['.', ref(statement[1]), 'length']]) ? [statement[1]] : [])[0]
    const guard = rest.statements.findIndex(statement => statement[0] === 'define' && statement[1] === items)
    if (site === undefined) { return null }
    const { made, place } = site
    if (items === undefined || guard >= place || reads(id)(rest) !== 1 || made[2].length !== 1
        || rest.statements.slice(guard + 1, place).some(statement => statement[0] !== 'define')) { return null }
    const argument = made[2][0]
    const tuple = isSpread(argument) ? null : held(values, argument)
    if (!(tuple instanceof Array) || tuple[0] !== 'array' || tuple[1].length !== variables.length + 1 || tuple[1].some(isSpread)) { return null }
    const [zero, ...initial] = /** @type {readonly Value[]} */ (tuple[1]).map((element, k) => tuple === argument || !(element instanceof Array) ? element : /** @type {Value} */ (['.', argument, k]))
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
    /** @type {Statement} */
    const loop = ['loop', { target, parameters: [cursor, ...kept(variables)], initial: [zero, ...kept(initial)], results: kept(results), body: {
        statements: [['if', [], test, counted, { statements: [], exit: ['break', target, kept(variables).map(ref)] }]],
        exit: ['yield', []],
    } }]
    const constants = variables.flatMap((variable, k) => changed[Number(k)] || established(initial[Number(k)]) ? []
        : [/** @type {Statement} */ (['define', variable, initial[Number(k)], 'required'])])
    const moved = mapValues(value => answered(value) === -1 ? value : outcome[Number(answered(value))])(rest)
    /** @type {Block} */
    const candidate = { statements: [
        ...moved.statements.slice(0, guard), ...moved.statements.slice(guard + 1, place), ...constants,
        moved.statements[Number(guard)], loop,
        ...moved.statements.slice(named === null ? place : place + 1).filter(statement => statement[0] !== 'define' || !results.includes(statement[1])),
    ], exit: moved.exit }
    return forOfLoopOf(candidate, place - 1 + constants.length) === null ? null : candidate
}

/** @type {readonly [readonly (readonly [BindingId, Value])[], readonly FastFunction[], readonly BindingId[]]} */
const nothing = [[], [], []]

/** One body's definitions, the functions it makes and the references its calls and breaks are handed. */
const found = foldNodes(
    /** @type {(found: typeof nothing, node: Value | Block) => typeof nothing} */
    (([values, functions, passed], node) => {
        if (node === null || typeof node !== 'object') { return [values, functions, passed] }
        if (!(node instanceof Array)) {
            const { statements, exit } = node
            return [[...values, ...statements.flatMap(statement => statement[0] === 'define' ? [/** @type {const} */ ([statement[1], statement[2]])] : [])], functions,
                exit[0] === 'break' ? [...passed, ...exit[2].flatMap(value => value instanceof Array && value[0] === 'ref' ? [value[1]] : [])] : passed]
        }
        if (node[0] === 'function') {
            // a group's member takes a peer as the peer's own binding: that capture holds nothing new
            return [[...values, ...node[1].captures.flatMap(capture => structurallySame(capture.value, ref(capture.binding)) ? []
                : [/** @type {const} */ ([capture.binding, capture.value])])], [...functions, node[1]], passed]
        }
        return [values, functions, node[0] === '()' ? [...passed, ...node[2].flatMap(item => item instanceof Array && item[0] === 'ref' ? [item[1]] : [])] : passed]
    }), nothing)

/**
 * What a tree's bindings hold, the functions it makes included, and the
 * bindings a call or a break was handed with those that only name one of
 * them: a state at entry and an empty answer are among these, and the
 * last reader of each can be the helper this pass dissolves.
 *
 * @type {(root: Block) => _Facts}
 */
const factsOf = root => {
    /** @type {readonly Block[]} */
    let pending = [root]
    let values = /** @type {_Facts['holds']} */ (empty)
    /** @type {readonly BindingId[]} */
    let handed = []
    while (pending.length !== 0) {
        const [block, ...rest] = pending
        const [own, functions, passed] = found(block)
        values = own.reduce((values, [id, value]) => mapSet(values, id, value), values)
        handed = [...handed, ...passed]
        pending = [...functions.map(fn => fn.body), ...rest]
    }
    let passed = /** @type {_Facts['passed']} */ (empty)
    for (const id of handed) {
        /** @type {Value} */
        let current = ref(id)
        while (current instanceof Array && current[0] === 'ref' && mapHas(values, current[1])) {
            passed = mapSet(passed, current[1], true)
            current = mapGet(values, current[1])
        }
    }
    return { holds: values, passed }
}

/**
 * Every `for…of` helper of a tree dissolved into its loop, inner loops
 * first, and with it each binding that held nothing but a dissolved
 * helper's state at entry. Bindings the pass makes are numbered after the
 * tree's own.
 *
 * @type {(block: Block) => Block}
 */
export const _sourceForOf = block => {
    const { holds, passed } = factsOf(block)
    const dissolve = dissolved(holds)
    /** Whether a binding held a call's argument that nothing reads now. @type {(id: BindingId, scope: Block) => boolean} */
    const spent = (id, scope) => mapHas(passed, id) && reads(id)(scope) === 0
    /** @type {(block: Block, index: number) => Task<Result<Block, string>>} */
    const each = (block, index) => call(() => {
        if (index === block.statements.length) {
            const read = block.statements.filter(statement => statement[0] !== 'define' || !spent(statement[1], block))
            return done(ok(read.length === block.statements.length ? block : { statements: read, exit: block.exit }))
        }
        const helper = helperOf(holds)(block.statements[Number(index)])
        return helper === null ? each(block, index + 1) : bind(fresh(helper.variables.length), first => {
            const made = dissolve(block, index, helper, first)
            return made === null ? each(block, index + 1) : each(made, 0)
        })
    })
    /** @type {(value: Value) => Task<Result<Value, string>>} */
    const released = value => done(ok(value instanceof Array && value[0] === 'function' && value[1].captures.some(capture => spent(capture.binding, value[1].body))
        ? ['function', { ...value[1], captures: value[1].captures.filter(capture => !spent(capture.binding, value[1].body)) }] : value))
    return unwrap(runFrom(rebuild({ value: released, statement: statement => done(ok(statement)), block: block => each(block, 0) })(block), after(block))[0])
}
