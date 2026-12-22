/**
 * A fold that is not the first work of its value is named before it, after
 * what the value makes first, where no step between them can fail.
 *
 * @import { BindingId, Block, Statement, Value, _TryFold } from '../../../../js/ast/types.ts'
 */

import { assertEq, assertStructurallySame } from '../../../../asserts/module.f.js'
import { hoisted } from './hoist.f.js'

/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]

/** @type {(value: Value) => Block} */
const yielding = value => ({ statements: [], exit: ['yield', [value]] })

/** @type {(id: BindingId, value: Value) => Statement} */
const define = (id, value) => ['define', id, value, 'required']

/** @type {_TryFold<Value>} */
const fold = ['tryFold', ref(1), ref(2), ref(3), ['array', [0]]]

/** @type {_TryFold<Value>} */
const other = ['tryFold', ref(4), ref(5), ref(6), ['array', [0]]]

/** @type {(fold: _TryFold<Value>) => boolean} */
const isPrivate = found => found === fold

/** A call that does something. @type {(n: number) => Value} */
const work = n => ['()', ref(0), [n]]

/** @type {BindingId} */
const first = 100

/** @type {(value: Value) => void} */
const stays = value => assertEq(hoisted(isPrivate, value, first), null)

export const proof = /** @type {const} */ ({
    // What the value makes before the fold is named first, in order; established operands are read in place.
    ordered: () => {
        const lifted = hoisted(isPrivate, ['+', work(1), ['array', [ref(7), work(2), fold, work(3)]]], first)
        assertStructurallySame(lifted, {
            statements: [define(100, work(1)), define(102, work(2)), define(103, fold)],
            value: ['+', ref(100), ['array', [ref(7), ref(102), ref(103), work(3)]]],
            fold,
            next: 104,
        })
    },
    // Each operand has a name of its own, whether it needs one or not. A fold inside another fold, a call, a member, a conditional's test, an object and a spread into an object.
    paths: () => {
        assertStructurallySame(hoisted(isPrivate, ['tryFold', ref(1), ref(2), fold, 0], first)?.value, ['tryFold', ref(1), ref(2), ref(102), 0])
        assertStructurallySame(hoisted(isPrivate, ['()', work(1), [2, fold]], first)?.value, ['()', ref(100), [2, ref(102)]])
        assertStructurallySame(hoisted(isPrivate, ['.', work(1), ['Number', fold]], first)?.value, ['.', ref(100), ['Number', ref(101)]])
        assertStructurallySame(hoisted(isPrivate, ['if', fold, yielding(1), yielding(2)], first)?.value, ['if', ref(100), yielding(1), yielding(2)])
        assertStructurallySame(hoisted(isPrivate, ['object', [['...', work(1)], [':', 'k', fold]]], first)?.value, ['object', [['...', ref(100)], [':', 'k', ref(102)]]])
        assertStructurallySame(hoisted(isPrivate, ['array', [['...', fold]]], first)?.value, ['array', [['...', ref(100)]]])
        // Only a private fold is named; a fold that is not is made where it stands, before the private one.
        assertStructurallySame(hoisted(isPrivate, ['array', [other, fold]], first)?.statements, [define(100, other), define(101, fold)])
    },
    // A value with no private fold, a fold that is the value itself, an operand a value may skip, and a step that
    // can fail between operands keep the value as it is.
    refusals: () => {
        stays(work(1))
        stays(fold)
        stays(other)
        stays(['&&', work(1), fold])
        stays(['if', work(1), yielding(fold), yielding(2)])
        stays(['function', { target: { kind: 'function', index: 9 }, parameters: [], rest: null, self: null, captures: [{ binding: 8, value: fold }],
            body: { statements: [], exit: ['return', { kind: 'function', index: 9 }, ref(8)] } }])
        stays(['block', yielding(fold)])
        stays(['array', [['...', ref(7)], fold]])
        stays(['()', ref(7), [['...', ref(8)], fold]])
        stays(['.', ref(7), 'm', ['|()', [fold]]])
        stays(['object', [[':', ref(7), 1], [':', 'k', fold]]])
    },
})
