/**
 * Root-loop reconstruction preserves the existing function boundary only for
 * the canonical invocation layout; aliases introduce no invocation setup.
 *
 * @import { Block, Function as FastFunction, Loop, Value } from '../../../js/ast/types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { aggregateHelper, aggregateWidth, argumentHelper, exitLoops, foldStep, invocationAliases, namesBinding, readsEntryParameters, returningRoot, rootLoopOf, scalarHelper } from './module.f.js'
import { after, collisions } from '../../../js/ast/unique/module.f.js'
import { dedup } from '../../../types/array/module.f.js'

const parameter = 0
const state = 1
const result = 2
const alias = 3
const other = 4
const target = /** @type {const} */ ({ kind: 'function', index: 0 })
const loopTarget = /** @type {const} */ ({ kind: 'loop', index: 0 })

/** @type {Loop} */
const loop = {
    target: loopTarget,
    parameters: [state],
    initial: [['ref', parameter]],
    results: [result],
    body: { statements: [], exit: ['break', loopTarget, [['ref', state]]] },
}

/** @type {(body: Block) => FastFunction} */
const fn = body => ({ target, parameters: [parameter], rest: null, self: null, captures: [], body })

/** @type {(loop: Loop) => FastFunction} */
const root = loop => fn({ statements: [['loop', loop]], exit: ['return', target, ['ref', result]] })

