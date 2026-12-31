/**
 * Lazy definitions made ordinary. A `lazy` definition of FAST is evaluated
 * where it is first read, at most once, and not at all on a path that never
 * reads it. The IR has no such binding, so {@link withoutLazy} rewrites them
 * away before the lowering, which then has no rule for them:
 *
 * - a body is walked in the order it runs, with what is known of each lazy
 *   definition at that place: that no path to here evaluated it, that each
 *   path did, or that only some did;
 * - the first reading takes a copy of the initializer, defined just before;
 *   a reading where each path evaluated it reads that value;
 * - an `if` whose arms differ hands on what they know as further results:
 *   the value, and a boolean, where only one arm has it. A reading after it
 *   asks the boolean, and evaluates a copy where it is `false`.
 *
 * So nothing is evaluated on a path that did not evaluate it before, and an
 * array that a lazy definition makes is one array. The text grows by the
 * copies. A body that would take more than {@link limit} new bindings, one
 * whose loop evaluates a lazy definition from outside it, and one where a
 * step after `?.` evaluates it are left as they are, and the lowering
 * refuses the function that has one, if it is lowered
 * ([DESIGN.md §10](../../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)).
 *
 * A function that makes a loop of its tail calls keeps one that a lazy
 * definition held: where the copy lands in the tail, it is a `continue`.
 *
 * @module
 *
 * @import { BindingId, Block, Exit, Function as Fn, Statement, Value } from '../../../js/ast/types.ts'
 * @import { ById } from '../../../js/ast/by_id/types.ts'
 * @import { Rebuilt } from '../../../js/ast/control/types.ts'
 * @import { Task } from '../../../js/ast/task/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Stack } from '../../../types/stack_walk/types.ts'
 * @import { _Blocks, _Choice, _Lazy, _Left, _Loops, _State, _Tail, _Visit, _Walked } from './private.ts'
 */

import { assert, assertNotNullish } from '../../../asserts/module.f.js'
import { idFrom, idGet, idHas, idSet, idsOf, idsWith } from '../../../js/ast/by_id/module.f.js'
import { exitValues, foldNodes, freeBindings, rebuild, someBlock, withExitValues } from '../../../js/ast/control/module.f.js'
import { _invocationTransition } from '../../../js/ast/invocation/module.f.js'
import { mapOperator, nullishTest, operatorOperands, unskipped } from '../../../js/ast/module.f.js'
import { bind, call, done, fresh, runFrom } from '../../../js/ast/task/module.f.js'
import { after, declared, foldTree, renamed, targetIndices } from '../../../js/ast/unique/module.f.js'
import { append } from '../../../types/list/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { ok, unwrap } from '../../../types/result/module.f.js'
import { fromBottom, pushAll } from '../../../types/stack_walk/module.f.js'

/** How many bindings the pass may make in one function. */
export const limit = /** @type {const} */ (0x1_0000)

/** Whether a node is a block that defines something lazily. @type {(node: Value | Block) => boolean} */
const definesLazily = node => typeof node === 'object' && node !== null && !(node instanceof Array)
    && node.statements.some(statement => statement[0] === 'define' && statement[3] === 'lazy')

/** The bindings that a value or a block reads, the bodies of its functions left out, one for each reading. */
const readings = foldNodes(/** @type {(acc: Stack<BindingId>, node: Value | Block) => Stack<BindingId>} */ ((acc, node) =>
    node instanceof Array && node[0] === 'ref' ? { top: node[1], rest: acc } : acc), null)

/** `left` with the readings of one more text ahead. @type {(left: ById<number>, text: Value | Block) => ById<number>} */
const ahead = (left, text) => fromBottom(readings(text)).reduce((m, id) => idSet(m, id, (idGet(m, id) ?? 0) + 1), left)

/**
 * The state after a reading of `id`. The last reading of a lazy definition
 * takes the readings of its initializer with it, which no copy needs now.
 *
 * @type {(state: _State, id: BindingId) => _State}
 */
