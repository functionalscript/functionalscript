/**
 * Scalar and aggregate loop helpers at the FAST-to-EDAG boundary.
 *
 * A function consisting of its invocation loop can reuse the function itself
 * as the recursive helper. This preserves its arity, frame and self identity;
 * a loop with one-time setup or result processing needs a separate helper.
 * The baseline domain is one fixed parameter without a rest binding.
 * Argument helpers pass the loop's state as their parameters. Aggregate
 * helpers use one aggregate state parameter and one aggregate result.
 * Neither changes the established scalar graph.
 *
 * @module
 *
 * @import { BindingId, Block, Exit, Function as FastFunction, Loop, Statement, Value } from '../../../js/ast/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { _Transfer } from './private.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { fromValues, has } from '../../../types/set/module.f.js'
import { foldNodes, freeLoopBindings, hasLoopTransfer, reads, someBlock } from '../../../js/ast/control/module.f.js'
import { invariantState } from '../../../js/ast/loop/invariant/module.f.js'
import { after } from '../../../js/ast/unique/module.f.js'

/**
 * Rewrite owning statement transfers without crossing value operands or
 * ordinary function boundaries or into nested loops, which have their own
 * helper owner. Escaping transfers still require completion lowering. An
 * explicit postorder worklist keeps deeply nested statement regions off the
 * host stack. `tail` maps each of the loop's own breaks and continues to the
 * statements that end its block and the exit after them.
 * @type {(loop: Loop, tail: (exit: _Transfer) => Block) => Block}
 */
const tailBody = (loop, tail) => {
    /** @typedef {{ readonly block: Block; readonly finish: boolean; readonly rest: Work | null }} Work */
    /** @typedef {{ readonly first: Block; readonly tail: Result | null }} Result */
    /** @type {Work | null} */
    let work = { block: loop.body, finish: false, rest: null }
    /** @type {Result | null} */
    let blocks = null
    while (work !== null) {
        const { block, finish, rest } = /** @type {Work} */ (work)
        work = rest
        if (!finish) {
            const children = block.statements.flatMap(statement => statement[0] === 'block' ? [statement[2]] : statement[0] === 'if' ? [statement[3], statement[4]] : [])
            work = children.reduceRight((rest, block) => ({ block, finish: false, rest }), /** @type {Work} */ ({ block, finish: true, rest }))
            continue
        }
        /** @type {List<Statement>} */
        let statements = null
        for (const statement of block.statements.toReversed()) {
            if (statement[0] === 'block') {
                /** @type {Result} */
                const child = assertNotNullish(blocks)
                blocks = child.tail
                statements = { first: ['block', statement[1], child.first], tail: statements }
            } else if (statement[0] === 'if') {
                /** @type {Result} */
                const otherwise = assertNotNullish(blocks)
                /** @type {Result} */
                const then = assertNotNullish(otherwise.tail)
                blocks = then.tail
                statements = { first: ['if', statement[1], statement[2], then.first, otherwise.first], tail: statements }
            } else {
                statements = { first: statement, tail: statements }
            }
        }
        const exit = block.exit
        /** @type {Block} */
        const end = (exit[0] === 'break' || exit[0] === 'continue') && exit[1] === loop.target ? tail(exit) : { statements: [], exit }
        blocks = { first: { statements: [...toArray(statements), ...end.statements], exit: end.exit }, tail: blocks }
    }
    return assertNotNullish(blocks).first
}

/**
 * {@link tailBody} where each of the loop's own breaks and continues keeps
 * its block and changes its exit alone.
 * @type {(loop: Loop, transfer: (exit: _Transfer) => Exit) => Block}
 */
const transferBody = (loop, transfer) => tailBody(loop, exit => ({ statements: [], exit: transfer(exit) }))

/**
 * Whether a value is a read of `binding` itself: a `ref` to it, and not a
 * value computed from it.
 *
 * @type {(value: Value, binding: BindingId) => boolean}
 */
export const namesBinding = (value, binding) => value instanceof Array && value[0] === 'ref' && value[1] === binding

/**
 * Prefix reads may alias established captures or self without becoming current
 * invocation inputs. Each returned lineage keeps its fixed parameter position.
 * Root callers check their invocation layout before requesting these aliases.
 * @type {(fn: FastFunction, before: readonly Statement[]) => readonly (readonly BindingId[])[] | null}
 */
