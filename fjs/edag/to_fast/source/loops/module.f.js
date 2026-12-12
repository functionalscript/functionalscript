/**
 * Retain loops admitted by shared source preparation and reify one-pass
 * canonical invocation roots without introducing recursion. Other potential
 * backedges receive an explicit source refusal. Placement and tail eligibility
 * stay in common FAST; this adapter chooses no mutable state or target syntax.
 *
 * @module
 * @import { Block, Exit, Function as FastFunction, Loop, Statement, Value } from '../../../../js/ast/types.ts'
 * @import { Result } from '../../../../types/result/types.ts'
 * @import { _Scope, _SourceTask as Task } from './private.ts'
 */

import { directInvocationRoot, invocationRootOf } from '../../../from_fast/loop/root/module.f.js'
import { scalarLoopOf } from '../../../../js/ast/loop/module.f.js'
import { branchingPlainLoopOf, continueFirstPlainLoopOf, plainLoopOf, resultBlockPlainLoopOf } from '../../../../js/ast/loop/plain/module.f.js'
import { isTerminalLoop } from '../../../../js/ast/loop/terminal/module.f.js'
import { exitValues, hasLoopTransfer, rebuild } from '../../../../js/ast/control/module.f.js'
import { operatorOperands } from '../../../../js/ast/module.f.js'
import { bind as taskBind, call, done as taskDone, run } from '../../../../js/ast/task/module.f.js'
import { _forwardResult } from '../../../../js/ast/results/module.f.js'
import { error, ok } from '../../../../types/result/module.f.js'

/** @type {<T>(value: T) => Task<T>} */
const done = value => taskDone(ok(value))

/** Preserve the first source-profile refusal through the existing task walk. @type {<T, U>(task: Task<T>, then: (value: T) => Task<U>) => Task<U>} */
const bind = (task, then) => taskBind(task, result => result[0] === 'error' ? taskDone(result) : then(result[1]))

/**
 * The admitted structured loop keeps every loop transfer at its nearest loop.
 * Ordinary function bodies own their exits; construction captures and nested
 * loop initializers still run in the containing region. Statement returns exit
 * the enclosing function; a return cannot escape an emitted value region.
 * The earlier scalar profile keeps its arity limits. General invocation roots
 * use the same lexical checks with common one-result state packing instead.
 * @type {(loop: Loop, general?: boolean) => boolean}
 */
const localLoop = (loop, general = false) => {
    if (!general && loop.parameters.length > 1) { return false }
    /** @type {readonly _Scope[]} */
    let pending = [{ kind: 'block', block: loop.body, target: loop.target, value: false }]
    while (pending.length !== 0) {
        const [scope, ...rest] = pending
        pending = rest
        const { target } = scope
        if (scope.kind === 'value') {
            const value = scope.value
            if (!(value instanceof Array) || value[0] === 'ref') { continue }
            if (value[0] === 'block') { pending = [{ kind: 'block', block: value[1], target, value: true }, ...pending]; continue }
            if (value[0] === 'if') {
                pending = [{ kind: 'value', value: value[1], target },
                    { kind: 'block', block: value[2], target, value: true },
                    { kind: 'block', block: value[3], target, value: true }, ...pending]
                continue
            }
            const operands = value[0] === 'function' ? value[1].captures.map(capture => capture.value) : operatorOperands(value)
            pending = [...operands.map(value => /** @type {_Scope} */ ({ kind: 'value', value, target })), ...pending]
            continue
        }
        const { block } = scope
        const exit = block.exit
        if (exit[0] === 'return' && scope.value
            || scope.value && (exit[0] === 'break' || exit[0] === 'continue')
            || !general && exit[0] === 'break' && exit[1] === loop.target && loop.parameters.length === 0
            || (exit[0] === 'break' || exit[0] === 'continue') && exit[1] !== target) { return false }
        pending = [...exitValues(exit).map(value => /** @type {_Scope} */ ({ kind: 'value', value, target })), ...pending]
        if (exit[0] === 'loop') {
            pending = [{ kind: 'block', block: exit[1].body, target: exit[1].target, value: scope.value }, ...pending]
        }
        for (const statement of block.statements) {
            if (statement[0] === 'define') { pending = [{ kind: 'value', value: statement[2], target }, ...pending] }
            else if (statement[0] === 'block') { return false }
            else if (statement[0] === 'if') {
                pending = [{ kind: 'value', value: statement[2], target },
                    { kind: 'block', block: statement[3], target, value: false },
                    { kind: 'block', block: statement[4], target, value: false }, ...pending]
            } else {
                pending = [...statement[1].initial.map(value => /** @type {_Scope} */ ({ kind: 'value', value, target })),
                    { kind: 'block', block: statement[1].body, target: statement[1].target, value: false }, ...pending]
            }
        }
    }
    return true
}

