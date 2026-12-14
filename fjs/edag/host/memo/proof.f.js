/**
 * What the memo executor over host values answers, each claim beside
 * Amnesia's answer to the same graph: the same value wherever sharing does
 * not decide it, and both answers pinned where it does. The fixtures are
 * written as evaluated EDAG and taken to host values.
 *
 * @import { Exp } from '../../types.ts'
 * @import { EdagValue } from '../../value/types.ts'
 * @import { Value, Values, Object as HostObject, Function as HostFunction } from '../types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { vm } from '../amnesia/module.f.js'
import { analysis, identityAnalysis } from '../../analysis/module.f.js'
import { eachWith, memo, invoke } from './module.f.js'
import { noBoolean, noIn } from '../operations/module.f.js'
import runtimeEdag from '../../../js/runtime/gen.edag.js'
import { read } from '../property/module.f.js'
import { call } from '../call/module.f.js'
import { toEdag } from '../module.f.js'
import { fromEdag } from '../fixture/module.f.js'
import { generate } from '../../../types/array/module.f.js'

const context = /** @type {const} */ ({ frame: [], args: [10, 20] })

/** @param {Exp} e */
const result = e => memo(assertOk(analysis(e)))(context)

/** @param {Exp} e */
const value = e => assertOk(result(e))

/** @type {(e: Exp) => unknown} */
const run = e => value(e)

/** @type {(e: Exp) => unknown} */
const oracle = e => assertOk(vm(context)(e))

/** The same answer as amnesia, where sharing does not decide it. @type {(e: Exp) => void} */
const agrees = e => { assertStructurallySame(run(e), oracle(e)) }

/** @type {(e: Exp, expected: unknown) => void} */
const eq = (e, expected) => { assertEq(run(e), expected) }

/** An operand that throws when evaluated, so a case can claim "not evaluated" by passing. @type {Exp} */
const boom = ['.', null, 'x']

/** `[]`, a constructor: shared, its identity is what the model preserves. @type {Exp} */
const s = ['[]', [1]]

/** @type {(v: unknown) => readonly any[]} */
const array = v => /**@type {any}*/(v)

/** Call a function; this proof adapter never exposes a runtime function. @type {(v: Value, args?: Values) => Value} */
const apply = (v, args = []) => assertOk(call(v, args, invoke))

/** The common runtime, loaded without a runtime as its bootstrap requires. */
const commonRuntime = () => /** @type {HostObject} */ (assertOk(read(vm(context)(/** @type {Exp} */ (/** @type {unknown} */ (runtimeEdag))), 'runtime')))

/** A method supplied by the common runtime, interpreted with memoization. @type {(e: Exp) => unknown} */
const runWithRuntime = e => assertOk(memo(assertOk(analysis(e)))({ ...context, runtime: commonRuntime() }))

/** @type {(v: Value) => Values} */
const elements = v => /** @type {Values} */ (v)

/** The throw, written out as evaluated EDAG, is `expected`. @type {(e: Exp, expected?: EdagValue) => void} */
const fails = (e, expected = ['undefined']) => assertStructurallySame(toEdag(assertError(result(e))), expected)

