/**
 * A `for…of` helper dissolves into its loop where every reading of its
 * shape holds; where one fails, the tree is answered as it was given.
 *
 * @import { BindingId, Block, Capture, Function as FastFunction, Statement, Value } from '../../../../js/ast/types.ts'
 */

import { assert, assertEq, assertNotNullish, assertOk, assertStructurallySame } from '../../../../asserts/module.f.js'
import { checked, identityAnalysis } from '../../../analysis/module.f.js'
import { fromAnalysis } from '../../module.f.js'
import { _sourceLoops } from '../loops/module.f.js'
import { _sourceGraph } from '../loops/proof.f.js'
import { mapValues } from '../../../../js/ast/control/module.f.js'
import { ends, forOfLoopOf } from '../../../../js/ast/loop/for_of/module.f.js'
import { after, collisions } from '../../../../js/ast/unique/module.f.js'
import { ref } from './fold.f.js'
import { _sourceForOf, forOfLoops } from './module.f.js'
import { array, define, yielding } from './testlib.f.js'

const given = 0
const items = 1
const helper = 2
const input = 3
const state = 4
const answer = 5
const held = 6
const cursor = 7
const total = 8
const sum = 9
const other = 10
const kept = 11
/** @type {number} */
const more = 12
const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
const owner = /** @type {const} */ ({ kind: 'function', index: 1 })
const outer = /** @type {const} */ ({ kind: 'function', index: 2 })

const guard = define(items, ['if', ['instanceof', ref(given), 'Array'], yielding(ref(given)), yielding(array([['...', ref(given)]]))])

/** @type {Value} */
const access = ['.', ref(held), ['Number', ref(cursor)]]

/** @type {Value} */
const advance = ['+', ref(cursor), 1]

/** The parts of a helper that adds each item to a total, and of its use. */
const whole = {
    /** @type {readonly Statement[]} */
    projections: [define(total, ['.', ref(state), 1]), define(cursor, ['.', ref(state), 0])],
    /** @type {Value} */
    test: ['<', ref(cursor), ['.', ref(held), 'length']],
    /** @type {readonly Statement[]} */
    round: [define(sum, ['+', ref(total), access])],
    /** @type {Block['exit']} */
    next: ['continue', target, [array([advance, ref(sum)])]],
    /** @type {Block['exit']} */
    stop: ['break', target, [array([ref(total)])]],
    /** @type {readonly Capture[]} */
    captures: [{ binding: held, value: ref(items) }],
    /** @type {Partial<FastFunction>} */
    signature: {},
    /** @type {readonly BindingId[]} */
    results: [answer],
    /** @type {readonly BindingId[]} */
    parameters: [state],
    /** @type {readonly Statement[]} */
    before: [],
    /** @type {readonly Statement[]} */
    between: [],
    /** @type {Value} */
    argument: array([0, 0]),
    /** @type {(call: Value) => Block} */
    use: call => yielding(['.', call, 0]),
}

/** @type {(parts: typeof whole) => Value} */
const helperOf = ({ projections, test, round, next, stop, captures, signature, results, parameters }) => ['function', {
    target: owner, parameters: [input], rest: null, self: null, captures, body: {
        statements: [['loop', { target, parameters, initial: [ref(input)], results, body: {
            statements: [...projections, ['if', [], test, { statements: round, exit: next }, { statements: [], exit: stop }]],
            exit: ['yield', []],
        } }]],
        exit: ['return', owner, ref(answer)],
    },
    ...signature,
}]

/** A block that makes the helper and uses it once. @type {(change?: Partial<typeof whole>) => Block} */
const blockOf = (change = {}) => {
    const parts = { ...whole, ...change }
    const { statements, exit } = parts.use(['()', ref(helper), [parts.argument]])
    return { statements: [...parts.before, guard, define(helper, helperOf(parts)), ...parts.between, ...statements], exit }
}

/** The loop a block's guard is followed by. @type {(block: Block, index?: number) => NonNullable<ReturnType<typeof forOfLoopOf>>} */
const loopOf = (block, index = 0) => assertNotNullish(forOfLoopOf(block, index))

