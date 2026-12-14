/**
 * Inline a function that is used only once: the function that defines it and
 * calls it once holds its body where the call stood, with no closure made
 * and nothing called.
 *
 * @module
 * @import { BindingId, Block, Capture, Function as FastFunction, Item, Loop, Statement, Value } from '../../types.ts'
 * @import { _Body, _Edit, _Once, _Plan, _Use, _Uses, _Written } from './private.ts'
 */

import { assertNotNullish } from '../../../../asserts/module.f.js'
import { hasDefault, isSpread } from '../../module.f.js'
import { countNodes, exitValues, foldNodes, mapOwnBlocks, mapOwnValues, mapValues, reads } from '../../control/module.f.js'
import { invocationRootOf } from '../../../../edag/from_fast/loop/root/module.f.js'
import { empty, mapGet, mapSet } from '../../../../types/map/module.f.js'

/**
 * The loop of a function that is a loop and nothing more: its one statement,
 * over the function's own parameters in their order, whose one result the
 * function returns. Graph construction makes this function of a loop that is
 * not its function's own, and reads a loop written in a function back as it.
 * @type {(fn: FastFunction) => Loop | null}
 */
const loopOf = fn => fn.body.statements.length === 1 && fn.body.exit[0] === 'return' ? invocationRootOf(fn) : null

/** @type {(node: Value | Block) => node is Block} */
const isBlock = /** @type {(node: Value | Block) => node is Block} */ (node => node !== null && typeof node === 'object' && !(node instanceof Array))

/** How many `return`s a function's own regions hold. @type {(body: Block) => number} */
const returns = countNodes(node => isBlock(node) && node.exit[0] === 'return')

/**
 * What a function is where it is called with `count` arguments, as what it
 * is of those arguments, or `null` where it is neither of the two shapes
 * that have a body to stand there.
 *
 * A function that is a loop is that loop, entered with the arguments, and
 * its result. Any other is the statements of its body and the value its one
 * `return` returns, which is the exit of its body, with a parameter no
 * argument was given for `undefined`.
 *
 * @type {(loops: boolean) => (fn: FastFunction, count: number) => ((initial: readonly Value[]) => _Body) | null}
 */
const bodyOf = loops => (fn, count) => {
    // a default is taken at the function's entry, which a body standing
    // at the call has none of: such a function is left as it is
    if (hasDefault(fn)) { return null }
    const loop = loopOf(fn)
    if (loop !== null) {
        return count === loop.parameters.length
            ? initial => ({ bound: [], statements: [['loop', { ...loop, initial }]], value: ['ref', loop.results[0]] }) : null
    }
    const { statements, exit } = fn.body
    if (loops || exit[0] !== 'return' || count > fn.parameters.length || returns(fn.body) !== 1) { return null }
    const value = exit[2]
    return initial => ({ bound: fn.parameters.map((binding, index) => ({ binding, value: initial[Number(index)] })), statements, value })
}

/** The arguments that are no spread. @type {(items: readonly Item<Value>[]) => readonly Value[]} */
const values = items => items.flatMap(item => isSpread(item) ? [] : [item])

/** {@link bodyOf} a function called with `items`, none of which may be a spread. @type {(loops: boolean) => (fn: FastFunction, items: readonly Item<Value>[]) => ((initial: readonly Value[]) => _Body) | null} */
const fitted = loops => (fn, items) => values(items).length === items.length ? bodyOf(loops)(fn, items.length) : null

/** The function a statement defines, if it is the required definition of one with no rest, self or group. @type {(statement: Statement) => readonly _Once[]} */
const onceOf = statement => {
    if (statement[0] !== 'define' || statement[3] !== 'required') { return [] }
    const value = statement[2]
    if (!(value instanceof Array) || value[0] !== 'function') { return [] }
    const fn = value[1]
    return fn.group === undefined && fn.rest === null && fn.self === null ? [{ definition: statement, fn }] : []
}

/**
 * The functions defined among a function's own regions, a block's own
 * before those of the blocks it holds: each before any function that
 * captures it.
 * @type {(body: Block) => readonly _Once[]}
 */
const defined = foldNodes(/** @type {(found: readonly _Once[], node: Value | Block) => readonly _Once[]} */ ((found, node) =>
    isBlock(node) ? [...found, ...node.statements.flatMap(onceOf)] : found), [])

/** The name a value calls and what it calls it with, if it calls a name. @type {(node: Value | Block) => readonly [BindingId, readonly Item<Value>[]] | null} */
const callOf = node => {
    if (!(node instanceof Array) || node[0] !== '()') { return null }
    const [, callee, items] = node
    return callee instanceof Array && callee[0] === 'ref' ? [callee[1], items] : null
}

