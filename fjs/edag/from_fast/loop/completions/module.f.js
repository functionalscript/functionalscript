/**
 * Carry enclosing returns and loop transfers through generated loop helpers.
 * Statement regions remain in the same source function; ordinary nested
 * functions and value operands are opaque to this pass. Normal-only loops and
 * a canonical invocation root keep their existing graph construction.
 *
 * @module
 *
 * @import { BindingId, Block, Exit, Function as FastFunction, FunctionTarget, Loop, LoopTarget, Statement, Value } from '../../../../js/ast/types.ts'
 * @import { List } from '../../../../types/list/types.ts'
 * @import { Link } from '../../private.ts'
 * @import { _BlockResult, _Flow, _InventoryTask, _LoopInfo, _TransferCase, _Visit } from './private.ts'
 * @import { Task } from '../../../../js/ast/task/types.ts'
 */

import { assertNotNullish } from '../../../../asserts/module.f.js'
import { toArray } from '../../../../types/list/alt/module.f.js'
import { empty as noLoopTargets } from '../../../../types/ref_map/module.f.js'
import { fromValues, values } from '../../../../types/set/module.f.js'
import { bind, done, fresh, runFrom } from '../../../../js/ast/task/module.f.js'
import { after } from '../../../../js/ast/unique/module.f.js'

/** @type {_Flow} */
const noFlow = { returns: false, breaks: [], continues: [] }

/** @type {(exit: Exit, target: FunctionTarget | null) => _Flow} */
const exitFlow = (exit, target) => ({
    returns: exit[0] === 'return' && exit[1] === target,
    breaks: exit[0] === 'break' ? [exit[1]] : [],
    continues: exit[0] === 'continue' ? [exit[1]] : [],
})

/** @type {(left: _Flow, right: _Flow) => _Flow} */
const mergeFlow = (left, right) => ({
    returns: left.returns || right.returns,
    breaks: values(fromValues([...left.breaks, ...right.breaks])),
    continues: values(fromValues([...left.continues, ...right.continues])),
})

/**
 * Loop IDs follow lexical introduction order in the owning function or local
 * block. Values and ordinary functions do not contribute to this inventory.
 * The ancestor chain records resolved identities, independently of debug indices.
 * @type {(root: Block) => readonly _LoopInfo[]}
 */
const loopInventory = root => {
    /** @type {Link<_InventoryTask> | null} */
    let work = { first: { kind: 'block', block: root, ancestors: null }, tail: null }
    /** @type {List<_LoopInfo>} */
    let entries = null
    let count = 0
    while (work !== null) {
        const { first: task, tail } = /** @type {Link<_InventoryTask>} */ (work)
        work = tail
        if (task.kind === 'loop') {
            const info = /** @type {_LoopInfo} */ ({ loop: task.loop, id: count, ancestors: task.ancestors })
            count += 1
            entries = { first: info, tail: entries }
            work = { first: { kind: 'block', block: task.loop.body, ancestors: { first: task.loop.target, tail: task.ancestors } }, tail: work }
            continue
        }
        const statements = task.block.statements.flatMap(statement => statement[0] === 'block'
            ? [/** @type {_InventoryTask} */ ({ kind: 'block', block: statement[2], ancestors: task.ancestors })]
            : statement[0] === 'if' ? [
                /** @type {_InventoryTask} */ ({ kind: 'block', block: statement[3], ancestors: task.ancestors }),
                /** @type {_InventoryTask} */ ({ kind: 'block', block: statement[4], ancestors: task.ancestors }),
            ] : statement[0] === 'loop' ? [/** @type {_InventoryTask} */ ({ kind: 'loop', loop: statement[1], ancestors: task.ancestors })] : [])
        /** @type {readonly _InventoryTask[]} */
        const tasks = [...statements, ...(task.block.exit[0] === 'loop' ? [/** @type {const} */ ({ kind: 'loop', loop: task.block.exit[1], ancestors: task.ancestors })] : [])]
        work = tasks.reduceRight((tail, first) => ({ first, tail }), work)
    }
    return toArray(entries).toReversed()
}

/** @type {(ancestors: Link<LoopTarget> | null, target: LoopTarget) => boolean} */
const isAncestor = (ancestors, target) => {
    let remaining = ancestors
    while (remaining !== null) {
        if (remaining.first === target) { return true }
        remaining = remaining.tail
    }
    return false
}

/** Stable target-ID order, with break before continue for one target. @type {(info: _LoopInfo, flow: _Flow, inventory: readonly _LoopInfo[]) => readonly _TransferCase[]} */
const transferCases = (info, flow, inventory) => inventory.flatMap(target => isAncestor(info.ancestors, target.loop.target) ? [
    ...(flow.breaks.includes(target.loop.target) ? [/** @type {_TransferCase} */ ({ kind: 'break', info: target })] : []),
    ...(flow.continues.includes(target.loop.target) ? [/** @type {_TransferCase} */ ({ kind: 'continue', info: target })] : []),
] : [])

