/**
 * Proofs of [the exports that are values](./module.f.js): which exports
 * become a constant and its reader, where the constants stand, and what
 * stays as it is.
 *
 * @import { Block, Entry, Function as FastFunction, Statement, Value } from '../../../js/ast/types.ts'
 */

import { assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { valueExport, valueExports } from './module.f.js'

/** A function of no parameters that answers 1. @type {FastFunction} */
const one = {
    target: { kind: 'function', index: 0 }, parameters: [], rest: null, self: null, captures: [],
    body: { statements: [], exit: ['return', { kind: 'function', index: 0 }, 1] },
}

/** A module of `statements` that yields the object of `entries`. @type {(statements: readonly Statement[], entries: readonly Entry<Value>[]) => Block} */
const module = (statements, entries) => ({ statements, exit: ['yield', [['object', entries]]] })

/** The reader of the constant `b`, which it reads as `b + 1`. @type {(b: number, index: number) => Value} */
const reader = (b, index) => ['function', {
    target: { kind: 'function', index }, parameters: [], rest: null, self: null, captures: [{ binding: b + 1, value: ['ref', b] }],
    body: { statements: [], exit: ['return', { kind: 'function', index }, ['ref', b + 1]] },
}]

/** The pass of a program, which has no table. */
const untyped = valueExports(() => false)

export const proof = {
    name: () => assertEq(valueExport('main'), 'value.main'),
    // A value is a constant after the module's others, in the order of the exports; a function stays, a literal, a
    // binding's or one inside the blocks of the normalization.
    values: () => assertStructurallySame(
        untyped(module(
            [['define', 4, ['function', one], 'required'], ['define', 6, 2, 'required']],
            [[':', 'a', ['ref', 6]], [':', 'f', ['ref', 4]], [':', 'g', ['function', one]], [':', 'b', ['array', [1]]],
                [':', 'h', ['block', { statements: [], exit: ['yield', [['function', one]]] }]]])),
        module(
            [['define', 4, ['function', one], 'required'], ['define', 6, 2, 'required'],
                ['define', 7, ['ref', 6], 'required'], ['define', 13, ['array', [1]], 'required']],
            [[':', 'value.a', reader(7, -2)], [':', 'f', ['ref', 4]], [':', 'g', ['function', one]], [':', 'value.b', reader(13, -5)],
                [':', 'h', ['block', { statements: [], exit: ['yield', [['function', one]]] }]]])),
    // A function that the export alone reads is defined in the block around its value, and stays; a value defined there does not.
    around: () => {
        /** @type {(v: Value) => Value} */
        const inBlock = v => ['block', { statements: [['define', 4, v, 'required']], exit: ['yield', [['ref', 4]]] }]
        const kept = module([], [[':', 'f', inBlock(['function', one])]])
        assertEq(untyped(kept), kept)
        assertStructurallySame(untyped(module([], [[':', 'a', inBlock(2)]])),
            module([['define', 5, inBlock(2), 'required']], [[':', 'value.a', reader(5, -2)]]))
    },
    // A function with a rest parameter is a value too, a literal or a binding's.
    rest: () => {
        /** @type {FastFunction} */
        const all = /** @type {const} */ ({ ...one, rest: 2, body: { statements: [], exit: ['return', one.target, ['ref', 2]] } })
        assertStructurallySame(
            untyped(module([['define', 1, ['function', all], 'required']], [[':', 'a', ['ref', 1]], [':', 'b', ['function', all]]])),
            module(
                [['define', 1, ['function', all], 'required'], ['define', 3, ['ref', 1], 'required'], ['define', 5, ['function', all], 'required']],
                [[':', 'value.a', reader(3, -2)], [':', 'value.b', reader(5, -3)]]))
    },
    // An export that the table types, one of a computed name and a spread stay for the lowering to refuse, as a module that yields no exports does.
    kept: () => {
        const typed = module([], [[':', 'k', 1]])
        assertEq(valueExports(k => k === 'k')(typed), typed)
        const computed = module([['if', [], true, { statements: [], exit: ['yield', []] }, { statements: [], exit: ['yield', []] }]], [['...', ['ref', 1]], [':', ['ref', 1], 1]])
        assertEq(untyped(computed), computed)
        for (const exit of /** @type {readonly Block['exit'][]} */ ([['throw', 1], ['yield', []], ['yield', [1]], ['yield', [['array', []]]]])) {
            const block = { statements: [], exit }
            assertEq(untyped(block), block)
        }
    },
}
