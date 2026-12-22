/**
 * A fold whose rounds may stop early is the loop it is where statements
 * need not read as source: each end of a round continues or breaks with
 * the fold's answer.
 *
 * @import { BindingId, Block, Function as FastFunction, Item, Statement, Value } from '../../../../js/ast/types.ts'
 */

import { ref } from './fold.f.js'
import { assert, assertEq, assertStructurallySame } from '../../../../asserts/module.f.js'
import { _sourceForOf, forOfLoops } from './module.f.js'
import { countNodes, someBlock } from '../../../../js/ast/control/module.f.js'
import { structurallySame } from '../../../../types/object/structurally_same/module.f.js'
import { generate } from '../../../../types/array/generate/module.f.js'

/** @type {BindingId} */
const given = 0
/** @type {BindingId} */
const shared = 1
/** @type {BindingId} */
const active = 2
/** @type {BindingId} */
const item = 3
/** @type {BindingId} */
const state = 4
/** @type {BindingId} */
const total = 5
/** @type {BindingId} */
const answer = 6
/** @type {BindingId} */
const named = 7
/** @type {BindingId} */
const other = 8
/** @type {BindingId} */
const stepping = 9
/** @type {BindingId} */
const completing = 10

/** @type {(value: Value) => Block} */
const yielding = value => ({ statements: [], exit: ['yield', [value]] })

/** @type {(id: BindingId, value: Value) => Statement} */
const define = (id, value) => ['define', id, value, 'required']

/** @type {(values: readonly Item<Value>[]) => Value} */
const array = values => ['array', values]

/** @type {(input: Value) => Value} */
const guarded = input => ['if', ['instanceof', input, 'Array'], yielding(input), yielding(array([['...', input]]))]

/** @type {(id: number) => import('../../../../js/ast/types.ts').FunctionTarget} */
const fnTarget = index => ({ kind: 'function', index })

/** An iteration: whether the fold stops, and the state or the answer. @type {(stop: boolean, value: Value) => Value} */
const iteration = (stop, value) => array([stop, value])

/** A round that answers the item once it is past 2, and adds it to the total otherwise. @type {Block} */
const early = yielding(['if', ['>', ref(item), 2], yielding(iteration(true, array([array(['return', ref(item)])]))), yielding(iteration(false, array([['+', ref(total), ref(item)]])))])

/** @type {Block} */
const normal = yielding(iteration(true, array([array(['normal', array([ref(total)])])])))

/** The answer defined, and yielded. @type {(value: Value) => Block} */
const defined = value => ({ statements: [define(answer, value)], exit: ['yield', [ref(answer)]] })

/**
 * A block that defines the shared step and answers the first of what the
 * fold of `source` from `tuple` answers.
 *
 * @type {(parts?: { round?: Block, completion?: Block, source?: Value, tuple?: Value, before?: readonly Statement[], step?: Partial<FastFunction>, use?: (answer: Value) => Block }) => Block}
 */
const program = ({ round = early, completion = normal, source = ref(given), tuple = array([0]), before = [], step = {}, use = defined } = {}) => {
    /** @type {FastFunction} */
    const body = { target: fnTarget(1), parameters: [active, item, state], rest: null, self: null, captures: [],
        body: { statements: [define(total, ['.', ref(state), 0])], exit: ['return', fnTarget(1), ['if', ref(active), round, completion]] }, ...step }
    /** @type {Value} */
    const adapter = ['function', { target: fnTarget(2), parameters: [20, 21], rest: null, self: null, captures: [{ binding: 22, value: ref(shared) }],
        body: { statements: [], exit: ['return', fnTarget(2), ['()', ref(22), [true, ref(20), ref(21)]]] } }]
    /** @type {Value} */
    const completer = ['function', { target: fnTarget(3), parameters: [23], rest: null, self: null, captures: [{ binding: 24, value: ref(shared) }],
        body: { statements: [], exit: ['return', fnTarget(3), ['.', ['()', ref(24), [false, undefined, ref(23)]], 1]] } }]
    const used = use(['.', ['tryFold', adapter, completer, source, tuple], 0])
    return { statements: [...before, define(shared, ['function', body]), ...used.statements], exit: used.exit }
}

/** The statements of a block's recovered loops, which no fold is left in. @type {(block: Block) => readonly Statement[]} */
const recovered = block => {
    const { statements } = forOfLoops(block)
    assertEq(countNodes(node => node instanceof Array && node[0] === 'tryFold')({ statements, exit: ['yield', []] }), 0)
    return statements
}

/** The loop among statements. @type {(statements: readonly Statement[]) => import('../../../../js/ast/types.ts').Loop} */
const loopIn = statements => {
    const found = statements.find(statement => statement[0] === 'loop')
    assert(found !== undefined && found[0] === 'loop')
    return found[1]
}

/** @type {(block: Block) => void} */
const stays = block => assertStructurallySame(forOfLoops(block), block)

