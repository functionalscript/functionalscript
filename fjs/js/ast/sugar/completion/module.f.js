/**
 * Complete invocation value regions during FAST lowering, without changing syntax ASTs.
 * @module
 * @import { SourceBlock, SourceCase, SourceStatement } from '../source.ts'
 * @import { Task } from '../../task/types.ts'
 */

import { bind, call, done, run } from '../../task/module.f.js'

/** Whether a completed source region retains a normal path. @type {(body: SourceBlock) => boolean} */
const normal = body => {
    /** @type {readonly SourceBlock[]} */
    let pending = [body]
    while (pending.length !== 0) {
        const block = pending[0]
        pending = pending.slice(1)
        const exit = block.exit
        if (exit[0] === 'yield') { return true }
        if (exit[0] === 'if') { pending = [...pending, exit[2], exit[3]] }
        if (exit[0] === 'switch') { pending = [...pending, ...exit[2].map(arm => arm.body), exit[3]] }
    }
    return false
}

/** An absent arm has no work and continues normally. @type {(body: SourceBlock) => boolean} */
const empty = body => body.statements.length === 0 && body.exit[0] === 'yield' && body.exit[1] === undefined

/**
 * A completed region, and whether a reached `break` leaves the switch around
 * it. A `break` has no label, so its owner is the innermost switch or loop: a
 * nested one keeps its own.
 *
 * @type {(body: SourceBlock) => Task<{ readonly block: SourceBlock, readonly breaks: boolean }>}
 */
const completed = body => {
    /** @type {(index: number, prefix: readonly SourceStatement[], breaks: boolean) => ReturnType<typeof completed>} */
    const each = (index, prefix, breaks) => call(() => {
        if (index === body.statements.length) { return done({ block: { statements: prefix, exit: body.exit }, breaks }) }
        const statement = body.statements[Number(index)]
        if (statement[0] === 'return' || statement[0] === 'throw') { return done({ block: { statements: prefix, exit: statement }, breaks }) }
        if (statement[0] === 'if') {
            return bind(completed(statement[2]), then => bind(completed(statement[3]), otherwise => {
                const left = breaks || then.breaks || otherwise.breaks
                if (!normal(then.block) && !normal(otherwise.block)) { return done({ block: { statements: prefix, exit: ['if', statement[1], then.block, otherwise.block] }, breaks: left }) }
                if (!normal(then.block) && empty(otherwise.block)) {
                    return bind(each(index + 1, [], left), tail => done({ block: { statements: prefix, exit: ['if', statement[1], then.block, tail.block] }, breaks: tail.breaks }))
                }
                return each(index + 1, [...prefix, statement], left)
            }))
        }
        if (statement[0] === 'switch') {
            const source = statement[1]
            // An arm that may break resumes after the switch, whatever it ends with.
            /** @type {(index: number, cases: readonly SourceCase[], terminal: boolean) => ReturnType<typeof completed>} */
            const arms = (arm, cases, terminal) => arm < source.cases.length
                ? bind(completed(source.cases[Number(arm)].body), made => arms(arm + 1, [...cases, { ...source.cases[Number(arm)], body: made.block }],
                    terminal && !made.breaks && !normal(made.block)))
                : bind(completed(source.otherwise), otherwise => {
                    if (terminal && !otherwise.breaks) {
                        if (!normal(otherwise.block)) { return done({ block: { statements: prefix, exit: ['switch', source.discriminant, cases, otherwise.block] }, breaks }) }
                        if (empty(otherwise.block)) { return bind(each(index + 1, [], breaks), tail => done({ block: { statements: prefix, exit: ['switch', source.discriminant, cases, tail.block] }, breaks: tail.breaks })) }
                    }
                    return each(index + 1, [...prefix, statement], breaks)
                })
            return arms(0, [], true)
        }
        return each(index + 1, [...prefix, statement], breaks || statement[0] === 'break')
    })
    return each(0, [], false)
}

/** Direct terminal returns become value-region exits; following source work is unreachable. @type {(body: SourceBlock) => SourceBlock} */
export const returnedBlock = body => run(completed(body)).block

/** Owning returns still nested in statements require an invocation boundary. @type {(body: SourceBlock) => boolean} */
export const hasRetainedReturn = body => {
    /** @type {readonly SourceBlock[]} */
    let pending = [body]
    while (pending.length !== 0) {
        const block = pending[0]
        pending = pending.slice(1)
        for (const statement of block.statements) {
            if (statement[0] === 'return') { return true }
            if (statement[0] === 'if') { pending = [...pending, statement[2], statement[3]] }
            if (statement[0] === 'while' || statement[0] === 'for-of') { pending = [...pending, statement[1].body] }
            if (statement[0] === 'switch') { pending = [...pending, ...statement[1].cases.map(arm => arm.body), statement[1].otherwise] }
        }
        const exit = block.exit
        if (exit[0] === 'if') { pending = [...pending, exit[2], exit[3]] }
        if (exit[0] === 'switch') { pending = [...pending, ...exit[2].map(arm => arm.body), exit[3]] }
        if (exit[0] === 'terminal-loop') { pending = [...pending, exit[1].body] }
    }
    return false
}