export const proof = /** @type {const} */ ({
    eachWith: {
        shared: () => {
            // one invocation: a node two roots share is one value, and a
            // failure between them stops neither
            /** @type {Exp} */
            const c = ['[]', []]
            const [a, failed, b] = eachWith(undefined, 1_000)([], [c, ['.', null, 'x'], ['[]', [c]]])
            assertError(failed)
            const [item] = /** @type {readonly unknown[]} */ (assertOk(b))
            assert(assertOk(a) === item)
        },
        count: () => {
            // two steps between three roots: the third has none
            const [a, b, c] = eachWith(undefined, 2)([], [['[]', []], ['[]', []], ['[]', []]])
            assertOk(a)
            assertOk(b)
            assertError(c)
        },
        callWithNothingLeft: () => {
            // the function and the call take the two steps, and the call is not made
            /** @type {Exp} */
            const f = ['=>', 0, [], 5]
            const [made, call] = eachWith(undefined, 2)([], [f, ['()', f, []]])
            assertOk(made)
            assertError(call)
            // with a third it is
            assertEq(assertOk(eachWith(undefined, 3)([], [f, ['()', f, []]])[1]), 5)
        },
        tailLoop: () => {
            // `const forever = () => forever()` ends with the count
            /** @type {Exp} */
            const forever = ['=>', 0, [], ['()', ['self'], []]]
            assertError(eachWith(undefined, 1_000)([value(forever)], [['()', ['frame', 0], []]])[0])
        },
        conditionalTail: () => {
            // `const forever = () => true ? forever() : 0`: the arm a
            // conditional selects is a tail met with whatever is left, with
            // none too, and the loop ends with the count however small
            /** @type {Exp} */
            const forever = ['=>', 0, [], ['?:', true, ['()', ['self'], []], 0]]
            for (const steps of [1, 2, 3, 4, 5, 1_000]) {
                assertError(eachWith(undefined, steps)([value(forever)], [['()', ['frame', 0], []]])[0])
            }
        },
        groupTailLoop: () => {
            // `const a = () => b(); const b = () => a()`: the calls of a
            // group's members spend one count between them
            /** @type {Exp} */
            const a = ['fn', ['group', [], [[0, ['()', ['self', 1], []]], [0, ['()', ['self', 0], []]]]], 0]
            assertError(eachWith(undefined, 1_000)([value(a)], [['()', ['frame', 0], []]])[0])
            // and one that ends is answered: `const c = () => d(); const d = () => 5`
            /** @type {Exp} */
            const c = ['fn', ['group', [], [[0, ['()', ['self', 1], []]], [0, 5]]], 0]
            assertEq(assertOk(eachWith(undefined, 1_000)([value(c)], [['()', ['frame', 0], []]])[0]), 5)
        },
        recursion: () => {
            // `const more = () => 1 + more()` ends with the count or the depth
            /** @type {Exp} */
            const more = ['=>', 0, [], ['+', 1, ['()', ['self'], []]]]
            assertError(eachWith(undefined, 1_000)([value(more)], [['()', ['frame', 0], []]])[0])
        },
        depth: () => {
            // `const down = n => n === 0 ? 0 : 1 + down(n - 1)`: ten deep is
            // answered, a thousand deep is not, whatever steps are left
            /** @type {Exp} */
            const down = ['=>', 1, [], ['?:', ['===', ['arg', 0], 0], 0, ['+', 1, ['()', ['self'], [['-', ['arg', 0], 1]]]]]]
            const run = eachWith(undefined, 1_000_000)
            assertEq(assertOk(run([value(down)], [['()', ['frame', 0], [10]]])[0]), 10)
            assertError(run([value(down)], [['()', ['frame', 0], [1_000]]])[0])
        },
        spent: () => {
            // what a call takes is taken from the roots after it
            /** @type {Exp} */
            const down = ['=>', 1, [], ['?:', ['===', ['arg', 0], 0], 0, ['+', 1, ['()', ['self'], [['-', ['arg', 0], 1]]]]]]
            /** @type {Exp} */
            const call = ['()', ['frame', 0], [10]]
            /** @type {Exp} */
            const after = ['[]', []]
            const enough = eachWith(undefined, 1_000)([value(down)], [call, after])
            assertOk(enough[0])
            assertOk(enough[1])
            // the call alone takes more than twenty steps
            const [first, second] = eachWith(undefined, 20)([value(down)], [call, after])
            assertError(first)
            assertError(second)
        },
        helper: () => {
            // a helper is answered as it is anywhere
            assertEq(assertOk(eachWith(undefined, 1_000)([], [['()', ['entry'], [['{}', [[':', 'a', 7]]], 'a']]])[0]), 7)
        },
        callback: () => {
            // a member function calls back within what was left: `[1, 2].map(x => x + 1)`
            // is answered, and `[1].map(() => forever())` ends
            /** @type {Exp} */
            const mapped = ['.', ['[]', [1, 2]], 'map', ['|()', [['=>', 1, [], ['+', ['arg', 0], 1]]]]]
            assertStructurallySame(assertOk(eachWith(commonRuntime(), 100_000)([], [mapped])[0]), [2, 3])
            // and the same inside a function that is called: `(() => [1, 2].map(x => x + 1))()`
            assertStructurallySame(
                assertOk(eachWith(commonRuntime(), 100_000)([], [['()', ['=>', 0, [], mapped], []]])[0]),
                [2, 3])
            /** @type {Exp} */
            const forever = ['=>', 0, [], ['()', ['self'], []]]
            /** @type {Exp} */
            const endless = ['.', ['[]', [1]], 'map', ['|()', [['=>', 0, [['frame', 0]], ['()', ['frame', 0], []]]]]]
            assertError(eachWith(commonRuntime(), 100_000)([value(forever)], [endless])[0])
        },
        staticFunction: () => {
            // a static function's body is the runtime's, run within the count
            const keys = eachWith(commonRuntime(), 100_000)([], [['()', ['Object.keys'], [['{}', [[':', 'a', 1]]]]]])[0]
            assertStructurallySame(assertOk(keys), ['a'])
        },
    },
    wideGroup: () => {
        // Member indices have no byte-sized cut-off.
        const members = generate(257, index => /** @type {const} */ ([0, index]))
        const selected = /** @type {const} */ (['fn', ['group', [], members], 256])
        eq(['()', selected, []], 256)
        assertEq(oracle(['()', selected, []]), 256)
    },
    functionGroups: () => {
        // Both methods capture one object, call each other with their own
        // arity, and return the same functions the enclosing program sees.
        const group = /** @type {const} */ (['group', [['{}', []]], [
            [1, ['?:', ['arg', 0], ['self', 1], ['frame', 0]]],
            [0, ['self', 0]],
        ]])
        const a = /** @type {const} */ (['fn', group, 0])
        const b = /** @type {const} */ (['fn', group, 1])
        /** @type {Exp} */
        const check = ['[]', [
            ['===', ['()', a, [true]], b],
            ['===', ['()', b, []], a],
            ['===', ['()', a, []], ['()', ['()', b, []], [false]]],
            ['!==', a, b],
            ['.', a, 'length'], ['.', b, 'length'], ['typeof', a],
        ]]
        const expected = /** @type {const} */ ([true, true, true, true, 1, 0, 'function'])
        assertStructurallySame(run(check), expected)
        assertStructurallySame(oracle(check), expected)
        // Read through a call returning the two members. Recomputing the
        // call for either projection would create a second group.
        const make = /** @type {const} */ (['=>', 0, [], ['[]', [a, b]]])
        const pair = /** @type {const} */ (['()', make, []])
        const peer = /** @type {const} */ (['===', ['()', ['.', pair, 0], [true]], ['.', pair, 1]])
        assertEq(run(peer), true)
        assertEq(oracle(peer), true)
    },
    // The entry check is the runtime's to answer, and this executor is
    // given none: the operator is refused by name, as its node specifies.
    inWithoutRuntime: () => {
        assertEq(assertError(result(['in', 'x', ['{}', []]])), noIn)
    },
    // An invocation's runtime reaches a member call in the module and in
    // every function it calls, as `amnesia`'s does.
    runtime: () => {
                const runtime = /** @type {HostObject} */ (fromEdag(['{}', [[':', 'dot', ['=>', 2, [], ['?:', ['===', ['arg', 1], 'startsWith'], ['()', ['=>', 1, [], ['=>', 0, [['arg', 0]], ['frame', 0]]], [['arg', 0]]], ['undefined']]]]]]))
        /** @type {Exp} */
        const nested = ['()', ['=>', 0, [], ['.', 'abc', 'startsWith', ['|()', ['b']]]], []]
        const run = memo(assertOk(analysis(nested)))
        assertEq(assertOk(run({ args: [], runtime })), 'abc')
        assertEq(assertError(run({ args: [] })), undefined)
        // the callee before the arguments, as in `amnesia`: a `dot` that
        // throws fails the call before an argument that would
                const throwing = /** @type {HostObject} */ (fromEdag(['{}', [[':', 'dot', ['=>', 2, [], ['throw', 'resolving']]]]]))
        const argued = memo(assertOk(analysis(['.', 'abc', 'slice', ['|()', [['throw', 'evaluated']]]])))
        assertEq(assertError(argued({ args: [], runtime: throwing })), 'resolving')
        assertEq(assertError(argued({ args: [], runtime })), 'evaluated')
    },
    // `Object.is` under memoization: the runtime's body in a function the
    // module calls, a function returning it read twice as one value, and
    // the named failure without a runtime, as `amnesia`'s.
    objectIs: () => {
                const runtime = /** @type {HostObject} */ (fromEdag(['{}', [[':', 'static', ['=>', 1, [['{}', [[':', 'Object.is', ['=>', 2, [], ['===', ['arg', 0], ['arg', 1]]]]]]], ['()', ['entry'], [['frame', 0], ['arg', 0]]]]]]]))
        /** @type {Exp} */
        const nested = ['()', ['=>', 0, [], ['()', ['Object.is'], [1, 1]]], []]
        const run = memo(assertOk(analysis(nested)))
        assertEq(assertOk(run({ args: [], runtime })), true)
        assertEq(assertError(run({ args: [] })), 'no binding for the static Object.is')
        /** @type {Exp} */
        const f = ['=>', 0, [], ['Object.is']]
        const twice = memo(assertOk(analysis(['===', ['()', f, []], ['()', f, []]])))
        assertEq(assertOk(twice({ args: [], runtime })), true)
        // the built-in, not its body: its name's text, the body's length
        const text = memo(assertOk(analysis(['[]', [['String', ['Object.is']], ['.', ['Object.is'], 'length']]])))
        assertStructurallySame(assertOk(text({ args: [], runtime })), ['function is() { [native code] }', 2])
    },
    // `self` under memoization: the invoked function, the one node reused
    // across a body's shared reads, agreeing with the amnesia oracle
    self: () => {
        /** @type {Exp} */
        const fact = ['=>', 1, [], ['?:', ['<', ['arg', 0], 2], 1, ['*', ['arg', 0], ['()', ['self'], [['-', ['arg', 0], 1]]]]]]
        eq(['()', fact, [5]], 120)
        agrees(['()', ['=>', 0, [], ['===', ['self'], ['self']]], []])
        agrees(['()', ['=>', 1, [], ['?:', ['arg', 0], ['()', ['=>', 0, [['self']], ['()', ['frame', 0], [0]]], []], 'base']], [1]])
    },
    // A call in tail position is made in the invocation's place rather than
    // inside it, so a chain of them holds one set of host frames however
    // long: the loop template runs more rounds than the host stack holds
    // frames, which a recursion of host calls could not. Every tail
    // position carries it — an arm, a comma's last operand, a logical
    // operator's right operand — through a bare, an optional and a method
    // call alike; a call a step continues is made where it stands.
    tailCalls: () => {
        /** @type {(n: number) => Exp} */
        const rounds = n => ['()', ['=>', 1, [], ['?:', ['<', ['arg', 0], n], ['()', ['self'], [['+', ['arg', 0], 1]]], ['arg', 0]]], [0]]
        eq(rounds(10_000), 10_000)
        agrees(rounds(100))
        // mutual recursion, each function the other's argument
        /** @type {(base: boolean) => Exp} */
        const parity = base => ['=>', 2, [], ['?:', ['===', ['arg', 0], 0], base, ['()', ['arg', 1], [['-', ['arg', 0], 1], ['self']]]]]
        eq(['()', parity(true), [10_001, parity(false)]], false)
        /** @type {Exp} */
        const o = ['{}', [[':', 'step', ['=>', 2, [], ['?:', ['<', ['arg', 0], 1_000], ['.', ['arg', 1], 'step', ['|()', [['+', ['arg', 0], 1], ['arg', 1]]]], ['arg', 0]]]]]]
        eq(['.', o, 'step', ['|()', [0, o]]], 1_000)
        eq(['()', ['=>', 1, [], ['?:', ['<', ['arg', 0], 1_000], ['?.()', ['self'], [['+', ['arg', 0], 1]]], ['arg', 0]]], [0]], 1_000)
        eq(['()', ['=>', 1, [], ['?:', ['<', ['arg', 0], 1_000], [',', [['arg', 0], ['()', ['self'], [['+', ['arg', 0], 1]]]]], ['arg', 0]]], [0]], 1_000)
        eq(['()', ['=>', 1, [], ['&&', ['<', ['arg', 0], 1_000], ['||', false, ['??', null, ['()', ['self'], [['+', ['arg', 0], 1]]]]]]], [0]], false)
        // the step after a call step continues from the call's value
        eq(['?.', ['{}', [[':', 'f', ['=>', 0, [], ['{}', [[':', 'x', 7]]]]]]], 'f', ['|()', [], ['|.', 'x']]], 7)
        // a tail call's failures are the call's: a callee that is not a
        // function, and a body that throws
        fails(['()', ['=>', 0, [], ['()', 1, []]], []])
        fails(['()', ['=>', 0, [], ['()', ['=>', 0, [], ['throw', 'inner']], []]], []], 'inner')
    },
    // The model: one node reached twice is one value. Amnesia gives two
    // arrays and `false`; this executor gives one and `true`, which is
    // JavaScript's answer for `const s = [1]; [s, s]`.
    shared: () => {
        const r = array(run(['[]', [s, s]]))
        assert(r[0] === r[1])
        const a = array(oracle(['[]', [s, s]]))
        assert(a[0] !== a[1])
        eq(['===', s, s], true)
        assertEq(oracle(['===', s, s]), false)
        // Three edges, one value.
        const t = array(run(['[]', [s, s, s]]))
        assert(t[0] === t[1] && t[1] === t[2])
    },
    // Two accesses merged by the analysis are one value: `a[0]` twice over
    // `a = [{}]` is the same object twice, as it is in JavaScript.
    merged: () => {
        /** @type {Exp} */
        const a = ['[]', [['{}', []]]]
        const r = array(run(['[]', [['.', a, 0], ['.', a, 0]]]))
        assert(r[0] === r[1])
    },
    // A lazy operand is evaluated only when demanded: a shared node reached
    // only through untaken lazy positions is never evaluated, and one
    // demanded through two taken positions is evaluated once.
    lazy: () => {
        assertStructurallySame(run(['[]', [['&&', false, boom], ['||', true, boom], ['??', 0, boom]]]), [false, true, 0])
        eq(['?:', true, 7, boom], 7)
        // The language's own failure node is a lazy operand like any other.
        eq(['?:', true, 7, ['throw', 1]], 7)
        const r = array(run(['[]', [['&&', true, s], ['||', false, s], ['?:', false, 0, s]]]))
        assert(r[0] === r[1] && r[1] === r[2])
        // A step past a failed guard is not taken, so its operand is not demanded.
        eq(['?.', null, 'f', ['|()', boom]], undefined)
    },
    // Where a logical operator's left value decides the result, the result
    // is that exact value, identity included, and the right operand is never
    // evaluated; where it does not, the result is the right operand's.
    lazyVocabulary: () => {
        /** Each left value, whether it is truthy, and whether it is nullish. @type {readonly (readonly [Exp, boolean, boolean])[]} */
        const lefts = [
            [null, false, true], [['undefined'], false, true], [false, false, false], [0, false, false], [-0, false, false],
            [NaN, false, false], ['', false, false], [true, true, false], [1, true, false], ['a', true, false], [1n, true, false],
            [['[]', []], true, false], [['{}', []], true, false], [['=>', 0, [], 1], true, false],
        ]
        for (const [left, truthy, nullish] of lefts) {
            for (const [tag, decides] of /** @type {const} */ ([['&&', !truthy], ['||', truthy], ['??', !nullish]])) {
                const both = value(['[]', [left, [tag, left, decides ? boom : 7]]])
                assert(both instanceof Array, both)
                const [established, answered] = both
                assert(decides ? Object.is(answered, established) : answered === 7, [tag, left])
            }
        }
        // a body's selected arm that its test established is that value,
        // not another evaluation of it
        /** @type {Exp} */
        const test = ['<', ['arg', 0], 1]
        eq(['()', ['=>', 1, [], ['?:', test, 7, test]], [5]], false)
    },
    // A body's slots are per call: a constructor inside is fresh per call
    // and one within a call, and a body's `args` and frame slots are its own.
    body: () => {
        /** @type {Exp} */
        const inner = ['[]', []]
        const f = value(['=>', 0, [5], ['[]', [inner, inner, ['rest'], ['frame', 0]]]])
        const first = elements(apply(f, [1]))
        const second = elements(apply(f, [2]))
        assert(first[0] === first[1])
        assert(first[0] !== second[0])
        assertStructurallySame(first[2], [1])
        assertEq(first[3], 5)
        // A body inside a body, each its own scope: the inner closure's
        // constructor is fresh per inner call, whichever outer call made it.
        const g = value(['=>', 0, [], ['=>', 0, [], ['[]', [inner, inner]]]])
        const h = apply(g)
        const x = elements(apply(h))
        assert(x[0] === x[1] && x[0] !== elements(apply(h))[0])
        // A primitive body is its value and opens no invocation, as a
        // primitive program is its value: no slot is built for either.
        assertEq(apply(value(['=>', 0, [], 5])), 5)
        eq(5, 5)
    },
    // Wherever sharing does not decide the value, the answer is amnesia's:
    // every operation once through both executors over one graph.
    // An invocation keeps its first values in a list and the rest in a
    // reference map. A node shared early and one shared late are each one
    // value, read again from where it was kept, and a node met for the
    // first time past the list is looked for in the map and not found.
    keptValues: () => {
        /** @type {readonly Exp[]} */
        const many = generate(17, i => ['[]', [i]])
        /** @type {Exp} */
        const late = ['[]', ['late']]
        const fn = value(['=>', 0, [], ['[]', [...many, late, late, many[0], many[16]]]])
        const items = array(apply(fn))
        assertEq(items.length, 21)
        assertEq(items[17], items[18])
        assertEq(items[0], items[19])
        assertEq(items[16], items[20])
        assert(items[0] !== items[1])
        assertStructurallySame(items[17], ['late'])
        assertStructurallySame(items[16], [16])
        // a second invocation keeps nothing of the first
        assert(array(apply(fn))[17] !== items[17])
    },
    // The defaults of a function's optional parameters, as amnesia takes
    // them: at the call, in order, where the argument is `undefined`.
    optional: () => {
        // `(a, b = a + 1, ...r) => [a, b, r]`
        /** @type {Exp} */
        const f = ['=>', 1, [], ['[]', [['arg', 0], ['arg', 1], ['rest']]], [['+', ['arg', 0], 1]]]
        agrees(['()', f, [1]])
        agrees(['()', f, [1, ['undefined'], 3]])
        agrees(['()', f, [1, null]])
        agrees(['()', f, [1, 2, 3, 4]])
        agrees(['.', f, 'length'])
        assertStructurallySame(run(['()', f, [1]]), [1, 2, []])
        // `(a, b = null.x) => a` fails at the call that leaves `b` out
        /** @type {Exp} */
        const t = ['=>', 1, [], ['arg', 0], [boom]]
        fails(['()', t, [6]])
        eq(['()', t, [6, 0]], 6)
        // a node an entry and the body both hold is a node of each scope:
        // `(a = [1]) => [a, [1]]` over one `[1]` answers two arrays
        const both = array(run(['()', ['=>', 0, [], ['[]', [['arg', 0], s]], [s]], []]))
        assert(both[0] !== both[1])
        // a member of a group, called by its sibling
        agrees(['()', ['fn', ['group', [], [[0, ['arg', 0], [5]], [0, ['()', ['self', 0], []]]]], 1], []])
        // counted, as a closed node is evaluated ahead: the default is
        // taken, and a call the body leaves is made with what is left
        /** @type {Exp} */
        const counted = ['=>', 0, [], ['()', ['=>', 0, [], ['arg', 0], [7]], []], [1]]
        assertEq(assertOk(eachWith(undefined, 1_000)([], [['()', counted, []]])[0]), 7)
        assertError(eachWith(undefined, 2)([], [['()', counted, []]])[0])
    },
    agrees: () => {
        agrees(1)
        agrees(['+', ['*', 2, 3], ['-', 1]])
        agrees(['[]', [1, ['...', ['[]', [2, 3]]], ['{}', [[':', 'a', ['String', 4]], ['...', ['{}', [[':', 'b', ['undefined']]]]]]]]])
        agrees(['.', ['args'], 1])
        agrees(['()', ['=>', 0, [['{}', [[':', 'x', 1]]]], ['.', ['frame', 0], 'x']], []])
        agrees(['()', ['entry'], [['{}', [[':', 'k', 9]]], 'k']])
        agrees(['()', ['Object.entries'], [['{}', [[':', 'k', 9], [':', '0', ['undefined']]]]]])
        agrees([',', [1, ['!', 0]]])
        agrees(['?.', ['undefined'], 'x', ['|.', 'y']])
        agrees(['()', ['=>', 0, [], ['.', ['rest'], 0]], [7]])
        agrees(['.', ['[]', [42]], 'at', ['|?.()', [0], ['|.', 'toFixed', ['|()', [1]]]]])
        agrees(['?.()', ['=>', 0, [], ['{}', [[':', 'y', 3]]]], [], ['|.', 'y']])
        agrees(['typeof', ['&&', 1, 'a']])
    },
    operations: () => {
        for (const tag of /** @type {const} */ (['+', '-', '*', '/', '%', '**', '&', '|', '^', '<<', '>>', '>>>', '<', '<=', '>', '>=', '===', '!=='])) {
            agrees([tag, 6, 2])
        }
        for (const tag of /** @type {const} */ (['!', 'typeof', 'String', 'Number', 'BigInt', '~', '+', '-'])) { agrees([tag, '2']) }
        agrees(['instanceof', ['[]', [1]], 'Array'])
        agrees(['instanceof', ['{}', []], 'Array'])
        agrees(['instanceof', ['&&', 1, null], 'Array'])
        agrees(['+', ['[]', [1, 2]], ['{}', []]])
        agrees(['+', ['{}', [[':', 'valueOf', ['=>', 0, [], 3]]]], 2])
        agrees(['()', ['entry'], [['[]', [7]], 0]])
        agrees(['.', ['[]', [7]], ['Number', '0']])
        eq([',', []], undefined)
        eq(['??', null, 4], 4)
        eq(['||', 0, 5], 5)
        assertEq(run(['===', ['args'], ['args']]), true)
        // the same where the table keeps the two reads two nodes: one
        // array per invocation, not one per node read
        assertEq(assertOk(memo(assertOk(identityAnalysis(['===', ['args'], ['args']])))(context)), true)
        // Lists beginning with '#' are ordinary data, never table references.
        assertStructurallySame(apply(value(['=>', 0, [], ['[]', ['#', 42]]])), ['#', 42])
    },
    booleanRuntime: () => {
        const runtime = commonRuntime()
        const options = /** @type {const} */ ({ ...context, runtime })
        /** @type {readonly (readonly [Exp, boolean])[]} */
        const cases = [
            [['Boolean', ['undefined']], false],
            [['Boolean', 0n], false],
            [['Boolean', ['{}', []]], true],
            [['Boolean', ['=>', 0, [], 0]], true],
            [['()', ['=>', 1, [], ['Boolean', ['arg', 0]]], [0]], false],
            [['()', ['=>', 1, [], ['Boolean', ['arg', 0]]], [1]], true],
        ]
        for (const [expression, expected] of cases) {
            assertEq(assertOk(memo(assertOk(analysis(expression)))(options)), expected)
            assertEq(assertOk(vm(options)(expression)), expected)
        }
        assertEq(assertError(result(['Boolean', 0])), noBoolean)
        assertEq(assertError(result(['Boolean', ['throw', 'operand']])), 'operand')
    },
    // The empty reference map under memoization: one node is one map, so
    // a `const` naming it is the empty map wherever it is read, and a read
    // of it answers that same map.
    referenceMap: () => {
        /** @type {Exp} */
        const empty = ['refMap']
        /** @type {Exp} */
        const key = ['{}', []]
        /** @type {Exp} */
        const later = ['.', ['()', empty, [key, 7]], 1]
        assertStructurallySame(runWithRuntime(['[]', [
            ['.', ['()', later, [key]], 0],
            ['===', ['.', ['()', empty, [key]], 1], empty],
            ['===', later, empty],
            ['.', ['()', later, [['{}', []]]], 0],
            ['.', ['()', empty, [key]], 0],
        ]]), [7, true, false, undefined, undefined])
        // no runtime is asked for one
        assertEq(/** @type {HostFunction} */ (value(empty))()[0], 'refMap')
    },
    chains: () => {
        /** @type {Exp} */
        const identity = ['=>', 1, [], ['arg', 0]]
        /** @type {Exp} */
        const obj = ['{}', [[':', 'f', identity], [':', 'nothing', ['undefined']]]]
        eq(['?.', obj, 'f', ['|()', [7]]], 7)
        eq(['.', obj, 'f', ['|?.()', [8]]], 8)
        eq(['.', obj, 'nothing', ['|?.()', [['throw', 1]]]], undefined)
        eq(['?.', obj, 'nothing', ['|?.()', [['throw', 1]], ['|.', 'x']]], undefined)
        eq(['?.()', ['undefined'], [['throw', 1]]], undefined)
        eq(['?.()', identity, [9]], 9)
        eq(['?.()', ['=>', 0, [], identity], [], ['|()', [10]]], 10)
        eq(['?.', ['{}', [[':', 'x', ['{}', [[':', 'y', 11]]]]]], 'x', ['|.', 'y']], 11)
        eq(['?.', obj, 'f', ['|!()', [12]]], 12)
        fails(['?.', null, 'f', ['|!()', [['throw', 13]]]], 13)
        fails(['?.()', null, [], ['|.', 'f', ['|!()', []]]])
        fails(['.', null, 'f', ['|()', [['throw', 14]]]])
        fails(['?.', obj, 'nothing', ['|.', 'x']])
        // Own properties shadow builtins even when their value is undefined.
        eq(['.', ['{}', [[':', 'toString', ['undefined']]]], 'toString', ['|?.()', [['throw', 1]]]], undefined)
        eq(['.', ['{}', [[':', 'toString', ['=>', 0, [], 'own']]]], 'toString', ['|()', []]], 'own')
        // the `entry` helper: a function, called as one and read as one,
        // and a fresh one wherever the node is established
        eq(['()', ['entry'], [['{}', [[':', 'k', 9]]], 'k']], 9)
        eq(['()', ['entry'], [['[]', [7, 8]], 1]], 8)
        eq(['()', ['entry'], [['[]', [7, 8]], 'length']], undefined)
        eq(['()', ['entry'], [['{}', [[':', '1', 42]]], ['{}', [[':', 'toString', ['=>', 0, [], '1']]]]]], 42)
        eq(['.', ['entry'], 'length'], 2)
        eq(['typeof', ['entry']], 'function')
        eq(['()', ['entry'], [['entry'], 'length']], undefined)
        eq(['()', ['hasEntry'], [['{}', [[':', 'k', 9]]], 'k']], true)
        eq(['()', ['hasEntry'], [['[]', [7, 8]], 'length']], false)
        eq(['.', ['hasEntry'], 'length'], 2)
        // an intrinsic, `slice`: the member call on its first argument with
        // the rest — a string's, an array's, an own property's — of `length`
        // `3`, fresh per node
        eq(['()', ['slice'], ['abcdef', 1, 3]], 'bc')
        eq(['()', ['slice'], ['abcdef', 4]], 'ef')
        assertStructurallySame(run(['()', ['slice'], [['[]', [7, 8, 9]], 1, 2]]), [8])
        eq(['()', ['slice'], [['{}', [[':', 'slice', ['=>', 0, [], 'own']]]], 0, 1]], 'own')
        eq(['.', ['slice'], 'length'], 3)
        eq(['typeof', ['slice']], 'function')
        eq(['===', ['slice'], ['slice']], false)
        eq(['()', ['charCodeAt'], ['abc', 1]], 0x62)
        eq(['.', ['charCodeAt'], 'length'], 2)
        eq(['===', ['entry'], ['entry']], false)
        eq(['()', ['=>', 0, [], ['===', ['entry'], ['entry']]], []], false)
        const helper = /** @type {Exp} */ (['entry'])
        eq(['===', helper, helper], true)
        assertStructurallySame(runWithRuntime(['.', ['[]', [1, 2]], 'map', ['|()', [['entry']]]]), [undefined, undefined])
        eq(['String', ['entry']], '($0,$1)=>{const $2=Object.getOwnPropertyDescriptor($0,$1);return $2?.enumerable?$2.value:undefined;}')
        fails(['.', ['{}', [[':', 'toString', 0]]], 'toString', ['|()', []]])
        // `length` is own and not enumerable: no entry, no member name and
        // no function, so a call through it throws, optional or not — the
        // runtime's `dot` is asked for admitted member names alone
        fails(['.', ['[]', [1]], 'length', ['|()', []]])
        fails(['.', ['[]', [1]], 'length', ['|?.()', []]])
        fails(['.', 'ab', 'length', ['|?.()', []]])
        fails(['.', ['=>', 0, [], 1], 'length', ['|?.()', []]])
        eq(['.', ['[]', [2, 3]], 'at', ['|()', [1]]], 3)
        // `Object.entries`: a function no body defines, called and read as
        // one, and one function however often the node is established,
        // its every answer fresh
        const entries = /** @type {(a: Exp) => Exp} */ (a => ['()', ['Object.entries'], [a]])
        assertStructurallySame(run(entries(['{}', [[':', 'b', 1], [':', '1', ['undefined']]]])), [['1', undefined], ['b', 1]])
        assertStructurallySame(run(entries(['[]', [7, 8]])), [['0', 7], ['1', 8]])
        assertStructurallySame(run(entries('ab')), [['0', 'a'], ['1', 'b']])
        assertStructurallySame(run(entries(1n)), [])
        assertStructurallySame(run(entries(['Object.entries'])), [])
        assertStructurallySame(runWithRuntime(['.', ['[]', ['ab']], 'map', ['|()', [['Object.entries']]]]), [[['0', 'a'], ['1', 'b']]])
        eq(['.', ['Object.entries'], 'length'], 1)
        eq(['typeof', ['Object.entries']], 'function')
        eq(['===', ['Object.entries'], ['Object.entries']], true)
        eq(['()', ['=>', 0, [], ['===', ['Object.entries'], ['Object.entries']]], []], true)
        eq(['===', entries(['[]', []]), entries(['[]', []])], false)
        eq(['String', ['Object.entries']], 'function entries() { [native code] }')
        fails(entries(null))
        fails(['()', ['Object.entries'], []])
    },
    failures: () => {
        /** @type {Exp} */
        const thrown = ['throw', 42]
        /** @type {Exp} */
        const numberFailure = ['{}', [[':', 'valueOf', ['=>', 0, [], thrown]]]]
        /** @type {Exp} */
        const keyFailure = ['{}', [[':', 'toString', ['=>', 0, [], ['throw', 43]]]]]
        fails(['+', numberFailure, 1], 42)
        fails(['+', 1, numberFailure], 42)
        fails(['.', ['{}', []], ['Number', numberFailure]], 42)
        fails(['{}', [[':', keyFailure, ['throw', 44]]]], 43)
        fails(['{}', [[':', thrown, ['throw', 44]]]], 42)
        fails(['{}', [[':', 'x', thrown]]], 42)
        fails(['{}', [['...', thrown]]], 42)
        fails(['[]', [['...', 1], thrown]])
        fails(['[]', [thrown]], 42)
        fails(['=>', 0, [thrown], ['throw', 44]], 42)
        fails(['()', thrown, [['throw', 44]]], 42)
        fails(['()', 0, [thrown]], 42)
        fails(['()', 0, []])
        fails([',', [thrown, ['throw', 44]]], 42)
        fails(['throw', thrown], 42)
        fails(['()', ['entry'], [null, 'a']])
        fails(['()', ['entry'], [['{}', []], ['{}', [[':', 'toString', ['=>', 0, [], ['throw', 'key']]]]]]], 'key')
        fails(['+', 1n, 2])
        fails(['/', 1n, 0n])
        // Caller-supplied represented values, including thrown containers,
        // retain identity rather than being decoded and reconstructed.
        /** @type {Exp} */
        const payload = ['{}', [[':', 'message', 'original']]]
        const thrownPayload = memo(assertOk(analysis(['throw', ['.', ['args'], 0]])))({ args: [payload] })
        assertEq(thrownPayload[0], 'error')
        assertEq(thrownPayload[1], payload)
    },
    callbackFailures: () => {
        /** @type {Exp} */
        const payload = ['{}', [[':', 'message', 'callback failure']]]
        const invocation = /** @type {const} */ ({ args: [payload], runtime: commonRuntime() })
        /** @type {Exp} */
        const callback = ['=>', 0, [['.', ['args'], 0]], ['throw', ['frame', 0]]]
        for (const method of ['map', 'reduce', 'toSorted']) {
            // Each VM constructs the callback, captures the supplied value,
            // and carries its failure through the method and outer operand.
            /** @type {Exp} */
            const explicit = ['+', 0, ['.', ['[]', [1, 2]], method, ['|()', [callback]]]]
            for (const result of [
                memo(assertOk(analysis(explicit)))(invocation),
                vm({ ...invocation, frame: [] })(explicit),
            ]) { assertEq(assertError(result), payload) }

            /** @type {Exp} */
            const implicit = ['+', 0, ['.', ['[]', [1, 2]], method, ['|()', [0]]]]
            for (const result of [
                memo(assertOk(analysis(implicit)))(invocation),
                vm({ ...invocation, frame: [] })(implicit),
            ]) { assertError(result) }
        }
    },
    throw: {
        // A frame slot read outside a function is refused before anything
        // runs, as `rest` is: a module has no frame.
        frameInModule: () => run(['frame', 0]),
        // Amnesia's throws are this executor's: a demanded lazy operand that throws, throws.
        forced: () => run(['&&', true, boom]),
        nullishBase: () => run(['.', ['undefined'], 'x']),
        // Other canonical operators force their operands: comparison,
        // arithmetic and bitwise, one from each other corner of `op2`.
        eagerComparison: () => run(['===', 1, boom]),
        eagerArithmetic: () => run(['*', 1, boom]),
        eagerBitwise: () => run(['&', 1, boom]),
    },
})
