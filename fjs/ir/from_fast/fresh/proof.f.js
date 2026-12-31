/**
 * Proofs of [the function literals called where they are made](./module.f.js).
 * The lowering of the calls they answer for runs in its
 * [host proof](../proof.mjs), on the programs of
 * [`immediate.f.js`](../immediate.f.js); the proofs of the
 * [lowering](../proof.f.js) and its programs run here too, so that this
 * folder's coverage counts them.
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
const once = v => calledOnce(taking(answers(v)), [value])[0] === literal

export const proof = {
    lowering,
    programs,
    lowered,
    calledOnce: () => {
        assertEq(once(call), true)
        assertEq(once(['array', [call, ['ref', /** @type {BindingId} */ (2)]]]), true)
        // Called twice, read as a value, given to its own call, called with a spread, or captured and read as a value, it is a closure.
        assertEq(once(['array', [call, call]]), false)
        assertEq(once(read), false)
        assertEq(once(['()', read, [read]]), false)
        assertEq(once(['()', read, [['...', ['array', []]]]]), false)
        assertEq(once(['function', { ...literal, captures: [{ binding: /** @type {BindingId} */ (2), value: read }] }]), false)
        assertEq(once(['array', [null]]), false)
    },
    // A function literal that captures the callback reads it as its body reads the capture.
    captured: () => {
        const c = /** @type {BindingId} */ (2)
        /** A literal that captures `v` as `c`, with a body that answers `body`. @type {(v: Value, body: Value) => Value} */
        const capturing = (v, body) => ['function', { ...literal, captures: [{ binding: c, value: v }], body: answers(body) }]
        // called once there, it is the one call
        assertEq(once(capturing(read, ['()', ['ref', c], [1]])), true)
        // read as a value there, or called twice, it is a closure
        assertEq(once(capturing(read, ['ref', c])), false)
        assertEq(once(capturing(read, ['array', [['()', ['ref', c], [1]], ['()', ['ref', c], [1]]]])), false)
        // captured and never read, it is not called at all
        assertEq(once(capturing(read, 1)), false)
        // a capture of another value is read where the literal is made
        assertEq(once(capturing(call, 1)), true)
        assertEq(once(capturing(['ref', /** @type {BindingId} */ (3)], 1)), false)
    },
    // The items of a list are no node, whatever its first one is: these arrays hold the callback, and call nothing.
    lists: () => {
        assertEq(once(['array', ['()', read, 1]]), false)
        assertEq(once(['array', ['()', read, ['array', []]]]), false)
        assertEq(once(['array', ['()', read, ['...', ['array', []]]]]), false)
        assertEq(once([',', ['()', read]]), false)
        // Nor does the text 'loop' or 'ref' before a call hide the call.
        assertEq(once(['array', ['loop', call]]), true)
        assertEq(once(['array', ['ref', k, call]]), true)
    },
    // A call in a loop that ends a body, or in what the loop starts with, is the one call all the same.
    lastLoop: () => {
        const target = /** @type {const} */ ({ kind: 'loop', index: 1 })
        /** @type {(initial: readonly Value[], v: Value) => FastFunction} */
        const ending = (initial, v) => taking({ statements: [], exit: ['loop', { target, parameters: initial.map((_, j) => j + 5), initial, results: [], body: { statements: [], exit: ['continue', target, [v]] } }] })
        assertEq(calledOnce(ending([], call), [value])[0], literal)
        assertEq(calledOnce(ending([call], 1), [value])[0], literal)
    },
    // A loop may call it any number of times: its body stands at the one call, and no closure is built.
    inLoop: () => {
        const target = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const f = taking(answers(1, [['loop', { target, parameters: [], initial: [], results: [], body: { statements: [], exit: ['break', target, [call]] } }]]))
        assertEq(calledOnce(f, [value])[0], literal)
    },
    // One walk of the body answers for every parameter.
    several: () => {
        const other = /** @type {BindingId} */ (2)
        const last = /** @type {BindingId} */ (3)
        const second = taking(answers(1))
        const f = { ...taking(answers(['array', [call, ['()', ['ref', other], [['ref', last]]], ['ref', last]]])), parameters: [k, other, last] }
        const [a, b, c, ...rest] = calledOnce(f, [value, ['function', second], value])
        assertEq(a, literal)
        assertEq(b, second)
        assertEq(c, null)
        assertEq(rest.length, 0)
    },
    noLiteral: () => {
        const f = taking(answers(call))
        assertEq(calledOnce(f, [])[0], null)
        assertEq(calledOnce(f, [1])[0], null)
        assertEq(calledOnce(f, [read])[0], null)
        // One that calls itself is never inlined.
        assertEq(calledOnce(f, [['function', { ...literal, self: /** @type {BindingId} */ (3) }]])[0], null)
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