export const proof = {
    // A `ref` to the binding names it; a `ref` to another binding, and a
    // primitive, do not.
    namesBinding: () => {
        assert(namesBinding(['ref', state], state))
        assert(!namesBinding(['ref', other], state))
        assert(!namesBinding(1, state))
    },
    invocationAliases: () => {
        const value = { ...fn({ statements: [], exit: ['yield', []] }), parameters: [parameter, state], self: other, captures: [{ binding: result, value: 1 }] }
        assertStructurallySame(invocationAliases(value, [
            ['define', alias, ['ref', state], 'lazy'],
            ['define', 5, ['ref', result], 'lazy'],
            ['define', 6, ['ref', other], 'lazy'],
        ]), [[parameter], [state, alias]])
        assertStructurallySame(invocationAliases({ ...value, parameters: [] }, []), [])
    },
    entryParameters: () => {
        assertEq(readsEntryParameters(loop, [[parameter, alias]]), false)
        const retained = { ...loop, body: { statements: [], exit: /** @type {Block['exit']} */ (['break', loopTarget, [['ref', parameter]]]) } }
        assertEq(readsEntryParameters(retained, [[parameter, alias]]), true)
        assertEq(rootLoopOf(root(retained)), null)
    },
    helper: () => {
        const captured = { ...loop, body: { ...loop.body, statements: /** @type {Block['statements']} */ ([['define', alias, ['array', [['ref', other], ['ref', other]]], 'required']]) } }
        const helper = scalarHelper(captured)
        assertEq(helper.parameters[0], state)
        assertStructurallySame(helper.captures, [{ binding: other, value: ['ref', other] }])
        assertEq(helper.rest, null)
        assertEq(helper.self, null)
        assert(rootLoopOf(helper) !== null)
    },
    foldStep: () => {
        /** @type {NonNullable<Loop['fold']>} */
        const fold = { source: parameter, active: 5, item: 6 }
        const packed = /** @type {const} */ (7)
        const source = /** @type {Loop} */ ({ ...loop, fold, body: {
            statements: [], exit: ['break', loopTarget, [['+', ['ref', state], ['ref', other]]]],
        } })
        assertEq(rootLoopOf(root(source)), null)
        const step = foldStep(source, packed)
        assertStructurallySame(step.parameters, [fold.active, fold.item, packed])
        assertStructurallySame(step.captures, [{ binding: other, value: ['ref', other] }])
        assertStructurallySame(step.body.statements, [['define', state, ['.', ['ref', packed], 0], 'required']])
        assertStructurallySame(step.body.exit, ['return', step.target, ['array', [true, ['array', [['+', ['ref', state], ['ref', other]]]]]]])
    },
    returningRoot: () => {
        // The function returns the loop's one result at once: each break
        // returns its value, a continue stays, and the loop is the exit.
        const next = /** @type {Block['exit']} */ (['continue', loopTarget, [['+', ['ref', state], 1]]])
        const stop = /** @type {Block['exit']} */ (['break', loopTarget, [['ref', state]]])
        const source = /** @type {Loop} */ ({ ...loop, body: {
            statements: [['if', [], ['ref', other], { statements: [], exit: next }, { statements: [], exit: stop }]],
            exit: ['yield', []],
        } })
        const prefix = /** @type {Block['statements'][number]} */ (['define', alias, ['ref', parameter], 'required'])
        const terminal = returningRoot(fn({ statements: [prefix, ['loop', source]], exit: ['return', target, ['ref', result]] }))
        assert(terminal !== null)
        assertStructurallySame(terminal.body.statements, [prefix])
        assertStructurallySame(terminal.body.exit, ['loop', { ...source, results: [], body: {
            statements: [['if', [], ['ref', other], { statements: [], exit: next }, { statements: [], exit: ['return', target, ['ref', state]] }]],
            exit: ['yield', []],
        } }])
        // Every other shape is left as it is: a function that does not end
        // in its own return of a loop's result, a fold, another count of
        // results, a result that is computed from, and a break inside a
        // value, where no return can stand.
        const inValue = /** @type {Loop} */ ({ ...loop, body: {
            statements: [['define', alias, ['block', { statements: [], exit: stop }], 'required']], exit: next,
        } })
        for (const body of /** @type {readonly Block[]} */ ([
            { statements: [['loop', loop]], exit: ['yield', [['ref', result]]] },
            { statements: [['loop', loop]], exit: ['return', { kind: 'function', index: 1 }, ['ref', result]] },
            { statements: [], exit: ['return', target, ['ref', result]] },
            { statements: [prefix], exit: ['return', target, ['ref', result]] },
            { statements: [['loop', { ...loop, fold: { source: parameter, active: alias, item: other } }]], exit: ['return', target, ['ref', result]] },
            { statements: [['loop', { ...loop, results: [result, other] }]], exit: ['return', target, ['ref', result]] },
            { statements: [['loop', loop]], exit: ['return', target, ['+', ['ref', result], 1]] },
            { statements: [['loop', inValue]], exit: ['return', target, ['ref', result]] },
        ])) {
            assertEq(returningRoot(fn(body)), null)
        }
    },
    exitLoops: () => {
        const next = /** @type {Block['exit']} */ (['continue', loopTarget, [['+', ['ref', state], 1]]])
        const stop = /** @type {Block['exit']} */ (['break', loopTarget, [['ref', state]]])
        /** @type {(stop: Block['exit'], before?: Block['statements']) => Block} */
        const stepping = (stop, before = []) => ({
            statements: [['if', [], ['ref', other], { statements: [], exit: next }, { statements: before, exit: stop }]], exit: ['yield', []],
        })
        const source = /** @type {Loop} */ ({ ...loop, body: stepping(stop) })
        const prefix = /** @type {Block['statements'][number]} */ (['define', alias, ['ref', parameter], 'required'])
        const after = /** @type {Block['statements'][number]} */ (['define', 5, ['+', ['ref', result], 1], 'required'])
        const pair = /** @type {Block['exit']} */ (['return', target, ['array', [['ref', result], ['ref', 5]]]])
        // What follows the loop ends its break, behind a name for the
        // result it reads; what precedes the loop stays, and the loop is
        // the exit.
        const moved = exitLoops(fn({ statements: [prefix, ['loop', source], after], exit: pair }))
        assertStructurallySame(moved.body, { statements: [prefix], exit: ['loop', { ...source, results: [], body: stepping(pair, [['define', result, ['ref', state], 'lazy'], after]) }] })
        // A break supplies a computed value as a required evaluation, read
        // or not; a primitive or a parameter no one reads gets no name; and
        // a name of the loop's body stays where the tail reads its result.
        const local = /** @type {Block['statements'][number]} */ (['define', 9, ['ref', other], 'lazy'])
        const several = /** @type {Loop} */ ({ ...loop, results: [result, 6, 7, 8, 10],
            body: stepping(['break', loopTarget, [['ref', state], ['.', ['ref', other], 'x'], 0, ['ref', state], ['ref', 9]]], [local]) })
        const sum = /** @type {Block['exit']} */ (['throw', ['+', ['ref', result], ['ref', 10]]])
        assertStructurallySame(exitLoops(fn({ statements: [['loop', several]], exit: sum })).body, { statements: [], exit: ['loop', { ...several, results: [], body: stepping(sum, [
            local, ['define', result, ['ref', state], 'lazy'], ['define', 6, ['.', ['ref', other], 'x'], 'required'], ['define', 10, ['ref', 9], 'lazy'],
        ]) }] })
        // The loops are taken from the last to the first: the later loop
        // ends the break of the earlier one. One result returned in an
        // array, and not as it is, moves too.
        const inner = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const wrapped = /** @type {Block['exit']} */ (['return', target, ['array', [['ref', 12]]]])
        const second = /** @type {Loop} */ ({ target: inner, parameters: [11], initial: [['ref', result]], results: [12],
            body: { statements: [], exit: ['break', inner, [['ref', 11]]] } })
        assertStructurallySame(exitLoops(fn({ statements: [['loop', source], ['loop', second]], exit: wrapped })).body, { statements: [], exit: ['loop', { ...source, results: [], body: stepping(
            ['loop', { ...second, results: [], body: { statements: [['define', 12, ['ref', 11], 'lazy']], exit: wrapped } }], [['define', result, ['ref', state], 'lazy']]) }] })
        // An input the loop forwards as it is stays outside it: a name
        // before the loop where the loop reads it, and a name in the break
        // where the tail reads its result.
        const forwarded = /** @type {Block['exit']} */ (['return', target, ['array', [['ref', result], ['ref', 14]]]])
        /** @type {(condition: Value, results: readonly Value[]) => Loop} */
        const forwarding = (condition, results) => ({ ...loop, parameters: [state, 13], initial: [['ref', parameter], ['ref', other]], results: [result, 14], body: {
            statements: [['if', [], condition, { statements: [], exit: ['continue', loopTarget, [['+', ['ref', state], 1], ['ref', 13]]] },
                { statements: [], exit: ['break', loopTarget, results] }]],
            exit: ['yield', []],
        } })
        /** @type {(condition: Value, exit: Block['exit'], names: Block['statements']) => Block['exit']} */
        const kept = (condition, exit, names) => ['loop', { ...loop, results: [], body: {
            statements: [['if', [], condition, { statements: [], exit: ['continue', loopTarget, [['+', ['ref', state], 1]]] }, { statements: names, exit }]], exit: ['yield', []],
        } }]
        const bounded = /** @type {Value} */ (['<', ['ref', state], ['ref', 13]])
        const both = /** @type {readonly Value[]} */ ([['ref', state], ['ref', 13]])
        assertStructurallySame(exitLoops(fn({ statements: [['loop', forwarding(bounded, both)]], exit: forwarded })).body, {
            statements: [['define', 13, ['ref', other], 'lazy']],
            exit: kept(bounded, forwarded, [['define', result, ['ref', state], 'lazy'], ['define', 14, ['ref', other], 'lazy']]),
        })
        const single = /** @type {Block['exit']} */ (['return', target, ['array', [['ref', result]]]])
        assertStructurallySame(exitLoops(fn({ statements: [['loop', forwarding(['ref', alias], both)]], exit: single })).body, {
            statements: [], exit: kept(['ref', alias], single, [['define', result, ['ref', state], 'lazy']]),
        })
        // Every other function is the one it was: no loop, a fold, no break
        // or two, a break a statement walk does not reach, in a value or in
        // a nested loop, the one changing result returned as it is, a name
        // the break alone reads, and an initializer the body defers.
        const inValue = /** @type {Loop} */ ({ ...loop, body: {
            statements: [['define', alias, ['block', { statements: [], exit: stop }], 'required']], exit: next,
        } })
        const nested = /** @type {Loop} */ ({ ...loop, body: { statements: [['loop', { target: inner, parameters: [], initial: [], results: [], body: {
            statements: [['if', [], ['ref', other], { statements: [], exit: stop }, { statements: [], exit: ['break', inner, []] }]], exit: ['yield', []],
        } }]], exit: next } })
        const unread = /** @type {Loop} */ ({ ...loop, results: [result, 6], body: stepping(['break', loopTarget, [['ref', state], ['ref', 9]]], [local]) })
        for (const body of /** @type {readonly Block[]} */ ([
            { statements: [prefix], exit: pair },
            { statements: [['loop', { ...source, fold: { source: parameter, active: alias, item: other } }], after], exit: pair },
            { statements: [['loop', { ...loop, body: { statements: [], exit: next } }], after], exit: pair },
            { statements: [['loop', { ...loop, body: { statements: [['if', [], ['ref', other], { statements: [], exit: stop }, { statements: [], exit: stop }]], exit: ['yield', []] } }], after], exit: pair },
            { statements: [['loop', inValue], after], exit: pair },
            { statements: [['loop', nested], after], exit: pair },
            { statements: [['loop', source]], exit: ['return', target, ['ref', result]] },
            { statements: [['loop', forwarding(bounded, both)]], exit: ['return', target, ['ref', result]] },
            { statements: [['loop', unread]], exit: single },
            { statements: [['define', alias, ['+', ['ref', parameter], 1], 'lazy'], ['loop', source], after], exit: pair },
        ])) {
            const unchanged = fn(body)
            assertEq(exitLoops(unchanged), unchanged)
        }
    },
    argumentHelper: () => {
        // The state is the helper's parameters in declared order, so a
        // continue is already the next call's arguments. Several results
        // are packaged at each break into a binding of the helper's own.
        const next = /** @type {Block['exit']} */ (['continue', loopTarget, [['ref', alias], ['ref', state]]])
        const stop = /** @type {Block['exit']} */ (['break', loopTarget, [['ref', state], ['ref', alias]]])
        const source = /** @type {Loop} */ ({ ...loop, parameters: [state, alias], initial: [1, 2], results: [result, 5], body: {
            statements: [['if', [], ['ref', other], { statements: [], exit: next }, { statements: [], exit: stop }]],
            exit: ['yield', []],
        } })
        const helper = argumentHelper(source, 0x100)
        assertStructurallySame(helper.parameters, [state, alias])
        assertEq(helper.rest, null)
        assertEq(helper.self, null)
        assertEq(helper.target.index, loopTarget.index)
        assertStructurallySame(helper.captures, [{ binding: other, value: ['ref', other] }])
        assertStructurallySame(helper.body.exit, ['return', helper.target, ['ref', 0x100]])
        const statement = helper.body.statements[0]
        assert(statement[0] === 'loop')
        const packed = statement[1]
        assertEq(packed.target, loopTarget)
        assertStructurallySame(packed.parameters, [state, alias])
        assertStructurallySame(packed.initial, [['ref', state], ['ref', alias]])
        assertStructurallySame(packed.results, [0x100])
        const decision = packed.body.statements[0]
        assert(decision[0] === 'if')
        assertEq(decision[3].exit, next)
        assertStructurallySame(decision[4].exit, ['break', loopTarget, [['array', [['ref', state], ['ref', alias]]]]])
        // by default after every binding the loop declares or reads
        assertStructurallySame(argumentHelper(source).body.exit, ['return', helper.target, ['ref', after({ statements: [['loop', source]], exit: ['yield', []] })]])
        // One result is returned as it is, from the loop's own body.
        const single = /** @type {Loop} */ ({ ...source, results: [result], body: { statements: [], exit: ['break', loopTarget, [['ref', alias]]] } })
        const direct = argumentHelper(single)
        assertStructurallySame(direct.parameters, [state, alias])
        assertStructurallySame(direct.body.exit, ['return', direct.target, ['ref', result]])
        const kept = direct.body.statements[0]
        assert(kept[0] === 'loop')
        assertEq(kept[1].body, single.body)
        assertStructurallySame(kept[1].results, [result])
    },
    aggregateHelper: () => {
        // The source's indices coincide, as a proof's fixture may; the
        // helper's invocation input, state and result are bindings of its
        // own, numbered from where the caller says.
        const first = 5
        const second = 6
        const local = 7
        const definition = /** @type {const} */ (['define', local, ['array', [['ref', second], ['ref', state], ['ref', first], ['ref', second]]], 'required'])
        const source = /** @type {Loop} */ ({ ...loop, parameters: [state, alias], initial: [1, 2], results: [result, other],
            body: { statements: [definition], exit: ['break', loopTarget, [['ref', local], ['ref', alias]]] } })
        const helper = aggregateHelper(source, 0x100)
        const packed = rootLoopOf(helper)
        assert(packed !== null)
        assertEq(helper.parameters.length, 1)
        assertEq(helper.rest, null)
        assertEq(helper.self, null)
        assertEq(helper.target.index, loopTarget.index)
        assertEq(packed.target, loopTarget)
        assertEq(packed.parameters.length, 1)
        assertEq(packed.results.length, 1)
        const identities = /** @type {const} */ ([helper.parameters[0], packed.parameters[0], packed.results[0]])
        assertEq(dedup(identities).length, 3)
        assertStructurallySame(identities.map(identity => identity), [0x100, 0x101, 0x102])
        assertEq(aggregateWidth, 3)
        for (const identity of identities) {
            assert(!source.parameters.includes(identity))
            assert(!source.results.includes(identity))
        }
        assertStructurallySame(helper.captures, [{ binding: second, value: ['ref', second] }, { binding: first, value: ['ref', first] }])
        assertEq(helper.captures[0].binding, second)
        assertEq(helper.captures[1].binding, first)
        assertStructurallySame(packed.initial, [['ref', helper.parameters[0]]])
        assertStructurallySame(helper.body.exit, ['return', helper.target, ['ref', packed.results[0]]])
        assertStructurallySame(packed.body.statements.slice(0, 2), [
            ['define', state, ['.', ['ref', packed.parameters[0]], 0], 'required'],
            ['define', alias, ['.', ['ref', packed.parameters[0]], 1], 'required'],
        ])
        assertEq(packed.body.statements[2], definition)
        assertStructurallySame(packed.body.exit, ['break', loopTarget, [['array', [['ref', local], ['ref', alias]]]]])
        // by default after every binding the loop declares or reads
        const another = aggregateHelper(source)
        assert(another.target !== helper.target)
        assert(another.parameters[0] !== helper.parameters[0])
        assertEq(another.parameters[0], after({ statements: [['loop', source]], exit: ['yield', []] }))
    },
    // A loop whose bindings are apart gets a helper whose own three are
    // apart from them and from each other; numbered from a number the loop
    // already has, as the helper once copied one, they collide.
    helperBindingsAreItsOwn: () => {
        const outer = 0
        const count = 1
        const total = 2
        const sum = 3
        const local = 4
        const source = /** @type {Loop} */ ({ target: loopTarget, parameters: [count, total], initial: [0, 0], results: [sum],
            body: { statements: [['define', local, ['+', ['ref', count], ['ref', outer]], 'required']], exit: ['break', loopTarget, [['ref', local]]] } })
        const helper = aggregateHelper(source)
        assertStructurallySame(collisions(['function', helper]), [])
        assertStructurallySame([helper.parameters[0], ...(rootLoopOf(helper)?.parameters ?? []).map(binding => binding)], [5, 6])
        assertStructurallySame(collisions(['function', aggregateHelper(source, 1)]), [1, 2])
    },
    aggregateResultSignatures: () => {
        // Every normal result is an aggregate, including zero and one result;
        // the state and result signatures are independent.
        for (const values of /** @type {readonly (readonly Value[])[]} */ ([[], [7], [1, ['array', [2]], 3]])) {
            const source = /** @type {Loop} */ ({ ...loop, parameters: [], initial: [], results: values.map((_, index) => index),
                body: { statements: [], exit: ['break', loopTarget, values] } })
            const helper = aggregateHelper(source)
            const packed = rootLoopOf(helper)
            assert(packed !== null)
            assertEq(packed.body.statements.length, 0)
            assertEq(helper.captures.length, 0)
            assertStructurallySame(packed.body.exit, ['break', loopTarget, [['array', values]]])
        }
    },
    aggregateDeepRegions: () => {
        /** @type {Block} */
        let region = { statements: [], exit: ['break', loopTarget, []] }
        for (let depth = 0; depth < 20_000; depth += 1) {
            region = { statements: [['block', [], region]], exit: ['continue', loopTarget, []] }
        }
        const packed = rootLoopOf(aggregateHelper({ ...loop, parameters: [], initial: [], results: [], body: region }))
        assert(packed !== null)
        let nested = packed.body
        for (let depth = 0; depth < 20_000; depth += 1) {
            assertStructurallySame(nested.exit, ['continue', loopTarget, [['array', []]]])
            const statement = nested.statements[0]
            assert(statement[0] === 'block')
            nested = statement[2]
        }
        assertStructurallySame(nested.exit, ['break', loopTarget, [['array', []]]])
    },
    aggregateStatementRegions: () => {
        const local = 5
        const nestedTarget = /** @type {const} */ ({ kind: 'function', index: 0 })
        const nested = /** @type {Value} */ (['function', { target: nestedTarget, parameters: [], rest: null, self: null, captures: [],
            body: { statements: [], exit: ['return', nestedTarget, 9] } }])
        const definition = /** @type {const} */ (['define', local, nested, 'required'])
        const yielded = /** @type {Block['exit']} */ (['yield', []])
        const thrown = /** @type {Block['exit']} */ (['throw', 'failure'])
        const inner = /** @type {Loop} */ ({ ...loop, target: { kind: 'loop', index: 0 } })
        const innerStatement = /** @type {const} */ (['loop', inner])
        const source = /** @type {Loop} */ ({ ...loop, body: {
            statements: [definition,
                ['block', [], { statements: [['if', [], true,
                    { statements: [], exit: ['break', loopTarget, [7]] },
                    { statements: [], exit: thrown }]], exit: yielded }],
                ['if', [], false, { statements: [], exit: ['continue', loopTarget, [8]] }, { statements: [], exit: yielded }],
                innerStatement,
            ], exit: ['continue', loopTarget, [['ref', state]]],
        } })
        const packed = rootLoopOf(aggregateHelper(source))
        assert(packed !== null)
        assertEq(packed.body.statements[1], definition)
        const block = packed.body.statements[2]
        assert(block[0] === 'block')
        assertEq(block[2].exit, yielded)
        const conditional = block[2].statements[0]
        assert(conditional[0] === 'if')
        assertStructurallySame(conditional[3].exit, ['break', loopTarget, [['array', [7]]]])
        assertEq(conditional[4].exit, thrown)
        const next = packed.body.statements[3]
        assert(next[0] === 'if')
        assertStructurallySame(next[3].exit, ['continue', loopTarget, [['array', [8]]]])
        assertEq(next[4].exit, yielded)
        assertEq(packed.body.statements[4], innerStatement)
        assertStructurallySame(packed.body.exit, ['continue', loopTarget, [['array', [['ref', state]]]]])
    },
    aggregateTransferBoundaries: () => {
        const anotherLoop = /** @type {const} */ ({ kind: 'loop', index: loopTarget.index })
        // Escaping transfers retain their target and payload for the resolver
        // to refuse; function/value boundaries are not silently retargeted.
        for (const exit of /** @type {readonly Block['exit'][]} */ ([
            ['yield', [1]], ['throw', 'failure'], ['return', target, 2],
            ['break', anotherLoop, [3]], ['continue', anotherLoop, [4]],
        ])) {
            const packed = rootLoopOf(aggregateHelper({ ...loop, body: { statements: [], exit } }))
            assert(packed !== null)
            assertEq(packed.body.exit, exit)
        }
        const operand = /** @type {Value} */ (['block', { statements: [], exit: ['break', loopTarget, [6]] }])
        const definition = /** @type {const} */ (['define', alias, operand, 'required'])
        const packed = rootLoopOf(aggregateHelper({ ...loop, body: { statements: [definition], exit: ['break', loopTarget, [1]] } }))
        assert(packed !== null)
        assertEq(packed.body.statements[1], definition)
    },
    canonical: () => {
        assert(rootLoopOf(root(loop)) === loop)
        const aliased = { ...loop, initial: /** @type {readonly Value[]} */ ([['ref', other]]) }
        assert(rootLoopOf(fn({
            statements: [
                ['define', alias, ['ref', parameter], 'required'],
                ['define', other, ['ref', alias], 'lazy'],
                ['loop', aliased],
            ],
            exit: ['return', target, ['ref', result]],
        })) === aliased)
        // Captures and retained self stay on the existing function, unchanged.
        assert(rootLoopOf({ ...root(loop), self: other, captures: [{ binding: alias, value: 1 }] }) === loop)
    },
    invocationLayout: () => {
        assertEq(rootLoopOf({ ...root(loop), parameters: [] }), null)
        assertEq(rootLoopOf({ ...root(loop), rest: other }), null)
        const pair = {
            ...loop,
            parameters: [state, alias],
            initial: /** @type {readonly Value[]} */ ([['ref', parameter], 0]),
        }
        assertEq(rootLoopOf(root(pair)), null)
        assertEq(rootLoopOf(root({ ...loop, parameters: [], initial: [] })), null)
        assertEq(rootLoopOf(root({ ...loop, results: [result, other] })), null)
        for (const value of /** @type {readonly Value[]} */ ([0, ['array', []], ['ref', other], ['ref', parameter + 1_000]])) {
            assertEq(rootLoopOf(root({ ...loop, initial: [value] })), null)
        }
    },
    establishedAliases: () => {
        const self = 5
        const selfAlias = 6
        const captureAlias = 7
        const captureAliasAgain = 8
        const value = {
            ...fn({
                statements: [
                    ['define', selfAlias, ['ref', self], 'lazy'],
                    ['define', captureAlias, ['ref', other], 'lazy'],
                    ['define', captureAliasAgain, ['ref', captureAlias], 'lazy'],
                    ['define', alias, ['ref', parameter], 'lazy'],
                    ['loop', { ...loop, initial: [['ref', alias]] }],
                ],
                exit: ['return', target, ['ref', result]],
            }),
            self,
            captures: [{ binding: other, value: /** @type {Value} */ (['array', []]) }],
        }
        assert(rootLoopOf(value) === value.body.statements.at(-1)?.[1])
        // Established captures and self are not the current invocation input.
        for (const binding of [selfAlias, captureAliasAgain]) {
            assertEq(rootLoopOf({ ...value, body: { ...value.body, statements: [...value.body.statements.slice(0, -1), ['loop', { ...loop, initial: [['ref', binding]] }]] } }), null)
        }
    },
    resultProcessing: () => {
        assertEq(rootLoopOf(fn({ statements: [], exit: ['return', target, 0] })), null)
        assertEq(rootLoopOf(fn({ statements: [['define', result, 0, 'required']], exit: ['return', target, ['ref', result]] })), null)
        assertEq(rootLoopOf(fn({ statements: [['loop', loop], ['define', alias, ['+', ['ref', result], 1], 'required']], exit: ['return', target, ['ref', alias]] })), null)
        assertEq(rootLoopOf(fn({ statements: [['loop', loop]], exit: ['yield', [['ref', result]]] })), null)
        assertEq(rootLoopOf(fn({ statements: [['loop', loop]], exit: ['return', { kind: 'function', index: target.index }, ['ref', result]] })), null)
        for (const value of /** @type {readonly Value[]} */ ([0, ['array', []], ['ref', other]])) {
            assertEq(rootLoopOf(fn({ statements: [['loop', loop]], exit: ['return', target, value] })), null)
        }
    },
    oneTimeSetup: () => {
        const empty = /** @type {Block} */ ({ statements: [], exit: ['yield', []] })
        assertEq(rootLoopOf(fn({ statements: [['block', [], empty], ['loop', loop]], exit: ['return', target, ['ref', result]] })), null)
        for (const value of /** @type {readonly Value[]} */ ([0, ['array', []], ['ref', other]])) {
            assertEq(rootLoopOf(fn({ statements: [['define', alias, value, 'required'], ['loop', loop]], exit: ['return', target, ['ref', result]] })), null)
        }
    },
}