/** @type {(block: Block, loops: boolean) => readonly Block[]} */
const childrenOf = (block, loops) => [...block.statements.flatMap(statement => statement[0] === 'block' ? [statement[2]]
    : statement[0] === 'if' ? [statement[3], statement[4]] : loops && statement[0] === 'loop' ? [statement[1].body] : []),
    ...(loops && block.exit[0] === 'loop' ? [block.exit[1].body] : [])]

/**
 * A postorder worklist is shared by function-local normalization and the
 * narrower rewrite of one helper's exits. Each finish sees lexical child order.
 * @type {(root: Block, loops: boolean, finish: (block: Block, parts: readonly _BlockResult[]) => _BlockResult) => _BlockResult}
 */
const walk = (root, loops, finish) => {
    /** @type {Link<_Visit> | null} */
    let work = { first: { block: root, children: null }, tail: null }
    /** @type {Link<_BlockResult> | null} */
    let results = null
    while (work !== null) {
        const { first: visit, tail } = /** @type {Link<_Visit>} */ (work)
        work = tail
        const { block, children } = visit
        if (children === null) {
            const nested = childrenOf(block, loops)
            work = nested.reduceRight((tail, block) => ({ first: { block, children: null }, tail }),
                /** @type {Link<_Visit>} */ ({ first: { block, children: nested }, tail: work }))
            continue
        }
        /** @type {List<_BlockResult>} */
        let parts = null
        for (const _ of children) {
            /** @type {Link<_BlockResult>} */
            const part = assertNotNullish(results)
            results = part.tail
            parts = { first: part.first, tail: parts }
        }
        results = { first: finish(block, toArray(parts)), tail: results }
    }
    return assertNotNullish(results).first
}

/**
 * Only owning normal breaks, source returns and valid lexical escapes become
 * completion payloads. Nested loop bodies keep their own exit owner; foreign
 * or nonlexical targets remain raw for the graph constructor to refuse.
 * @type {(loop: Loop, target: FunctionTarget | null, cases: readonly _TransferCase[], direct?: boolean) => Block}
 */
const encodedBody = (loop, target, cases, direct = false) => walk(loop.body, false, (block, parts) => {
    let index = 0
    let changed = false
    /** @type {List<Statement>} */
    let reversed = null
    for (const statement of block.statements) {
        /** @type {Statement} */
        let mapped = statement
        if (statement[0] === 'block') {
            const partIndex = index
            index += 1
            const part = parts[Number(partIndex)]
            if (part.block !== statement[2]) { changed = true; mapped = ['block', statement[1], part.block] }
        } else if (statement[0] === 'if') {
            const thenIndex = index
            index += 1
            const then = parts[Number(thenIndex)].block
            const otherwiseIndex = index
            index += 1
            const otherwise = parts[Number(otherwiseIndex)].block
            if (then !== statement[3] || otherwise !== statement[4]) { changed = true; mapped = ['if', statement[1], statement[2], then, otherwise] }
        }
        reversed = { first: mapped, tail: reversed }
    }
    const statements = toArray(reversed).toReversed()
    const exit = block.exit
    if (exit[0] === 'break' && exit[1] === loop.target) {
        return { block: { statements, exit: ['break', loop.target, [['array', ['normal', ['array', exit[2]]]]]] }, flow: noFlow }
    }
    if (exit[0] === 'return' && exit[1] === target) {
        return { block: { statements, exit: ['break', loop.target, [direct ? exit[2] : ['array', ['return', exit[2]]]]] }, flow: noFlow }
    }
    if (exit[0] === 'break' || exit[0] === 'continue') {
        const found = cases.find(candidate => candidate.kind === exit[0] && candidate.info.loop.target === exit[1])
        if (found !== undefined) {
            return { block: { statements, exit: ['break', loop.target, [['array', [exit[0], found.info.id, ['array', exit[2]]]]]] }, flow: noFlow }
        }
    }
    return { block: changed ? { statements, exit } : block, flow: noFlow }
}).block

/** The ID is inspected only after the private completion kind matches. @type {(completion: BindingId, candidate: _TransferCase) => Value} */
const transferGuard = (completion, candidate) => ['if', ['===', ['.', ['ref', completion], 0], candidate.kind],
    { statements: [], exit: ['yield', [['===', ['.', ['ref', completion], 1], candidate.info.id]]] },
    { statements: [], exit: ['yield', [false]] },
]

