/**
 * Write a loop helper at its call: the function that defines the helper and
 * calls it once holds the helper's loop where the call stood, with no closure
 * made and nothing called.
 *
 * @module
 * @import { BindingId, Block, Capture, Definition, Function as FastFunction, Item, Loop, Statement, Value, _Call } from '../../types.ts'
 * @import { _Helper } from './private.ts'
 */

import { isSpread } from '../../module.f.js'
import { foldNodes, mapBlocks, mapValues, reads } from '../../control/module.f.js'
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

/** @type {(node: Value | Block) => node is Block} */
const isBlock = /** @type {(node: Value | Block) => node is Block} */ (node => node !== null && typeof node === 'object' && !(node instanceof Array))

/** The loop helper a statement defines, if it is the required definition of one. @type {(statement: Statement) => readonly _Helper[]} */
const helperOf = statement => {
    if (statement[0] !== 'define' || statement[3] !== 'required') { return [] }
    const value = statement[2]
    if (!(value instanceof Array) || value[0] !== 'function') { return [] }
    const loop = loopOf(value[1])
    return loop === null ? [] : [{ definition: statement, captures: value[1].captures, loop }]
}

/** The loop helpers defined among a function's own regions. @type {(body: Block) => readonly _Helper[]} */
const helpers = foldNodes(/** @type {(found: readonly _Helper[], node: Value | Block) => readonly _Helper[]} */ ((found, node) =>
    isBlock(node) ? [...found, ...node.statements.flatMap(helperOf)] : found), [])

/** @type {(binding: BindingId) => (node: Value | Block) => node is _Call<Value>} */
const callOf = binding => /** @type {(node: Value | Block) => node is _Call<Value>} */ (node =>
    node instanceof Array && node[0] === '()' && node[1] instanceof Array && node[1][0] === 'ref' && node[1][1] === binding)

/** The values of arguments none of which is a spread. @type {(items: readonly Item<Value>[]) => readonly Value[] | null} */
const plain = items => {
    const values = items.flatMap(item => isSpread(item) ? [] : [item])
    return values.length === items.length ? values : null
}

/**
 * The names a statement gives that a loop may not read in place of a capture
 * of them: a lazy definition, which its first read establishes, and the
 * results of a block, a conditional or a loop, which a layout may spell as
 * that statement's own variable.
 * @type {(statement: Statement) => readonly BindingId[]}
 */
const unsettled = statement => statement[0] === 'define' ? statement[3] === 'lazy' ? [statement[1]] : []
    : statement[0] === 'loop' ? statement[1].results : statement[1]

/** Every such name among a function's own regions. @type {(body: Block) => readonly BindingId[]} */
const unsettledIn = foldNodes(/** @type {(found: readonly BindingId[], node: Value | Block) => readonly BindingId[]} */ ((found, node) =>
    isBlock(node) ? [...found, ...node.statements.flatMap(unsettled)] : found), [])

/**
 * `fn` with a helper's loop where the helper's one call stood, or `null`
 * where the helper keeps its call.
 *
 * The loop enters with the call's arguments and its result is the call's
 * value. A capture the loop may read in place — a primitive, an input of the
 * function or a required definition — is read as what was captured. Any
 * other capture is established where the helper was made, as its making
 * established it, under the helper's own name for it. The helper's definition
 * is gone.
 *
 * `everywhere` admits a call anywhere in the function's own regions.
 * Otherwise the call must be the function's exit, the helper a definition of
 * its body's own statements, and every capture read in place.
 *
 * @type {(everywhere: boolean) => (fn: FastFunction, helper: _Helper) => FastFunction | null}
 */
const written = everywhere => (fn, { definition, captures, loop }) => {
    const { body, target } = fn
    const [, binding] = definition
    const isCall = callOf(binding)
    const calls = foldNodes(/** @type {(found: readonly _Call<Value>[], node: Value | Block) => readonly _Call<Value>[]} */ ((found, node) =>
        isCall(node) ? [...found, node] : found), [])(body)
    if (calls.length !== 1 || reads(binding)(body) !== 1) { return null }
    const initial = plain(calls[0][2])
    if (initial === null || initial.length !== loop.parameters.length) { return null }
    const loose = unsettledIn(body)
    /** @type {(capture: Capture) => boolean} */
    const inPlace = ({ value }) => !(value instanceof Array) || value[0] === 'ref' && !loose.includes(value[1])
    /** @type {readonly Statement[]} */
    const established = captures.flatMap(capture => inPlace(capture) ? [] : [['define', capture.binding, capture.value, 'required']])
    const { exit } = body
    if (!everywhere && (established.length !== 0 || !body.statements.includes(definition)
        || exit[0] !== 'return' || exit[1] !== target || exit[2] !== calls[0])) { return null }
    const captured = mapValues(value => {
        const capture = value instanceof Array && value[0] === 'ref' ? captures.find(({ binding }) => binding === value[1]) : undefined
        return capture === undefined || !inPlace(capture) ? value : capture.value
    })
    /** @type {Statement} */
    const statement = ['loop', { ...loop, initial, body: captured(loop.body) }]
    /** @type {Value} */
    const result = ['ref', loop.results[0]]
    /** @type {Value} */
    const value = ['block', { statements: [statement], exit: ['yield', [result]] }]
    /** A required definition of the call alone. @type {(source: Statement) => source is Definition} */
    const defined = /** @type {(source: Statement) => source is Definition} */ (source => source[0] === 'define' && source[2] === value && source[3] === 'required')
    // the loop stands as a statement where the call was all of a required
    // definition or of a return, and as a value anywhere else
    const placed = mapBlocks(block => {
        const { statements, exit } = block
        const returned = exit[0] === 'return' && exit[2] === value
        if (!returned && !statements.some(source => source === definition || defined(source))) { return block }
        const flat = statements.flatMap(/** @returns {readonly Statement[]} */ source => source === definition ? established
            : defined(source) ? [statement, ['define', source[1], result, 'required']] : [source])
        return returned ? { statements: [...flat, statement], exit: ['return', exit[1], result] } : { statements: flat, exit }
    })
    /** @type {FastFunction} */
    const inlined = { ...fn, body: placed(mapValues(source => isCall(source) ? value : source)(body)) }
    // A function that would then loop over its own parameters is left as it
    // is: its text would read back as the loop's function and not as the
    // caller of one, which is another graph.
    return invocationRootOf(inlined) === null || invocationRootOf(fn) !== null ? inlined : null
}

/**
 * `fn` after every step `write` takes: each takes one helper away, so the
 * steps end.
 * @type {(write: (fn: FastFunction, helper: _Helper) => FastFunction | null) => (fn: FastFunction) => FastFunction}
 */
const all = write => fn => {
    let current = fn
    while (true) {
        const from = current
        const next = helpers(from.body).reduce(/** @type {(found: FastFunction | null, helper: _Helper) => FastFunction | null} */ ((found, helper) =>
            found ?? write(from, helper)), null)
        if (next === null) { return current }
        current = next
    }
}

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
 * too.
 *
 * @type {(fn: FastFunction) => FastFunction}
 */
export const _inlineLoop = all(written(false))

/**
 * A function with the loop of every helper it defines and calls once where
 * that call stood, wherever it stood: at an exit, in a branch, as an operand,
 * in the body of another loop or at one of its exits. A helper a loop so
 * written defines is written the same way.
 *
 * A helper keeps its call where it is read anywhere else, is not a loop over
 * its parameters alone, or is called with a spread or another count of
 * arguments.
 *
 * @type {(fn: FastFunction) => FastFunction}
 */
export const _inlineLoops = all(written(true))