const afterReading = (state, id) => {
    /** @type {Stack<BindingId>} */
    let pending = { top: id, rest: null }
    let left = state.left
    while (pending !== null) {
        /** @type {BindingId} */
        const read = pending.top
        pending = pending.rest
        // Each reading was counted where its text came ahead.
        const count = assertNotNullish(idGet(left, read))
        left = idSet(left, read, count - 1)
        const lazy = count === 1 ? idGet(state.known, read) : undefined
        if (lazy !== undefined) { pending = pushAll(fromBottom(lazy.reads), pending) }
    }
    return { ...state, left }
}

/** The state of a body that the pass leaves as it is. @type {(state: _State) => _State} */
const refused = state => ({ ...state, refused: true })

/** The state outside an arm or a loop, with what its walk used up. @type {(outside: _State, inside: _State) => _State} */
const usedUp = (outside, inside) => ({ ...outside, left: inside.left, refused: inside.refused })

/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]

/** Whether a value is the reading of a binding. @type {(value: Value, id: BindingId | null) => boolean} */
const isRef = (value, id) => value instanceof Array && value[0] === 'ref' && value[1] === id

/** @type {(id: BindingId, value: Value) => Statement} */
const define = (id, value) => ['define', id, value, 'required']

/** @type {(value: Value) => Block} */
const yielding = value => ({ statements: [], exit: ['yield', [value]] })

/** The value of a block of one result that completes. @type {(block: Block) => Value} */
const yielded = ({ exit }) => {
    assert(exit[0] === 'yield')
    return exit[1][0]
}

/** Whether each path to here evaluated a lazy definition. @type {(lazy: _Lazy) => boolean} */
const evaluated = ({ value, flag }) => value !== null && flag === null

/** The value of a lazy definition where an arm ends, `undefined` where nothing evaluated it. @type {(lazy: _Lazy) => Value} */
const valueOf = ({ value }) => value === null ? undefined : ref(value)

/** Whether the path taken evaluated it. @type {(lazy: _Lazy) => Value} */
const flagOf = ({ value, flag }) => value === null ? false : flag === null ? true : ref(flag)

/** A block that completes, with more values yielded. @type {(block: Block, more: readonly Value[]) => Block} */
const yieldingMore = ({ statements, exit }, more) => {
    assert(exit[0] === 'yield')
    return { statements, exit: ['yield', [...exit[1], ...more]] }
}

/**
 * The walk of one body, which makes bindings up to `end`, in a function
 * whose tail calls are rounds of the loop `tail`, if any.
 *
 * @type {(end: BindingId, tail: _Tail | null) => _Blocks}
 */