/** Keep source conditionals in value form; each tail arm supplies one result. @type {(block: Block) => Task<Block>} */
const resultBlock = block => call(() => {
    const last = block.statements.at(-1)
    if (block.statements.some((statement, index) => statement[0] !== 'define' && (statement[0] !== 'if' || index !== block.statements.length - 1))) {
        return taskDone(error('a factored terminal continuation outside the source loop profile'))
    }
    if (last !== undefined && last[0] === 'if') {
        return bind(resultBlock(last[3]), then => bind(resultBlock(last[4]), otherwise => done({
            statements: block.statements.slice(0, -1),
            exit: ['yield', [['if', last[2], then, otherwise]]],
        })))
    }
    const exit = block.exit
    if (exit[0] !== 'return' && exit[0] !== 'throw') { return taskDone(error('a factored terminal continuation outside the source loop profile')) }
    return done(exit[0] === 'throw' ? block : { statements: block.statements, exit: ['yield', [exit[2]]] })
})

/** Inverse aliases read established invocation inputs, captures and self. @type {(fn: FastFunction) => Task<FastFunction>} */
const recursiveFunction = fn => {
    const loop = invocationRootOf(fn)
    if (loop === null || plainLoopOf(loop) !== null || (fn.rest === null && (scalarLoopOf(loop) !== null || localLoop(loop)))) { return done(fn) }
    if (branchingPlainLoopOf(loop) !== null) { return done(fn) }
    const retained = fn.parameters.length === 0 && fn.rest !== null
        ? continueFirstPlainLoopOf(loop) ?? resultBlockPlainLoopOf(loop)
        : loop.parameters.length !== 1 ? resultBlockPlainLoopOf(loop) : null
    if (retained !== null) { return done({ ...fn, body: { ...fn.body,
        statements: [...fn.body.statements.slice(0, -1), ['loop', retained]],
    } }) }
    if (isTerminalLoop(loop)) { return done(fn) }
    // Keep existing source plans first. Their common one-result layout also
    // carries normal joins before a shared tail, without restoring recursion.
    if (localLoop(loop, true)) { return done(fn) }
    if (hasLoopTransfer(loop.body, loop.target, 'continue')) { return taskDone(error('an invocation backedge outside the source loop profile')) }
    const recursive = directInvocationRoot(fn, loop)
    const aliasCount = fn.body.statements.length - 1 + loop.parameters.length
    const statements = recursive.body.statements.map((statement, index) => index < aliasCount
        ? /** @type {Statement} */ (['define', statement[1], /** @type {Extract<Statement, readonly ['define', ...unknown[]]>} */ (statement)[2], 'required']) : statement)
    return bind(resultBlock({ ...recursive.body, statements }), body => done({
        ...recursive,
        body: body.exit[0] === 'throw' ? body : { statements: body.statements, exit: ['return', fn.target, /** @type {Extract<Exit, readonly ['yield', readonly Value[]]>} */ (body.exit)[1][0]] },
    }))
}

/** A function is rebuilt once its captures and body are. @type {(value: Value) => Task<Value>} */
const functionValue = value => value instanceof Array && value[0] === 'function'
    ? bind(recursiveFunction(value[1]), prepared => done(prepared === value[1] ? value : ['function', prepared]))
    : done(value)

/** @type {(statement: Statement) => Task<Statement>} */
const forwarded = statement => done(_forwardResult(statement))

/** Source grammar preparation over the common placed plan. @type {(block: Block) => Result<Block, string>} */
export const _sourceLoops = block => run(rebuild({ value: functionValue, statement: forwarded, block: done })(block))