export const proof = /** @type {const} */ ({
    // The source is admitted as an array, the loop's one result is the fold's answer, and a round that stops breaks with it.
    stops: () => {
        const statements = recovered(program())
        const loop = loopIn(statements)
        const [cursor] = loop.parameters
        const items = /** @type {Statement} */ (statements[0])
        assert(items[0] === 'define' && cursor !== undefined)
        assertStructurallySame(items[2], guarded(ref(given)))
        assertStructurallySame([loop.parameters.slice(1), loop.initial], [[total], [0, 0]])
        assertStructurallySame(statements.at(-1), define(answer, ['.', ref(loop.results[0] ?? -1), 0]))
        const [test] = loop.body.statements
        assert(test !== undefined && test[0] === 'if')
        assertStructurallySame(test[2], ['<', ref(cursor), ['.', ref(items[1]), 'length']])
        assertStructurallySame(test[3].statements[0], define(item, ['.', ref(items[1]), ['Number', ref(cursor)]]))
        const decision = test[3].statements[1]
        assert(decision !== undefined && decision[0] === 'if')
        assertStructurallySame([decision[3].exit, decision[4].exit], [
            ['break', loop.target, [array([array(['return', ref(item)])])]],
            ['continue', loop.target, [['+', ref(cursor), 1], ['+', ref(total), ref(item)]]],
        ])
        assertStructurallySame(test[4].exit, ['break', loop.target, [array([array(['normal', array([ref(total)])])])]])
        // The source writer keeps such a fold.
        assertStructurallySame(_sourceForOf(program()), program())
    },
    // A source the compiler admitted already is the array; a source and initial values that do something are made
    // first, in the order the fold makes them, from an initial state written there or held by a binding.
    operands: () => {
        const admitted = recovered(program({ before: [define(other, guarded(ref(given)))], source: ref(other) }))
        assertStructurallySame(admitted.slice(0, 2).map(statement => statement[0]), ['define', 'loop'])
        const made = recovered(program({ source: ['()', ref(given), []], tuple: array([['()', ref(given), [1]]]) }))
        assertStructurallySame(made.slice(0, 2).map(statement => statement[0] === 'define' ? statement[2] : null), [['()', ref(given), []], ['()', ref(given), [1]]])
        assertStructurallySame(loopIn(made).initial[1], ref(/** @type {BindingId} */ (/** @type {Statement} */ (made[1])[1])))
        const held = recovered(program({ before: [define(other, array([['()', ref(given), [1]]]))], tuple: ref(other) }))
        assertStructurallySame(held[1], define(/** @type {BindingId} */ (/** @type {Statement} */ (held[1])[1]), ['.', ref(other), 0]))
    },
    // An arm made of blocks, an arm that throws, and iterations or states that are not written in place.
    arms: () => {
        const round = yielding(['block', { statements: [define(named, ['()', ref(given), [ref(item)]])], exit: ['yield', [['if', ref(named),
            yielding(iteration(false, ref(named))), { statements: [], exit: ['throw', ref(item)] }]]] }])
        const statements = recovered(program({ round, completion: yielding(['()', ref(given), [ref(total)]]) }))
        const { body } = loopIn(statements)
        assertEq(someBlock(block => block.exit[0] === 'throw')(body), true)
        // A state that is not written in place is named, and the round continues with each of its variables.
        assertEq(someBlock(({ statements, exit }) => exit[0] === 'continue' && statements.some(statement => statement[0] === 'define'
            && structurallySame(statement[2], ref(named)) && structurallySame(exit[2].slice(1), [['.', ref(statement[1]), 0]])))(body), true)
        const general = loopIn(recovered(program({ round: yielding(['()', ref(given), [ref(item)]]) })))
        for (const kind of ['break', 'continue']) { assertEq(someBlock(block => block.exit[0] === kind)(general.body), true) }
        // Nested blocks give their statements in order, each once.
        const nested = yielding(['block', { statements: [define(30, 1)], exit: ['yield', [['block', { statements: [define(31, 2)], exit: ['yield', [['block', {
            statements: [define(32, 3)], exit: ['yield', [iteration(true, ref(32))]] }]]] }]]] }])
        const deep = loopIn(recovered(program({ round: nested })))
        const [deepTest] = deep.body.statements
        assert(deepTest !== undefined && deepTest[0] === 'if')
        assertStructurallySame([deepTest[3].statements.slice(1), deepTest[3].exit], [[define(30, 1), define(31, 2), define(32, 3)], ['break', deep.target, [ref(32)]]])
        // A capture of the shared step is read as what it holds.
        const captured = recovered(program({ round: yielding(iteration(true, ref(other))), step: { captures: [{ binding: other, value: ref(given) }] } }))
        assertEq(someBlock(block => structurallySame(block.exit, ['break', loopIn(captured).target, [ref(given)]]))(loopIn(captured).body), true)
    },
    // A fold that is not the first work of its statement or exit is named before it, after what comes first.
    lifted: () => {
        const work = /** @type {Value} */ (['()', ref(given), []])
        const loop = /** @type {const} */ ({ kind: 'loop', index: 40 })
        const fn = fnTarget(41)
        for (const use of /** @type {readonly ((value: Value) => Block)[]} */ ([
            value => ({ statements: [define(answer, ['+', work, value])], exit: ['yield', [ref(answer)]] }),
            value => ({ statements: [], exit: ['yield', [['+', work, value], 1]] }),
            value => ({ statements: [], exit: ['break', loop, [['+', work, value], 1]] }),
            value => ({ statements: [], exit: ['continue', loop, [['+', work, value]]] }),
            value => ({ statements: [], exit: ['return', fn, ['+', work, value]] }),
            value => ({ statements: [], exit: ['throw', ['+', work, value]] }),
        ])) {
            const statements = recovered(program({ use }))
            const made = statements.findIndex(statement => statement[0] === 'define' && structurallySame(statement[2], work))
            assertEq(made !== -1 && made < statements.findIndex(statement => statement[0] === 'loop'), true)
        }
        // A terminal loop's initial values are made by its own statement, and a fold that is named but does not
        // dissolve stays where it was.
        const terminal = program({ use: value => ({ statements: [], exit: ['loop', { target: loop, parameters: [answer], initial: [['+', work, value]], results: [], body: { statements: [], exit: ['continue', loop, [ref(answer)]] } }] }) })
        stays(terminal)
        stays(program({ tuple: array([0, 1]), use: value => ({ statements: [define(answer, ['+', work, value])], exit: ['yield', [ref(answer)]] }) }))
    },
    // No depth of blocks or of conditionals in an arm is too deep: the arms wait on no stack of the host.
    deep: () => {
        /** @type {(wrap: (inner: Block) => Block) => Block} */
        const nest = wrap => generate(5000, () => null).reduce(wrap, yielding(iteration(true, 9)))
        const blocks = loopIn(recovered(program({ round: nest(inner => yielding(['block', inner])) })))
        assertEq(someBlock(block => structurallySame(block.exit, ['break', blocks.target, [9]]))(blocks.body), true)
        const conditionals = loopIn(recovered(program({ round: nest(inner => yielding(['if', ref(item), yielding(iteration(true, 8)), inner])) })))
        assertEq(countNodes(node => !(node instanceof Array) && node !== null && typeof node === 'object' && node.exit[0] === 'break')(conditionals.body), 5002)
    },
    // Anything else stays the fold it is.
    refusals: () => {
        stays(program({ round: { statements: [], exit: ['return', fnTarget(1), 1] } }))
        stays(program({ completion: { statements: [], exit: ['return', fnTarget(1), 1] } }))
        stays(program({ round: yielding(1) }))
        const returning = /** @type {Block} */ ({ statements: [], exit: ['return', fnTarget(1), 1] })
        stays(program({ round: yielding(['block', returning]) }))
        stays(program({ round: yielding(['if', ref(item), returning, normal]) }))
        stays(program({ round: yielding(['if', ref(item), normal, returning]) }))
        stays(program({ step: { body: { statements: [define(total, ['.', ref(state), 0])], exit: ['return', fnTarget(1), ['if', ref(item), early, normal]] } } }))
        stays(program({ step: { body: { statements: [define(total, ['.', ref(state), 0])], exit: ['return', fnTarget(1), 1] } } }))
        stays(program({ step: { body: { statements: [define(total, ['.', ref(state), 0]), define(other, 1)], exit: ['return', fnTarget(1), ['if', ref(active), early, normal]] } } }))
        stays(program({ step: { body: { statements: [define(total, ['.', ref(state), 1])], exit: ['return', fnTarget(1), ['if', ref(active), early, normal]] } } }))
        // Only the two adapters of one shared step are read as its fold.
        const plain = program()
        const fold = /** @type {Statement} */ (plain.statements[1])
        assert(fold[0] === 'define' && fold[2] instanceof Array && fold[2][0] === '.' && fold[2][1] instanceof Array && fold[2][1][0] === 'tryFold')
        const [, step, complete, source, tuple] = fold[2][1]
        for (const [first, second] of [[ref(given), complete], [step, ref(given)], [step, step]]) {
            stays({ ...plain, statements: [plain.statements[0] ?? fold, define(answer, ['.', ['tryFold', first, second, source, tuple], 0])] })
        }
        stays(program({ tuple: array([0, 1]) }))
        stays(program({ tuple: array([['...', ref(given)]]) }))
        stays(program({ completion: yielding(iteration(true, ref(item))) }))
        stays(program({ round: yielding(['if', ref(active), early, early]) }))
        stays(program({ step: { self: stepping } }))
        stays(program({ step: { captures: [{ binding: completing, value: ['()', ref(given), []] }] } }))
        stays(program({ step: { parameters: [active, item] } }))
    },
})