/** Original loop signatures select payload slots before helper state packing. @type {(completion: BindingId, candidate: _TransferCase) => Block} */
const transferBlock = (completion, candidate) => ({
    statements: [],
    exit: [candidate.kind, candidate.info.loop.target,
        (candidate.kind === 'break' ? candidate.info.loop.results : candidate.info.loop.parameters)
            .map((_, i) => ['.', ['.', ['ref', completion], 2], i]),
    ],
})

/**
 * The outer dispatch alone declares the original result bindings. Additional
 * cases are zero-result statements which either transfer or fall through to
 * the normal yield. Return-only dispatch retains its established exact shape.
 * `completion` is the loop's packet, a binding of its own.
 * @type {(loop: Loop, target: FunctionTarget | null, returns: boolean, cases: readonly _TransferCase[], completion: BindingId) => readonly Statement[]}
 */
const completedLoop = (loop, target, returns, cases, completion) => {
    const wrapped = /** @type {Loop} */ ({ ...loop, results: [completion], body: encodedBody(loop, target, cases) })
    const normal = /** @type {Block} */ ({
        statements: cases.slice(returns ? 0 : 1).map(candidate => ['if', [], transferGuard(completion, candidate), transferBlock(completion, candidate),
            { statements: [], exit: ['yield', []] }]),
        exit: ['yield', loop.results.map((_, i) => ['.', ['.', ['ref', completion], 1], i])],
    })
    return [
        ['loop', wrapped],
        ['if', loop.results, returns ? ['===', ['.', ['ref', completion], 0], 'return'] : transferGuard(completion, cases[0]),
            returns ? { statements: [], exit: ['return', assertNotNullish(target), ['.', ['ref', completion], 1]] } : transferBlock(completion, cases[0]),
            normal,
        ],
    ]
}

/**
 * A terminal loop has no normal completion to dispatch. Return-only helpers
 * carry the value directly; several outward exits use an exhaustive dispatch.
 * The final known exit is the block's actual exit, without a normal fallback.
 * `completion` is as {@link completedLoop}'s.
 * @type {(loop: Loop, target: FunctionTarget | null, returns: boolean, cases: readonly _TransferCase[], completion: BindingId) => Block}
 */
const completedTerminalLoop = (loop, target, returns, cases, completion) => {
    const direct = returns && cases.length === 0
    /** @type {Loop} */
    const wrapped = { ...loop, results: [completion], body: encodedBody(loop, target, cases, direct) }
    if (direct) { return { statements: [['loop', wrapped]], exit: ['return', assertNotNullish(target), ['ref', completion]] } }
    /** @type {readonly { readonly condition: Value; readonly exit: Exit }[]} */
    const alternatives = [
        ...returns ? [{ condition: /** @type {const} */ (['===', ['.', ['ref', completion], 0], 'return']),
            exit: /** @type {const} */ (['return', assertNotNullish(target), ['.', ['ref', completion], 1]]) }] : [],
        ...cases.map(candidate => ({ condition: transferGuard(completion, candidate), exit: transferBlock(completion, candidate).exit })),
    ]
    return {
        statements: [['loop', wrapped], ...alternatives.slice(0, -1).map(({ condition, exit }) => {
            /** @type {Statement} */
            const statement = ['if', [], condition, { statements: [], exit }, { statements: [], exit: ['yield', []] }]
            return statement
        })],
        exit: assertNotNullish(alternatives.at(-1)).exit,
    }
}

/**
 * The block with its loops' escaping transfers carried as packets. A loop's
 * packet is numbered `first` and its place in `inventory`, the block's
 * loops, so each completed loop has a binding of its own.
 * @type {(block: Block, target: FunctionTarget | null, root: Loop | null, inventory: readonly _LoopInfo[], first: number) => Block}
 */