/** A block no helper of which dissolves. @type {(block: Block) => void} */
const stays = block => assertEq(_sourceForOf(block), block)

/** The tree the writer hands on for a source. @type {(source: string) => Block} */
const sourceBlock = source => assertOk(_sourceLoops(fromAnalysis(assertOk(checked(assertOk(identityAnalysis(_sourceGraph(source))))))))

/** The body of the function a module's source exports. @type {(source: string) => Block} */
const exported = source => {
    const { exit } = _sourceForOf(sourceBlock(source))
    assert(exit[0] === 'yield')
    const value = exit[1][0]
    assert(value instanceof Array && value[0] === 'function')
    return value[1].body
}

export const proof = /** @type {const} */ ({
    // The guard, the loop of the count and the total, and the result where
    // the answer was read.
    dissolves: () => {
        const made = _sourceForOf(blockOf())
        assertEq(made.statements.length, 2)
        const loop = loopOf(made)
        assertStructurallySame([loop.source, loop.variables, loop.initial, loop.item], [ref(given), [total], [0], null])
        assertStructurallySame(made.exit, ['yield', [ref(loop.results[0])]])
        assertStructurallySame(loop.body, { statements: [define(sum, ['+', ref(total), ['.', ref(items), ['Number', ref(cursor)]]])], exit: ['yield', [ref(sum)]] })
        assertEq(collisions(made).length, 0)
    },
    // The answer under a name, read by position; a definition that only
    // names a result is that result, and one the helper leaves unread goes.
    named: () => {
        const made = _sourceForOf(blockOf({ use: call => ({ statements: [define(other, call), define(kept, ['.', ref(other), 0])], exit: ['yield', [ref(kept)]] }) }))
        assertEq(made.statements.length, 2)
        assertStructurallySame(loopOf(made).results, [kept])
        const none = { projections: [whole.projections[1]], round: [define(sum, access)], next: /** @type {Block['exit']} */ (['continue', target, [array([advance])]]),
            stop: /** @type {Block['exit']} */ (['break', target, [array([])]]), argument: array([0]) }
        const unread = _sourceForOf(blockOf({ ...none, use: call => ({ statements: [define(other, call)], exit: ['yield', [1]] }) }))
        assertEq(unread.statements.length, 2)
        assertEq(loopOf(unread).item, sum)
        stays(blockOf({ use: call => ({ statements: [define(other, call)], exit: ['yield', [ref(other)]] }) }))
        stays(blockOf({ use: yielding }))
        stays(blockOf({ ...none, use: yielding }))
    },
    // The state at entry is written at the call or held by what the call
    // names; what held nothing else goes, and what is still read stays.
    entry: () => {
        const local = _sourceForOf(blockOf({ before: [define(other, array([0, ref(given)]))] , argument: ref(other) }))
        assertEq(local.statements.length, 3)
        assertStructurallySame(loopOf(local, 1).initial, [['.', ref(other), 1]])
        const spent = _sourceForOf(blockOf({ before: [define(other, array([0, 1]))], argument: ref(other) }))
        assertEq(spent.statements.length, 2)
        assertStructurallySame(loopOf(spent).initial, [1])
        /** @type {Block} */
        const module = { statements: [define(other, array([0, 1])), define(kept, array([0, 2]))], exit: ['yield', [['function', {
            target: outer, parameters: [given], rest: null, self: null, captures: [{ binding: answer, value: ref(other) }, { binding: sum, value: ref(kept) }],
            body: blockOf({ argument: ref(answer), round: [define(sum, ['+', ['+', ref(total), access], ['()', ref(given), [ref(sum)]]])] }),
        }]]] }
        const { statements, exit } = _sourceForOf(module)
        assertStructurallySame(statements, [define(kept, array([0, 2]))])
        assert(exit[0] === 'yield')
        const made = exit[1][0]
        assert(made instanceof Array && made[0] === 'function')
        assertStructurallySame(made[1].captures, [{ binding: sum, value: ref(kept) }])
        assertStructurallySame(loopOf(made[1].body).initial, [1])
        // with no variable, the answer is an empty array a capture may hold
        const empty = _sourceForOf(blockOf({
            before: [define(other, array([]))], captures: [...whole.captures, { binding: kept, value: ref(other) }],
            projections: [whole.projections[1]], round: [define(sum, access)], next: ['continue', target, [array([advance])]],
            stop: ['break', target, [ref(kept)]], argument: array([0]), use: call => ({ statements: [define(total, call)], exit: ['yield', [1]] }),
        }))
        assertEq(empty.statements.length, 2)
        assertEq(loopOf(empty).variables.length, 0)
        for (const argument of /** @type {readonly Value[]} */ ([ref(given), array([0]), array([0, ['...', ref(given)]]), array([1, 0])])) { stays(blockOf({ argument })) }
        stays(blockOf({ use: () => yielding(['.', ['()', ref(helper), [whole.argument, 1]], 0]) }))
        stays(blockOf({ use: () => yielding(['.', ['()', ref(helper), [['...', whole.argument]]], 0]) }))
    },
    // A group's member takes a peer as the peer's own binding; a call
    // handed the peer names nothing behind it.
    peers: () => {
        /** @type {Block} */
        const block = { statements: [define(other, ['function', {
            group: [other], target: outer, parameters: [], rest: null, self: null, captures: [{ binding: other, value: ref(other) }],
            body: { statements: [], exit: ['return', outer, ['()', ref(given), [ref(other)]]] },
        }])], exit: ['yield', [ref(other)]] }
        stays(block)
    },
    // A variable no round changes is read as its value at entry, under one
    // definition where that value is not established.
    unchanged: () => {
        const parts = { projections: [...whole.projections, define(other, ['.', ref(state), 2])], round: [define(sum, ['+', ['+', ref(total), access], ref(other)])],
            next: /** @type {Block['exit']} */ (['continue', target, [array([advance, ref(sum), ref(other)])]]),
            stop: /** @type {Block['exit']} */ (['break', target, [array([ref(total), ref(other)])]]),
            use: /** @type {(call: Value) => Block} */ (call => ({ statements: [define(kept, call)], exit: ['yield', [array([['.', ref(kept), 0], ['.', ref(kept), 1]])]] })) }
        const read = _sourceForOf(blockOf({ ...parts, argument: array([0, 0, ref(given)]) }))
        const loop = loopOf(read)
        assertStructurallySame(loop.variables, [total])
        assertStructurallySame(loop.body.statements, [define(sum, ['+', ['+', ref(total), ['.', ref(items), ['Number', ref(cursor)]]], ref(given)])])
        assertStructurallySame(read.exit, ['yield', [array([ref(loop.results[0]), ref(given)])]])
        // Where statements keep their place, made initial values are defined in the order of the state tuple,
        // a changed variable's before an unchanged one's.
        const first = /** @type {Value} */ (['()', ref(given), [1]])
        const second = /** @type {Value} */ (['()', ref(given), [2]])
        const placed = forOfLoops(blockOf({ ...parts, argument: array([0, first, second]) }))
        const [, made, unchangedMade, placedLoop, ...rest] = placed.statements
        assert(made?.[0] === 'define' && unchangedMade?.[0] === 'define' && placedLoop?.[0] === 'loop' && rest.length === 0)
        assertStructurallySame([made[2], unchangedMade], [first, define(other, second)])
        assertStructurallySame(placedLoop[1].initial, [0, ref(made[1])])
        const defined = _sourceForOf(blockOf({ ...parts, argument: array([0, 0, array([])]) }))
        assertStructurallySame(defined.statements[0], define(other, array([])))
        assertStructurallySame(defined.exit, ['yield', [array([ref(loopOf(defined, 1).results[0]), ref(other)])]])
    },
    // A round that is a decision of its ends dissolves with each of them:
    // a variable one end changes is one, and a variable no end changes is
    // read as its value at entry.
    decision: () => {
        /** @type {(next: readonly Value[], statements?: readonly Statement[]) => Block} */
        const arm = (next, statements = []) => ({ statements, exit: ['continue', target, [array(next)]] })
        /** @type {(then: Block, otherwise: Block) => Partial<typeof whole>} */
        const deciding = (then, otherwise) => ({ round: [['if', [], ['<', access, 0], then, otherwise]], next: ['yield', []] })
        const made = _sourceForOf(blockOf(deciding(arm([advance, ref(total)]), arm([advance, ref(sum)], whole.round))))
        assertEq(made.statements.length, 2)
        const loop = loopOf(made)
        assertStructurallySame(loop.variables, [total])
        assertStructurallySame(ends(target)(loop.body).map(end => end.exit), [['continue', target, [ref(total)]], ['continue', target, [ref(sum)]]])
        assertStructurallySame(made.exit, ['yield', [ref(loop.results[0])]])
        const read = _sourceForOf(blockOf({
            ...deciding(arm([advance, ref(total), ref(other)]), arm([advance, ref(more), ref(other)], [...whole.round, define(more, ['+', ref(sum), ref(other)])])),
            projections: [...whole.projections, define(other, ['.', ref(state), 2])], stop: ['break', target, [array([ref(total), ref(other)])]],
            argument: array([0, 0, ref(given)]), use: call => ({ statements: [define(kept, call)], exit: ['yield', [array([['.', ref(kept), 0], ['.', ref(kept), 1]])]] }),
        }))
        const left = loopOf(read)
        assertStructurallySame(left.variables, [total])
        assertStructurallySame(ends(target)(left.body).map(end => [end.statements.at(-1), end.exit]),
            [[undefined, ['continue', target, [ref(total)]]], [define(more, ['+', ref(sum), ref(given)]), ['continue', target, [ref(more)]]]])
        assertStructurallySame(read.exit, ['yield', [array([ref(left.results[0]), ref(given)])]])
        // an arm that leaves the loop keeps the helper
        stays(blockOf(deciding({ statements: [], exit: ['break', target, [array([ref(total)])]] }, arm([advance, ref(sum)], whole.round))))
    },
    // A helper is one loop over one state array, each position read once.
    helper: () => {
        const [first, second] = whole.projections
        for (const change of /** @type {readonly Partial<typeof whole>[]} */ ([
            { signature: { parameters: [input, other] } },
            { signature: { rest: other } },
            { signature: { body: yielding(1) } },
            { signature: { body: { statements: [guard], exit: ['yield', []] } } },
            { parameters: [] },
            { results: [] },
            { next: ['yield', []] },
            { next: ['continue', { kind: 'loop', index: 0 }, [array([advance, ref(sum)])]] },
            { next: ['continue', target, [ref(sum)]] },
            { next: ['continue', target, [array([advance, ['...', ref(sum)]])]] },
            { next: ['continue', target, [array([advance]), ref(sum)]] },
            { stop: ['break', { kind: 'loop', index: 0 }, [array([ref(total)])]] },
            { stop: ['break', target, [ref(total)]] },
            { projections: [] },
            { projections: [second, define(total, ['.', ref(state), 0])] },
            { projections: [first, second, ['if', [], true, yielding(1), yielding(1)]] },
            { round: [define(sum, ['+', ref(state), access])] },
            { captures: [{ binding: held, value: ['array', []] }] },
            { test: true },
        ])) {
            stays(blockOf(change))
        }
        const made = blockOf()
        const last = made.statements[1]
        assert(last[0] === 'define')
        stays({ ...made, statements: [guard, ['define', helper, last[2], 'lazy']] })
        const fn = last[2]
        assert(fn instanceof Array && fn[0] === 'function')
        const loop = fn[1].body.statements[0]
        assert(loop[0] === 'loop')
        for (const body of /** @type {readonly Block[]} */ ([{ statements: [], exit: ['yield', []] }, { statements: [guard], exit: ['yield', []] }])) {
            stays({ ...made, statements: [guard, define(helper, ['function', { ...fn[1], body: { ...fn[1].body, statements: [['loop', { ...loop[1], body }]] } }])] })
        }
    },
    // The helper is called once, whenever its block gets there, after its
    // guard, with definitions alone between them.
    call: () => {
        for (const use of /** @type {readonly ((call: Value) => Block)[]} */ ([
            () => yielding(1),
            call => yielding(['?:', ref(given), ['.', call, 0], 1]),
            call => yielding(['block', yielding(['.', call, 0])]),
            call => yielding(array([['.', call, 0], ref(helper)])),
            call => ({ statements: [['define', other, ['.', call, 0], 'lazy']], exit: ['yield', [1]] }),
            call => ({ statements: [define(other, ref(items))], exit: ['yield', [['.', call, 0]]] }),
        ])) {
            stays(blockOf({ use }))
        }
        stays(blockOf({ between: [['if', [], true, yielding(1), yielding(1)]] }))
        const made = blockOf()
        stays({ statements: [made.statements[1], define(other, ['.', ['()', ref(helper), [whole.argument]], 0]), guard], exit: ['yield', [ref(other)]] })
        const reached = _sourceForOf(blockOf({ between: [define(other, 1)], use: call => yielding(['+', ref(other), ['.', call, 0]]) }))
        assertStructurallySame(reached.statements[0], define(other, 1))
        assertStructurallySame(reached.exit, ['yield', [['+', ref(other), ref(loopOf(reached, 1).results[0])]]])
        stays(blockOf({ round: [...whole.round, ['if', [], true, { statements: [], exit: ['return', owner, 1] }, { statements: [], exit: ['yield', []] }]] }))
    },
    nanReachesAStableTree: () => {
        const tree = yielding(array([NaN]))
        assertStructurallySame(_sourceForOf(tree), tree)
    },
    fold: () => {
        const tree = sourceBlock('export default xs => { let total = 0; for (const x of xs) { total = total + x } return total }')
        assert(tree.exit[0] === 'yield')
        const fn = tree.exit[1][0]
        assert(fn instanceof Array && fn[0] === 'function')
        const block = fn[1].body
        assert(block.exit[0] === 'return')
        const projection = block.exit[2]
        assert(projection instanceof Array && projection[0] === '.')
        const fold = projection[1]
        assert(fold instanceof Array && fold[0] === 'tryFold')
        const source = ref(fn[1].parameters[0])
        const local = after(tree)
        /** Apply the same callbacks to the given source and state. @type {(source: Value, state: Value, prefix?: readonly Statement[]) => Block} */
        const using = (source, state, prefix = []) => {
            const mapped = mapValues(value => value === fold ? ['tryFold', fold[1], fold[2], source, state] : value)(block)
            return { ...mapped, statements: [...mapped.statements, ...prefix] }
        }
        // Another reader of the shared step keeps its own closure and bindings.
        const iteration = fold[1]
        assert(iteration instanceof Array && iteration[0] === 'function')
        const shared = iteration[1].captures[0].value
        /** @type {Block} */
        const retained = { ...block, exit: ['return', fn[1].target, array([projection, shared])] }
        stays(retained)
        const simple = loopOf(_sourceForOf(block))
        assertStructurallySame(simple.source, source)
        assertStructurallySame(simple.initial, [0])
        // Inputs can be held under a name or bound as the source is evaluated.
        const named = _sourceForOf(using(ref(local), fold[4], [define(local, fold[3])]))
        assertStructurallySame(loopOf(named).source, source)
        const evaluated = _sourceForOf(using(['block', { statements: [define(local, ['()', ref(given), []])], exit: ['yield', [ref(local)]] }], fold[4]))
        assertStructurallySame(evaluated.statements[0], define(local, ['()', ref(given), []]))
        assertStructurallySame(loopOf(evaluated, 1).source, ref(local))
        // Keep the identity of an allocated initial state when the tuple has a name.
        const initial = _sourceForOf(using(source, ref(local), [define(local, array([array([])]))]))
        assertStructurallySame(loopOf(initial, 1).initial, [['.', ref(local), 0]])
        const primitive = _sourceForOf(using(source, ref(local), [define(local, array([4]))]))
        assertStructurallySame(loopOf(primitive).initial, [4])
        // The source guard can also name an ordinary value.
        for (const value of /** @type {readonly Value[]} */ ([0, ['array', []]])) {
            const raw = _sourceForOf(using(ref(local), fold[4], [define(local, value)]))
            assertStructurallySame(loopOf(raw, 1).source, ref(local))
        }
        // An arbitrary fold may have an unrelated callback or a non-tuple initial state.
        for (const state of /** @type {readonly Value[]} */ ([1, ['ref', given], ['array', [['...', ['array', []]]]]])) {
            stays(using(source, state))
        }
        stays(yielding(['tryFold', ref(given), ref(helper), ref(items), ref(state)]))
        const alternate = /** @type {Value} */ (['function', { target: owner, parameters: [], rest: null, self: null,
            captures: [{ binding: held, value: 1 }], body: { statements: [], exit: ['return', owner, ref(held)] } }])
        stays(yielding(['tryFold', alternate, ref(helper), ref(items), array([])]))
        stays({ statements: [define(local, alternate)], exit: ['yield', [['tryFold', ref(local), ref(helper), ref(items), array([])]]] })
        // Admission can fail, so only initial values that cannot fail may move before it.
        for (const inert of [source, array([1]), alternate]) {
            assertStructurallySame(loopOf(_sourceForOf(using(source, array([inert])))).initial, [inert])
        }
        const call = /** @type {Value} */ (['()', source, []])
        assert(alternate instanceof Array && alternate[0] === 'function')
        const capturingCall = /** @type {Value} */ (['function', { ...alternate[1], captures: [{ binding: held, value: call }] }])
        for (const failing of [call, array([call]), array([['...', source]]), capturingCall]) {
            stays(using(source, array([failing])))
        }
        // A backend that lowers FAST loops itself takes them too: the guard first, then that value, made after the
        // iterable, where the fold makes it, and the loop, whose variable starts at it.
        for (const failing of [call, array([call]), capturingCall]) {
            const [guard, start, loop, ...others] = forOfLoops(using(source, array([failing]))).statements
            assert(guard?.[0] === 'define' && start?.[0] === 'define' && loop?.[0] === 'loop' && others.length === 0)
            assertStructurallySame(start[2], failing)
            assertStructurallySame(loop[1].initial, [0, ref(start[1])])
        }
        // A conditional source that is not the guard may give a string, which the fold iterates by character and a
        // loop would index by unit: the loop reads the guard of its value, which is named first, under a name too.
        const either = /** @type {Value} */ (['if', ref(given), yielding('ab'), yielding('')])
        const [made, admitted, conditional, ...more] = forOfLoops(using(either, fold[4])).statements
        assert(made?.[0] === 'define' && admitted?.[0] === 'define' && conditional?.[0] === 'loop' && more.length === 0)
        assertStructurallySame(made[2], either)
        assertStructurallySame(admitted[2], ['if', ['instanceof', ref(made[1]), 'Array'], yielding(ref(made[1])), yielding(array([['...', ref(made[1])]]))])
        const underName = forOfLoops(using(ref(local), fold[4], [define(local, either)])).statements
        assertStructurallySame(underName.map(statement => statement[0]), ['define', 'define', 'loop'])
        assertStructurallySame(underName[1]?.[2], ['if', ['instanceof', ref(local), 'Array'], yielding(ref(local)), yielding(array([['...', ref(local)]]))])
        // So it is for a conditional that tests anything else, or a value that the test would evaluate, or whose
        // arms are not the guard's; the guard itself, written out, is the loop's.
        const guardOf = /** @type {(test: Value, value: Value) => Value} */ ((test, value) => ['if', test, yielding(value), yielding(array([['...', value]]))])
        const others = /** @type {readonly Value[]} */ ([
            ['if', true, yielding('ab'), yielding('')],
            guardOf(['instanceof', ['()', source, []], 'Array'], ref(given)),
            ['if', ['instanceof', ref(given), 'Array'], yielding('ab'), yielding('')],
        ])
        for (const other of others) {
            assertStructurallySame(forOfLoops(using(other, fold[4])).statements.map(statement => statement[0]), ['define', 'define', 'loop'])
        }
        const guarded = forOfLoops(using(guardOf(['instanceof', ref(given), 'Array'], ref(given)), fold[4]))
        assertStructurallySame(guarded.statements.map(statement => statement[0]), ['define', 'loop'])
        // The source must be evaluated once, before any following required work.
        stays(using(['()', source, []], fold[4]))
        const work = define(local + 1, ['()', source, []])
        const prior = define(local, fold[3])
        const ordered = _sourceForOf(using(ref(local), fold[4], [prior, work]))
        assertStructurallySame(ordered.statements.slice(0, 2), [prior, work])
        assertStructurallySame(loopOf(ordered, 2).source, ref(local))
        const closure = define(local + 1, alternate)
        const moved = _sourceForOf(using(ref(local), fold[4], [prior, closure]))
        assertStructurallySame(moved.statements[0], closure)
        assertStructurallySame(loopOf(moved, 1).source, source)
        // There every statement keeps its place: the work the source writer moves the guard past stays before it.
        const kept = forOfLoops(using(ref(local), fold[4], [prior, work])).statements
        assertStructurallySame(kept.slice(0, 2), [prior, work])
        assertStructurallySame(kept.map(statement => statement[0]), ['define', 'define', 'define', 'loop'])
    },
    // Only the functions around a fold are rebuilt: any other is the function it was.
    places: () => {
        const loop = 'let total = 0; for (const x of xs) { total = total + x } return total'
        const tree = sourceBlock(`export default [x => x + 1, xs => { ${loop} }, y => [xs => { ${loop} }, z => z + y]]`)
        /** The functions that an array of functions holds. @type {(value: Value) => readonly FastFunction[]} */
        const functions = value => {
            assert(value instanceof Array && value[0] === 'array')
            return value[1].map(item => {
                assert(item instanceof Array && item[0] === 'function')
                return item[1]
            })
        }
        /** @type {(block: Block) => readonly FastFunction[]} */
        const listed = ({ exit }) => {
            assert(exit[0] === 'yield' || exit[0] === 'return')
            return functions(exit[0] === 'yield' ? exit[1][0] : exit[2])
        }
        for (const recovery of [_sourceForOf, forOfLoops]) {
            const [plain, looping, around] = listed(tree)
            const [plainMade, loopingMade, aroundMade] = listed(recovery(tree))
            assertEq(plainMade, plain)
            assert(loopingMade !== looping)
            assertStructurallySame(loopOf(loopingMade.body).initial, [0])
            const [, beside] = listed(around.body)
            const [insideMade, besideMade] = listed(aroundMade.body)
            assertStructurallySame(loopOf(insideMade.body).initial, [0])
            assertEq(besideMade, beside)
            const { body } = plain
            assertEq(recovery(body), body)
        }
    },
    // A function that holds a fold keeps what it captures: a peer of its
    // group, and a value that it hands to a call.
    capturing: () => {
        /** The function that a value is. @type {(value: Value) => FastFunction} */
        const functionOf = value => {
            assert(value instanceof Array && value[0] === 'function')
            return value[1]
        }
        /** The function that a block answers. @type {(block: Block) => FastFunction} */
        const answered = ({ exit }) => {
            assert(exit[0] === 'yield' || exit[0] === 'return')
            return functionOf(exit[0] === 'yield' ? exit[1][0] : exit[2])
        }
        const loop = 'let total = 0; for (const x of xs) { total = total + one(x) } return total'
        const handing = sourceBlock(`export default one => xs => { ${loop} }`)
        const group = sourceBlock(`const sum = xs => { ${loop} }; const one = x => x instanceof Array ? sum(x) : x; export default sum`)
        for (const recovery of [_sourceForOf, forOfLoops]) {
            const inner = answered(answered(recovery(handing)).body)
            assertEq(inner.captures.length, 1)
            assertStructurallySame(loopOf(inner.body).initial, [0])
            const [first] = recovery(group).statements
            assert(first[0] === 'define')
            const sum = functionOf(first[2])
            assertEq(sum.captures.length, 1)
            assertStructurallySame(loopOf(sum.body).initial, [0])
        }
    },
    // A step under a name is the fold's own while nothing else reads it. A
    // group's member that takes the step as a peer reads it in its body too.
    peerReadsStep: () => {
        const tree = sourceBlock('export default xs => { let total = 0; for (const x of xs) { total = total + x } return total }')
        assert(tree.exit[0] === 'yield')
        const fn = tree.exit[1][0]
        assert(fn instanceof Array && fn[0] === 'function')
        const step = after(tree)
        const peer = step + 1
        const { body } = fn[1]
        const named = mapValues(value => {
            if (!(value instanceof Array) || value[0] !== 'tryFold') { return value }
            const [, iteration, completion, source, state] = value
            /** A callback that captures the step by its name. @type {(callback: Value) => Value} */
            const naming = callback => {
                assert(callback instanceof Array && callback[0] === 'function')
                const [{ binding }] = callback[1].captures
                return ['function', { ...callback[1], captures: [{ binding, value: ref(step) }] }]
            }
            return ['tryFold', naming(iteration), naming(completion), source, state]
        })(body)
        const { exit } = body
        assert(exit[0] === 'return')
        const projection = exit[2]
        assert(projection instanceof Array && projection[0] === '.')
        const fold = projection[1]
        assert(fold instanceof Array && fold[0] === 'tryFold')
        const iteration = fold[1]
        assert(iteration instanceof Array && iteration[0] === 'function')
        const definition = define(step, iteration[1].captures[0].value)
        /** @type {(statements: readonly Statement[]) => Block} */
        const using = statements => ({ ...named, statements: [...named.statements, definition, ...statements] })
        assertStructurallySame(forOfLoops(using([])).statements.map(statement => statement[0]), ['define', 'loop'])
        const member = define(peer, ['function', { target: owner, group: [step, peer], parameters: [], rest: null, self: null,
            captures: [{ binding: step, value: ref(step) }], body: { statements: [], exit: ['return', owner, ref(step)] } }])
        const taken = using([member])
        assertEq(forOfLoops(taken), taken)
    },
    // Graphs produced before tryFold used a recursive helper over
    // [cursor, ...variables]. Spell that helper directly so this proof
    // exercises legacy graphs even as source lowering changes.
    legacySource: () => {
        /** @type {(branch: string) => Block} */
        const oldLoop = branch => exported(`export default xs => {
            const items = xs instanceof Array ? xs : [...xs];
            const step = state => {
                const total = state[1];
                const i = state[0];
                if (i < items.length) {
                    const x = items[Number(i)];
                    ${branch}
                    const next = total + x;
                    return step([i + 1, next]);
                }
                return [total];
            };
            return step([0, 0])[0];
        };`)
        const one = oldLoop('')
        assertEq(one.statements.length, 2)
        assertEq(loopOf(one).variables.length, 1)
        const skipping = loopOf(oldLoop('if (x < 0) { return step([i + 1, total]); }'))
        assertEq(ends(skipping.target)(skipping.body).length, 2)
        const breaking = oldLoop('if (x < 0) { return [total]; }')
        assertEq(forOfLoopOf(breaking, 0), null)
        // Where every statement keeps its place too: an early answer is an array, and the loop's end its variables.
        assertEq(forOfLoops(breaking), breaking)
        // A state that is spread into the next call is read by no position: the helper stays, however the loop is to read.
        const spread = exported(`export default xs => {
            const items = xs instanceof Array ? xs : [...xs];
            const step = state => {
                const total = state[1];
                const i = state[0];
                if (i < items.length) {
                    const x = items[Number(i)];
                    const next = total + x;
                    return step([...[i + 1, next]]);
                }
                return [total];
            };
            return step([0, 0])[0];
        };`)
        assertEq(forOfLoops(spread), spread)
        assertEq(forOfLoopOf(spread, 0), null)
        // So does one that continues with a state of another size.
        const short = oldLoop('if (x < 0) { return step([i + 1]); }')
        assertEq(forOfLoops(short), short)
        // And one whose first cursor is computed: the state makes it before the first values of the variables, and a
        // loop would make it after them.
        const computed = exported(`export default (xs, s) => {
            const items = xs instanceof Array ? xs : [...xs];
            const step = state => {
                const total = state[1];
                const i = state[0];
                if (i < items.length) {
                    const x = items[Number(i)];
                    const next = total + x;
                    return step([i + 1, next]);
                }
                return [total];
            };
            return step([s.i.x, s.j.y])[0];
        };`)
        assertEq(forOfLoops(computed), computed)
        assertEq(forOfLoopOf(computed, 0), null)
    },
})
