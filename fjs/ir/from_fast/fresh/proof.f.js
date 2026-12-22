/**
 * Proofs of [the function literals called where they are made](./module.f.js).
 * The lowering of the calls they answer for runs in its
 * [host proof](../proof.mjs), on the programs of
 * [`immediate.f.js`](../immediate.f.js); the proofs of the
 * [lowering](../proof.f.js) and its programs run here too, so that this
 * folder's coverage counts them.
 *
 * @module
 *
 * @import { BindingId, Block, Function as FastFunction, Value } from '../../../js/ast/types.ts'
 */

import { assertEq } from '../../../asserts/module.f.js'
import { proof as lowering } from '../proof.f.js'
import { proof as programs } from '../program.proof.f.js'
import { proof as lowered } from '../lowered.proof.f.js'
import { answered, calledOnce } from './module.f.js'

const k = /** @type {BindingId} */ (1)

/** A body that answers with `v` after `statements`. @type {(v: Value, statements?: Block['statements']) => Block} */
const answers = (v, statements = []) => ({ statements, exit: ['return', { kind: 'function', index: 0 }, v] })

/** A function of the parameter `k` with a body. @type {(body: Block) => FastFunction} */
const taking = body => ({ target: { kind: 'function', index: 0 }, parameters: [k], rest: null, self: null, captures: [], body })

const literal = taking(answers(['ref', k]))

/** @type {Value} */
const value = ['function', literal]

/** @type {Value} */
const read = ['ref', k]

/** @type {Value} */
const call = ['()', read, [1]]

/** Whether a callback given to a function of a body is the one it calls once. @type {(v: Value) => boolean} */
const once = v => calledOnce(taking(answers(v)), k, value) === literal

export const proof = {
    lowering,
    programs,
    lowered,
    calledOnce: () => {
        assertEq(once(call), true)
        assertEq(once(['array', [call, ['ref', /** @type {BindingId} */ (2)]]]), true)
        // Called twice, read as a value, given to its own call, called with a spread, or captured, it is a closure.
        assertEq(once(['array', [call, call]]), false)
        assertEq(once(read), false)
        assertEq(once(['()', read, [read]]), false)
        assertEq(once(['()', read, [['...', ['array', []]]]]), false)
        assertEq(once(['function', { ...literal, captures: [{ binding: /** @type {BindingId} */ (2), value: read }] }]), false)
        assertEq(once(['array', [null]]), false)
    },
    // A loop may call it any number of times, so one closure serves them all.
    inLoop: () => {
        const target = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const f = taking(answers(1, [['loop', { target, parameters: [], initial: [], results: [], body: { statements: [], exit: ['break', target, [call]] } }]]))
        assertEq(calledOnce(f, k, value), null)
    },
    noLiteral: () => {
        const f = taking(answers(call))
        assertEq(calledOnce(f, k, undefined), null)
        assertEq(calledOnce(f, k, 1), null)
        assertEq(calledOnce(f, k, read), null)
        // One that calls itself is never inlined.
        assertEq(calledOnce(f, k, ['function', { ...literal, self: /** @type {BindingId} */ (3) }]), null)
    },
    answered: () => {
        assertEq(answered(taking(answers(value)))?.[1], literal)
        const [statements, answer] = answered(taking(answers(['block', { statements: [['define', k, 1, 'required']], exit: ['yield', [value]] }]))) ?? [[], null]
        assertEq(statements.length, 1)
        assertEq(answer, literal)
        assertEq(answered({ ...taking(answers(value)), self: /** @type {BindingId} */ (3) }), null)
        assertEq(answered(taking(answers(read))), null)
        assertEq(answered(taking(answers(value, [['if', [], read, answers(value), { statements: [], exit: ['yield', []] }]]))), null)
        assertEq(answered(taking({ statements: [], exit: ['throw', read] })), null)
    },
}
