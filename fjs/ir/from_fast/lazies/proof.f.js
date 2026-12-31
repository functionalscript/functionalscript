/**
 * Proofs of [lazy definitions made ordinary](./module.f.js): what the pass
 * makes of each form that reads one, and each body that it leaves.
 *
 * @import { BindingId, Block, Exit, Function as FastFunction, Loop, Statement, Value } from '../../../js/ast/types.ts'
 */

import { assert, assertEq, assertStructurallySame as same } from '../../../asserts/module.f.js'
import { collisions } from '../../../js/ast/unique/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'
import { limit, withoutLazy } from './module.f.js'

const target = /** @type {const} */ ({ kind: 'function', index: 0 })
const inner = /** @type {const} */ ({ kind: 'function', index: 2 })
const around = /** @type {const} */ ({ kind: 'loop', index: 0 })

/** @type {(id: BindingId, v: Value) => Statement} */
const define = (id, v) => ['define', id, v, 'required']
/** @type {(id: BindingId, v: Value) => Statement} */
const lazy = (id, v) => ['define', id, v, 'lazy']
/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]
/** @type {(statements: readonly Statement[], exit?: Exit) => Block} */
const block = (statements, exit = ['yield', []]) => ({ statements, exit })
/** @type {(...values: readonly Value[]) => Block} */
const yields = (...values) => block([], ['yield', values])
/** @type {(v: Value, statements?: readonly Statement[]) => Block} */
const answers = (v, statements = []) => block(statements, ['return', target, v])
/** @type {(a: Value, b: Value) => Value} */
const sum = (a, b) => ['+', a, b]
/** The value that the lazy definitions of the proofs make of the parameter. */
const made = sum(ref(0), 1)
/** A function of the parameters 0 and 1. @type {(body: Block, more?: Partial<FastFunction>) => Value} */
const fn = (body, more = {}) => ['function', { target, parameters: [0, 1], rest: null, self: null, captures: [], body, ...more }]
/** A loop of the parameters 3 and 4, which start as the function's, and the result 5. @type {(body: Block, more?: Partial<Loop>) => Loop} */
const loop = (body, more = {}) => ({ target: around, parameters: [3, 4], initial: [ref(0), ref(1)], results: [5], body, ...more })

/** The body that the pass makes of a function's, which declares each binding once. @type {(f: Value) => Block} */
const bodyOf = f => {
    const module = withoutLazy(yields(f))
    assertEq(collisions(module).length, 0)
    assert(module.exit[0] === 'yield')
    const [value] = module.exit[1]
    assert(value instanceof Array && value[0] === 'function')
    return value[1].body
}

/** The pass leaves the module as it is. @type {(module: Block) => void} */
const kept = module => { assertEq(withoutLazy(module), module) }

/** The pass leaves each body of the module as it is, with its lazy definitions. @type {(module: Block) => void} */
const left = module => { same(withoutLazy(module), module) }

