/**
 * Code preparation holds a function used once where its one call stood.
 * Source preparation keeps the function: FunctionalScript output spells
 * the graph, which holds it.
 *
 * @import { Block as NormalBlock, Function as NormalFunction, FunctionTarget, Statement, Value } from '../types.ts'
 */

import { assertStructurallySame } from '../../../asserts/module.f.js'
import { prepare, prepareFunction } from './module.f.js'

const [input, callee, parameter, slot] = /** @type {const} */ ([0, 1, 2, 3])

/** @type {FunctionTarget} */
const calling = { kind: 'function', index: 0 }
/** @type {FunctionTarget} */
const helping = { kind: 'function', index: 1 }

/** `callee = parameter => parameter + 1`. @type {Statement} */
const made = ['define', callee, ['function', { target: helping, parameters: [parameter], rest: null, self: null, captures: [],
    body: { statements: [], exit: ['return', helping, ['+', ['ref', parameter], 1]] } }], 'required']

/** What the callee returns for the caller's `input`. */
const sum = /** @type {const} */ (['+', ['ref', input], 1])

export const proof = /** @type {const} */ ({
    aFunctionCalledOnceIsItsBodyInCode: () => {
        // `input => { const callee = …; return callee(input) }`
        /** @type {NormalFunction} */
        const fn = { target: calling, parameters: [input], rest: null, self: null, captures: [],
            body: { statements: [made], exit: ['return', calling, ['()', ['ref', callee], [['ref', input]]]] } }
        assertStructurallySame(prepareFunction(fn), { ...fn, body: { statements: [], exit: ['return', calling, sum] } })
    },
    aFunctionThatTookInAnotherAnswersWithTheTextItHad: () => {
        // `callee` is made in the block and captured by the function the
        // block yields, which calls it
        /** @type {NormalFunction} */
        const holder = { target: calling, parameters: [input], rest: null, self: null, captures: [{ binding: slot, value: ['ref', callee] }],
            body: { statements: [], exit: ['return', calling, ['()', ['ref', slot], [['ref', input]]]] } }
        /** @type {NormalBlock} */
        const block = { statements: [made], exit: ['yield', [['function', holder]]] }
        // the function its text is written from is the one it was, its
        // capture a slot, prepared as the function is
        assertStructurallySame(prepare(block), { statements: [], exit: ['yield', [['function', {
            ...holder, captures: [], body: { statements: [], exit: ['return', calling, sum] },
            text: { ...holder, captures: [{ binding: slot, value: undefined }] },
        }]]] })
        // for source both functions stay
        assertStructurallySame(prepare(block, { sourceLoops: true }), { statements: [['define', callee, made[2]]], exit: block.exit })
    },
    noFunctionInATextHasATextOfItsOwn: () => {
        /** `() => value`, which answers with the text of `text`. @type {(value: Value, text?: NormalFunction) => NormalFunction} */
        const returning = (value, text) => ({ target: helping, parameters: [], rest: null, self: null, captures: [],
            body: { statements: [], exit: ['return', helping, value] }, ...text === undefined ? {} : { text } })
        const inner = returning(1, returning(2))
        const outer = returning(3, returning(['function', inner]))
        // the text of the function inside is asked of that function alone
        assertStructurallySame(prepareFunction(outer), returning(3, returning(['function', returning(1)])))
        assertStructurallySame(prepareFunction(inner), inner)
        // a group stays with its function
        const grouped = { ...returning(1), group: [callee] }
        assertStructurallySame(prepareFunction(grouped), grouped)
    },
})
