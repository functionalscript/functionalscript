/**
 * The `for…of` loop is read where every part of its shape holds, and each
 * part is one refusal where it does not.
 *
 * @import { BindingId, Block, Loop, Statement, Value } from '../../types.ts'
 */

import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../../../../asserts/module.f.js'
import { forOfLoopOf, round } from './module.f.js'

const given = 0
const items = 1
const cursor = 2
const total = 3
const sum = 4
const result = 5
const item = 6
const other = 7
const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
const outer = /** @type {const} */ ({ kind: 'loop', index: 1 })
const owner = /** @type {const} */ ({ kind: 'function', index: 2 })

/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]

/** @type {(value: Value) => Block} */
const yielding = value => ({ statements: [], exit: ['yield', [value]] })

/** @type {(source: Value) => Value} */
const guard = source => ['if', ['instanceof', source, 'Array'], yielding(source), yielding(['array', [['...', source]]])]

/** @type {Value} */
const access = ['.', ref(items), ['Number', ref(cursor)]]

/** @type {Value} */
const test = ['<', ref(cursor), ['.', ref(items), 'length']]

/** @type {Value} */
const advance = ['+', ref(cursor), 1]

/** @type {Block} */
const stop = { statements: [], exit: ['break', target, [ref(total)]] }

/** A round that adds its item to the total. @type {readonly Statement[]} */
const adding = [['define', sum, ['+', ref(total), access], 'required']]

/** @type {(statements: readonly Statement[], next?: readonly Value[]) => Loop} */
const loopOf = (statements, next = [ref(sum)]) => ({
    target, parameters: [cursor, total], initial: [0, 0], results: [result],
    body: { statements: [['if', [], test, { statements, exit: ['continue', target, [advance, ...next]] }, stop]], exit: ['yield', []] },
})

/** @type {(loop: Loop, source: Value) => Block} */
const givenOf = (loop, source) => ({ statements: [['define', items, guard(source), 'required'], ['loop', loop]], exit: ['yield', [ref(result)]] })

/** @type {(loop: Loop) => Block} */
const blockOf = loop => givenOf(loop, ref(given))

const loop = loopOf(adding)
const block = blockOf(loop)
const branch = loop.body.statements[0]

/** The loop with another body. @type {(body: Block) => Block} */
const bodied = body => blockOf({ ...loop, body })

/** The loop with another round. @type {(statements: readonly Statement[], next?: readonly Value[]) => Block} */
const rounded = (statements, next) => blockOf(loopOf(statements, next))

export const proof = /** @type {const} */ ({
    // The item is read in place, or named by a definition of the round.
    read: () => {
        const inPlace = assertNotNullish(forOfLoopOf(block, 0))
        assertEq(inPlace.item, null)
        assertEq(inPlace.target, target)
        assertStructurallySame([inPlace.source, inPlace.variables, inPlace.initial, inPlace.results], [ref(given), [total], [0], [result]])
        assertStructurallySame(round(inPlace, item), { statements: [['define', sum, ['+', ref(total), ref(item)], 'required']], exit: ['yield', [ref(sum)]] })
        const named = assertNotNullish(forOfLoopOf(rounded([['define', item, access, 'required'], ['define', sum, ['+', ref(total), ref(item)], 'required']]), 0))
        assertEq(named.item, item)
        assertStructurallySame(round(named, item), round(inPlace, item))
    },
    // What is given is a reference or a primitive, `undefined` among them.
    given: () => {
        assertEq(assertNotNullish(forOfLoopOf(givenOf(loop, 'ab'), 0)).source, 'ab')
        assertEq(assertNotNullish(forOfLoopOf(givenOf(loop, undefined), 0)).source, undefined)
        assertEq(forOfLoopOf(givenOf(loop, ['array', []]), 0), null)
    },
    // A round may hold loops of its own, a terminal one among them, and
    // transfers to those.
    held: () => {
        /** @type {Block} */
        const again = { statements: [], exit: ['continue', outer, []] }
        /** @type {Loop} */
        const inner = { target: outer, parameters: [], initial: [], results: [], body: { statements: [], exit: ['break', outer, []] } }
        assert(forOfLoopOf(rounded([['loop', inner], ...adding]), 0) !== null)
        assert(forOfLoopOf(rounded([['define', other, ['block', { statements: [], exit: ['loop', { ...inner, body: again }] }], 'lazy'], ...adding]), 0) !== null)
    },
    // Two statements are a guard and its loop, or nothing.
    statements: () => {
        const [first, second] = block.statements
        assert(first[0] === 'define')
        for (const statements of /** @type {readonly (readonly Statement[])[]} */ ([
            [first],
            [second, second],
            [first, first],
            [['define', items, first[2], 'lazy'], second],
            [['define', items, ref(given), 'required'], second],
            [['define', items, ['if', ref(given), yielding(1), yielding(2)], 'required'], second],
            [['define', items, ['if', ['instanceof', ref(given), 'Array'], yielding(ref(given)), yielding(ref(given))], 'required'], second],
        ])) {
            assertEq(forOfLoopOf({ statements, exit: block.exit }, 0), null)
        }
        assertEq(forOfLoopOf(block, 2), null)
    },
    // The loop counts from zero below the array's length and passes on
    // every variable.
    shape: () => {
        assert(branch[0] === 'if')
        const arm = branch[3]
        for (const refused of [
            blockOf({ ...loop, parameters: [], initial: [] }),
            bodied({ statements: [], exit: ['yield', []] }),
            bodied({ statements: adding, exit: ['yield', []] }),
            bodied({ statements: [['if', [], test, stop, stop]], exit: ['yield', []] }),
            bodied({ statements: [['if', [], test, { statements: adding, exit: ['continue', outer, [advance, ref(sum)]] }, stop]], exit: ['yield', []] }),
            bodied({ statements: [['if', [], test, arm, { statements: [], exit: ['break', outer, [ref(total)]] }]], exit: ['yield', []] }),
            bodied({ statements: [['if', [], true, arm, stop]], exit: ['yield', []] }),
            blockOf({ ...loop, initial: [1, 0] }),
            blockOf({ ...loop, initial: [0, 0, 0] }),
            blockOf({ ...loop, results: [] }),
            rounded(adding, []),
        ]) {
            assertEq(forOfLoopOf(refused, 0), null)
        }
    },
    // A round ends at its end alone, and reads the array and the count
    // by its item alone.
    round: () => {
        for (const refused of [
            rounded([...adding, ['if', [], true, { statements: [], exit: ['return', owner, 1] }, { statements: [], exit: ['yield', []] }]]),
            rounded([...adding, ['if', [], true, { statements: [], exit: ['break', outer, []] }, { statements: [], exit: ['yield', []] }]]),
            rounded([...adding, ['if', [], true, { statements: [], exit: ['continue', target, [advance, 1]] }, { statements: [], exit: ['yield', []] }]]),
            rounded([['define', sum, ['+', ref(cursor), access], 'required']]),
            rounded([['define', sum, ['+', ref(items), access], 'required']]),
            rounded(adding, [ref(total)]),
            blockOf({ ...loop, initial: [0, ref(items)] }),
            { ...block, exit: /** @type {Block['exit']} */ (['yield', [ref(items)]]) },
        ]) {
            assertEq(forOfLoopOf(refused, 0), null)
        }
    },
})
