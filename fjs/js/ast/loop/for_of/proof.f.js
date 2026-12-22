/**
 * The `for…of` loop is read where every part of its shape holds, and each
 * part is one refusal where it does not.
 *
 * @import { BindingId, Block, Loop, Statement, Value } from '../../types.ts'
 */

import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../../../../asserts/module.f.js'
import { generate } from '../../../../types/array/generate/module.f.js'
import { ends, forOfLoopOf, mapEnds, round } from './module.f.js'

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

/** A decision between two arms. @type {(then: Block, otherwise: Block) => Statement} */
const whether = (then, otherwise) => ['if', [], ['<', access, 0], then, otherwise]

/** A block that is a decision alone. @type {(then: Block, otherwise: Block) => Block} */
const decided = (then, otherwise) => ({ statements: [whether(then, otherwise)], exit: ['yield', []] })

/** The loop with a round that ends at each arm of a decision. @type {(statements: readonly Statement[], then: Block, otherwise: Block) => Block} */
const deciding = (statements, then, otherwise) => bodied({ statements: [['if', [], test, { statements: [...statements, whether(then, otherwise)], exit: ['yield', []] }, stop]], exit: ['yield', []] })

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
    // A round that is a decision of its ends: each arm continues with the
    // next count and every variable's next value, and is answered
    // continuing with the values alone.
    decision: () => {
        /** @type {Block} */
        const skipped = { statements: [], exit: ['continue', target, [advance, ref(total)]] }
        /** @type {Block} */
        const added = { statements: adding, exit: ['continue', target, [advance, ref(sum)]] }
        const made = assertNotNullish(forOfLoopOf(deciding([], skipped, added), 0))
        assertStructurallySame(made.variables, [total])
        assertStructurallySame(round(made, item), { statements: [['if', [], ['<', ref(item), 0],
            { statements: [], exit: ['continue', target, [ref(total)]] },
            { statements: [['define', sum, ['+', ref(total), ref(item)], 'required']], exit: ['continue', target, [ref(sum)]] }]], exit: ['yield', []] })
        // an arm may be a decision in turn, and may end by no `continue`
        /** @type {Block} */
        const failing = { statements: [], exit: ['throw', 1] }
        const deep = assertNotNullish(forOfLoopOf(deciding([], decided(skipped, added), failing), 0))
        assertEq(ends(target)(deep.body).length, 2)
        assertEq(ends(target)(assertNotNullish(forOfLoopOf(deciding([], failing, added), 0)).body).length, 1)
        for (const refused of [
            // no end, or an end that is not one
            deciding([], failing, failing),
            deciding([], { statements: [], exit: ['break', target, [ref(total)]] }, added),
            deciding([], { statements: [], exit: ['return', owner, 1] }, added),
            deciding([], { statements: [], exit: ['continue', target, [0, ref(total)]] }, added),
            deciding([], { statements: [], exit: ['continue', target, [advance]] }, added),
            // a variable no end changes, and a value an end makes where it hands it on
            deciding([], skipped, skipped),
            deciding([], skipped, { statements: [], exit: ['continue', target, [advance, ['+', ref(total), access]]] }),
            // a `continue` that closes no arm: before a statement, under results, in a value, in a loop
            rounded([...adding, whether(skipped, { statements: [], exit: ['yield', []] })]),
            deciding([['if', [other], true, skipped, { statements: [], exit: ['yield', [1]] }]], skipped, added),
            deciding([['define', other, ['if', true, skipped, { statements: [], exit: ['yield', [1]] }], 'required']], skipped, added),
            deciding([['loop', { target: outer, parameters: [], initial: [], results: [], body: skipped }]], skipped, added),
        ]) {
            assertEq(forOfLoopOf(refused, 0), null)
        }
    },
    // The ends of a round are found arm by arm, and each is handed what
    // it continues with.
    ends: () => {
        /** @type {(value: Value) => Block} */
        const again = value => ({ statements: [], exit: ['continue', target, [value]] })
        const nested = decided(again(1), decided(again(2), { statements: [], exit: ['continue', outer, [3]] }))
        assertStructurallySame(ends(target)(nested), [again(1), again(2)])
        assertStructurallySame(ends(target)(again(1)), [again(1)])
        assertStructurallySame(ends(target)({ statements: [], exit: ['yield', []] }), [])
        assertStructurallySame(ends(target)({ ...nested, exit: ['yield', [1]] }), [])
        assertStructurallySame(ends(target)(mapEnds(target, ([value]) => [value, 0])(nested)).map(end => end.exit[2]), [[1, 0], [2, 0]])
        // past the short-list bound the ends stay in the same order
        /** @type {(n: number) => Block} */
        const many = n => n === 0 ? again(1) : decided(many(n - 1), again(2))
        assertEq(ends(target)(many(40)).length, 41)
        const loops = generate(40, i => {
            const inner = /** @type {const} */ ({ kind: 'loop', index: 42 - i })
            return /** @type {Statement} */ (['loop', { target: inner, parameters: [], initial: [], results: [], body: { statements: [], exit: ['break', inner, []] } }])
        })
        assert(forOfLoopOf(rounded([...loops, ...adding]), 0) !== null)
        assertEq(forOfLoopOf(rounded([...loops, ['if', [], true, { statements: [], exit: ['break', outer, []] }, { statements: [], exit: ['yield', []] }], ...adding]), 0), null)
    },
    // A round with one end reads the array and the count by its item
    // alone, and nothing else leaves it.
    round: () => {
        for (const refused of [
            rounded([...adding, ['if', [], true, { statements: [], exit: ['return', owner, 1] }, { statements: [], exit: ['yield', []] }]]),
            rounded([...adding, ['if', [], true, { statements: [], exit: ['break', outer, []] }, { statements: [], exit: ['yield', []] }]]),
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