export const invocationAliases = (fn, before) => {
    const inputs = /** @type {readonly BindingId[]} */ ([...fn.parameters, ...(fn.rest === null ? [] : [fn.rest])])
    let aliases = inputs.map(parameter => [parameter])
    let established = [...inputs, ...fn.captures.map(capture => capture.binding), ...(fn.self === null ? [] : [fn.self])]
    for (const statement of before) {
        if (statement[0] !== 'define') { return null }
        const value = statement[2]
        if (!(value instanceof Array) || value[0] !== 'ref' || !established.includes(value[1])) { return null }
        established = [...established, statement[1]]
        aliases = aliases.map(lineage => lineage.includes(value[1]) ? [...lineage, statement[1]] : lineage)
    }
    return aliases
}

/**
 * Reusing the function rebinds its parameters on each continue. Body reads of
 * entry parameters or their prefix aliases could then lose the original value.
 * Iteration parameters are bound by the free-reference owner; captures and self
 * do not belong to these parameter lineages and remain stable across calls.
 * @type {(loop: Loop, aliases: readonly (readonly BindingId[])[]) => boolean}
 */
export const readsEntryParameters = (loop, aliases) => {
    const entries = fromValues(aliases.flat())
    return freeLoopBindings(loop).some(binding => has(binding)(entries))
}

/**
 * The root scalar loop where its entry aliases the current invocation and its
 * result is returned directly, or `null` where reconstruction would change
 * the function boundary. Before the loop, aliases of invocation inputs, captures
 * and self establish no computation or identity. The entry must still follow
 * the current invocation input's own alias lineage.
 *
 * @type {(fn: FastFunction) => Loop | null}
 */
export const rootLoopOf = fn => {
    const { parameters, rest, body } = fn
    const exit = body.exit
    if (parameters.length !== 1 || rest !== null || exit[0] !== 'return' || exit[1] !== fn.target) { return null }
    const last = body.statements.at(-1)
    if (last === undefined || last[0] !== 'loop') { return null }
    const loop = last[1]
    if (loop.fold !== undefined) { return null }
    if (loop.parameters.length !== 1 || loop.results.length !== 1 || !namesBinding(exit[2], loop.results[0])) { return null }
    const aliases = invocationAliases(fn, body.statements.slice(0, -1))
    return aliases !== null && aliases[0].some(binding => namesBinding(loop.initial[0], binding)) && !readsEntryParameters(loop, aliases) ? loop : null
}

/**
 * The scalar helper as an ordinary normalized function, so its frame and
 * captures use the same graph construction as every function. Its invocation
 * loop is canonical; graph construction reuses this very function for it.
 * Entry expressions stay at the original loop statement in the caller.
 *
 * @type {(loop: Loop) => FastFunction}
 */
export const scalarHelper = loop => {
    const target = /** @type {const} */ ({ kind: 'function', index: loop.target.index })
    return {
        target,
        parameters: loop.parameters,
        rest: null,
        self: null,
        captures: freeLoopBindings(loop).map(binding => ({ binding, value: ['ref', binding] })),
        body: {
            statements: [['loop', { ...loop, initial: loop.parameters.map(binding => ['ref', binding]) }]],
            exit: ['return', target, ['ref', loop.results[0]]],
        },
    }
}

/**
 * A normal-exit helper whose parameters are the loop's own state, so the
 * state count is the helper's arity and a continue is a call with that many
 * arguments. Its canonical invocation loop uses the ordinary root resolver.
 * One declared result is returned as it is; any other count is packaged at
 * each break into the array bound to `result`, a binding of the helper's
 * own, by default numbered after every binding the loop declares or reads.
 * The caller chooses it only for state that fits a function's parameters.
 * @type {(loop: Loop, result?: BindingId) => FastFunction}
 */