/** @type {_Use} */
const unused = { reads: 0, calls: [], holders: [] }

/** @type {(uses: _Uses, name: BindingId, used: (use: _Use) => _Use) => _Uses} */
const counted = (uses, name, used) => {
    const use = mapGet(uses, name)
    return use === undefined ? uses : mapSet(uses, name, used(use))
}

/**
 * What a function's own regions do with each of `names`: how often they
 * read it, the calls that call it, and the functions that capture it.
 * @type {(names: readonly BindingId[]) => (body: Block) => _Uses}
 */
const usesOf = names => foldNodes(/** @type {(uses: _Uses, node: Value | Block) => _Uses} */ ((uses, node) => {
    if (!(node instanceof Array)) { return uses }
    if (node[0] === 'ref') { return counted(uses, node[1], use => ({ ...use, reads: use.reads + 1 })) }
    if (node[0] === 'function') {
        const fn = node[1]
        return fn.captures.reduce((uses, { value }) => !(value instanceof Array) || value[0] !== 'ref' ? uses
            : counted(uses, value[1], use => ({ ...use, holders: [...use.holders, fn] })), uses)
    }
    const call = callOf(node)
    return call === null ? uses : counted(uses, call[0], use => ({ ...use, calls: [...use.calls, call[1]] }))
}), names.reduce((uses, name) => mapSet(uses, name, unused), /** @type {_Uses} */ (empty)))

/**
 * The names a statement gives that a body may not read in place of a capture
 * or a parameter bound to them: a lazy definition, which its first read
 * establishes, and the results of a block, a conditional or a loop, which a
 * layout may spell as that statement's own variable.
 * @type {(statement: Statement) => readonly BindingId[]}
 */
const unsettled = statement => statement[0] === 'define' ? statement[3] === 'lazy' ? [statement[1]] : []
    : statement[0] === 'loop' ? statement[1].results : statement[1]

/**
 * Whether a body may read a name in place of what it was bound to: a
 * primitive, an input of the function or a required definition.
 * @type {(body: Block) => (name: Capture) => boolean}
 */
const inPlaceIn = body => {
    const loose = foldNodes(/** @type {(found: readonly BindingId[], node: Value | Block) => readonly BindingId[]} */ ((found, node) =>
        isBlock(node) ? [...found, ...node.statements.flatMap(unsettled)] : found), [])(body)
    return ({ value }) => !(value instanceof Array) || value[0] === 'ref' && !loose.includes(value[1])
}

/** Each of `names` a body may not read in place, established under its own name. @type {(inPlace: (name: Capture) => boolean) => (names: readonly Capture[]) => readonly Statement[]} */
const establishedIn = inPlace => names => names.flatMap(name => inPlace(name) ? [] : [['define', name.binding, name.value, 'required']])

/**
 * What stands where a function was called: the statements of its body and
 * the value of the call.
 *
 * A capture or a parameter the caller may read in place is read as what it
 * was bound to. Any other parameter is established first, in the arguments'
 * order, under the function's own name for it; any other of `captures` is
 * left to whoever writes where the function was made.
 *
 * @type {(inPlace: (name: Capture) => boolean) => (captures: readonly Capture[], source: _Body) => _Written}
 */
const writtenIn = inPlace => (captures, source) => {
    const names = [...captures, ...source.bound]
    const { statements, exit } = mapOwnValues(value => {
        const name = value instanceof Array && value[0] === 'ref' ? names.find(({ binding }) => binding === value[1]) : undefined
        return name === undefined || !inPlace(name) ? value : name.value
    })({ statements: [...establishedIn(inPlace)(source.bound), ...source.statements], exit: ['yield', [source.value]] })
    return { statements, result: exitValues(exit)[0] }
}

/**
 * A body with every edit made, in one walk of its own blocks and one of its
 * own values.
 *
 * What an edit gives for a definition stands in its place. A call it writes
 * is its statements among the caller's where the call was all of a required
 * definition or of a return, and a block of them anywhere else; a body of no
 * statement is its value, and so is a block the edit left no statement of.
 * A function the edit holds another for is that other, with each capture
 * that was its own as the walk has written it.
 *
 * @type {(edit: _Edit) => (body: Block) => Block}
 */