const walkOf = (end, tail) => {
    /** A copy of an initializer, whose bindings and targets are its own. @type {(initializer: Value, state: _State) => Task<_Walked<Value>>} */
    const copyTask = (initializer, state) => {
        const source = yielding(initializer)
        const bindings = declared(source)
        const targets = idsOf(foldTree(/** @type {(ids: ReturnType<typeof idsWith>, node: Value | Block) => ReturnType<typeof idsWith>} */ ((ids, node) => idsWith(ids, targetIndices(node))), null)(source))
        const count = bindings.length + targets.length
        return bind(fresh(count), first => {
            if (first + count > end) { return done({ before: null, made: undefined, state: refused(state) }) }
            const made = yielded(renamed(idFrom(bindings.map((id, k) => [id, first + k])), idFrom(targets.map((index, k) => [index, first + bindings.length + k])))(source))
            return done({ before: null, made, state: { ...state, left: ahead(state.left, made) } })
        })
    }

    /** A block, its tail call the next round of the loop, where it breaks with what the last statement called. @type {(block: Block) => Task<Block>} */
    const tailTask = block => {
        const { statements, exit } = block
        const last = statements.at(-1)
        if (tail === null || exit[0] !== 'break' || exit[1] !== tail.target || last === undefined || last[0] !== 'define' || !isRef(exit[2][0], last[1])) { return done(block) }
        const [, , called] = last
        if (!(called instanceof Array) || called[0] !== '()' || !isRef(called[1], tail.self)) { return done(block) }
        const [, , args] = called
        return bind(fresh(), vector => {
            const round = _invocationTransition(tail.count, args, tail.target, vector, tail.rest)
            return done({ statements: [...statements.slice(0, -1), ...round.statements], exit: round.exit })
        })
    }

    // The rest call each other, so they stand together.

    /**
     * Each value in order. What stands before one stands after the values
     * before it, which are defined there if they are more than a reading:
     * each is evaluated as early as it was, and what leaves there still
     * leaves. A member that a chain reads before the arguments of its call
     * is read after them, which only a failure can tell
     * ([principle](../../../../spec/principles/failure/README.md)). Only the first `sure` are
     * evaluated wherever the others are, and the others cannot be told from
     * the operator, so nothing stands before them.
     *
     * @type {(sources: readonly Value[], state: _State, sure?: number) => Task<_Walked<readonly Value[]>>}
     */
    const valuesTask = (sources, state, sure = sources.length) => {
        /** `early` are the values that nothing more can stand before, and `late` the ones since. @type {(index: number, before: List<Statement>, early: Stack<Value>, late: Stack<Value>, state: _State) => Task<_Walked<readonly Value[]>>} */
        const next = (index, before, early, late, state) => call(() => {
            if (index === sources.length) {
                const made = [...fromBottom(early), ...fromBottom(late)]
                return done({ before, made: made.every((value, i) => Object.is(value, sources[Number(i)])) ? sources : made, state })
            }
            return bind(valueTask(sources[Number(index)], state), value => {
                const now = index >= sure && value.before !== null ? refused(value.state) : value.state
                if (value.before === null || late === null) { return next(index + 1, append(before, value.before), early, { top: value.made, rest: late }, now) }
                const held = fromBottom(late)
                return bind(fresh(held.length), first => {
                    const named = held.map((v, k) => v instanceof Array && v[0] !== 'ref' ? ref(first + k) : v)
                    const definitions = held.flatMap((v, k) => named[Number(k)] === v ? [] : [define(first + k, v)])
                    return next(index + 1, append(append(before, definitions), value.before), named.reduce((stack, v) => ({ top: v, rest: stack }), early), { top: value.made, rest: null }, now)
                })
            })
        })
        return next(0, null, null, null, state)
    }

    /**
     * An `if` of the `results`, and as further ones what its arms learned of
     * the lazy definitions around it that something ahead reads.
     *
     * @type {(results: readonly BindingId[], test: Value, yes: Block, no: Block, state: _State) => Task<_Choice>}
     */
    const choiceTask = (results, test, yes, no, state) =>
        bind(blockTask(yes, { ...state, changed: null }), a => bind(blockTask(no, { ...usedUp(state, a.state), changed: null }), /** @type {(b: _Left<Block>) => Task<_Choice>} */ (b => {
            const after = usedUp(state, b.state)
            if (a.leaves && b.leaves) { return done({ before: null, made: ['if', results, test, a.made, b.made], state: after, leaves: true, handed: false }) }
            const ends = [a, b].filter(arm => !arm.leaves)
            const ids = idsOf(ends.reduce((ids, arm) => idsWith(ids, fromBottom(arm.state.changed)), /** @type {ReturnType<typeof idsWith>} */ (null)))
                .filter(id => idHas(state.known, id) && idGet(after.left, id) !== 0)
            return bind(fresh(2 * ids.length), first => {
                /** What an arm knows at its end. @type {(arm: _Left<Block>, id: BindingId) => _Lazy} */
                const knownIn = (arm, id) => /** @type {_Lazy} */ (idGet(arm.state.known, id))
                const always = ids.map(id => ends.every(arm => evaluated(knownIn(arm, id))))
                /** @type {(arm: _Left<Block>) => Block} */
                const handing = arm => arm.leaves || ids.length === 0 ? arm.made : yieldingMore(arm.made, ids.flatMap((id, k) => {
                    const lazy = knownIn(arm, id)
                    return always[Number(k)] ? [valueOf(lazy)] : [valueOf(lazy), flagOf(lazy)]
                }))
                const known = ids.reduce((known, id, k) => idSet(known, id,
                    { ...knownIn(ends[0], id), value: first + 2 * k, flag: always[Number(k)] ? null : first + 2 * k + 1 }), state.known)
                const more = ids.flatMap((_, k) => always[Number(k)] ? [first + 2 * k] : [first + 2 * k, first + 2 * k + 1])
                return done({
                    before: null, made: ['if', [...results, ...more], test, handing(a), handing(b)], leaves: false, handed: ids.length !== 0,
                    state: { ...after, known, changed: pushAll(ids, state.changed) },
                })
            })
        })))

    /**
     * A value that chooses between two regions: itself where neither has
     * anything to rewrite, an `if` where they hand on nothing, and otherwise
     * the result of a statement before it.
     *
     * @type {(before: List<Statement>, same: Value, test: Value, yes: Block, no: Block, state: _State) => Task<_Walked<Value>>}
     */
    const chosenTask = (before, same, test, yes, no, state) => bind(fresh(), result => bind(choiceTask([result], test, yes, no, state), choice => {
        const [, , , a, b] = choice.made
        return done(choice.handed ? { before: append(before, [choice.made]), made: ref(result), state: choice.state }
            : { before, made: a === yes && b === no ? same : ['if', test, a, b], state: choice.state })
    }))

    /** A reading of a lazy definition. @type {(id: BindingId, lazy: _Lazy, state: _State) => Task<_Walked<Value>>} */
    const readingTask = (id, lazy, state) => {
        if (evaluated(lazy)) { return done({ before: null, made: valueOf(lazy), state: afterReading(state, id) }) }
        if (lazy.level !== state.level) { return done({ before: null, made: undefined, state: refused(state) }) }
        return bind(copyTask(lazy.initializer, state), copy => bind(fresh(), value => {
            /** The reading, once the value is defined. @type {(before: List<Statement>, state: _State) => Task<_Walked<Value>>} */
            const defined = (before, state) => done({
                before, made: ref(value),
                state: afterReading({ ...state, known: idSet(state.known, id, { ...lazy, value, flag: null }), changed: { top: id, rest: state.changed } }, id),
            })
            return lazy.flag === null
                ? bind(valueTask(copy.made, copy.state), made => defined(append(made.before, [define(value, made.made)]), made.state))
                : bind(choiceTask([value], ref(lazy.flag), yielding(valueOf(lazy)), yielding(copy.made), copy.state), choice => defined([choice.made], choice.state))
        }))
    }

    /** @type {_Visit<Value>} */
    const valueTask = (source, state) => call(() => {
        if (!(source instanceof Array) || state.refused) { return done({ before: null, made: source, state }) }
        switch (source[0]) {
            case 'ref': {
                const [, id] = source
                const lazy = idGet(state.known, id)
                return lazy === undefined ? done({ before: null, made: source, state }) : readingTask(id, lazy, state)
            }
            case 'function': {
                const [, fn] = source
                const given = fn.captures.map(({ value }) => value)
                return bind(valuesTask(given, state), values => done({
                    ...values, made: values.made === given ? source : ['function', { ...fn, captures: fn.captures.map(({ binding }, k) => ({ binding, value: values.made[Number(k)] })) }],
                }))
            }
            case 'block': {
                const [, block] = source
                return bind(blockTask(block, state), b => done(b.made === block ? { ...b, made: source }
                    : b.leaves ? { before: null, made: ['block', b.made], state: usedUp(state, b.state) }
                    : { before: b.made.statements, made: yielded(b.made), state: b.state }))
            }
            case 'if': {
                const [, test, yes, no] = source
                return bind(valueTask(test, state), t => chosenTask(t.before, Object.is(t.made, test) ? source : ['if', t.made, yes, no], t.made, yes, no, t.state))
            }
            case '?:': {
                const [, test, yes, no] = source
                return bind(valueTask(test, state), t => chosenTask(t.before, Object.is(t.made, test) ? source : ['?:', t.made, yes, no], t.made, yielding(yes), yielding(no), t.state))
            }
            case '&&': case '||': case '??': {
                const [tag, left, right] = source
                return bind(valueTask(left, state), l => bind(fresh(), id => {
                    const read = ref(id)
                    const [itself, other] = [yielding(read), yielding(right)]
                    /** @type {Value} */
                    const same = Object.is(l.made, left) ? source : [tag, l.made, right]
                    return bind(chosenTask(null, same, tag === '??' ? nullishTest(read) : read, tag === '||' ? itself : other, tag === '||' ? other : itself, l.state), choice =>
                        done(choice.made === same ? { ...choice, before: l.before } : { ...choice, before: append(append(l.before, [define(id, l.made)]), choice.before) }))
                }))
            }
            default: {
                const operands = operatorOperands(source)
                return bind(valuesTask(operands, state, unskipped(source)), values => done({
                    ...values, made: values.made === operands ? source : mapOperator((_, k) => values.made[Number(k)])(source),
                }))
            }
        }
    })

    /** A loop, whose body starts knowing what is known before it, and reads no more than that. @type {_Loops} */
    const loopTask = (loop, state) => bind(valuesTask(loop.initial, state), initial => bind(blockTask(loop.body, { ...initial.state, level: state.level + 1 }), body => done({
        before: initial.before,
        made: initial.made === loop.initial && body.made === loop.body ? loop : { ...loop, initial: initial.made, body: body.made },
        state: usedUp(initial.state, body.state),
    })))

    /** @type {_Visit<Statement, _Left<Statement | null>>} */
    const statementTask = (source, state) => call(() => {
        switch (source[0]) {
            case 'define': {
                const [, id, value, kind] = source
                return kind === 'lazy' ? done({
                    before: null, made: null, leaves: false,
                    state: { ...state, known: idSet(state.known, id, { initializer: value, reads: readings(value), level: state.level, value: null, flag: null }) },
                }) : bind(valueTask(value, state), v => done({ ...v, made: Object.is(v.made, value) ? source : define(id, v.made), leaves: false }))
            }
            case 'block': {
                const [, results, block] = source
                return bind(blockTask(block, state), /** @type {(b: _Left<Block>) => Task<_Left<Statement | null>>} */ (b => {
                    if (b.made === block || b.leaves) { return done({ ...b, made: b.made === block ? source : ['block', results, b.made] }) }
                    const { statements, exit } = b.made
                    assert(exit[0] === 'yield')
                    return done({ ...b, before: [...statements, ...results.map((id, k) => define(id, exit[1][Number(k)]))], made: null })
                }))
            }
            case 'if': {
                const [, results, test, yes, no] = source
                return bind(valueTask(test, state), t => bind(choiceTask(results, t.made, yes, no, t.state), choice => done({
                    ...choice, before: t.before, made: Object.is(t.made, test) && choice.made[3] === yes && choice.made[4] === no ? source : choice.made,
                })))
            }
            default: {
                const [, loop] = source
                return bind(loopTask(loop, state), l => done({ ...l, made: l.made === loop ? source : ['loop', l.made], leaves: false }))
            }
        }
    })

    /** An exit, and whether it leaves the block. @type {_Visit<Exit, _Left<Exit>>} */
    const exitTask = (source, state) => {
        if (source[0] === 'loop') { return bind(loopTask(source[1], state), l => done({ ...l, made: l.made === source[1] ? source : ['loop', l.made], leaves: true })) }
        const before = exitValues(source)
        return bind(valuesTask(before, state), values => done({ ...values, made: values.made === before ? source : withExitValues(source, values.made), leaves: source[0] !== 'yield' }))
    }

    /** @type {_Blocks} */
    const blockTask = (source, state) => {
        /** @type {(index: number, statements: List<Statement>, state: _State, leaves: boolean) => Task<_Left<Block>>} */
        const next = (index, list, state, leaves) => call(() => index !== source.statements.length
            ? bind(statementTask(source.statements[Number(index)], state), s =>
                next(index + 1, append(list, s.made === null ? s.before : append(s.before, [s.made])), s.state, leaves || s.leaves))
            : bind(exitTask(source.exit, state), exit => {
                const statements = toArray(append(list, exit.before))
                const result = { before: null, state: exit.state, leaves: leaves || exit.leaves }
                return exit.made === source.exit && statements.length === source.statements.length && statements.every((s, k) => s === source.statements[Number(k)])
                    ? done({ ...result, made: source })
                    : bind(tailTask({ statements, exit: exit.made }), made => done({ ...result, made }))
            }))
        return next(0, null, state, false)
    }
    return blockTask
}

