/**
 * Make a loop helper its caller's own loop: a function that defines the
 * helper and returns its one call loops itself, with no closure made and no
 * call.
 *
 * @module
 * @import { BindingId, Definition, Function as FastFunction, Item, Loop, Statement, Value } from '../../types.ts'
 */

import { isSpread } from '../../module.f.js'
import { mapValues, reads } from '../../control/module.f.js'
import { invocationRootOf } from '../../../../edag/from_fast/loop/root/module.f.js'

/**
 * The loop of a function that is a loop and nothing more: its one statement,
 * over the function's own parameters in their order, whose one result the
 * function returns. Graph construction makes this function of a loop that is
 * not its function's own, and reads a loop written in a function back as it.
 * @type {(fn: FastFunction) => Loop | null}
 */
const loopOf = fn => fn.group === undefined && fn.rest === null && fn.self === null
    && fn.body.statements.length === 1 && fn.body.exit[0] === 'return' ? invocationRootOf(fn) : null

/** @type {(binding: BindingId) => (statement: Statement) => statement is Definition} */
const defines = binding => /** @type {(statement: Statement) => statement is Definition} */ (statement => statement[0] === 'define' && statement[1] === binding)

/** The values of arguments none of which is a spread. @type {(items: readonly Item<Value>[]) => readonly Value[] | null} */
const plain = items => {
    const values = items.flatMap(item => isSpread(item) ? [] : [item])
    return values.length === items.length ? values : null
}

/**
 * The names a statement gives that a loop may not read in place of a capture
 * of them: a lazy definition, which its first read establishes, and the
 * results of a block, a conditional or a loop, which a source layout may
 * spell as that statement's own variable.
 * @type {(statement: Statement) => readonly BindingId[]}
 */
const unsettled = statement => statement[0] === 'define' ? statement[3] === 'lazy' ? [statement[1]] : []
    : statement[0] === 'loop' ? statement[1].results : statement[1]

/**
 * Whether a captured value is the same value wherever a loop reads it: a
 * primitive, one of the function's inputs or a required definition of
 * `statements`.
 * @type {(value: Value, statements: readonly Statement[]) => boolean}
 */
const settled = (value, statements) => !(value instanceof Array)
    || value[0] === 'ref' && !statements.some(statement => unsettled(statement).includes(value[1]))

/**
 * A function whose body defines a loop helper and whose exit returns the one
 * call of it, with the helper's loop as a statement of its own: the loop
 * reads what the helper captured, its entry values are the arguments, and the
 * function returns its result. The definition of the helper is gone.
 *
 * The same function where it has another shape: the callee is not a required
 * definition of the body's own statements or is read anywhere else, it is
 * not a loop over its parameters alone, the call spreads an argument or
 * passes another count, or a capture is neither a primitive, an input of the
 * function nor a required definition of its body.
 *
 * A function that would then loop over its own parameters is left as it is
 * too. Its text would read back as the loop's function and not as the caller
 * of one, which is another graph.
 *
 * @type {(fn: FastFunction) => FastFunction}
 */
export const _inlineLoop = fn => {
    const { body, target } = fn
    const { statements, exit } = body
    if (exit[0] !== 'return' || exit[1] !== target) { return fn }
    const call = exit[2]
    if (!(call instanceof Array) || call[0] !== '()') { return fn }
    const [, callee, items] = call
    if (!(callee instanceof Array) || callee[0] !== 'ref' || reads(callee[1])(body) !== 1) { return fn }
    const defined = defines(callee[1])
    const definition = statements.find(defined)
    if (definition === undefined || definition[3] !== 'required') { return fn }
    const made = definition[2]
    if (!(made instanceof Array) || made[0] !== 'function') { return fn }
    const { captures } = made[1]
    const loop = loopOf(made[1])
    const initial = plain(items)
    if (loop === null || initial === null || initial.length !== loop.parameters.length
        || !captures.every(capture => settled(capture.value, statements))) { return fn }
    const captured = mapValues(value => {
        const capture = value instanceof Array && value[0] === 'ref' ? captures.find(({ binding }) => binding === value[1]) : undefined
        return capture === undefined ? value : capture.value
    })
    /** @type {FastFunction} */
    const inlined = {
        ...fn,
        body: {
            statements: [...statements.filter(statement => !defined(statement)), ['loop', { ...loop, initial, body: captured(loop.body) }]],
            exit: ['return', target, ['ref', loop.results[0]]],
        },
    }
    return invocationRootOf(inlined) === null ? inlined : fn
}