export const proof = {
    // A module that defines nothing lazily is the module it was.
    untouched: () => {
        kept(yields(fn(answers(sum(ref(0), ref(1))))))
        kept(block([define(2, 1)], ['yield', [ref(2)]]))
    },
    // The first reading evaluates a copy of the initializer, defined just before, and a later one reads that.
    firstReading: () => {
        same(bodyOf(fn(answers(sum(ref(2), ref(2)), [lazy(2, made)]))), { statements: [['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['+', ['ref', 4], ['ref', 4]]] })
        // One that nothing reads is not evaluated.
        same(bodyOf(fn(answers(ref(0), [lazy(2, made)]))), { statements: [], exit: ['return', target, ['ref', 0]] })
        // A definition that reads another evaluates that one first, where nothing did.
        same(bodyOf(fn(answers(sum(ref(3), ref(2)), [lazy(2, made), lazy(3, sum(ref(2), ref(2)))]))), { statements: [['define', 6, ['+', ['ref', 0], 1], 'required'], ['define', 5, ['+', ['ref', 6], ['ref', 6]], 'required']], exit: ['return', target, ['+', ['ref', 5], ['ref', 6]]] })
        // What a copy declares is its own in each: a definition, an `if` of a result, a loop and a function.
        same(bodyOf(fn(block([lazy(2, ['block', block([define(6, 1), ['if', [7], ref(6), yields(1), yields(2)], ['loop', loop(block([], ['break', around, [fn(answers(ref(8)), { target: inner, parameters: [8] })]]))]], ['yield', [sum(ref(7), ref(5))]])]), ['if', [], ref(1), answers(ref(2)), answers(sum(ref(2), 1))]]))), { statements: [['if', [], ['ref', 1], { statements: [['define', 18, ['block', { statements: [['define', 10, 1, 'required'], ['if', [11], ['ref', 10], { statements: [], exit: ['yield', [1]] }, { statements: [], exit: ['yield', [2]] }], ['loop', { target: { kind: 'loop', index: 16 }, parameters: [12, 13], initial: [['ref', 0], ['ref', 1]], results: [14], body: { statements: [], exit: ['break', { kind: 'loop', index: 16 }, [['function', { target: { kind: 'function', index: 17 }, parameters: [15], rest: null, self: null, captures: [], body: { statements: [], exit: ['return', { kind: 'function', index: 16 }, ['ref', 15]] } }]]] } }]], exit: ['yield', [['+', ['ref', 11], ['ref', 14]]]] }], 'required']], exit: ['return', target, ['ref', 18]] }, { statements: [['define', 27, ['block', { statements: [['define', 19, 1, 'required'], ['if', [20], ['ref', 19], { statements: [], exit: ['yield', [1]] }, { statements: [], exit: ['yield', [2]] }], ['loop', { target: { kind: 'loop', index: 25 }, parameters: [21, 22], initial: [['ref', 0], ['ref', 1]], results: [23], body: { statements: [], exit: ['break', { kind: 'loop', index: 25 }, [['function', { target: { kind: 'function', index: 26 }, parameters: [24], rest: null, self: null, captures: [], body: { statements: [], exit: ['return', { kind: 'function', index: 25 }, ['ref', 24]] } }]]] } }]], exit: ['yield', [['+', ['ref', 20], ['ref', 23]]]] }], 'required']], exit: ['return', target, ['+', ['ref', 27], 1]] }]], exit: ['yield', []] })
    },
    // An `if` hands on what its arms learned, where something after it reads the definition.
    arms: () => {
        // One arm evaluated it: its value and whether it did, and the reading after asks.
        same(bodyOf(fn(answers(sum(ref(3), ref(2)), [lazy(2, made), ['if', [3], ref(1), yields(ref(2)), yields(0)]]))), { statements: [['if', [3, 6, 7], ['ref', 1], { statements: [['define', 5, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 5], ['ref', 5], true]] }, { statements: [], exit: ['yield', [0, undefined, false]] }], ['if', [8], ['ref', 7], { statements: [], exit: ['yield', [['ref', 6]]] }, { statements: [], exit: ['yield', [['+', ['ref', 0], 1]]] }]], exit: ['return', target, ['+', ['ref', 3], ['ref', 8]]] })
        // Both did: the value alone.
        same(bodyOf(fn(answers(sum(ref(3), ref(2)), [lazy(2, made), ['if', [3], ref(1), yields(ref(2)), yields(sum(ref(2), 1))]]))), { statements: [['if', [3, 7], ['ref', 1], { statements: [['define', 5, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 5], ['ref', 5]]] }, { statements: [['define', 6, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['+', ['ref', 6], 1], ['ref', 6]]] }]], exit: ['return', target, ['+', ['ref', 3], ['ref', 7]]] })
        // Nothing reads it after: nothing is handed on.
        same(bodyOf(fn(answers(ref(3), [lazy(2, made), ['if', [3], ref(1), yields(ref(2)), yields(0)]]))), { statements: [['if', [3], ['ref', 1], { statements: [['define', 5, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 5]]] }, { statements: [], exit: ['yield', [0]] }]], exit: ['return', target, ['ref', 3]] })
        // The arm that evaluated it leaves, so what follows knows that nothing did.
        same(bodyOf(fn(answers(sum(ref(0), ref(2)), [lazy(2, made), ['if', [], ref(1), answers(ref(2)), yields()]]))), { statements: [['if', [], ['ref', 1], { statements: [['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['ref', 4]] }, { statements: [], exit: ['yield', []] }], ['define', 5, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['+', ['ref', 0], ['ref', 5]]] })
        // The arm that goes on evaluated it, so what follows reads its value.
        same(bodyOf(fn(answers(sum(ref(0), ref(2)), [lazy(2, made), ['if', [], ref(1), answers(0), block([define(3, ref(2))])]]))), { statements: [['if', [6], ['ref', 1], { statements: [], exit: ['return', target, 0] }, { statements: [['define', 5, ['+', ['ref', 0], 1], 'required'], ['define', 3, ['ref', 5], 'required']], exit: ['yield', [['ref', 5]]] }]], exit: ['return', target, ['+', ['ref', 0], ['ref', 6]]] })
        // Both arms leave.
        same(bodyOf(fn(block([lazy(2, made), ['if', [], ref(1), answers(ref(2)), answers(0)]]))), { statements: [['if', [], ['ref', 1], { statements: [['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['ref', 4]] }, { statements: [], exit: ['return', target, 0] }]], exit: ['yield', []] })
        // An `if` in an arm hands on to the arm, and the arm to what follows. A definition of the arm stays in it.
        same(bodyOf(fn(answers(sum(ref(3), ref(2)), [lazy(2, made), ['if', [3], ref(1), block([lazy(6, sum(ref(0), 2)), ['if', [4], ref(0), yields(ref(2)), yields(ref(6))]], ['yield', [ref(4)]]), yields(0)]]))), { statements: [['if', [3, 12, 13], ['ref', 1], { statements: [['if', [4, 10, 11], ['ref', 0], { statements: [['define', 8, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 8], ['ref', 8], true]] }, { statements: [['define', 9, ['+', ['ref', 0], 2], 'required']], exit: ['yield', [['ref', 9], undefined, false]] }]], exit: ['yield', [['ref', 4], ['ref', 10], ['ref', 11]]] }, { statements: [], exit: ['yield', [0, undefined, false]] }], ['if', [14], ['ref', 13], { statements: [], exit: ['yield', [['ref', 12]]] }, { statements: [], exit: ['yield', [['+', ['ref', 0], 1]]] }]], exit: ['return', target, ['+', ['ref', 3], ['ref', 14]]] })
        // A reading that asks, in an arm, and one after it.
        same(bodyOf(fn(answers(sum(ref(4), ref(2)), [lazy(2, made), ['if', [3], ref(1), yields(ref(2)), yields(0)], ['if', [4], ref(0), yields(ref(2)), yields(ref(3))]]))), { statements: [['if', [3, 7, 8], ['ref', 1], { statements: [['define', 6, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 6], ['ref', 6], true]] }, { statements: [], exit: ['yield', [0, undefined, false]] }], ['if', [4, 10, 11], ['ref', 0], { statements: [['if', [9], ['ref', 8], { statements: [], exit: ['yield', [['ref', 7]]] }, { statements: [], exit: ['yield', [['+', ['ref', 0], 1]]] }]], exit: ['yield', [['ref', 9], ['ref', 9], true]] }, { statements: [], exit: ['yield', [['ref', 3], ['ref', 7], ['ref', 8]]] }], ['if', [12], ['ref', 11], { statements: [], exit: ['yield', [['ref', 10]]] }, { statements: [], exit: ['yield', [['+', ['ref', 0], 1]]] }]], exit: ['return', target, ['+', ['ref', 4], ['ref', 12]]] })
        // A definition whose copy reads another that only one arm evaluated.
        same(bodyOf(fn(answers(ref(6), [lazy(2, made), lazy(6, sum(ref(2), 2)), ['if', [3], ref(1), yields(ref(2)), yields(0)]]))), { statements: [['if', [3, 9, 10], ['ref', 1], { statements: [['define', 8, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 8], ['ref', 8], true]] }, { statements: [], exit: ['yield', [0, undefined, false]] }], ['if', [12], ['ref', 10], { statements: [], exit: ['yield', [['ref', 9]]] }, { statements: [], exit: ['yield', [['+', ['ref', 0], 1]]] }], ['define', 11, ['+', ['ref', 12], 2], 'required']], exit: ['return', target, ['ref', 11]] })
    },
    // A value that chooses is the statement that chooses, where its arms hand something on.
    values: () => {
        same(bodyOf(fn(answers(sum(['?:', ref(1), ref(2), 0], ref(2)), [lazy(2, made)]))), { statements: [['if', [4, 6, 7], ['ref', 1], { statements: [['define', 5, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 5], ['ref', 5], true]] }, { statements: [], exit: ['yield', [0, undefined, false]] }], ['if', [8], ['ref', 7], { statements: [], exit: ['yield', [['ref', 6]]] }, { statements: [], exit: ['yield', [['+', ['ref', 0], 1]]] }]], exit: ['return', target, ['+', ['ref', 4], ['ref', 8]]] })
        same(bodyOf(fn(answers(sum(['if', ref(1), yields(ref(2)), yields(0)], ref(2)), [lazy(2, made)]))), { statements: [['if', [4, 6, 7], ['ref', 1], { statements: [['define', 5, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 5], ['ref', 5], true]] }, { statements: [], exit: ['yield', [0, undefined, false]] }], ['if', [8], ['ref', 7], { statements: [], exit: ['yield', [['ref', 6]]] }, { statements: [], exit: ['yield', [['+', ['ref', 0], 1]]] }]], exit: ['return', target, ['+', ['ref', 4], ['ref', 8]]] })
        same(bodyOf(fn(answers(sum(['&&', ref(1), ref(2)], ref(2)), [lazy(2, made)]))), { statements: [['define', 4, ['ref', 1], 'required'], ['if', [5, 7, 8], ['ref', 4], { statements: [['define', 6, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 6], ['ref', 6], true]] }, { statements: [], exit: ['yield', [['ref', 4], undefined, false]] }], ['if', [9], ['ref', 8], { statements: [], exit: ['yield', [['ref', 7]]] }, { statements: [], exit: ['yield', [['+', ['ref', 0], 1]]] }]], exit: ['return', target, ['+', ['ref', 5], ['ref', 9]]] })
        same(bodyOf(fn(answers(sum(['||', ref(1), ref(2)], ref(2)), [lazy(2, made)]))), { statements: [['define', 4, ['ref', 1], 'required'], ['if', [5, 7, 8], ['ref', 4], { statements: [], exit: ['yield', [['ref', 4], undefined, false]] }, { statements: [['define', 6, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 6], ['ref', 6], true]] }], ['if', [9], ['ref', 8], { statements: [], exit: ['yield', [['ref', 7]]] }, { statements: [], exit: ['yield', [['+', ['ref', 0], 1]]] }]], exit: ['return', target, ['+', ['ref', 5], ['ref', 9]]] })
        same(bodyOf(fn(answers(sum(['??', ref(1), ref(2)], ref(2)), [lazy(2, made)]))), { statements: [['define', 4, ['ref', 1], 'required'], ['if', [5, 7, 8], ['?:', ['===', ['ref', 4], null], true, ['===', ['ref', 4], undefined]], { statements: [['define', 6, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 6], ['ref', 6], true]] }, { statements: [], exit: ['yield', [['ref', 4], undefined, false]] }], ['if', [9], ['ref', 8], { statements: [], exit: ['yield', [['ref', 7]]] }, { statements: [], exit: ['yield', [['+', ['ref', 0], 1]]] }]], exit: ['return', target, ['+', ['ref', 5], ['ref', 9]]] })
        // Where they hand nothing on, it stays a value, its arms rewritten.
        same(bodyOf(fn(answers(['||', ref(1), ref(2)], [lazy(2, made)]))), { statements: [['define', 4, ['ref', 1], 'required']], exit: ['return', target, ['if', ['ref', 4], { statements: [], exit: ['yield', [['ref', 4]]] }, { statements: [['define', 6, ['+', ['ref', 0], 1], 'required']], exit: ['yield', [['ref', 6]]] }]] })
        same(bodyOf(fn(answers(['?:', ref(2), ref(2), 0], [lazy(2, made)]))), { statements: [['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['if', ['ref', 4], { statements: [], exit: ['yield', [['ref', 4]]] }, { statements: [], exit: ['yield', [0]] }]] })
        same(bodyOf(fn(answers(['if', sum(ref(2), 1), yields(ref(2)), yields(0)], [lazy(2, made)]))), { statements: [['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['if', ['+', ['ref', 4], 1], { statements: [], exit: ['yield', [['ref', 4]]] }, { statements: [], exit: ['yield', [0]] }]] })
        same(bodyOf(fn(answers(['&&', ref(2), ref(1)], [lazy(2, made)]))), { statements: [['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['&&', ['ref', 4], ['ref', 1]]] })
        // The statements of a block that completes stand before what reads it, and one that leaves stays a block.
        same(bodyOf(fn(answers(sum(['block', block([define(3, ref(2))], ['yield', [ref(3)]])], ref(2)), [lazy(2, made)]))), { statements: [['define', 5, ['+', ['ref', 0], 1], 'required'], ['define', 3, ['ref', 5], 'required']], exit: ['return', target, ['+', ['ref', 3], ['ref', 5]]] })
        same(bodyOf(fn(answers(['block', answers(ref(2))], [lazy(2, made)]))), { statements: [], exit: ['return', target, ['block', { statements: [['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['ref', 4]] }]] })
        same(bodyOf(fn(answers(sum(ref(3), ref(2)), [lazy(2, made), ['block', [3], yields(ref(2))]]))), { statements: [['define', 5, ['+', ['ref', 0], 1], 'required'], ['define', 3, ['ref', 5], 'required']], exit: ['return', target, ['+', ['ref', 3], ['ref', 5]]] })
        same(bodyOf(fn(block([lazy(2, made), ['block', [], answers(ref(2))]]))), { statements: [['block', [], { statements: [['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['ref', 4]] }]], exit: ['yield', []] })
        // A block that reads none stays the block it was.
        same(bodyOf(fn(answers(sum(ref(3), ref(2)), [lazy(2, made), ['block', [3], yields(ref(0))]]))), { statements: [['block', [3], { statements: [], exit: ['yield', [['ref', 0]]] }], ['define', 5, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['+', ['ref', 3], ['ref', 5]]] })
        // What a function captures is evaluated where the function is made.
        same(bodyOf(fn(answers(fn(answers(ref(8)), { target: inner, parameters: [], captures: [{ binding: 8, value: ref(2) }] }), [lazy(2, made)]))), { statements: [['define', 10, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['function', { target: inner, parameters: [], rest: null, self: null, captures: [{ binding: 8, value: ['ref', 10] }], body: { statements: [], exit: ['return', target, ['ref', 8]] } }]] })
        // The operands before a step that may be skipped are evaluated where the operator is.
        same(bodyOf(fn(answers(['?.', ref(2), 'a'], [lazy(2, made)]))), { statements: [['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['?.', ['ref', 4], 'a']] })
    },
    // A loop reads what was evaluated before it, and evaluates what its own body defines.
    loops: () => {
        same(bodyOf(fn(block([lazy(2, made)], ['loop', loop(block([], ['continue', around, [ref(2), ref(4)]]), { initial: [ref(2), ref(1)], results: [] })]))), { statements: [['define', 6, ['+', ['ref', 0], 1], 'required']], exit: ['loop', { target: around, parameters: [3, 4], initial: [['ref', 6], ['ref', 1]], results: [], body: { statements: [], exit: ['continue', around, [['ref', 6], ['ref', 4]]] } }] })
        same(bodyOf(fn(answers(ref(5), [['loop', loop(block([lazy(2, sum(ref(3), 1))], ['break', around, [sum(ref(2), ref(2))]]))]]))), { statements: [['loop', { target: around, parameters: [3, 4], initial: [['ref', 0], ['ref', 1]], results: [5], body: { statements: [['define', 7, ['+', ['ref', 3], 1], 'required']], exit: ['break', around, [['+', ['ref', 7], ['ref', 7]]]] } }]], exit: ['return', target, ['ref', 5]] })
        same(bodyOf(fn(answers(sum(ref(5), ref(2)), [lazy(2, made), ['loop', loop(block([], ['break', around, [ref(3)]]))]]))), { statements: [['loop', { target: around, parameters: [3, 4], initial: [['ref', 0], ['ref', 1]], results: [5], body: { statements: [], exit: ['break', around, [['ref', 3]]] } }], ['define', 7, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['+', ['ref', 5], ['ref', 7]]] })
        same(bodyOf(fn(block([lazy(2, made)], ['loop', loop(block([], ['continue', around, [ref(3), ref(4)]]), { results: [] })]))), { statements: [], exit: ['loop', { target: around, parameters: [3, 4], initial: [['ref', 0], ['ref', 1]], results: [], body: { statements: [], exit: ['continue', around, [['ref', 3], ['ref', 4]]] } }] })
    },
    // A call of the function itself that a copy puts in the tail of its loop is the next round.
    tails: () => {
        same(bodyOf(fn(answers(ref(5), [['loop', loop(block([lazy(2, ['()', ref(9), [ref(4), sum(ref(3), 1)]]), ['if', [], ref(4), block([], ['break', around, [ref(3)]]), block([], ['break', around, [ref(2)]])]]))]]), { self: 9 })), { statements: [['loop', { target: around, parameters: [3, 4], initial: [['ref', 0], ['ref', 1]], results: [5], body: { statements: [['if', [], ['ref', 4], { statements: [], exit: ['break', around, [['ref', 3]]] }, { statements: [], exit: ['continue', around, [['ref', 4], ['+', ['ref', 3], 1]]] }]], exit: ['yield', []] } }]], exit: ['return', target, ['ref', 5]] })
        // With a rest parameter, and where another reading keeps the function itself.
        same(bodyOf(fn(answers(ref(5), [['loop', loop(block([lazy(2, ['()', ref(9), [ref(4), ['...', ref(6)]]]), ['if', [], ref(4), block([], ['break', around, [ref(9)]]), block([], ['break', around, [ref(2)]])]]), { parameters: [3, 4, 6], initial: [ref(0), ref(1), ref(7)] })]]), { self: 9, rest: 7 })), { statements: [['loop', { target: around, parameters: [3, 4, 6], initial: [['ref', 0], ['ref', 1], ['ref', 7]], results: [5], body: { statements: [['if', [], ['ref', 4], { statements: [], exit: ['break', around, [['ref', 9]]] }, { statements: [['define', 12, ['array', [['ref', 4], ['...', ['ref', 6]]]], 'required']], exit: ['continue', around, [['.', ['ref', 12], 0], ['.', ['ref', 12], 1], ['()', ['slice'], [['ref', 12], 2]]]] }]], exit: ['yield', []] } }]], exit: ['return', target, ['ref', 5]] })
        // Any other value that a round breaks with, and a call that is not the last statement, stay.
        same(bodyOf(fn(answers(ref(5), [['loop', loop(block([lazy(2, made)], ['break', around, [ref(2)]]))]]), { self: 9 })), { statements: [['loop', { target: around, parameters: [3, 4], initial: [['ref', 0], ['ref', 1]], results: [5], body: { statements: [['define', 11, ['+', ['ref', 0], 1], 'required']], exit: ['break', around, [['ref', 11]]] } }]], exit: ['return', target, ['ref', 5]] })
        same(bodyOf(fn(answers(ref(5), [['loop', loop(block([lazy(2, ['()', ref(9), []])], ['break', around, [sum(ref(2), 1)]]))]]), { self: 9 })), { statements: [['loop', { target: around, parameters: [3, 4], initial: [['ref', 0], ['ref', 1]], results: [5], body: { statements: [['define', 11, ['()', ['ref', 9], []], 'required']], exit: ['break', around, [['+', ['ref', 11], 1]]] } }]], exit: ['return', target, ['ref', 5]] })
        // A function whose body is more than its loop calls itself.
        same(bodyOf(fn(answers(sum(ref(5), 1), [['loop', loop(block([lazy(2, ['()', ref(9), []])], ['break', around, [ref(2)]]))]]), { self: 9 })), { statements: [['loop', { target: around, parameters: [3, 4], initial: [['ref', 0], ['ref', 1]], results: [5], body: { statements: [['define', 11, ['()', ['ref', 9], []], 'required']], exit: ['break', around, [['ref', 11]]] } }]], exit: ['return', target, ['+', ['ref', 5], 1]] })
    },
    // Each body is rewritten for itself: a function in a function, and the module.
    bodies: () => {
        same(bodyOf(fn(answers(fn(answers(sum(ref(8), ref(8)), [lazy(8, sum(ref(7), 1))]), { target: inner, parameters: [], captures: [{ binding: 7, value: ref(2) }] }), [lazy(2, sum(ref(1), 1))]))), { statements: [['define', 12, ['+', ['ref', 1], 1], 'required']], exit: ['return', target, ['function', { target: inner, parameters: [], rest: null, self: null, captures: [{ binding: 7, value: ['ref', 12] }], body: { statements: [['define', 10, ['+', ['ref', 7], 1], 'required']], exit: ['return', target, ['+', ['ref', 10], ['ref', 10]]] } }]] })
        same(withoutLazy(block([lazy(2, 1), define(3, fn(answers(ref(0))))], ['yield', [sum(ref(2), ref(2))]])), { statements: [['define', 3, ['function', { target: target, parameters: [0, 1], rest: null, self: null, captures: [], body: { statements: [], exit: ['return', target, ['ref', 0]] } }], 'required'], ['define', 5, 1, 'required']], exit: ['yield', [['+', ['ref', 5], ['ref', 5]]]] })
    },
    // What stands before a value stands after the values before it.
    order: () => {
        // A call before the reading is evaluated before the copy, and a reading of a binding stays where it is.
        same(bodyOf(fn(answers(['array', [ref(1), ['()', ref(1), []], ref(2)]], [lazy(2, made)]))), { statements: [['define', 6, ['()', ['ref', 1], []], 'required'], ['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['array', [['ref', 1], ['ref', 6], ['ref', 4]]]] })
        // A value that leaves the function before the reading leaves before the copy.
        same(bodyOf(fn(answers(sum(['block', answers(1)], ref(2)), [lazy(2, made)]))), { statements: [['define', 5, ['block', { statements: [], exit: ['return', target, 1] }], 'required'], ['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['+', ['ref', 5], ['ref', 4]]] })
        // Each value is defined once, however many of the values after it take a copy.
        same(bodyOf(fn(answers(['array', [['()', ref(1), []], ref(2), ['()', ref(1), [1]], ref(6)]], [lazy(2, made), lazy(6, sum(ref(0), 2))]))), { statements: [['define', 9, ['()', ['ref', 1], []], 'required'], ['define', 8, ['+', ['ref', 0], 1], 'required'], ['define', 12, ['()', ['ref', 1], [1]], 'required'], ['define', 10, ['+', ['ref', 0], 2], 'required']], exit: ['return', target, ['array', [['ref', 9], ['ref', 8], ['ref', 12], ['ref', 10]]]] })
        // A chain is one value: what it reads is defined before the copy, and its member is read after.
        same(bodyOf(fn(answers(['.', ['()', ref(1), []], 'm', ['|()', [ref(2)]]], [lazy(2, made)]))), { statements: [['define', 5, ['()', ['ref', 1], []], 'required'], ['define', 4, ['+', ['ref', 0], 1], 'required']], exit: ['return', target, ['.', ['ref', 5], 'm', ['|()', [['ref', 4]]]]] })
    },
    // The pass leaves a body that it does not rewrite, and each other body is rewritten.
    refused: () => {
        left(yields(fn(answers(ref(5), [lazy(2, made), ['loop', loop(block([], ['break', around, [ref(2)]]))]]))))
        left(yields(fn(answers(['?.', ref(0), ['Number', ref(2)]], [lazy(2, made)]))))
        left(yields(fn(answers(sum(ref(2), ref(2)), [lazy(2, ['block', block(generate(limit, i => define(i + 9, 0)), ['yield', [made]])])]))))
        left(block([lazy(2, 1), ['loop', loop(block([], ['break', around, [ref(2)]]))]]))
        // A function that is left is in a module whose other function is rewritten.
        same(withoutLazy(yields(fn(answers(ref(5), [lazy(2, made), ['loop', loop(block([], ['break', around, [ref(2)]]))]])), fn(block([lazy(8, sum(ref(6), 1))], ['return', inner, ref(8)]), { target: inner, parameters: [6, 7] }))), { statements: [], exit: ['yield', [['function', { target: target, parameters: [0, 1], rest: null, self: null, captures: [], body: { statements: [['define', 2, ['+', ['ref', 0], 1], 'lazy'], ['loop', { target: around, parameters: [3, 4], initial: [['ref', 0], ['ref', 1]], results: [5], body: { statements: [], exit: ['break', around, [['ref', 2]]] } }]], exit: ['return', target, ['ref', 5]] } }], ['function', { target: inner, parameters: [6, 7], rest: null, self: null, captures: [], body: { statements: [['define', 11, ['+', ['ref', 6], 1], 'required']], exit: ['return', inner, ['ref', 11]] } }]]] })
    },
}