const completeBlock = (block, target, root, inventory, first) => {
    const byTarget = inventory.reduce((map, info, i) => map(info.loop.target, i)[1], noLoopTargets)
    const result = walk(block, true, (block, parts) => {
        let index = 0
        let changed = false
        let flow = exitFlow(block.exit, target)
        /** @type {List<Statement>} */
        let statements = null
        for (const statement of block.statements) {
            /** @type {readonly Statement[]} */
            let added = [statement]
            if (statement[0] === 'block') {
                const partIndex = index
                index += 1
                const part = parts[Number(partIndex)]
                flow = mergeFlow(flow, part.flow)
                if (part.block !== statement[2]) { changed = true; added = [['block', statement[1], part.block]] }
            } else if (statement[0] === 'if') {
                const thenIndex = index
                index += 1
                const then = parts[Number(thenIndex)]
                const otherwiseIndex = index
                index += 1
                const otherwise = parts[Number(otherwiseIndex)]
                flow = mergeFlow(mergeFlow(flow, then.flow), otherwise.flow)
                if (then.block !== statement[3] || otherwise.block !== statement[4]) {
                    changed = true
                    added = [['if', statement[1], statement[2], then.block, otherwise.block]]
                }
            } else if (statement[0] === 'loop') {
                const partIndex = index
                index += 1
                const part = parts[Number(partIndex)]
                const loop = part.block === statement[1].body ? statement[1] : { ...statement[1], body: part.block }
                const outgoing = /** @type {_Flow} */ ({
                    returns: part.flow.returns,
                    breaks: part.flow.breaks.filter(target => target !== loop.target),
                    continues: part.flow.continues.filter(target => target !== loop.target),
                })
                flow = mergeFlow(flow, outgoing)
                const info = assertNotNullish(inventory[Number(byTarget(loop.target)[0])])
                const cases = transferCases(info, outgoing, inventory)
                if ((outgoing.returns || cases.length !== 0) && statement[1] !== root) {
                    changed = true
                    added = completedLoop(loop, target, outgoing.returns, cases, { index: first + Number(byTarget(loop.target)[0]) })
                } else if (loop !== statement[1]) { changed = true; added = [['loop', loop]] }
            }
            for (const first of added) { statements = { first, tail: statements } }
        }
        /** @type {{ readonly exit: Exit, readonly changed: boolean, readonly statements: List<Statement>, readonly flow: _Flow }} */
        let ending = { exit: block.exit, changed, statements, flow }
        if (ending.exit[0] === 'loop') {
            const exit = ending.exit
            const part = parts[Number(index)]
            const loop = part.block === exit[1].body ? exit[1] : { ...exit[1], body: part.block }
            /** @type {_Flow} */
            const outgoing = { returns: part.flow.returns,
                breaks: part.flow.breaks.filter(target => target !== loop.target), continues: part.flow.continues.filter(target => target !== loop.target) }
            ending = { ...ending, flow: mergeFlow(ending.flow, outgoing) }
            const place = Number(byTarget(loop.target)[0])
            const cases = transferCases(assertNotNullish(inventory[Number(place)]), outgoing, inventory)
            if (outgoing.returns || cases.length !== 0) {
                const completed = completedTerminalLoop(loop, target, outgoing.returns, cases, { index: first + place })
                for (const first of completed.statements) { ending = { ...ending, statements: { first, tail: ending.statements } } }
                ending = { ...ending, exit: completed.exit, changed: true }
            } else if (loop !== exit[1]) { ending = { ...ending, exit: ['loop', loop], changed: true } }
        }
        return { block: ending.changed ? { statements: toArray(ending.statements).toReversed(), exit: ending.exit } : block, flow: ending.flow }
    })
    return result.block
}

/**
 * {@link completeBlock} as a task of the caller's run: a number of the run's
 * supply for each loop of the block.
 * @type {(block: Block, target: FunctionTarget | null, root: Loop | null) => Task<Block>}
 */
const completeBlockTask = (block, target, root) => {
    const inventory = loopInventory(block)
    return bind(fresh(inventory.length), first => done(completeBlock(block, target, root, inventory, first)))
}

/**
 * {@link completeTransfers} as a task of the caller's run, so a pass that
 * completes several functions shares one count of bindings between them.
 * @type {(fn: FastFunction, root: Loop | null) => Task<FastFunction>}
 */
export const completeTransfersTask = (fn, root) => bind(completeBlockTask(fn.body, fn.target, root), body => done(body === fn.body ? fn : { ...fn, body }))

/**
 * Normalize function-local statement completions. A canonical invocation root
 * remains unwrapped while its nested loops are visited. Normal-only functions
 * retain their original identity, preserving the scalar and direct-root domains.
 * The packets made are numbered from `next`, by default after every binding
 * the function has.
 * @type {(fn: FastFunction, root: Loop | null, next?: number) => FastFunction}
 */
export const completeTransfers = (fn, root, next = after(['function', fn])) => runFrom(completeTransfersTask(fn, root), next)[0]

/**
 * {@link completeBlockTransfers} as a task of the caller's run.
 * @type {(block: Block) => Task<Block>}
 */
export const completeBlockTransfersTask = block => completeBlockTask(block, null, null)

/**
 * Normalize local loop transfers before helper state packing. Without a source
 * function owner, returns stay raw; an enclosing target outside this block's
 * inventory also stays raw, preserving the operand-region boundary.
 * The packets made are numbered from `next`, by default after every binding
 * the block declares or reads.
 * @type {(block: Block, next?: number) => Block}
 */
export const completeBlockTransfers = (block, next = after(block)) => runFrom(completeBlockTransfersTask(block), next)[0]
