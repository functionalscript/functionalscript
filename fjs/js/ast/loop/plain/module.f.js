/**
 * Plan a loop that the admitted plain while grammar can express.
 * Condition-only work retains its iteration lifetime; copied body and result
 * dependencies are restricted to established, identity-free projections.
 *
 * @module
 * @import { BindingId, Block, Definition, Loop, LoopTarget, Value } from '../../types.ts'
 * @import { ScalarLoop } from '../types.ts'
 * @import { PlainLoop } from './types.ts'
 * @import { Task } from '../../task/types.ts'
 * @import { PersistentMap } from '../../../../types/map/types.ts'
 * @import { PersistentSet } from '../../../../types/set/types.ts'
 * @import { Stack } from '../../../../types/stack_walk/types.ts'
 */

import { freeBindings } from '../../control/module.f.js'
import { run } from '../../task/module.f.js'
import { terminalTree } from '../terminal/module.f.js'
import { fromEntries, mapGet } from '../../../../types/map/module.f.js'
import { add, empty, has } from '../../../../types/set/module.f.js'
import { fromBottom, pushAll } from '../../../../types/stack_walk/module.f.js'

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

/** Where each binding of a prefix is defined. @type {(prefix: readonly Definition[]) => PersistentMap<BindingId, number>} */
const placesOf = prefix => fromEntries(prefix.map((definition, place) => [definition[1], place]))

/**
 * The definitions of `prefix` that `ids` read, with their earlier prefix
 * inputs, in prefix order. One already `taken` is left out: its inputs were
 * taken with it. The second result is `taken` with what this call selected.
 *
 * @type {(prefix: readonly Definition[], places: PersistentMap<BindingId, number>, taken: PersistentSet<BindingId>, ids: readonly BindingId[]) => readonly [readonly Definition[], PersistentSet<BindingId>]}
 */
const select = (prefix, places, taken, ids) => {
    let held = taken
    let pending = pushAll(ids, null)
    /** @type {Stack<number>} */
    let selected = null
    while (pending !== null) {
        const id = pending.top
        pending = pending.rest
        const place = mapGet(places, id)
        if (place === undefined || has(id)(held)) { continue }
        held = add(id)(held)
        selected = { top: place, rest: selected }
        pending = pushAll(freeBindings({ statements: [], exit: ['yield', [prefix[Number(place)][2]]] }), pending)
    }
    return [fromBottom(selected).toSorted((a, b) => a - b).map(place => prefix[Number(place)]), held]
}

/**
 * The condition already executes every required prefix definition. Copy only
 * dependencies another region reads, including their earlier prefix inputs.
 * @type {(prefix: readonly Definition[], block: Block) => readonly Definition[]}
 */
const prefixFor = (prefix, block) => select(prefix, placesOf(prefix), empty, freeBindings(block))[0]

/**
 * Copies read values already established by the condition. Keep them beside
 * their first body use so they do not acquire required anchors ahead of
 * unrelated initializers or selected branch results during a source parse.
 * Within a statement they follow its first reads, while each read keeps its
 * transitive prerequisites in dependency order.
 * @type {(prefix: readonly Definition[], step: ScalarLoop['step']) => ScalarLoop['step']}
 */
const withPrefix = (prefix, step) => {
    const places = placesOf(prefix)
    /** @type {PersistentSet<BindingId>} */
    let taken = empty
    /** @type {Stack<readonly Definition[]>} */
    let parts = null
    for (const statement of step.statements) {
        for (const id of freeBindings({ statements: [statement], exit: ['yield', []] })) {
            const [needed, held] = select(prefix, places, taken, [id])
            taken = held
            parts = { top: needed, rest: parts }
        }
        parts = { top: [statement], rest: parts }
    }
    const used = taken
    return { statements: [...fromBottom(parts).flat(), ...prefix.filter(definition => !has(definition[1])(used))], exit: step.exit }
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