/** The loop of a function that only runs it, from its parameters. @type {(fn: Fn) => _Tail | null} */
const tailOf = ({ self, parameters, rest, body: { statements, exit } }) => {
    const [statement] = statements
    if (self === null || statements.length !== 1 || statement[0] !== 'loop' || exit[0] !== 'return') { return null }
    const [, { target, initial, results }] = statement
    const inputs = rest === null ? parameters : [...parameters, rest]
    return results.length === 1 && isRef(exit[2], results[0]) && initial.length === inputs.length && initial.every((value, k) => isRef(value, inputs[Number(k)]))
        ? { self, target, count: parameters.length, rest: rest !== null } : null
}

/** A body with no lazy definition of its own, as `tail` says how it goes on, or itself where the pass leaves it. @type {(tail: _Tail | null) => (body: Block) => Task<Block>} */
const bodyTask = tail => body => bind(fresh(), first => bind(walkOf(first + limit, tail)(body, { known: null, left: ahead(null, body), changed: null, level: 0, refused: false }), ({ made, state }) =>
    done(state.refused ? body : made)))

/** Whether a body defines something lazily, its functions' bodies left to them. */
const defersOwn = someBlock(definesLazily)

/** A function with no lazy definition of its own, which knows itself only where it still reads itself. @type {(fn: Fn) => Rebuilt<Value>} */
const functionTask = fn => bind(bodyTask(tailOf(fn))(fn.body), body => done(ok(/** @type {Value} */ (
    ['function', body === fn.body ? fn : { ...fn, body, self: fn.self !== null && freeBindings(body).includes(fn.self) ? fn.self : null }]))))

