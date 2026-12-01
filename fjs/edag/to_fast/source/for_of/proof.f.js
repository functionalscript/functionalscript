/**
 * A `for…of` helper dissolves into its loop where every reading of its
 * shape holds; where one fails, the tree is answered as it was given.
 *
 * @import { BindingId, Block, Capture, Function as FastFunction, Item, Statement, Value } from '../../../../js/ast/types.ts'
 */

import { assert, assertEq, assertNotNullish, assertOk, assertStructurallySame } from '../../../../asserts/module.f.js'
import { checked, identityAnalysis } from '../../../analysis/module.f.js'
import { fromAnalysis } from '../../module.f.js'
import { _sourceLoops } from '../loops/module.f.js'
import { _sourceGraph } from '../loops/proof.f.js'
import { ends, forOfLoopOf } from '../../../../js/ast/loop/for_of/module.f.js'
import { collisions } from '../../../../js/ast/unique/module.f.js'
import { _sourceForOf } from './module.f.js'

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

/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]

/** @type {(value: Value) => Block} */
const yielding = value => ({ statements: [], exit: ['yield', [value]] })

/** @type {(id: BindingId, value: Value) => Statement} */
const define = (id, value) => ['define', id, value, 'required']

/** @type {(values: readonly Item<Value>[]) => Value} */
const array = values => ['array', values]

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
const sourceBlock = source => _sourceForOf(assertOk(_sourceLoops(fromAnalysis(assertOk(checked(assertOk(identityAnalysis(_sourceGraph(source)))))))))

/** The body of the function a module's source exports. @type {(source: string) => Block} */
const exported = source => {
    const { exit } = sourceBlock(source)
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
    // What graph conversion makes of source loops: one, several, nested,
    // and under a `while`, whose own helper is not a `for…of`.
    source: () => {
        const one = exported('export default xs => { let total = 0; for (const x of xs) { total = total + x } return total }')
        assertEq(one.statements.length, 2)
        assertEq(loopOf(one).variables.length, 1)
        const none = exported('export default xs => { for (const x of xs) { } return 1 }')
        assertEq(loopOf(none).variables.length, 0)
        const two = exported('export default xs => { let a = 0; let b = 0; for (const x of xs) { a = a + x } for (const y of xs) { b = b + y } return [a, b] }')
        assertEq(two.statements.length, 4)
        assert(forOfLoopOf(two, 0) !== null && forOfLoopOf(two, 2) !== null)
        const nested = loopOf(exported('export default xs => { let total = 0; for (const ys of xs) { for (const y of ys) { total = total + y } } return total }'))
        assertEq(loopOf(nested.body, 1).variables.length, 1)
        const top = sourceBlock('let s = 0; for (const x of [1, 2, 3]) { s = s + x } export default s')
        assertEq(loopOf(top, 1).variables.length, 1)
        const under = exported('export default (xs, n) => { let t = 0; let i = 0; while (i < n) { for (const x of xs) { t = t + x } i = i + 1 } return t }')
        assertEq(under.statements.length, 1)
        const skipping = loopOf(exported('export default xs => { let t = 0; for (const x of xs) { if (x < 0) { continue } t = t + x } return t }'))
        assertEq(ends(skipping.target)(skipping.body).length, 2)
        for (const exit of ['break', 'return 7']) {
            const left = exported(`export default xs => { let t = 0; for (const x of xs) { if (x < 0) { ${exit} } t = t + x } return t }`)
            assertEq(left.statements.some(statement => statement[0] === 'loop'), false)
        }
    },
})
