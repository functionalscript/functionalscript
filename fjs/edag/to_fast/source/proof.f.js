/**
 * Source admission retains the supported graph domain before target rendering.
 *
 * @import { Exp, ExpOp } from '../../types.ts'
 * @import { Analysis, Node } from '../../analysis/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { Block, Loop, Value } from '../../../js/ast/types.ts'
 */

import { assertEq, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { identityAnalysis } from '../../analysis/module.f.js'
import { fromAnalysis } from '../module.f.js'
import { fromFast } from '../../from_fast/module.f.js'
import { sourceReason, sourceRefusal } from './module.f.js'
import { reverse } from '../../../types/list/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { generate } from '../../../types/array/module.f.js'

/** @type {(value: Exp, module?: boolean) => string | null} */
const reason = (value, module = false) => {
    const table = assertOk(identityAnalysis(value))
    return sourceReason(table, fromAnalysis(table), module)
}

/** @type {(value: Exp) => Exp} */
const shared = value => ['?:', true, value, value]

export const proof = {
    terminalLoopAdmissionChecksItsBodyAndEntryValues: () => {
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const binding = 0
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        /** @type {Block} */
        const body = { statements: [], exit: ['continue', target, [['ref', binding]]] }
        /** @type {Loop} */
        const loop = { target, parameters: [binding], initial: [0], results: [], body }
        /** @type {Block} */
        const terminal = { statements: [], exit: ['loop', loop] }
        const table = assertOk(identityAnalysis(0))
        assertEq(sourceReason(table, terminal), null)
        /** @type {Block} */
        const lazyBody = { statements: [['define', binding, ['array', []], 'lazy']], exit: ['return', owner, ['ref', binding]] }
        const refusal = /** @type {const} */ ('a shared node reached from outside the lazy operand that establishes it')
        assertEq(sourceReason(table, { statements: [], exit: ['loop', { ...loop, body: lazyBody }] }), refusal)
        /** @type {Block} */
        const lazyEntry = { statements: [], exit: ['loop', { target, parameters: [binding],
            initial: [['function', { target: owner, parameters: [], rest: null, self: null, captures: [], body: lazyBody }]], results: [], body }] }
        assertEq(sourceReason(table, lazyEntry), refusal)
        // The refusal names the node the recipe is of, where its binding is
        // an entry's, and a graph refusal the node it met.
        /** @type {Exp} */
        const made = ['[]', [['arg', 0]]]
        const graph = assertOk(identityAnalysis(['=>', 1, [], made]))
        /** @type {(index: number) => Block} */
        const deferred = index => ({ statements: [['define', index, ['array', []], 'lazy']], exit: ['yield', [0]] })
        assertEq(assertNotNullish(sourceRefusal(graph, deferred(1)))[1], made)
        assertEq(assertNotNullish(sourceRefusal(graph, deferred(100)))[1], null)
        /** @type {Exp} */
        const args = ['args']
        const reading = assertOk(identityAnalysis(['[]', [args]]))
        const refused = assertNotNullish(sourceRefusal(reading, fromAnalysis(reading)))
        assertEq(refused[0], 'a args node')
        assertEq(refused[1], args)
    },
    captures: () => {
        /** @type {Exp} */
        const array = ['[]', []]
        assertEq(reason(['=>', 0, [1], ['frame', 0]]), null)
        const missing = /** @type {const} */ (['undefined'])
        assertEq(reason(['[]', [missing, ['=>', 0, [missing], ['frame', 0]]]]), null)
        assertEq(reason(['=>', 0, [1, 1, missing, missing], ['[]', [['frame', 0], ['frame', 1], ['frame', 2], ['frame', 3]]]]), null)
        assertEq(reason(['=>', 0, [1], 7]), 'a frame slot the body never reads')
        assertEq(reason(['=>', 0, [array, array], ['[]', [['frame', 0], ['frame', 1]]]]), 'a frame slot that repeats another')
        assertEq(reason(['=>', 1, [], ['=>', 0, [['arg', 0], ['arg', 0]], ['[]', [['frame', 0], ['frame', 1]]]]]), 'a frame slot that repeats another')
        assertEq(reason(['=>', 0, [array], 1]), 'a frame slot the body never reads')
        assertEq(reason(['=>', 0, [array], ['frame', 0]]), null)
        assertEq(reason(['=>', 1, [], ['=>', 0, [['arg', 0]], ['frame', 0]]]), null)
        assertEq(reason(['=>', 0, [], ['=>', 0, [['rest']], ['frame', 0]]]), null)
        assertEq(reason(['=>', 0, [array], ['=>', 0, [['frame', 0]], ['frame', 0]]]), null)
        assertEq(reason(['[]', [['=>', 0, [], 1], ['=>', 0, [], 1]]]), null)
    },
    // An entry of an `option` is walked as a body is, a member's with its
    // body. The block is not read where the graph is refused.
    optionalParameters: () => {
        /** @type {(value: Exp) => string | undefined} */
        const refusal = value => sourceRefusal(assertOk(identityAnalysis(value)), { statements: [], exit: ['yield', []] })?.[0]
        assertEq(refusal(['=>', 0, [], 1, [['args']]]), 'a args node')
        assertEq(refusal(['=>', 0, [], 1, [2, ['args']]]), 'a args node')
        assertEq(refusal(['fn', ['group', [], [[0, 1], [0, 1, [['args']]]]], 1]), 'a args node')
        // a slot only a default reads is read
        assertEq(refusal(['=>', 0, [7], ['args'], [['frame', 0]]]), 'a args node')
    },
    groups: () => {
        assertEq(reason(['fn', ['group', [], [[0, ['self', 1]], [0, ['self', 0]]]], 0]), null)
        assertEq(reason(['fn', ['group', [], [
            [0, ['=>', 0, [['self', 0], ['self', 1]], ['[]', [['frame', 0], ['frame', 1]]]]],
            [0, ['self', 0]],
        ]], 0]), null)
        assertEq(reason(['fn', ['group', [], [[0, ['self', 1]], [0, 7]]], 0]), null)
    },
    sourceShapes: () => {
        assertEq(reason(1), null)
        assertEq(reason(['args']), 'a args node')
        assertEq(reason(['memberPresent', null, 'x']), 'an internal member-presence query')
        assertEq(reason(['memberPresent', ['[]', []], ['Number', 0]], true), 'an internal member-presence query')
        assertEq(reason(['()', ['=>', 0, [], 1], [['args']]]), 'a args node')
        assertEq(reason(['+', 1, 2]), null)
        assertEq(reason(['Boolean', ['undefined']]), null)
        assertEq(reason(['+', 1]), null)
        assertEq(reason([',', []]), 'a comma with fewer than two operands')
        assertEq(reason([',', [1]]), 'a comma with fewer than two operands')
        assertEq(reason([',', [1, 2]]), null)
        assertEq(reason(['[]', [[',', [1, 2]]]]), null)
        const operand = /** @type {const} */ ([',', [1, 2]])
        assertEq(reason(['[]', [operand, operand]]), null)
        assertEq(reason(['=>', 0, [], ['[]', [operand, operand]]]), null)
        assertEq(reason(['[]', [[',', [1, 2]]]], true), null)
        assertEq(reason(['=>', 0, [], [',', [['rest'], 1]]]), 'an anchor that is a name')
        assertEq(reason(['?:', true, [',', [1, 2]], 3]), null)
        assertEq(reason(['&&', false, [',', [1, 2]]]), null)
        assertEq(reason(['&&', false, 1], true), null)
        assertEq(reason(['throw', 1]), null)
        /** @type {Exp} */
        const scalar = ['+', 1, 2]
        assertEq(reason(shared(scalar)), null)
        assertEq(reason(shared(['+', scalar, scalar])), null)
        assertEq(reason(shared(['Object.is'])), null)
        assertEq(reason(shared([',', [1, 2]])), 'a shared node reached from outside the lazy operand that establishes it')
    },
    keys: () => {
        assertEq(reason(['.', null, 'length']), null)
        assertEq(reason(['.', null, 'constructor']), 'a read of the prohibited property name "constructor"')
        assertEq(reason(['.', null, 'push', ['|()', [0]]]), 'a call of the prohibited member function "push"')
        assertEq(reason(['.', null, 0]), null)
        for (const key of [NaN, Infinity, -0]) { assertEq(reason(['.', null, key]), 'a number key no literal reads back') }
        assertEq(reason(['.', null, ['Number', 0]]), null)
        assertEq(reason(/** @type {Exp} */ (/** @type {unknown} */ (['.', null, true]))), 'an access key that is no literal')
        assertEq(reason(/** @type {Exp} */ (/** @type {unknown} */ (['=>', 0, [], ['.', ['rest'], ['rest']]]))), 'an access key that is no literal')
        const key = /** @type {const} */ (['Number', 0])
        assertEq(reason(['[]', [['.', null, key], ['.', null, key]]]), 'a shared computed key')
        assertEq(reason(['?.', null, 'length', ['|.', 'at']]), 'a read of the prohibited property name "at"')
        assertEq(reason(['?.', null, 'x', ['|.', 'push', ['|()', []]]]), 'a call of the prohibited member function "push"')
        assertEq(reason(['?.', null, ['Number', [',', [1, 2]]], ['|.', ['Number', [',', [3, 4]]]]]), null)
        assertEq(reason(['?.()', null, [[',', [1, 2]]], ['|.', 'x', ['|?.()', [[',', [3, 4]]]]]]), null)
        const escaped = /** @type {Exp} */ ([
            '.', null, 'x',
            ['|?.()', [[',', [1, 2]]], ['|.', 'y', ['|!()', [[',', [3, 4]]]]]],
        ])
        assertEq(reason(escaped), null)
        assertEq(reason(['.', null, 'x', ['|()', [1]]]), null)
        assertEq(reason(['?.()', null, [1]]), null)
    },
    /** Direct result regions carry values without creating a capture boundary. */
    regions: () => {
        const first = 0
        const result = 1
        /** @type {Block} */
        const fast = {
            statements: [
                ['block', [first], { statements: [], exit: ['yield', [1]] }],
                ['if', [result], true,
                    { statements: [], exit: ['yield', [['ref', first]]] },
                    { statements: [], exit: ['yield', [2]] },
                ],
            ],
            exit: ['yield', [['ref', result]]],
        }
        const table = assertOk(identityAnalysis(fromFast(fast)))
        assertEq(sourceReason(table, fast), null)
    },
    identity: () => {
        /** @type {readonly Exp[]} */
        const minting = [
            ['[]', []], ['{}', []], ['=>', 0, [], 1], ['entry'], ['hasEntry'], ['slice'],
            ['()', ['=>', 0, [], 1], []], ['?.()', null, []], ['?.', null, 'x', ['|.', 'y']],
        ]
        for (const value of minting) {
            assertEq(reason(shared(value)), 'a shared node reached from outside the lazy operand that establishes it')
        }
        /** @type {Exp} */
        const array = ['[]', []]
        const field = /** @type {Exp} */ (['.', array, 'length'])
        assertEq(reason(shared(['+', 1, field])), 'a shared node reached from outside the lazy operand that establishes it')
        assertEq(reason(shared(field)), 'a shared node reached from outside the lazy operand that establishes it')
        assertEq(reason([',', [array, shared(field)]]), null)
        assertEq(reason(['?:', true, ['[]', [1]], ['[]', [1]]]), null)
        assertEq(reason(['=>', 1, [], ['?:', ['<', ['arg', 0], 3], ['()', ['self'], [['+', ['arg', 0], 1]]], ['arg', 0]]]), null)
    },
    deepValues: () => {
        /** @type {Exp} */
        let value = 1
        /** @type {Value} */
        let normalized = 1
        /** @type {List<ExpOp>} */
        let exps = null
        const count = 20_000
        const nodes = generate(count, index => /** @type {Node} */ (['~', index === 0 ? 1 : ['#', index - 1]]))
        for (let depth = 0; depth < count; depth += 1) { value = ['~', value]; normalized = ['~', normalized]; exps = { first: value, tail: exps } }
        /** @type {Analysis} */
        const table = { root: ['#', count - 1], nodes, scope: nodes.map(() => -1), shared: [], exps: toArray(reverse(exps)) }
        assertEq(sourceReason(table, { statements: [], exit: ['yield', [normalized]] }), null)
    },
}
