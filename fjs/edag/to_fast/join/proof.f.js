/**
 * Selected results converge once; required work, allocations and terminal
 * paths retain their regions. Demand barriers use the shared graph query.
 *
 * @import { BindingId, Block, Exit, Function as FastFunction, Statement, Value } from '../../../js/ast/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { _joinResults } from './module.f.js'
import { identityAnalysis } from '../../analysis/module.f.js'
import { fromFast } from '../../from_fast/module.f.js'
import { memo } from '../../memo/module.f.js'
import { toData } from '../../value/to_unknown/module.f.js'
import { parse } from '../../../compiler/transpiler/module.f.js'
import { unresolved, _defaultExport } from '../../../compiler/edag/module.f.js'
import { tryModuleStringify } from '../../../compiler/serializer/module.f.js'
import { foldNodes } from '../../../js/ast/control/module.f.js'
import { collisions } from '../../../js/ast/unique/module.f.js'

/** @type {(index: number) => BindingId} */
const id = index => index
/** @type {(binding: BindingId) => Value} */
const ref = binding => ['ref', binding]
/** @type {(value: Value, statements?: readonly Statement[]) => Block} */
const result = (value, statements = []) => ({ statements, exit: ['yield', [value]] })
/** @type {(statements?: readonly Statement[]) => Block} */
const normal = (statements = []) => ({ statements, exit: ['yield', []] })
/** @type {(test: Value, left: Value, right?: Value) => Value} */
const selected = (test, left, right = 1) => ['if', test, result(left), result(right)]
/** @type {(test: Value, value: Value, left?: Block, right?: Block, prefix?: readonly Statement[], exit?: (value: Value) => Exit) => Block} */
const source = (test, value, left = normal(), right = normal(), prefix = [], exit = value => ['yield', [value]]) => ({
    statements: [...prefix, ['if', [], test, left, right]], exit: exit(value),
})
/** @type {(block: Block) => Extract<Statement, readonly ['if', ...unknown[]]>} */
const branchOf = block => /** @type {Extract<Statement, readonly ['if', ...unknown[]]>} */ (block.statements.at(-1))
/** The results every `if` statement joins, an arm's after its own. @type {(block: Block) => readonly number[]} */
const results = block => block.statements.flatMap(statement => statement[0] !== 'if' ? []
    : [...statement[1].map(binding => binding), ...results(statement[3]), ...results(statement[4])])

/** How many results each `if` statement of the block joins: unchanged where no arm gains a value. @type {(block: Block) => readonly number[]} */
const joinedCounts = block => block.statements.flatMap(statement => statement[0] === 'if' ? [statement[1].length] : [])
/** How many recipes stay deferred, in the block and in every region inside it. @type {(block: Block) => number} */
const deferredCount = foldNodes((/** @type {number} */ count, node) => node !== null && typeof node === 'object' && !(node instanceof Array)
    ? count + node.statements.filter(statement => statement[0] === 'define' && statement[3] === 'lazy').length : count, 0)
const parseModule = parse('/join.f.js')
/** @type {(text: string) => import('../../types.ts').Exp} */
const moduleGraph = text => unresolved(assertOk(parseModule(text))).edag
/** A block that ends otherwise than by yielding one value. @type {(exit: Block['exit'], statements?: readonly Statement[]) => Block} */
const ending = (exit, statements = []) => ({ statements, exit })
/** @type {(message: string) => Value} */
const fail = message => ['block', { statements: [], exit: ['throw', message] }]
/** @type {(block: Block, parameter: BindingId, argument: boolean) => import('../../../types/result/types.ts').Result<import('../../value/types.ts').EdagValue, import('../../value/types.ts').EdagValue>} */
const evaluate = (block, parameter, argument) => {
    const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
    const fn = /** @type {FastFunction} */ ({ target: owner, parameters: [parameter], rest: null, self: null, captures: [], body: { statements: block.statements, exit: ['return', owner, block.exit[0] === 'yield' ? block.exit[1][0] : undefined] } })
    const graph = fromFast(result(['function', fn]))
    return memo(assertOk(identityAnalysis(['()', graph, [argument]])))({ args: [] })
}