export const argumentHelper = (loop, result = after({ statements: [['loop', loop]], exit: ['yield', []] })) => {
    const target = /** @type {const} */ ({ kind: 'function', index: loop.target.index })
    const single = loop.results.length === 1
    const results = single ? loop.results : [result]
    return {
        target,
        parameters: loop.parameters,
        rest: null,
        self: null,
        captures: freeLoopBindings(loop).map(binding => ({ binding, value: ['ref', binding] })),
        body: {
            statements: [['loop', {
                ...loop,
                initial: loop.parameters.map(binding => ['ref', binding]),
                results,
                body: single ? loop.body : transferBody(loop, exit => exit[0] === 'break' ? ['break', exit[1], [['array', exit[2]]]] : exit),
            }]],
            exit: ['return', target, ['ref', results[0]]],
        },
    }
}

/** How many bindings {@link aggregateHelper} makes: its argument, its state and its result. @type {number} */
export const aggregateWidth = 3

/**
 * A normal-exit helper with one state array, regardless of the declared state
 * arity. Its canonical invocation loop uses the ordinary root resolver. Each
 * continue packages simultaneous next values; each break packages the declared
 * results, including zero or one. State-slot reads are
 * established at iteration entry, so nested helpers capture the current values
 * without turning a source lazy initializer into an eager capture.
 *
 * The helper's argument, state and result are bindings of its own, numbered
 * `next` and the two after it ({@link aggregateWidth}): by default after
 * every binding the loop declares or reads.
 * @type {(loop: Loop, next?: number) => FastFunction}
 */
export const aggregateHelper = (loop, next = after({ statements: [['loop', loop]], exit: ['yield', []] })) => {
    const target = /** @type {const} */ ({ kind: 'function', index: loop.target.index })
    const argument = next
    const state = next + 1
    const result = next + 2
    const body = transferBody(loop, exit => [exit[0], exit[1], [['array', exit[2]]]])
    return {
        target,
        parameters: [argument],
        rest: null,
        self: null,
        captures: freeLoopBindings(loop).map(binding => ({ binding, value: ['ref', binding] })),
        body: {
            statements: [['loop', {
                target: loop.target,
                parameters: [state],
                initial: [['ref', argument]],
                results: [result],
                body: {
                    statements: [
                        ...loop.parameters.map((binding, i) => /** @type {Statement} */ (['define', binding, ['.', ['ref', state], i], 'required'])),
                        ...body.statements,
                    ],
                    exit: body.exit,
                },
            }]],
            exit: ['return', target, ['ref', result]],
        },
    }
}

/**
 * A function that returns its last loop's one result at once, with that loop
 * as its terminal exit: each break returns its value from the function, and
 * the loop has no normal result. `null` where the function has another shape,
 * or where a value or a nested loop transfers to the loop, which a statement
 * walk does not reach.
 * @type {(fn: FastFunction) => FastFunction | null}
 */
export const returningRoot = fn => {
    const { body } = fn
    const exit = body.exit
    const last = body.statements.at(-1)
    if (exit[0] !== 'return' || exit[1] !== fn.target || last === undefined || last[0] !== 'loop') { return null }
    const loop = last[1]
    if (loop.fold !== undefined || loop.results.length !== 1 || !namesBinding(exit[2], loop.results[0])) { return null }
    const returned = transferBody(loop, transfer => transfer[0] === 'break' ? ['return', fn.target, transfer[2][0]] : transfer)
    if (hasLoopTransfer(returned, loop.target, 'break')) { return null }
    return { ...fn, body: { statements: body.statements.slice(0, -1), exit: ['loop', { ...loop, results: [], body: returned }] } }
}

/** @type {(value: Value) => boolean} */
const computed = value => value instanceof Array && value[0] !== 'ref'

/**
 * The definitions `reader` needs of the values a break or an entry supplies:
 * a name for one that is a name or a primitive, where `reader` reads it, and
 * a required evaluation of any other, read or not.
 * @type {(bindings: readonly BindingId[], values: readonly Value[], reader: Block) => readonly Statement[]}
 */
const supplied = (bindings, values, reader) => bindings.flatMap((binding, i) => {
    const value = values[Number(i)]
    return computed(value) ? [/** @type {Statement} */ (['define', binding, value, 'required'])]
        : reads(binding)(reader) !== 0 ? [/** @type {Statement} */ (['define', binding, value, 'lazy'])] : []
})

/**
 * Whether a block defers an initializer: a lazy definition of a computed
 * value, which is established where it is first read.
 * @type {(root: Block) => boolean}
 */