const edited = ({ current, replaced, calls }) => {
    /** @type {(value: Value) => _Written | null} */
    const written = value => {
        const call = callOf(value)
        const write = call === null ? undefined : mapGet(calls, call[0])
        return call === null || write === undefined ? null : write(values(call[1]))
    }
    /** @type {(source: Statement) => readonly Statement[]} */
    const spliced = source => {
        if (source[0] !== 'define') { return [source] }
        const instead = mapGet(replaced, source[1])
        if (instead !== undefined) { return instead }
        const call = source[3] === 'required' ? written(source[2]) : null
        return call === null ? [source] : [...call.statements.flatMap(spliced), ['define', source[1], call.result, 'required']]
    }
    const blocks = mapOwnBlocks(({ statements, exit }) => {
        const flat = statements.flatMap(spliced)
        const call = exit[0] === 'return' ? written(exit[2]) : null
        return exit[0] !== 'return' || call === null ? { statements: flat, exit }
            : { statements: [...flat, ...call.statements.flatMap(spliced)], exit: ['return', exit[1], call.result] }
    })
    const all = mapOwnValues(value => {
        if (!(value instanceof Array)) { return value }
        if (value[0] === 'function') {
            const { body, captures } = value[1]
            const fn = mapGet(current, body)
            return fn === undefined ? value
                : ['function', { ...fn, captures: fn.captures.map(capture => captures.find(({ binding }) => binding === capture.binding) ?? capture) }]
        }
        if (value[0] === 'block') {
            const { statements, exit } = value[1]
            return statements.length === 0 && exit[0] === 'yield' ? exit[1][0] : value
        }
        const call = written(value)
        return call === null ? value : call.statements.length === 0 ? call.result : ['block', { statements: call.statements, exit: ['yield', [call.result]] }]
    })
    return body => all(blocks(body))
}

/**
 * A function that would loop over its own parameters once a body stands in
 * it is left as it is: its text would read back as the loop's function and
 * not as the caller of one, which is another graph.
 * @type {(fn: FastFunction, body: Block | null) => FastFunction | null}
 */
const kept = (fn, body) => {
    if (body === null) { return null }
    /** @type {FastFunction} */
    const inlined = { ...fn, body }
    return invocationRootOf(inlined) === null || invocationRootOf(fn) !== null ? inlined : null
}

/**
 * What the text of a function is written from once its body holds another
 * function's: the function it was, its captures slots alone. Function text
 * is of a function's own code and of no value it captures.
 * @type {(fn: FastFunction) => FastFunction}
 */
const own = fn => fn.text ?? { ...fn, captures: fn.captures.map(({ binding }) => ({ binding, value: undefined })) }

/**
 * `body` with the body of `callee` where the one call of `slot` stood, or
 * `null` where its own regions do not read `slot` once, as the name of a
 * call the function has a body to stand in for. The function's captures are
 * names of the body already.
 * @type {(body: Block, slot: BindingId, callee: FastFunction) => Block | null}
 */
const placed = (body, slot, callee) => {
    const { reads, calls } = assertNotNullish(mapGet(usesOf([slot])(body), slot))
    const build = reads === 1 && calls.length === 1 ? fitted(false)(callee, calls[0]) : null
    if (build === null) { return null }
    const write = writtenIn(inPlaceIn(body))
    return edited({ current: empty, replaced: empty, calls: mapSet(/** @type {_Edit['calls']} */ (empty), slot, initial => write([], build(initial))) })(body)
}

/** @type {_Plan} */
const nothing = { decided: [], edit: { current: empty, replaced: empty, calls: empty } }

/**
 * What a body does with each of `candidates` it uses once, taken in their
 * order, so a function holds what it captured before it is written anywhere
 * itself.
 *
 * A function whose one read is the name of a call it has a body to stand in
 * for is written there, and what it captured and the body may not read in
 * place is established where it was made.
 *
 * A function whose one read is a capture of one function is written in that
 * function, where its body calls it once: the definition is gone, the
 * function's own captures, each of which the body may read in place, are
 * captures of the function it now stands in, and that function, `settle`d,
 * keeps the text it had.
 *
 * @type {(settle: (fn: FastFunction) => FastFunction) => (body: Block, candidates: readonly _Once[]) => _Plan}
 */
const planned = settle => (body, candidates) => {
    const uses = usesOf(candidates.map(({ definition }) => definition[1]))(body)
    const inPlace = inPlaceIn(body)
    const write = writtenIn(inPlace)
    return candidates.reduce((plan, once) => {
        const { edit } = plan
        const { definition: [, binding], fn } = once
        const { reads, calls, holders } = assertNotNullish(mapGet(uses, binding))
        if (reads !== 1) { return plan }
        const callee = mapGet(edit.current, fn.body) ?? fn
        const decided = [...plan.decided, once]
        if (calls.length === 1) {
            const build = fitted(false)(callee, calls[0])
            return build === null ? plan : { decided, edit: {
                ...edit, replaced: mapSet(edit.replaced, binding, establishedIn(inPlace)(callee.captures)),
                calls: mapSet(edit.calls, binding, initial => write(callee.captures, build(initial))),
            } }
        }
        if (holders.length !== 1 || !callee.captures.every(inPlace)) { return plan }
        const [origin] = holders
        const holder = mapGet(edit.current, origin.body) ?? origin
        const [capture] = holder.captures.filter(({ value }) => value instanceof Array && value[0] === 'ref' && value[1] === binding)
        const into = kept(holder, placed(holder.body, capture.binding, callee))
        if (into === null) { return plan }
        const held = settle({ ...into, captures: [...holder.captures.filter(other => other !== capture), ...callee.captures], text: own(holder) })
        return { decided, edit: { ...edit, replaced: mapSet(edit.replaced, binding, []), current: mapSet(edit.current, origin.body, held) } }
    }, nothing)
}