export const proof = /** @type {const} */ ({
    nestedExclusiveDemandsLocalizeDependentsBeforeTheirPrerequisites: () => {
        const condition = id(0), first = id(1), second = id(2), third = id(3), checked = id(4), tag = id(5)
        const observed = id(6), inner = id(7), chosen = id(8), capture = id(9)
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        const allocation = /** @type {Value} */ (['array', [7]])
        const call = /** @type {Value} */ (['()', ['function', { target: owner, parameters: [], rest: null, self: null,
            captures: [{ binding: capture, value: ref(first) }], body: { statements: [], exit: ['return', owner, ['array', [ref(capture), ref(capture)]]] } }], []])
        const expansion = /** @type {Value} */ (['array', [['...', ref(second)]]])
        const before = result(['array', [ref(chosen), ref(observed)]], [
            ['define', first, allocation, 'lazy'], ['define', second, call, 'lazy'], ['define', third, expansion, 'lazy'],
            ['define', checked, ['.', ref(first), 0], 'required'],
            ['if', [observed], ref(condition), result(undefined), {
                statements: [
                    ['define', tag, ['.', ref(second), 0], 'required'],
                    ['if', [inner], ['===', ref(checked), 7], result(ref(third)), result(0)],
                ], exit: ['yield', [ref(inner)]],
            }],
            ['define', chosen, selected(ref(condition), 0, ref(second)), 'required'],
        ])
        const after = _joinResults(before)
        const established = after.statements[0]
        assert(established[0] === 'define')
        assertEq(established[1], first)
        assertEq(established[2], allocation)
        assertEq(established[3], 'required')
        const outer = after.statements[2]
        assert(outer[0] === 'if')
        const invoked = outer[4].statements[0]
        assert(invoked[0] === 'define')
        assertEq(invoked[1], second)
        assertEq(invoked[2], call)
        assertEq(invoked[3], 'required')
        const nested = outer[4].statements[2]
        assert(nested[0] === 'if')
        const expanded = nested[3].statements[0]
        assert(expanded[0] === 'define')
        assertEq(expanded[1], third)
        assertEq(expanded[2], expansion)
        assertEq(expanded[3], 'required')
        for (const block of [before, after]) {
            assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, true)))), [0, undefined])
            assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, false)))), [[[7], [7]], [[7], [7]]])
        }
    },
    conditionalDependentsKeepSkippedInitializersUnevaluated: () => {
        const condition = id(10), prerequisite = id(11), dependent = id(12)
        const before = source(ref(condition), ['array', [selected(ref(condition), 7, 0), ref(dependent)]], normal(), normal(), [
            ['define', prerequisite, fail('selected'), 'lazy'],
            ['define', dependent, selected(ref(condition), ref(prerequisite), 0), 'lazy'],
        ])
        const after = _joinResults(before)
        for (const block of [before, after]) {
            assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, false)))), [0, 0])
            assertEq(assertError(evaluate(block, condition, true)), 'selected')
        }
    },
    recursiveDemandsKeepTheOuterMemoAcrossLoopIterations: () => {
        const condition = id(13), cell = id(14), step = id(15), previous = id(16), pair = id(17), chosen = id(18)
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const deferred = /** @type {Statement} */ (['define', cell, ['array', [7]], 'lazy'])
        const before = result(['array', [ref(chosen), ['===', ['.', ref(pair), 0], ['.', ref(pair), 1]]]], [
            deferred,
            ['loop', { target, parameters: [step, previous], initial: [0, null], results: [pair], body: {
                statements: [['if', [], ['<', ref(step), 2], { statements: [], exit: ['continue', target, [['+', ref(step), 1], ref(cell)]] }, normal()]],
                exit: ['break', target, [['array', [ref(previous), ref(cell)]]]],
            } }],
            ['if', [], ref(condition), normal(), normal()],
            ['define', chosen, selected(ref(condition), 7, 0), 'required'],
        ])
        const after = _joinResults(before)
        // every path through the loop reads the cell, so it is required before the
        // loop, where one evaluation still serves every iteration
        assertStructurallySame(after.statements[0], ['define', cell, ['array', [7]], 'required'])
        for (const block of [before, after]) {
            assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, true)))), [7, true])
        }
    },
    laterRecipeNameShadowsKeepTheirOwnDeclarationValues: () => {
        const condition = id(19), cell = id(20), chosen = id(21), used = id(22)
        const deferred = /** @type {Statement} */ (['define', cell, ['array', [9]], 'lazy'])
        const shadow = /** @type {Statement} */ (['define', cell, 3, 'required'])
        const consumer = /** @type {Statement} */ (['define', chosen, selected(ref(condition), 7, 0), 'required'])
        /** @type {readonly Block[]} */
        const cases = [
            result(['array', [ref(chosen), ref(cell)]], [deferred, shadow, ['if', [], ref(condition), normal(), normal()], consumer]),
            result(['array', [ref(chosen), ref(used)]], [deferred, shadow, ['if', [used], ref(condition), result(ref(cell)), result(0)], consumer]),
            result(ref(chosen), [['define', cell, selected(ref(condition), 7, 0), 'lazy'], shadow,
                ['if', [], ref(condition), normal(), normal()], ['define', chosen, ref(cell), 'required']]),
        ]
        for (const [index, before] of cases.map((before, index) => /** @type {const} */ ([index, before]))) {
            const after = _joinResults(before)
            const expected = index === 2 ? 3 : [7, 3]
            assertStructurallySame(assertOk(toData(assertOk(evaluate(before, condition, true)))), expected)
            assertStructurallySame(assertOk(toData(assertOk(evaluate(after, condition, true)))), expected)
        }
    },
    exclusiveRecoveryDoesNotAdvancePastEarlierTestOrArmWork: () => {
        const condition = id(23), cell = id(24), local = id(25), chosen = id(26)
        const deferred = /** @type {Statement} */ (['define', cell, fail('later'), 'lazy'])
        const decision = /** @type {Statement} */ (['if', [], ref(condition), normal(), normal()])
        const consumer = /** @type {Statement} */ (['define', chosen, selected(ref(condition), 7, 0), 'required'])
        /** @type {readonly Block[]} */
        const cases = [
            result(ref(chosen), [deferred, ['if', [], ['===', fail('earlier'), ref(cell)], normal(), normal()], decision, consumer]),
            result(ref(chosen), [deferred, ['if', [], ref(condition), normal([
                ['define', local, ['array', [fail('earlier'), ref(cell)]], 'required'],
            ]), normal()], decision, consumer]),
        ]
        for (const [index, before] of cases.map((before, index) => /** @type {const} */ ([index, before]))) {
            const after = _joinResults(before)
            // A test that reads the cell whenever it completes makes the cell
            // required where it stands; the program fails either way. A cell
            // read in one arm alone is carried into that arm, and the other
            // arm's path completes.
            assert(!after.statements.includes(deferred))
            for (const block of [before, after]) {
                assertError(evaluate(block, condition, true))
                if (index === 1) { assertEq(assertOk(toData(assertOk(evaluate(block, condition, false)))), 0) }
            }
        }
    },
    adjacentRequiredInitializersKeepOneConditionallyDemandedRecipe: () => {
        const condition = id(27), cell = id(28), chosen = id(29), kept = id(30), later = id(31)
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        const call = /** @type {Value} */ (['()', ['function', { target: owner, parameters: [], rest: null, self: null, captures: [],
            body: { statements: [], exit: ['return', owner, ['array', [7]]] } }], []])
        const prefix = /** @type {Statement} */ (['define', kept, 3, 'required'])
        const consumer = /** @type {Statement} */ (['define', chosen, selected(ref(condition), 9, ref(cell)), 'required'])
        const following = /** @type {Statement} */ (['define', later, ['array', [ref(chosen), ref(chosen)]], 'required'])
        const branch = /** @type {Statement} */ (['if', [], ref(condition), normal(), normal([
            ['if', [], ['===', ['.', ref(cell), 0], 0], { statements: [], exit: ['throw', 8] }, normal()],
        ])])
        const before = result(ref(later), [prefix, ['define', cell, call, 'lazy'], branch, consumer, following])
        const after = _joinResults(before)
        assertEq(after.statements.length, 4)
        assertEq(after.statements[0], prefix)
        assertEq(after.statements[3], following)
        const joined = after.statements[1]
        assert(joined[0] === 'if')
        assertEq(joined[1].length, 1)
        assertEq(joined[3].statements.length, 0)
        const established = joined[4].statements[0]
        assert(established[0] === 'define')
        assertEq(established[1], cell)
        assertEq(established[2], call)
        assertEq(established[3], 'required')
        for (const block of [before, after]) {
            assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, true)))), [9, 9])
            assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, false)))), [[7], [7]])
        }
    },
    requiredInitializerJoinsKeepAbruptOwnersAndExistingResults: () => {
        const condition = id(32), kept = id(33), chosen = id(34)
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        /** @type {readonly Exit[]} */
        const exits = [['throw', 7], ['return', owner, 7], ['break', target, [7]], ['continue', target, [7]]]
        for (const exit of exits) {
            const left = /** @type {Block} */ ({ statements: [], exit })
            const before = result(ref(chosen), [
                ['if', [kept], ref(condition), left, { statements: [], exit: ['yield', [3]] }],
                ['define', chosen, selected(ref(condition), fail('unreached'), 9), 'required'],
            ])
            const after = _joinResults(before)
            const branch = after.statements[0]
            assert(branch[0] === 'if')
            assertEq(branch[1].length, 2)
            assertEq(branch[1][0], kept)
            assertStructurallySame(branch[3], left)
            assertEq(branch[3].exit, exit)
            assert(branch[4].exit[0] === 'yield')
            assertEq(branch[4].exit[1].length, 2)
        }
    },
    requiredInitializerJoinsKeepEarlierWorkAndInterveningScopes: () => {
        const condition = id(35), other = id(36), local = id(37), chosen = id(38)
        const call = /** @type {Value} */ (['()', ref(other), []])
        const branch = /** @type {Statement} */ (['if', [], ref(condition), normal(), normal()])
        /** @type {readonly Block[]} */
        const cases = [
            result(ref(chosen), [branch, ['define', chosen, selected(ref(other), 7), 'required']]),
            result(ref(chosen), [branch, ['define', chosen, ['array', [call, selected(ref(condition), 7)]], 'required']]),
            result(ref(chosen), [branch, ['define', local, call, 'lazy'], ['define', chosen, selected(ref(condition), ref(local), ref(local)), 'required']]),
            result(ref(chosen), [branch, ['block', [], normal()], ['define', chosen, selected(ref(condition), 7), 'required']]),
            result(ref(chosen), [['if', [local], ref(condition), { statements: [], exit: ['yield', [7]] }, { statements: [], exit: ['yield', [9]] }],
                ['define', chosen, selected(ref(condition), ref(local), ref(local)), 'required']]),
        ]
        // no arm gains the initializer's value; a recipe may still be placed
        for (const before of cases) { assertStructurallySame(joinedCounts(_joinResults(before)), joinedCounts(before)) }
    },
    repeatedTestsKeepTheValueAfterAResultShadowsTheirBinding: () => {
        const condition = id(39), chosen = id(40)
        const prefix = /** @type {Statement} */ (['define', condition, true, 'required'])
        const branch = /** @type {Statement} */ (['if', [condition], ref(condition), { statements: [], exit: ['yield', [false]] }, { statements: [], exit: ['yield', [true]] }])
        const value = selected(ref(condition), 7, 9)
        const terminal = result(value, [prefix, branch])
        const initializer = result(ref(chosen), [prefix, branch, ['define', chosen, value, 'required']])
        for (const before of [terminal, initializer]) {
            const after = _joinResults(before)
            assertStructurallySame(after, before)
            assertEq(assertOk(toData(assertOk(evaluate(before, condition, false)))), 9)
            assertEq(assertOk(toData(assertOk(evaluate(after, condition, false)))), 9)
        }
    },
    selectedValuesAndDeferredCapturesKeepTheirOuterArmScope: () => {
        const condition = id(41), outer = id(42), chosen = id(43), recipe = id(44), capture = id(45)
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        /** @type {readonly Statement[]} */
        const shadows = [
            ['define', outer, 7, 'required'],
            ['block', [outer], { statements: [], exit: ['yield', [7]] }],
            ['if', [outer], true, result(7), result(8)],
            ['loop', { target, parameters: [], initial: [], results: [outer], body: { statements: [], exit: ['break', target, [7]] } }],
        ]
        const closure = /** @type {Value} */ (['function', { target: owner, parameters: [], rest: null, self: null,
            captures: [{ binding: capture, value: ref(outer) }], body: { statements: [], exit: ['return', owner, ref(capture)] } }])
        for (const declaration of shadows) {
            for (const deferred of [false, true]) {
                const value = deferred ? ref(recipe) : ref(outer)
                const prefix = /** @type {readonly Statement[]} */ ([['define', outer, 9, 'required'],
                    ...deferred ? /** @type {readonly Statement[]} */ ([['define', recipe, ['array', [ref(outer)]], 'lazy']]) : []])
                for (const left of [false, true]) {
                    const branch = /** @type {Statement} */ (['if', [], ref(condition), left ? normal([declaration]) : normal(), left ? normal() : normal([declaration])])
                    const choice = left ? selected(ref(condition), value, 0) : selected(ref(condition), 0, value)
                    const terminal = result(choice, [...prefix, branch])
                    const initializer = result(ref(chosen), [...prefix, branch, ['define', chosen, choice, 'required']])
                    const deferredChoice = result(ref(chosen), [...prefix, ['define', chosen, choice, 'lazy'], branch])
                    for (const before of [terminal, initializer, deferredChoice]) {
                        const after = _joinResults(before)
                        // no arm gains the selected value; a recipe may still
                        // move to its first demand, past the statement
                        assertStructurallySame(joinedCounts(after), joinedCounts(before))
                        const expected = deferred ? [9] : 9
                        assertStructurallySame(assertOk(toData(assertOk(evaluate(before, condition, left)))), expected)
                        assertStructurallySame(assertOk(toData(assertOk(evaluate(after, condition, left)))), expected)
                    }
                }
            }
        }
        const before = result(['()', ref(chosen), []], [
            ['define', outer, 9, 'required'],
            ['if', [], ref(condition), normal([shadows[0]]), normal()],
            ['define', chosen, selected(ref(condition), closure, closure), 'required'],
        ])
        const after = _joinResults(before)
        assertStructurallySame(after, before)
        assertEq(assertOk(toData(assertOk(evaluate(after, condition, true)))), 9)
    },
    localizedRecipesKeepTheBindingValuesAtTheirDeclaration: () => {
        const condition = id(46), outer = id(47), recipe = id(48), chosen = id(49), used = id(50)
        const deferred = /** @type {Statement} */ (['define', recipe, ['array', [ref(outer)]], 'lazy'])
        const prefix = /** @type {Statement} */ (['define', outer, 9, 'required'])
        const choice = /** @type {Statement} */ (['define', chosen, selected(ref(condition), 7, 0), 'required'])
        /** @type {readonly Block[]} */
        const cases = [
            result(['array', [ref(chosen), ref(recipe)]], [prefix, deferred,
                ['if', [outer], ref(condition), result(3), result(4)], choice]),
            result(['array', [ref(chosen), ref(recipe)]], [prefix, deferred, ['define', outer, 3, 'required'],
                ['if', [], ref(condition), normal(), normal()], choice]),
            result(['array', [ref(chosen), ref(used)]], [prefix, deferred,
                ['if', [used], ref(condition), result(ref(recipe), [['define', outer, 3, 'required']]), result(0)], choice]),
            result(['array', [ref(chosen), ref(used)]], [prefix, deferred, ['define', outer, 3, 'required'],
                ['if', [used], ref(condition), result(ref(recipe)), result(0)], choice]),
        ]
        for (const before of cases) {
            const after = _joinResults(before)
            // wherever the recipe is placed, it reads the binding's value
            // at its declaration, not a later one
            for (const block of [before, after]) {
                assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, true)))), [7, [9]])
            }
        }
    },
    dependentRecipesDoNotCrossReboundPrefixValues: () => {
        const condition = id(51), outer = id(52), selectedValue = id(53), dependent = id(54), chosen = id(55)
        const prefix = /** @type {Statement} */ (['define', outer, 9, 'required'])
        const recipe = /** @type {Statement} */ (['define', selectedValue, selected(ref(condition), 2, 3), 'lazy'])
        const following = /** @type {Statement} */ (['define', dependent, ['array', [ref(selectedValue), ref(outer)]], 'lazy'])
        const consumer = /** @type {Statement} */ (['define', chosen, ref(dependent), 'required'])
        /** @type {readonly Block[]} */
        const cases = [
            result(ref(chosen), [prefix, recipe, following, ['if', [outer], ref(condition), result(4), result(5)], consumer]),
            result(ref(chosen), [prefix, recipe, following, ['define', outer, 4, 'required'], ['if', [], ref(condition), normal(), normal()], consumer]),
            result(ref(chosen), [prefix, ['define', selectedValue, selected(ref(condition), ref(outer), 3), 'lazy'],
                ['define', outer, 4, 'required'], ['if', [], ref(condition), normal(), normal()], ['define', chosen, ref(selectedValue), 'required']]),
            result(ref(chosen), [prefix, ['define', selectedValue, 11, 'required'], following, recipe,
                ['if', [], ref(condition), normal(), normal()], consumer]),
        ]
        for (const [index, before] of cases.map((before, index) => /** @type {const} */ ([index, before]))) {
            const after = _joinResults(before)
            assertStructurallySame(joinedCounts(after), joinedCounts(before))
            const expected = index === 2 ? 9 : [index === 3 ? 11 : 2, 9]
            assertStructurallySame(assertOk(toData(assertOk(evaluate(before, condition, true)))), expected)
            assertStructurallySame(assertOk(toData(assertOk(evaluate(after, condition, true)))), expected)
        }
    },
    laterDeclarationsDoNotCaptureEarlierBindingReads: () => {
        const condition = id(56), outer = id(57), chosen = id(58), earlier = id(59)
        const prefix = /** @type {Statement} */ (['define', outer, 9, 'required'])
        const deferred = /** @type {Statement} */ (['define', outer, 3, 'lazy'])
        const consumer = /** @type {Statement} */ (['define', chosen, selected(ref(condition), 7, 0), 'required'])
        /** @type {readonly Block[]} */
        const cases = [
            result(['array', [ref(chosen), ref(earlier)]], [prefix,
                ['if', [earlier], ref(condition), result(ref(outer)), result(0)], consumer, deferred]),
            result(['array', [ref(chosen), ref(earlier)]], [prefix, ['define', earlier, ref(outer), 'required'], deferred,
                ['if', [], ref(condition), normal(), normal()], consumer]),
        ]
        for (const before of cases) {
            const after = _joinResults(before)
            for (const block of [before, after]) {
                assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, true)))), [7, 9])
            }
            assert(after.statements.includes(deferred))
        }
    },
    terminalLoopKeepsItsInternalNormalJoin: () => {
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const condition = id(60), parameter = id(61)
        const branch = source(ref(condition), ['+', selected(ref(condition), 2, 3), ref(parameter)])
        assert(branch.exit[0] === 'yield')
        /** @type {Block} */
        const terminal = { statements: [], exit: ['loop', { target, parameters: [parameter], initial: [0], results: [],
            body: { statements: branch.statements, exit: ['continue', target, branch.exit[1]] } }] }
        const after = _joinResults(terminal)
        assert(after.exit[0] === 'loop')
        assertEq(after.statements.length, 0)
        assertEq(after.exit[1].target, target)
        const joined = after.exit[1].body.statements[0]
        assert(joined[0] === 'if')
        assertEq(joined[1].length, 1)
        assertEq(after.exit[1].body.exit[0], 'continue')
    },
    normalResultsRetainOneContinuationAndAllocation: () => {
        const condition = id(62), value = id(63), input = id(64)
        const allocation = /** @type {Value} */ (['array', [7]])
        const payload = /** @type {Value} */ (['array', [ref(input), selected(ref(condition), ['.', ref(value), 0])]])
        const before = source(ref(condition), payload,
            normal([['if', [], ['===', ['.', ref(value), 0], 0], { statements: [], exit: ['throw', 'terminal'] }, normal()]]),
            normal(), [['define', value, allocation, 'lazy']])
        const after = _joinResults(before)
        assertEq(after.statements.length, 1)
        const branch = branchOf(after)
        assertEq(branch[1].length, 1)
        assertEq(branch[3].statements[0][0], 'define')
        const declaration = branch[3].statements[0]
        assert(declaration[0] === 'define')
        assertEq(declaration[1], value)
        assertEq(declaration[2], allocation)
        assertEq(declaration[3], 'required')
        assertEq(branch[4].statements.length, 0)
        assertEq(after.exit[0], 'yield')
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        for (const block of [before, after]) {
            const fn = /** @type {FastFunction} */ ({ target: owner, parameters: [condition, input], rest: null, self: null, captures: [], body: { statements: block.statements, exit: ['return', owner, block.exit[0] === 'yield' ? block.exit[1][0] : undefined] } })
            const graph = fromFast({ statements: [], exit: ['yield', [['function', fn]]] })
            const evaluated = memo(assertOk(identityAnalysis(['()', graph, [true, 3]])))({ args: [] })
            assertStructurallySame(assertOk(toData(assertOk(evaluated))), [3, 7])
        }
    },
    everyExitKeepsItsOwnerAndFollowingValue: () => {
        const condition = id(65)
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        /** @type {readonly ((value: Value) => Exit)[]} */
        const exits = [value => ['yield', [value]], value => ['break', target, [value]], value => ['continue', target, [value]], value => ['return', owner, value], value => ['throw', value]]
        for (const exit of exits) {
            const before = source(ref(condition), selected(ref(condition), 7), { statements: [], exit: ['throw', 9] }, normal(), [], exit)
            const after = _joinResults(before)
            assertEq(after.exit[0], before.exit[0])
            assertStructurallySame(branchOf(after)[3], before.statements[0][0] === 'if' ? before.statements[0][3] : undefined)
            assertEq(branchOf(after)[1].length, 1)
        }
    },
    multipleResultsAndValuePrefixesRemainOrdered: () => {
        const condition = id(66), kept = id(67)
        const prefix = /** @type {Statement} */ (['define', kept, 4, 'required'])
        const choice = /** @type {Value} */ (['if', ref(condition), result(ref(kept), [prefix]), { statements: [], exit: ['throw', 8] }])
        const after = _joinResults(source(ref(condition), ['array', [choice, selected(ref(condition), 9)]]))
        const branch = branchOf(after)
        assertEq(branch[1].length, 2)
        assert(branch[3].exit[0] === 'yield')
        assertEq(branch[3].exit[1].length, 2)
        assert(branch[3].exit[1][0] instanceof Array && branch[3].exit[1][0][0] === 'block')
    },
    unrelatedTestsAndEarlierWorkKeepTheirRegions: () => {
        const condition = id(68), other = id(69)
        const call = /** @type {Value} */ (['()', ref(other), []])
        for (const before of [
            source(ref(condition), selected(ref(other), 7)),
            source(true, selected(ref(condition), 7)),
            source(ref(condition), selected(true, 7)),
            source(ref(condition), ['array', [call, selected(ref(condition), 7)]]),
            source(ref(condition), ['if', ref(other), result(selected(ref(condition), 7)), result(0)]),
        ]) { assertStructurallySame(_joinResults(before), before) }
    },
    // Two tests that are the same expression over the same bindings decide
    // alike, so a selection on one joins a statement on the other. A test
    // that holds a region, or differs anywhere, is another test.
    equalTestsAreTheSameTest: () => {
        const condition = id(70), other = id(71)
        /** @type {(test: Value, again: Value) => number} */
        const joined = (test, again) => branchOf(_joinResults(source(test, selected(again, 7))))[1].length
        const equal = /** @type {Value} */ (['===', ref(condition), 1])
        assertEq(joined(equal, equal), 1)
        assertEq(joined(['===', ref(condition), 1], ['===', ref(condition), 1]), 1)
        assertEq(joined(['!', ['===', ref(condition), 1]], ['!', ['===', ref(condition), 1]]), 1)
        assertEq(joined(['===', ref(condition), 1], ['===', ref(condition), 2]), 0)
        assertEq(joined(['===', ref(condition), 1], ['===', ref(other), 1]), 0)
        assertEq(joined(['===', ref(condition), 1], ['!', ref(condition)]), 0)
        assertEq(joined(['===', ref(condition), 1], 1), 0)
        // signed zeros are different literals: `1 / 0 > 0` and `1 / -0 > 0` decide differently
        assertEq(joined(['>', ['/', 1, 0], 0], ['>', ['/', 1, -0], 0]), 0)
        assertEq(joined(['>', ['/', 1, -0], 0], ['>', ['/', 1, -0], 0]), 1)
        assertEq(joined(selected(ref(condition), 1, 2), selected(ref(condition), 1, 2)), 0)
        // a statement that declares a binding its test reads: the later test reads the new one
        const rebinding = /** @type {Block} */ ({ statements: [['if', [condition], ['===', ref(condition), 1], result(3), result(4)]], exit: ['yield', [selected(['===', ref(condition), 1], 7)]] })
        assertEq(branchOf(_joinResults(rebinding))[1].length, 1)
    },
    // Placing a recipe can put a selection right after the statement that
    // tests the same binding, and a join can put one inside an arm: the
    // block, and the arms, are joined again.
    joinsRunAgainAfterPlacementAndInsideJoinedArms: () => {
        const condition = id(72), hidden = id(73), chosen = id(74), other = id(75)
        const afterPlacement = result(ref(chosen), [
            ['define', hidden, ['array', [selected(ref(condition), 7, 8)]], 'lazy'],
            ['if', [], ref(condition), normal(), normal()],
            ['define', chosen, ['.', ref(hidden), 0], 'required'],
        ])
        const placedBlock = _joinResults(afterPlacement)
        assertStructurallySame(joinedCounts(placedBlock), [1])
        assertEq(deferredCount(placedBlock), 0)
        const inner = /** @type {Value} */ (['===', ref(other), 1])
        const insideArm = result(ref(chosen), [
            ['define', other, 1, 'required'],
            ['if', [], ref(condition), normal([['if', [], inner, normal(), normal()]]), normal()],
            ['define', chosen, selected(ref(condition), selected(['===', ref(other), 1], 5, 6), 0), 'required'],
        ])
        const armBlock = _joinResults(insideArm)
        const outer = armBlock.statements[1]
        assert(outer[0] === 'if')
        assertStructurallySame(joinedCounts(outer[3]), [1])
        for (const [before, after] of /** @type {const} */ ([[afterPlacement, placedBlock], [insideArm, armBlock]])) {
            for (const argument of [false, true]) {
                assertStructurallySame(assertOk(toData(assertOk(evaluate(after, condition, argument)))), assertOk(toData(assertOk(evaluate(before, condition, argument)))))
            }
        }
    },
    // The result of each join is a binding of its own: one after another in
    // a block, one inside another's arm, and from the caller's supply where
    // one is given, in the order the joins are made.
    everyJoinTakesItsOwnResult: () => {
        const condition = id(76), first = id(77), second = id(78), other = id(79)
        const siblings = result(['array', [ref(first), ref(second)]], [
            ['if', [], ref(condition), normal(), normal()],
            ['define', first, selected(ref(condition), 1, 2), 'required'],
            ['if', [], ref(condition), normal(), normal()],
            ['define', second, selected(ref(condition), 3, 4), 'required'],
        ])
        const nested = result(ref(first), [
            ['define', other, 1, 'required'],
            ['if', [], ref(condition), normal([['if', [], ['===', ref(other), 1], normal(), normal()]]), normal()],
            ['define', first, selected(ref(condition), selected(['===', ref(other), 1], 5, 6), 0), 'required'],
        ])
        for (const block of [siblings, nested]) {
            const joined = _joinResults(block)
            assertEq(results(joined).length, 2)
            assertStructurallySame(collisions(joined), [])
            assertStructurallySame(results(_joinResults(block, k => id(0x100 + k))).toSorted(), [0x100, 0x101])
            for (const argument of [false, true]) {
                assertStructurallySame(assertOk(toData(assertOk(evaluate(joined, condition, argument)))), assertOk(toData(assertOk(evaluate(block, condition, argument)))))
            }
        }
    },
    selectedResultsJoinPastAnExpansion: () => {
        const condition = id(80), other = id(81)
        const before = source(ref(condition), ['array', [['...', ref(other)], selected(ref(condition), 7)]])
        assertEq(branchOf(_joinResults(before))[1].length, 1)
    },
    opaqueValuesAndStatementRegionsKeepTheirOwners: () => {
        const condition = id(82), local = id(83)
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        const fn = /** @type {Value} */ (['function', { target: owner, parameters: [], rest: null, self: null, captures: [{ binding: condition, value: ref(local) }], body: { statements: [], exit: ['return', owner, selected(ref(condition), 7)] } }])
        for (const value of [undefined, ref(local), fn, ['array', []]]) {
            const before = source(ref(condition), /** @type {Value} */ (value))
            assertStructurallySame(_joinResults(before), before)
        }
        const nested = source(ref(condition), selected(ref(condition), 7))
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const wrapped = result(0, [['define', local, 1, 'required'], ['block', [id(84)], nested], ['loop', { target, parameters: [], initial: [], results: [id(85)], body: { ...nested, exit: ['break', target, [selected(ref(condition), 7)]] } }]])
        const after = _joinResults(wrapped)
        assertEq(after.statements.length, 3)
        assertStructurallySame(_joinResults(normal()), normal())
    },
    onlyOneArmsFirstReachedDemandBecomesRequired: () => {
        const condition = id(86), value = id(87), first = id(88), second = id(89)
        const recipe = /** @type {Statement} */ (['define', value, ['array', [7]], 'lazy'])
        const choice = selected(ref(condition), 7, ['.', ref(value), 0])
        const right = normal([['define', first, 1, 'required'], ['define', second, ['.', ref(value), 0], 'required']])
        const after = _joinResults(source(ref(condition), choice, normal(), right, [recipe]))
        const statements = branchOf(after)[4].statements
        assertEq(statements.length, 3)
        assertEq(statements[1][0], 'define')
        assertStructurallySame(statements[1], ['define', value, recipe[0] === 'define' ? recipe[2] : undefined, 'required'])
        const atExit = _joinResults(source(ref(condition), choice, normal(), normal(), [recipe]))
        assertEq(branchOf(atExit)[4].statements[0][0], 'define')
        const afterDeferred = _joinResults(source(ref(condition), choice, normal(), normal([['define', first, ['array', []], 'lazy']]), [recipe]))
        assertEq(branchOf(afterDeferred)[4].statements.length, 2)
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const withLoop = normal([['loop', { target, parameters: [id(90)], initial: [ref(value)], results: [], body: { statements: [], exit: ['break', target, []] } }]])
        assertEq(branchOf(_joinResults(source(ref(condition), choice, normal(), withLoop, [recipe])))[4].statements[0][0], 'define')
    },
    // A logical operator's right operand is the arm its left operand selects:
    // a recipe only it reads moves into it, as into a selection's arm, and is
    // required there. Source has no spelling for the recipe left outside.
    logicalRightOperandsAreTheArmTheyAreSelectedIn: () => {
        const condition = id(117), value = id(118), parsed = id(119)
        const allocation = /** @type {Value} */ (['array', [7]])
        const recipe = /** @type {Statement} */ (['define', value, allocation, 'lazy'])
        const field = /** @type {Value} */ (['.', ref(value), 0])
        const placed = /** @type {Value} */ (['block', result(field, [['define', value, allocation, 'required']])])
        // the operator as the initializer a later read shares, its right
        // operand a region
        const shared = _joinResults(result(['array', [ref(parsed), ref(parsed)]], [recipe, ['define', parsed, ['||', ref(condition), ['block', result(field)]], 'required']]))
        assertStructurallySame(shared.statements, [['define', parsed, ['||', ref(condition), placed], 'required']])
        // the operator as the exit, its right operand a plain value
        const exit = _joinResults(result(['??', ref(condition), ref(value)], [recipe]))
        assertStructurallySame(exit, result(['??', ref(condition), ['block', result(ref(value), [['define', value, allocation, 'required']])]]))
        // each operator yields its value on either side of its selection
        for (const [before, after, falsy, truthy] of /** @type {const} */ ([
            [result(['&&', ref(condition), ['block', result(field)]], [recipe]), result(['&&', ref(condition), placed]), false, 7],
            [result(['||', ref(condition), field], [recipe]), result(['||', ref(condition), placed]), 7, true],
        ])) {
            const joined = _joinResults(before)
            assertStructurallySame(joined, after)
            for (const block of [before, joined]) {
                assertEq(assertOk(toData(assertOk(evaluate(block, condition, false)))), falsy)
                assertEq(assertOk(toData(assertOk(evaluate(block, condition, true)))), truthy)
            }
        }
        // a left operand that reads the recipe demands it first: it stays
        const left = result(['||', field, ['block', result(ref(value))]], [recipe])
        assertStructurallySame(_joinResults(left).statements, [['define', value, allocation, 'required']])
    },
    // A declaration inside the right operand, the operator's value read
    // again after it: the declaration's recipe is the operand's, so source
    // can spell it.
    logicalRightOperandsKeepTheirDeclarationsInSource: () => {
        const text = /** @type {const} */ ('export default (m,s)=>{const p=m??(()=>{const t=[s];return t[0]?1:t;})();return p?p:0;};')
        /** @type {readonly (readonly [import('../../types.ts').Exp, import('../../types.ts').Exp, unknown])[]} */
        const cases = [[null, 5, 1], [null, 0, [0]], [2, 0, 2]]
        let graph = moduleGraph(text)
        let canonical = ''
        for (let round = 0; round < 3; round = round + 1) {
            for (const [m, s, expected] of cases) {
                const invoked = /** @type {import('../../types.ts').Exp} */ (['()', _defaultExport(graph), [m, s]])
                assertStructurallySame(assertOk(toData(assertOk(memo(assertOk(identityAnalysis(invoked)))({ args: [] })))), expected)
            }
            const source = assertOk(tryModuleStringify(graph))
            graph = moduleGraph(source)
            if (round === 1) { canonical = source }
            if (round === 2) { assertEq(source, canonical) }
        }
    },
    lazyAndIndirectFirstUsesRetainMemoStorage: () => {
        const condition = id(91), value = id(92), other = id(93), resultId = id(94)
        const recipe = /** @type {Statement} */ (['define', value, ['array', [7]], 'lazy'])
        const reads = normal([['define', resultId, ref(value), 'lazy']])
        const scoped = normal([['block', [id(95)], result(ref(value))]])
        const guarded = normal([['if', [id(96)], ref(other), result(ref(value)), result(0)]])
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const inLoop = normal([['loop', { target, parameters: [], initial: [], results: [id(97)], body: { statements: [], exit: ['break', target, [ref(value)]] } }]])
        for (const arm of [reads, scoped, guarded, inLoop]) {
            // The joined arm yields the value, so the arm reads it on every
            // path however it first reaches it: required at the arm's head,
            // and no memo storage left at the top. A loop that reads it on
            // the way to its `break` is one of those paths.
            const after = _joinResults(source(ref(condition), selected(ref(condition), 0, ref(value)), normal(), arm, [recipe]))
            assertEq(after.statements.includes(recipe), false)
        }
    },
    recipesRetainOneIdentityAtTheirFirstDemand: () => {
        const condition = id(98), value = id(99), other = id(100)
        const recipe = /** @type {Statement} */ (['define', value, ['array', [7]], 'lazy'])
        for (const before of [
            source(ref(condition), ['array', [ref(value), selected(ref(condition), ref(value))]], normal(), normal(), [recipe]),
            source(ref(condition), selected(ref(condition), ref(value), ref(value)), normal(), normal(), [recipe]),
            source(ref(condition), selected(ref(condition), 7), normal(), normal(), [recipe]),
            source(ref(condition), selected(ref(condition), 7), normal(), normal(), [recipe, ['define', other, ref(value), 'required']]),
            source(ref(value), selected(ref(value), 7), normal(), normal(), [recipe]),
        ]) {
            const definitions = _joinResults(before).statements.filter(statement => statement[0] === 'define' && statement[1] === value)
            assertEq(definitions.length, 1)
            assertEq(definitions[0][0] === 'define' ? definitions[0][2] : undefined, recipe[0] === 'define' ? recipe[2] : undefined)
        }
    },
    sharedSelectedResultsPrecedeFollowingCalls: () => {
        const condition = id(101), value = id(102), chosen = id(103), called = id(104), callee = id(105), ignored = id(106)
        const recipe = /** @type {Statement} */ (['define', value, ['array', [7]], 'lazy'])
        const phi = /** @type {Statement} */ (['define', chosen, selected(ref(condition), ['.', ref(value), 0]), 'lazy'])
        const before = source(ref(condition), ref(chosen), normal([['if', [], ['===', ['.', ref(value), 0], 0], { statements: [], exit: ['throw', 9] }, normal()]]), normal(), [recipe, phi])
        const after = _joinResults({ ...before, statements: [...before.statements, ['define', ignored, 1, 'lazy'], ['define', called, ['()', ref(callee), [ref(chosen)]], 'required']] })
        assertEq(after.statements.length, 3)
        const branch = after.statements[0]
        assert(branch[0] === 'if')
        assertEq(branch[1][0], chosen)
        assertEq(branch[3].statements[0][0], 'define')
        assertEq(after.statements[2][0], 'define')
        assertEq(branchOf(_joinResults(before))[1][0], chosen)
    },
    selectedRecipesCannotCrossEarlierUsesOrWork: () => {
        const condition = id(107), other = id(108), chosen = id(109), used = id(110)
        const phi = /** @type {Statement} */ (['define', chosen, selected(ref(condition), 7), 'lazy'])
        const base = source(ref(condition), ref(chosen), normal(), normal(), [phi])
        const afterEffect = /** @type {Block} */ ({ ...base, statements: [...base.statements, ['define', used, ['()', ref(other), []], 'required']] })
        const afterControl = /** @type {Block} */ ({ ...base, statements: [...base.statements, ['if', [], ref(other), normal(), normal()]] })
        const afterRegion = /** @type {Block} */ ({ ...base, statements: [...base.statements, ['block', [], normal()]] })
        const beforeUse = source(ref(condition), ref(chosen), normal(), normal(), [phi, ['define', used, ref(chosen), 'required']])
        const branchUse = source(ref(condition), ref(chosen), normal([['define', used, ref(chosen), 'required']]), normal(), [phi])
        // The statement's arms gain no result; the recipe itself may move to
        // its first demand or become required where it stands.
        for (const before of [afterEffect, afterControl, afterRegion, beforeUse, branchUse]) {
            assertStructurallySame(joinedCounts(_joinResults(before)), joinedCounts(before))
        }
    },
    followingTestsConsumeTheSelectedResult: () => {
        const condition = id(111), chosen = id(112)
        const phi = /** @type {Statement} */ (['define', chosen, selected(ref(condition), 7), 'lazy'])
        const base = source(ref(condition), 0, normal(), normal(), [phi])
        const after = _joinResults({ ...base, statements: [...base.statements, ['if', [], ['===', ref(chosen), 7], normal(), normal()]] })
        assertEq(after.statements.length, 2)
        const branch = after.statements[0]
        assert(branch[0] === 'if')
        assertEq(branch[1][0], chosen)
    },
    loopBranchesShareTheirSelectedResultInSource: () => {
        const text = /** @type {const} */ ('export default head=>{let tail=null;while(true){if(head instanceof Array){head=[head];}else if(head!==null&&head.head!==undefined){tail=[head.tail,tail];head=head.head;continue;}if(head!==null){return [head,tail];}if(tail===null){return null;}head=tail;tail=null;}};')
        /** @type {readonly (readonly [import('../../types.ts').Exp, unknown])[]} */
        const cases = [[null, null], [['{}', [[':', 'head', ['[]', [5]]], [':', 'tail', 6]]], [[[5]], [6, null]]]]
        let graph = moduleGraph(text)
        let canonical = ''
        for (let round = 0; round < 3; round = round + 1) {
            for (const [argument, expected] of cases) {
                const invoked = /** @type {import('../../types.ts').Exp} */ (['()', _defaultExport(graph), [argument]])
                assertStructurallySame(assertOk(toData(assertOk(memo(assertOk(identityAnalysis(invoked)))({ args: [] })))), expected)
            }
            const source = assertOk(tryModuleStringify(graph))
            graph = moduleGraph(source)
            if (round === 1) { canonical = source }
            if (round === 2) { assertEq(source, canonical) }
        }
    },
    // A recipe the block reads on every path that completes is required where
    // it stands: past a selected operand, but not through an optional step,
    // and not past a statement that can leave the block.
    recipesReadOnEveryPathAreRequiredWhereTheyStand: () => {
        const condition = id(113), cell = id(114), callee = id(115), other = id(116)
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const recipe = /** @type {Statement} */ (['define', cell, ['()', ref(callee), []], 'lazy'])
        const twice = /** @type {Value} */ (['array', [selected(ref(condition), ref(cell), 0), ref(cell)]])
        const leaving = /** @type {Statement} */ (['if', [], ref(other), { statements: [], exit: ['break', target, []] }, normal()])
        /** @type {readonly (readonly [Block, 'required' | 'lazy'])[]} */
        const cases = [
            [result(twice, [recipe]), 'required'],
            [result(['array', [['?.()', ref(callee), [ref(cell)]], selected(ref(condition), ref(cell), 0)]], [recipe]), 'lazy'],
            // an optional call that continues a member read skips its
            // arguments too; a plain call there evaluates them
            [result(['array', [['.', ref(callee), 'm', ['|?.()', [ref(cell)]]], selected(ref(condition), ref(cell), 0)]], [recipe]), 'lazy'],
            [result(['array', [selected(ref(condition), ref(cell), 0), ['.', ref(callee), 'm', ['|()', [ref(cell)]]]]], [recipe]), 'required'],
            [result(['array', [selected(ref(condition), ref(cell), 0), ['.', ref(callee), ['Number', ref(cell)]]]], [recipe]), 'required'],
            [result(['array', [['?:', ref(other), ref(cell), 0], selected(ref(condition), ref(cell), 0)]], [recipe]), 'lazy'],
            [result(twice, [recipe, leaving]), 'lazy'],
        ]
        for (const [before, mode] of cases) {
            const modes = _joinResults(before).statements.flatMap(statement => statement[0] === 'define' && statement[1] === cell ? [statement[3]] : [])
            assertStructurallySame(modes, [mode])
        }
        // A statement that declares the binding anew ends the reads of the
        // recipe: what follows reads the new declaration. The recipe stays
        // deferred, and one that fails is not met.
        const rebound = result(['array', [selected(ref(condition), 0, 1), ref(cell)]],
            [['define', cell, fail('outer'), 'lazy'], ['define', cell, 7, 'required']])
        const inner = result(['array', [selected(ref(condition), 0, 1), ['block', result(ref(cell), [['define', cell, 7, 'required']])]]],
            [['define', cell, fail('outer'), 'lazy']])
        for (const before of [rebound, inner]) {
            const after = _joinResults(before)
            assertEq(after.statements[0], before.statements[0])
            for (const block of [before, after]) {
                assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, false)))), [1, 7])
            }
        }
        // Both arms of a selection declare the binding anew before they read
        // it: neither reads the recipe, which stays deferred.
        const armsRebind = result(['array', [0, ['if', ref(condition), result(ref(cell), [['define', cell, 7, 'required']]), result(ref(cell), [['define', cell, 7, 'required']])]]],
            [['define', cell, fail('outer'), 'lazy']])
        const armsAfter = _joinResults(armsRebind)
        assertEq(armsAfter.statements[0], armsRebind.statements[0])
        for (const block of [armsRebind, armsAfter]) {
            assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, false)))), [0, 7])
        }
        // An operand that can return from the function ends what is certain:
        // a read after it is not met where the return is taken.
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        const returning = /** @type {Value} */ (['if', ref(condition), { statements: [], exit: ['return', owner, 7] }, result(0)])
        const transfers = /** @type {readonly Block[]} */ ([
            result(['array', [returning, ref(cell)]], [['define', cell, fail('outer'), 'lazy'], ['define', other, selected(ref(condition), 0, ref(cell)), 'required']]),
            result(['array', [['array', [returning, 1]], ref(cell)]], [['define', cell, fail('outer'), 'lazy'], ['define', other, selected(ref(condition), 0, ref(cell)), 'required']]),
            // a selection whose test can leave: its arms are not reached where it does
            result(['if', returning, result(ref(cell)), result(ref(cell))], [['define', cell, fail('outer'), 'lazy'], ['define', other, selected(ref(condition), 0, ref(cell)), 'required']]),
        ])
        for (const before of transfers) {
            const after = _joinResults(before)
            assertEq(after.statements[0], before.statements[0])
            // the function the operand returns from, called where it does
            for (const block of [before, after]) {
                const fn = /** @type {FastFunction} */ ({ target: owner, parameters: [condition], rest: null, self: null, captures: [],
                    body: { statements: block.statements, exit: ['return', owner, block.exit[0] === 'yield' ? block.exit[1][0] : undefined] } })
                const called = /** @type {import('../../types.ts').Exp} */ (['()', fromFast(result(['function', fn])), [true]])
                assertEq(assertOk(toData(assertOk(memo(assertOk(identityAnalysis(called)))({ args: [] })))), 7)
            }
        }
        // The path an optional call skips completes: a recipe that fails is
        // not met where neither the skipped argument nor the other arm runs.
        const skipped = result(['array', [['.', ['object', []], 'm', ['|?.()', [ref(cell)]]], selected(ref(condition), ref(cell), 0)]],
            [['define', cell, fail('shared'), 'lazy']])
        for (const block of [skipped, _joinResults(skipped)]) {
            assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, false)))), [undefined, 0])
            assertError(evaluate(block, condition, true))
        }
    },
    // Every path that completes the block or leaves it reads the recipe: it
    // is required where it stands. A path that ends unread keeps it deferred.
    recipesReadOnEveryPathThatLeavesAreRequired: () => {
        const condition = id(117), cell = id(118), callee = id(119), other = id(120), step = id(121), out = id(122)
        const outer = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const target = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        const recipe = /** @type {Statement} */ (['define', cell, ['()', ref(callee), []], 'lazy'])
        /** @type {(body: Block, parameters?: readonly BindingId[]) => Statement} */
        const loop = (body, parameters = [step]) => ['loop', { target, parameters, initial: [0], results: [out], body }]
        const again = ending(['continue', target, [['+', ref(step), 1]]])
        const returning = /** @type {Value} */ (['if', ref(condition), ending(['return', owner, 7]), result(0)])
        // read after a selection that may read it first: no one first demand
        const twice = /** @type {Value} */ (['array', [selected(ref(condition), ref(cell), 0), ref(cell)]])
        /** @type {readonly (readonly [Block, 'required' | 'lazy'])[]} */
        const cases = [
            // the path that leaves read the recipe in the test before it left
            [result(ref(cell), [recipe, ['if', [], ref(condition), normal([['if', [], ['===', ref(cell), 1], ending(['break', outer, []]), normal()]]), normal()]]), 'required'],
            // one that leaves unread, by a transfer or inside the values of one
            [result(twice, [recipe, ['if', [], ref(other), ending(['break', outer, []]), normal()]]), 'lazy'],
            [result(twice, [recipe, ['if', [], ref(other), ending(['break', outer, [returning]]), normal()]]), 'lazy'],
            // a path that fails is no path that completes
            [result(twice, [recipe, ['if', [], ref(other), ending(['throw', 'refused']), normal()]]), 'required'],
            // a `break` completes its loop: the read after the loop is on that path
            [result(twice, [recipe, loop(ending(['break', target, [1]], [['if', [], ref(other), ending(['break', target, [0]]), normal()]]))]), 'required'],
            // a read on the way to every `break`, a `continue` after it
            [result(ref(out), [recipe, loop(ending(['break', target, [0]], [['define', other, ref(cell), 'required'], ['if', [], ['<', ref(step), 1], again, normal()]]))]), 'required'],
            // a `continue` before the read: the path that never reads may never end
            [result(ref(out), [recipe, loop(ending(['break', target, [ref(cell)]], [['if', [], ['<', ref(step), 1], again, normal()]]))]), 'lazy'],
            // a loop that names its parameter as the recipe reads the parameter
            [result(ref(out), [recipe, loop(ending(['break', target, [ref(cell)]]), [cell])]), 'lazy'],
            // a loop no `break` leaves, failing on every pass: no path completes unread
            [result(['block', ending(['loop', { target, parameters: [step], initial: [0], results: [], body: ending(['throw', ref(cell)]) }])], [recipe]), 'required'],
            // a member read's computed step is evaluated whenever the read completes
            [result(['array', [selected(ref(condition), ref(cell), 0), ['.', ref(callee), 'm', ['|.', ['Number', ref(cell)]]]]], [recipe]), 'required'],
        ]
        for (const [before, mode] of cases) {
            const modes = _joinResults(before).statements.flatMap(statement => statement[0] === 'define' && statement[1] === cell ? [statement[3]] : [])
            assertStructurallySame(modes, [mode])
        }
        // Past a statement that declares the binding anew the rest ends any
        // way it can, with the reads in it of the other binding.
        const anew = /** @type {Statement} */ (['define', cell, 3, 'required'])
        for (const before of [
            ending(['throw', ref(cell)], [recipe, anew]),
            result(twice, [recipe, anew, ['if', [], ref(other), ending(['break', outer, []]), normal()]]),
            result(twice, [recipe, loop(ending(['break', target, [0]], [['if', [], ref(other), ending(['break', target, [1]]), normal()], anew]))]),
        ]) {
            assert(_joinResults(before).statements.includes(recipe))
        }
    },
    // One arm of a statement leaves, so what follows runs only after the
    // other: a recipe that arm and what follows always read is required at
    // its head and handed out as a result. The path that leaves never meets it.
    recipesAreRequiredInTheArmThatGoesOn: () => {
        const condition = id(123), cell = id(124), other = id(125), step = id(126), out = id(127), kept = id(128)
        const target = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const leaving = ending(['break', target, [5]])
        const reading = normal([['define', kept, ['array', [ref(cell)]], 'required']])
        /** @type {(recipe: Statement, statement: Statement, last?: Value) => Block} */
        const body = (recipe, statement, last = ref(cell)) => ending(['break', target, [last]], [recipe, statement])
        /** @type {(body: Block) => Block} */
        const looped = body => result(ref(out), [['loop', { target, parameters: [step], initial: [0], results: [out], body }]])
        const recipe = /** @type {Statement} */ (['define', cell, ['array', [7]], 'lazy'])
        const failing = /** @type {Statement} */ (['define', cell, fail('unread'), 'lazy'])
        for (const [then, otherwise, leaves] of /** @type {const} */ ([[leaving, reading, true], [reading, leaving, false]])) {
            const after = _joinResults(body(recipe, ['if', [], ref(condition), then, otherwise]))
            const arm = /** @type {Block} */ ({ statements: [['define', cell, ['array', [7]], 'required'], ...reading.statements], exit: ['yield', [ref(cell)]] })
            assertStructurallySame(after.statements, [['if', [cell], ref(condition), leaves ? leaving : arm, leaves ? arm : leaving]])
            for (const definition of [recipe, failing]) {
                const before = looped(body(definition, ['if', [], ref(condition), then, otherwise]))
                for (const block of [before, _joinResults(before)]) {
                    assertEq(assertOk(toData(assertOk(evaluate(block, condition, leaves)))), 5)
                    if (definition === recipe) { assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, !leaves)))), [7]) }
                }
            }
        }
        // Two statements that leave, one inside the arm the other goes on in:
        // the recipe is required where the inner arm reads it, and handed out
        // through both. A path that leaves at either never meets it.
        const inner = /** @type {Statement} */ (['if', [], ref(other), leaving, reading])
        const nested = _joinResults(body(recipe, ['if', [], ref(condition), leaving, normal([inner])]))
        const innerArm = /** @type {Block} */ ({ statements: [['define', cell, ['array', [7]], 'required'], ...reading.statements], exit: ['yield', [ref(cell)]] })
        assertStructurallySame(nested.statements, [['if', [cell], ref(condition), leaving, { statements: [['if', [cell], ref(other), leaving, innerArm]], exit: ['yield', [ref(cell)]] }]])
        const twoLeaves = looped(ending(['break', target, [ref(cell)]], [['define', other, ref(condition), 'required'], failing, ['if', [], ref(condition), leaving, normal([inner])]]))
        for (const block of [twoLeaves, _joinResults(twoLeaves)]) {
            assertEq(assertOk(toData(assertOk(evaluate(block, condition, true)))), 5)
        }
        // What follows need not read it where every path completing the arm did.
        const once = _joinResults(body(recipe, ['if', [], ref(condition), leaving, reading], selected(ref(other), 0, ref(cell))))
        assertEq(deferredCount(once), 0)
        // statements around the one that leaves stay where they are
        const first = /** @type {Statement} */ (['define', other, 1, 'required'])
        const around = _joinResults(ending(['break', target, [ref(cell)]], [first, recipe, ['if', [], ref(condition), leaving, reading]]))
        assertEq(around.statements[0], first)
        assertEq(around.statements.length, 2)
        // Not where the statement already yields the binding, where the arm
        // that leaves reads the recipe, where the arm that goes on declares
        // the binding anew, or where a path through it and what follows ends unread.
        const maybe = /** @type {Value} */ (selected(ref(other), ref(cell), 0))
        for (const before of [
            body(recipe, ['if', [cell], ref(condition), ending(['break', target, [ref(cell)]]), result(1)]),
            body(recipe, ['if', [], ref(condition), ending(['break', target, [maybe]]), reading]),
            body(recipe, ['if', [], ref(condition), leaving, normal([...reading.statements, ['define', cell, 3, 'required']])]),
            body(recipe, ['if', [], ref(condition), leaving, normal([['define', kept, maybe, 'required']])], selected(ref(other), 0, ref(cell))),
        ]) {
            assert(_joinResults(before).statements.includes(recipe))
        }
    },
    // A loop's body runs after its first pass is entered, so a read inside
    // one is no first demand of the value that holds the loop: a recipe
    // that fails is not met where no pass reads it.
    readsInsideLoopBodiesAreNoFirstDemand: () => {
        const condition = id(129), cell = id(130), step = id(131), out = id(132), kept = id(133)
        const target = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const recipe = /** @type {Statement} */ (['define', cell, fail('unread'), 'lazy'])
        const body = /** @type {Block} */ ({
            statements: [
                ['define', kept, selected(ref(condition), 1, ref(cell)), 'required'],
                ['if', [], ['<', ref(step), 1], { statements: [], exit: ['continue', target, [['+', ref(step), 1]]] }, normal()],
            ],
            exit: ['break', target, [ref(kept)]],
        })
        const before = result(['block', result(ref(out), [['loop', { target, parameters: [step], initial: [0], results: [out], body }]])], [recipe])
        const after = _joinResults(before)
        assertEq(after.statements[0], recipe)
        for (const block of [before, after]) {
            assertEq(assertOk(toData(assertOk(evaluate(block, condition, true)))), 1)
        }
    },
    // A recipe every read of which sits in one selected arm is carried into
    // that arm, wherever the selection is: a whole initializer, an operand of
    // one, the exit's value, or a region inside a value. There it stands at
    // its first demand, or at the arm's head where the arm reads it on every
    // path, a selection's test or both of its arms included.
    recipesAreCarriedIntoTheOneArmThatReadsThem: () => {
        const condition = id(134), cell = id(135), callee = id(136), other = id(137), chosen = id(138), parameter = id(139)
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const call = /** @type {Value} */ (['()', ref(callee), []])
        const recipe = /** @type {Statement} */ (['define', cell, call, 'lazy'])
        const after = /** @type {Value} */ (['array', [call, ref(cell)]])
        const tested = /** @type {Value} */ (['array', [call, ['if', ['===', ref(cell), 1], result(1), result(2)]]])
        const both = /** @type {Value} */ (['array', [call, selected(ref(other), ref(cell), ref(cell))]])
        const looping = /** @type {Block} */ ({ statements: [], exit: ['loop', { target, parameters: [parameter], initial: [after], results: [],
            body: { statements: [], exit: ['break', target, []] } }] })
        /** @type {readonly Block[]} */
        const carried = [
            result(ref(chosen), [recipe, ['define', chosen, selected(ref(condition), after, 0), 'required']]),
            result(ref(chosen), [recipe, ['define', chosen, ['array', [0, selected(ref(condition), 0, tested)]], 'required']]),
            result(ref(chosen), [recipe, ['define', chosen, ['array', [selected(ref(condition), both, 0)]], 'required']]),
            { statements: [recipe], exit: ['yield', [0, selected(ref(condition), after, 0)]] },
            result(0, [recipe, ['if', [], ref(condition), looping, normal()]]),
            result(ref(chosen), [['define', chosen, ['array', [selected(ref(condition), ['block', result(after, [recipe])], 0)]], 'required']]),
        ]
        for (const before of carried) {
            const placed = _joinResults(before)
            assertEq(deferredCount(before), 1)
            assertEq(deferredCount(placed), 0)
            // the arm holds it now, and no statement of the block does
            assert(!placed.statements.some(statement => statement[0] === 'define' && statement[1] === cell))
        }
        // read in both arms of the exit's two values, or in a function's
        // capture alone, it has no one arm, and stays
        /** @type {readonly Block[]} */
        const kept = [
            { statements: [recipe], exit: ['yield', [selected(ref(condition), after, 0), selected(ref(other), after, 0)]] },
            result(selected(ref(condition), ['array', [call, ['function', { target: { kind: 'function', index: 0 }, parameters: [], rest: null, self: null,
                captures: [{ binding: parameter, value: ['?.()', ref(callee), [ref(cell)]] }], body: { statements: [], exit: ['return', { kind: 'function', index: 0 }, 0] } }]]], 0), [recipe]),
        ]
        for (const before of kept) { assert(_joinResults(before).statements.includes(recipe)) }
    },
    // A recipe read only inside a later statement's arm has no join to move
    // it: it is placed at its first demand all the same.
    recipesMoveToTheirFirstDemandWithoutAJoin: () => {
        const text = /** @type {const} */ ('export default (f,a,b)=>{if(a===1){if(f(a)||b){return "a";}}if(a===2){if(f(a)||a){return "b";}}return null;};')
        /** @type {import('../../types.ts').Exp} */
        const isTwo = ['=>', 1, [], ['===', ['arg', 0], 2]]
        /** @type {readonly (readonly [number, number, unknown])[]} */
        const cases = [[1, 0, null], [1, 5, 'a'], [2, 0, 'b'], [3, 0, null]]
        let graph = moduleGraph(text)
        let canonical = ''
        for (let round = 0; round < 3; round = round + 1) {
            for (const [a, b, expected] of cases) {
                const invoked = /** @type {import('../../types.ts').Exp} */ (['()', _defaultExport(graph), [isTwo, a, b]])
                assertStructurallySame(assertOk(toData(assertOk(memo(assertOk(identityAnalysis(invoked)))({ args: [] })))), expected)
            }
            const source = assertOk(tryModuleStringify(graph))
            graph = moduleGraph(source)
            if (round === 1) { canonical = source }
            if (round === 2) { assertEq(source, canonical) }
        }
    },
    admittedHelperControlKeepsCanonicalSource: () => {
        const text = /** @type {const} */ ('const step=(i,sum)=>i%2===0?["normal",sum+i]:["continue"];export default n=>{let i=0;let sum=0;while(i<n){i=i+1;if(i>1){const c=step(i,sum);if(c[0]==="continue"){continue;}sum=c[1]+10;}else{sum=1;}}return [i,sum];};')
        let graph = moduleGraph(text)
        let canonical = ''
        /** @type {unknown} */
        let fingerprint = null
        for (let round = 0; round < 4; round = round + 1) {
            const invoked = /** @type {import('../../types.ts').Exp} */ (['()', _defaultExport(graph), [4]])
            assertStructurallySame(assertOk(toData(assertOk(memo(assertOk(identityAnalysis(invoked)))({ args: [] })))), [4, 27])
            const source = assertOk(tryModuleStringify(graph))
            graph = moduleGraph(source)
            const { root, nodes, scope, shared } = assertOk(identityAnalysis(graph))
            const actual = /** @type {const} */ ({ root, nodes, scope, shared })
            if (round === 0) { fingerprint = actual }
            else {
                assertStructurallySame(actual, fingerprint)
                if (round === 1) { canonical = source }
                else { assertEq(source, canonical) }
            }
        }
    },
    deferredPrefixesStillFailAcrossRegions: () => {
        const condition = id(140), earlier = id(141), chosen = id(142), use = id(143), output = id(144)
        const earlierRecipe = /** @type {Statement} */ (['define', earlier, fail('earlier'), 'lazy'])
        const choice = selected(ref(condition), fail('selected'), 0)
        const chosenRecipe = /** @type {Statement} */ (['define', chosen, choice, 'lazy'])
        const base = source(ref(condition), ref(use), normal(), normal(), [chosenRecipe])
        const used = /** @type {Block} */ ({ ...base, statements: [...base.statements, ['define', use, ['array', [ref(earlier), ref(chosen)]], 'required']] })
        const before = /** @type {Block} */ ({ ...used, statements: [earlierRecipe, ...used.statements] })
        const inherited = result(ref(output), [earlierRecipe, ['block', [output], used]])
        const extracted = source(ref(condition), ['array', [ref(earlier), choice]], normal(), normal(), [earlierRecipe])
        const localized = source(ref(condition), selected(ref(condition), ref(chosen), 0), normal([
            ['define', use, ['array', [ref(earlier), ref(chosen)]], 'required'],
        ]), normal(), [earlierRecipe, ['define', chosen, fail('selected'), 'lazy']])
        for (const block of [before, inherited, extracted, localized]) {
            // which of the two failures is met first is no observation
            for (const actual of [block, _joinResults(block)]) {
                assertError(evaluate(actual, condition, true))
            }
        }
    },
    operandBlocksRetainTheirFirstEvaluation: () => {
        const condition = id(145), local = id(146), other = id(147)
        for (const block of [
            result(selected(ref(condition), 7)),
            result(ref(local), [['define', local, selected(ref(condition), 7), 'required']]),
        ]) {
            const after = _joinResults(source(ref(condition), ['block', block]))
            assertEq(branchOf(after)[1].length, 1)
        }
        for (const block of [
            { statements: [], exit: /** @type {const} */ (['throw', 8]) },
            result(selected(ref(condition), 7), [['define', local, ['()', ref(other), []], 'required']]),
            result(selected(ref(condition), 7), [['define', local, 1, 'lazy']]),
            result(selected(ref(condition), 7), [['if', [], ref(other), normal(), normal()]]),
        ]) {
            const before = source(ref(condition), ['block', /** @type {Block} */ (block)])
            assertStructurallySame(_joinResults(before), before)
        }
    },
    deferredCaptureCallsStillFailAcrossFunctionBoundaries: () => {
        const condition = id(148), earlier = id(149), chosen = id(150), closure = id(151), use = id(152), captureA = id(153), captureB = id(154)
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        const throwOwner = /** @type {const} */ ({ kind: 'function', index: 1 })
        const thrower = /** @type {Value} */ (['function', { target: throwOwner, parameters: [], rest: null, self: null, captures: [], body: { statements: [], exit: ['throw', 'earlier'] } }])
        const callee = /** @type {Value} */ (['function', { target: owner, parameters: [], rest: null, self: null, captures: [
            { binding: captureA, value: ref(earlier) }, { binding: captureB, value: ref(chosen) },
        ], body: { statements: [], exit: ['return', owner, ref(captureB)] } }])
        const prefix = /** @type {readonly Statement[]} */ ([
            ['define', earlier, ['()', thrower, []], 'lazy'],
            ['define', chosen, selected(ref(condition), fail('selected'), 0), 'lazy'],
            ['define', closure, callee, 'lazy'],
        ])
        const base = source(ref(condition), ref(use), normal(), normal(), prefix)
        const before = /** @type {Block} */ ({ ...base, statements: [...base.statements, ['define', use, ['()', ref(closure), []], 'required']] })
        for (const block of [before, _joinResults(before)]) {
            assertError(evaluate(block, condition, true))
        }
    },
    deferredDependencyChecksShareTheirVisitedBindings: () => {
        const condition = id(155), shared = id(156), left = id(157), right = id(158), chosen = id(159), used = id(160)
        const before = source(ref(condition), ref(chosen), normal(), normal(), [
            ['define', shared, ['array', [7]], 'lazy'],
            ['define', left, ref(shared), 'lazy'], ['define', right, ref(shared), 'lazy'],
            ['define', chosen, selected(ref(condition), 9), 'lazy'],
            ['define', used, ['array', [ref(left), ref(right)]], 'required'],
        ])
        assertEq(branchOf(_joinResults(before))[1][0], chosen)
    },
    snapshotsCaptureTheSelectedNormalResult: () => {
        /** @type {readonly (readonly [string, readonly number[]])[]} */
        const cases = [
            ['let i=0;let sum=0;let current=()=>0;while(i<4){i=i+1;if(i>1){switch(i%2){case 0:{sum=sum+i;break;}default:{continue;}}sum=sum+10;}else{sum=1;}const snapshot=sum;current=()=>snapshot;}return [i,sum,current()];', [4, 27, 27]],
            ['let i=0;let current=()=>0;while(i<4){i=i+1;let sum=0;if(i>1){switch(i%2){case 0:{sum=sum+i;break;}default:{continue;}}sum=sum+10;}else{sum=1;}const snapshot=sum;current=()=>snapshot;}return [i,current()];', [4, 14]],
        ]
        for (const [body, expected] of cases) {
            for (const eager of [true, false]) {
                let graph = moduleGraph(`export default ${eager ? `(()=>{${body}})()` : `()=>{${body}}`};`)
                /** @type {unknown} */
                let stable = null
                let canonical = ''
                for (let round = 0; round < 7; round = round + 1) {
                    const exported = _defaultExport(graph)
                    const invoked = eager ? exported : /** @type {import('../../types.ts').Exp} */ (['()', exported, []])
                    assertStructurallySame(assertOk(toData(assertOk(memo(assertOk(identityAnalysis(invoked)))({ args: [] })))), expected)
                    const text = assertOk(tryModuleStringify(graph))
                    graph = moduleGraph(text)
                    const { root, nodes, scope, shared } = assertOk(identityAnalysis(graph))
                    const actual = /** @type {const} */ ({ root, nodes, scope, shared })
                    if (round === 0) { stable = actual }
                    else {
                        assertStructurallySame(actual, stable)
                        if (round === 1) { canonical = text }
                        else { assertEq(text, canonical) }
                    }
                }
            }
        }
    },
    existingJoinedBindingsStayAfterTheirDefiningArms: () => {
        const condition = id(161), joined = id(162), later = id(163)
        const branch = /** @type {Statement} */ (['if', [joined], ref(condition), result(1), result(2)])
        const value = selected(ref(condition), ['+', ref(joined), 1], ['+', ref(joined), 2])
        const direct = result(value, [branch])
        const shared = result(ref(later), [branch, ['define', later, value, 'lazy']])
        for (const before of [direct, shared]) {
            const after = _joinResults(before)
            assertStructurallySame(joinedCounts(after), joinedCounts(before))
            for (const block of [before, after]) {
                assertEq(assertOk(toData(assertOk(evaluate(block, condition, true)))), 2)
                assertEq(assertOk(toData(assertOk(evaluate(block, condition, false)))), 4)
            }
        }
    },
    dependentRecipesStayDeferredAfterRecoveredResults: () => {
        const condition = id(164), joined = id(165), later = id(166), alias = id(167)
        const prefix = /** @type {readonly Statement[]} */ ([
            ['define', joined, selected(ref(condition), 1, 2), 'lazy'],
            ['define', later, fail('deferred'), 'lazy'],
            ['define', alias, ['array', [ref(joined), ref(later)]], 'lazy'],
        ])
        const before = source(ref(condition), ['array', [ref(joined), selected(ref(condition), ref(alias), 0)]], normal(), normal(), prefix)
        const after = _joinResults(before)
        // deferred after the statement, or carried into the arm that reads
        // it: never required where the other arm's path would meet it
        assert(!after.statements.some(statement => statement[0] === 'define' && statement[1] === alias && statement[3] === 'required'))
        for (const block of [before, after]) {
            assertStructurallySame(assertOk(toData(assertOk(evaluate(block, condition, false)))), [2, 0])
            assertEq(assertOk(toData(assertError(evaluate(block, condition, true)))), 'deferred')
        }
    },
})