const defers = someBlock(({ statements }) => statements.some(statement => statement[0] === 'define' && statement[3] === 'lazy' && computed(statement[2])))

/** Every break of a loop, wherever it stands. @type {(loop: Loop) => readonly _Transfer[]} */
const breaksOf = loop => foldNodes(/** @type {(found: readonly _Transfer[], node: Value | Block) => readonly _Transfer[]} */ ((found, node) =>
    node !== null && typeof node === 'object' && !(node instanceof Array) && node.exit[0] === 'break' && node.exit[1] === loop.target ? [...found, node.exit] : found), [])(loop.body)

/**
 * A function where each top-level loop of one break is the exit of what
 * precedes it: the statements after the loop and the body's exit move into
 * that break, behind the definitions of the loop's results, and the loop has
 * no normal result, so its helper builds no result array and its caller
 * tests no tag. The loops are taken from the last to the first, so a later
 * loop ends the break of an earlier one. An input the loop forwards as it is
 * stays outside it, as {@link invariantState} has it.
 *
 * A loop stays a statement where it is a fold; where it has another count of
 * breaks, which would repeat what follows it; where its break stands in a
 * value or a nested loop, which a statement walk does not reach; where the
 * body returns its one changing result at once, which is a helper result as
 * it is; and where the break alone reads a name, other than a parameter of
 * the loop, for a result nothing reads, which would leave that name without
 * a reader. A body that defers an initializer is left as it is: a break
 * establishes each value it names, and a name does not.
 * @type {(fn: FastFunction) => FastFunction}
 */
export const exitLoops = fn => {
    const { body } = fn
    if (defers(body)) { return fn }
    /** @type {Block} */
    let rest = { statements: [], exit: body.exit }
    let changed = false
    for (const statement of body.statements.toReversed()) {
        const following = rest
        rest = { statements: [statement, ...following.statements], exit: following.exit }
        if (statement[0] !== 'loop' || statement[1].fold !== undefined) { continue }
        const { loop, aliases } = invariantState(statement[1])
        const breaks = breaksOf(loop)
        const direct = loop.results.length === 1 && following.statements.length === 0 && following.exit[0] === 'return' && namesBinding(following.exit[2], loop.results[0])
        if (breaks.length !== 1 || direct) { continue }
        const values = breaks[0][2]
        const forwarded = aliases.map(alias => alias.value)
        const exited = tailBody(loop, exit => exit[0] === 'continue' ? { statements: [], exit } : {
            statements: [...supplied(loop.results, values, following), ...supplied(aliases.map(alias => alias.result), forwarded, following), ...following.statements],
            exit: following.exit,
        })
        // each name the break read needs a reader left: its result's
        // definition, or another read
        const unread = values.flatMap(value => value instanceof Array && value[0] === 'ref' && !loop.parameters.includes(value[1]) ? [value[1]] : [])
        if (hasLoopTransfer(exited, loop.target, 'break') || unread.some(binding => reads(binding)(exited) === 0)) { continue }
        rest = { statements: supplied(aliases.map(alias => alias.parameter), forwarded, exited), exit: ['loop', { ...loop, results: [], body: exited }] }
        changed = true
    }
    return changed ? { ...fn, body: rest } : fn
}

/**
 * The normalized loop's iteration and exhaustion share a step function.
 * The callback supplies the item and whether the loop has exhausted its
 * input. Owning transfers have already been resolved.
 * @type {(loop: Loop, state: BindingId) => FastFunction}
 */
export const foldStep = (loop, state) => {
    const target = /** @type {const} */ ({ kind: 'function', index: loop.target.index })
    const { active, item } = assertNotNullish(loop.fold)
    const body = transferBody(loop, exit => ['return', target, ['array', [exit[0] === 'break', ['array', exit[2]]]]])
    return {
        target,
        parameters: [active, item, state],
        rest: null,
        self: null,
        captures: freeLoopBindings(loop).map(binding => ({ binding, value: ['ref', binding] })),
        body: {
            statements: [
                ...loop.parameters.map((binding, index) => /** @type {Statement} */ (['define', binding, ['.', ['ref', state], index], 'required'])),
                ...body.statements,
            ],
            exit: body.exit,
        },
    }
}