/**
 * `body` with every function its own regions define and use once written
 * where it is used, or `null` where there is none to write.
 *
 * Where the body is then one `keep` refuses, the last function written that
 * the body's own statements define keeps its definition: that definition is
 * what the refusal is of.
 *
 * @type {(settle: (fn: FastFunction) => FastFunction, keep: (body: Block) => boolean) => (body: Block) => Block | null}
 */
const round = (settle, keep) => body => {
    let candidates = defined(body)
    while (true) {
        if (candidates.length === 0) { return null }
        const plan = planned(settle)(body, candidates)
        if (plan.decided.length === 0) { return null }
        const next = edited(plan.edit)(body)
        if (keep(next)) { return next }
        /** @type {(once: _Once) => boolean} */
        const top = ({ definition }) => body.statements.includes(definition)
        const last = [...plan.decided.filter(once => !top(once)), ...plan.decided.filter(top)].at(-1)
        candidates = candidates.filter(once => once !== last)
    }
}

/**
 * `body` after every round: each takes a function away, so the rounds end.
 * A body no round changes is the body it was.
 * @type {(round: (body: Block) => Block | null) => (body: Block) => Block}
 */
const all = round => body => {
    let current = body
    while (true) {
        const next = round(current)
        if (next === null) { return current }
        current = next
    }
}

/**
 * `fn` after every round that leaves it a function {@link kept} keeps.
 * @type {(fn: FastFunction) => FastFunction}
 */
const settled = fn => {
    const body = all(round(settled, body => kept(fn, body) !== null))(fn.body)
    return body === fn.body ? fn : { ...fn, body }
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
export const _inlineLoop = fn => {
    const { statements, exit } = fn.body
    const call = exit[0] === 'return' && exit[1] === fn.target ? callOf(exit[2]) : null
    const once = call === null ? undefined : statements.flatMap(onceOf).find(({ definition }) => definition[1] === call[0])
    if (call === null || once === undefined || reads(call[0])(fn.body) !== 1) { return fn }
    const { definition, fn: callee } = once
    const inPlace = inPlaceIn(fn.body)
    const build = callee.captures.every(inPlace) ? fitted(true)(callee, call[1]) : null
    if (build === null) { return fn }
    const { statements: loop, result } = writtenIn(inPlace)(callee.captures, build(values(call[1])))
    return kept(fn, { statements: [...statements.filter(source => source !== definition), ...loop], exit: ['return', fn.target, result] }) ?? fn
}

/** @type {(value: Value) => value is readonly ['function', FastFunction]} */
const isFunction = /** @type {(value: Value) => value is readonly ['function', FastFunction]} */ (value => value instanceof Array && value[0] === 'function')

/**
 * A block every function of which has been inlined into, the innermost
 * first, so a body that is written into another brings no function of one
 * use with it.
 * @type {(body: Block) => Block}
 */
const inner = mapValues(value => {
    if (!isFunction(value)) { return value }
    const fn = settled(value[1])
    return fn === value[1] ? value : ['function', fn]
})

/**
 * A block with the body of every function it defines and uses once where
 * that function's one call stood, wherever it stood: at an exit, in a
 * branch, as an operand, in the body of a loop or at one of its exits, or in
 * a function that captures it. Every function the block holds is written
 * the same way first.
 *
 * A function keeps its call where it is read anywhere else, has a rest
 * parameter, a self binding or a group, returns from more than the end of
 * its body, or is called with a spread or with more arguments than it has
 * parameters.
 *
 * @type {(body: Block) => Block}
 */
export const _inlineOnceIn = body => all(round(settled, () => true))(inner(body))

/**
 * A function whose body, and every function it holds, is written as
 * {@link _inlineOnceIn} writes a block. A function that would then loop over
 * its own parameters is left as it is.
 *
 * @type {(fn: FastFunction) => FastFunction}
 */
export const _inlineOnce = fn => {
    const body = inner(fn.body)
    return settled(body === fn.body ? fn : { ...fn, body })
}