const defersAny = foldTree(/** @type {(found: boolean, node: Value | Block) => boolean} */ ((found, node) => found || definesLazily(node)), false)

/** The first number after the index of every loop and function of a tree. */
const afterTargets = foldTree(/** @type {(next: number, node: Value | Block) => number} */ ((next, node) => targetIndices(node).reduce((n, index) => Math.max(n, index + 1), next)), 0)

/** Every body of a module, the innermost first and the module's own last. */
const everyBody = rebuild({
    value: value => value instanceof Array && value[0] === 'function' && defersOwn(value[1].body) ? functionTask(value[1]) : done(ok(value)),
    statement: statement => done(ok(statement)),
    block: block => done(ok(block)),
})

/**
 * What the lowering says of a lazy definition that the pass left: the pass
 * leaves the whole body of a function that it cannot rewrite, so only a
 * function that is lowered is refused for it.
 */
export const leftLazy = 'a lazy definition that a loop evaluates from outside it, that a step after ?. evaluates, or that is read in too many places is not in this slice'

/**
 * A module whose lazy definitions are ordinary, itself where it has none.
 * A body that the pass cannot rewrite keeps its lazy definitions.
 *
 * @type {(root: Block) => Block}
 */
export const withoutLazy = root => !defersAny(root) ? root
    : runFrom(bind(everyBody(root), made => {
        const eager = unwrap(made)
        return defersOwn(eager) ? bodyTask(null)(eager) : done(eager)
    }), Math.max(after(root), afterTargets(root)))[0]
