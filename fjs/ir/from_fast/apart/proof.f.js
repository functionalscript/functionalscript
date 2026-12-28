/**
 * Proofs of [the arrays that are only taken apart](./module.f.js): what the
 * pass rewrites, and each reason for which it leaves a block as it is.
 *
 * @import { BindingId, Block, Function as FastFunction, Statement, Value } from '../../../js/ast/types.ts'
 */

import { assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { collisions } from '../../../js/ast/unique/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'
import { apart } from './module.f.js'

const target = /** @type {const} */ ({ kind: 'function', index: 0 })
const around = /** @type {const} */ ({ kind: 'loop', index: 1 })

/** @type {(id: BindingId, v: Value) => Statement} */
const define = (id, v) => ['define', id, v, 'required']
/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]
/** @type {(...items: readonly Value[]) => Value} */
const array = (...items) => ['array', items]
/** @type {(v: Value, k: number) => Value} */
const item = (v, k) => ['.', v, k]
/** @type {(...values: readonly Value[]) => Block} */
const yields = (...values) => ({ statements: [], exit: ['yield', values] })
/** @type {(c: Value, yes: Value, no: Value) => Value} */
const choice = (c, yes, no) => ['if', c, yields(yes), yields(no)]
/** @type {(statements: readonly Statement[], v: Value) => Block} */
const answers = (statements, v) => ({ statements, exit: ['return', target, v] })
/** @type {(a: Value, b: Value) => Value} */
const sum = (a, b) => ['+', a, b]
/** A function of nothing that answers a value. @type {(v: Value, more?: Partial<FastFunction>) => Value} */
const thunk = (v, more = {}) => ['function', { target, parameters: [], rest: null, self: null, captures: [], body: answers([], v), ...more }]

/** The first number after the bindings of the proofs' blocks, which use 0 to 9. */
const base = /** @type {const} */ (10)
/** The number that the pass gives the item `k` of the binding `id`. @type {(id: number, k: number) => number} */
const part = (id, k) => base + id * 64 + k

/** What the pass makes of a block that reads up to binding 9. @type {(block: Block) => Block} */
const made = block => {
    const { statements, exit } = apart({ statements: [define(9, 0), ...block.statements], exit: block.exit })
    assertEq(collisions({ statements, exit }).length, 0)
    return { statements: statements.slice(1), exit }
}

/** The pass leaves the block as it is. @type {(block: Block) => void} */
const kept = block => { assertEq(apart(block), block) }

/** A pair chosen by a condition, as a loop's body tells how it ends. @type {Value} */
const outcome = choice(ref(0), array('return', ref(1)), array('normal', array(ref(1), sum(ref(1), 1))))

/** The rest of a loop's body: leave with the value, or go on with the state taken out into a second array. @type {(id: BindingId) => readonly Statement[]} */
const dispatch = id => [['if', [], ['===', item(ref(id), 0), 'return'],
    { statements: [], exit: ['break', around, [item(ref(id), 1)]] },
    { statements: [define(4, array(item(item(ref(id), 1), 0), item(item(ref(id), 1), 1)))], exit: ['continue', around, [item(ref(4), 0), item(ref(4), 1)]] }]]

export const proof = {
    // An array read by index alone is its items: a definition for each item that computes, and none for a reading.
    takenApart: () => {
        assertStructurallySame(made(answers([define(2, array(ref(0), sum(ref(0), 1)))], sum(item(ref(2), 0), item(ref(2), 1)))),
            answers([define(part(2, 1), sum(ref(0), 1))], sum(ref(0), ref(part(2, 1)))))
        // An array in an array, both read by index alone, takes a second look.
        assertStructurallySame(made(answers([define(2, array(array(ref(0), 1)))], item(item(ref(2), 0), 0))), answers([], ref(0)))
        // In a function of the module and in a nested block, the same.
        assertStructurallySame(made(yields(thunk(['block', answers([define(2, array(ref(0)))], item(ref(2), 0))]))),
            yields(thunk(['block', answers([], ref(0))])))
        // A function beside it in the same statement, with nothing to take apart, stays.
        assertStructurallySame(made(yields(array(thunk(1), thunk(['block', answers([define(2, array(ref(0)))], item(ref(2), 0))])))),
            yields(array(thunk(1), thunk(['block', answers([], ref(0))]))))
    },
    // Any other reading keeps the array.
    keptWhole: () => {
        /** @type {(value: Value, reading: Value) => void} */
        const whole = (value, reading) => kept(answers([define(2, value)], reading))
        whole(array(ref(0), 1), ref(2))
        whole(array(ref(0), 1), sum(item(ref(2), 0), ref(2)))
        whole(array(ref(0), 1), item(ref(2), 2))
        whole(array(ref(0), 1), item(ref(2), -1))
        whole(array(ref(0), 1), item(ref(2), 0.5))
        whole(array(ref(0), 1), ['.', ref(2), 'length'])
        whole(array(ref(0), 1), ['.', ref(2), ['Number', ref(0)]])
        whole(array(ref(0), 1), ['.', ref(2), 0, ['|.', 0]])
        whole(array(ref(0), 1), item(sum(ref(2), 1), 0))
        whole(array(ref(0), 1), 1)
        whole(['array', [['...', ref(0)]]], item(ref(2), 0))
        whole(['array', generate(64, () => 1)], item(ref(2), 0))
        whole(sum(ref(0), 1), item(ref(2), 0))
        whole(1, item(ref(2), 0))
        kept(answers([['define', 2, array(ref(0)), 'lazy']], item(ref(2), 0)))
        kept(answers([define(2 ** 46, array(ref(0)))], item(ref(2 ** 46), 0)))
        kept(answers([], item(ref(2), 0)))
    },
    // A choice of arrays moves the rest of its block under its conditions, and each copy knows its array.
    movedValue: () => {
        const first = base + 2 * 64
        assertStructurallySame(made(answers([define(2, choice(ref(0), array('a', ref(1)), array('b', sum(ref(1), 1))))],
            choice(['===', item(ref(2), 0), 'a'], item(ref(2), 1), 7))),
            answers([], ['if', ref(0), yields(ref(1)), { statements: [define(part(first + 1, 1), sum(ref(1), 1))], exit: ['yield', [7]] }]))
        // The rest throws, or yields one value: the same; `!==` is read as `===` is.
        assertStructurallySame(made({ statements: [define(2, choice(ref(0), array('a'), array('b')))], exit: ['throw', ['!==', item(ref(2), 0), 'a']] }),
            { statements: [], exit: ['throw', choice(ref(0), false, true)] })
        assertStructurallySame(made({ statements: [define(2, choice(ref(0), array('a'), array('b'))), define(3, item(ref(2), 0))], exit: ['yield', [ref(3)]] }),
            yields(choice(ref(0), 'a', 'b')))
    },
    // The loop of a binary search: no array and no function is left for a step.
    movedStatement: () => {
        /** @type {(statements: readonly Statement[]) => Block} */
        const looping = statements => answers([['loop', { target: around, parameters: [1], initial: [0], results: [5], body: { statements, exit: ['yield', []] } }]], ref(5))
        const first = base + 3 * 64
        const leaving = { statements: [], exit: /** @type {const} */ (['break', around, [ref(1)]]) }
        const next = part(part(first + 2, 1), 1)
        /** @type {Block} */
        const going = { statements: [define(next, sum(ref(1), 1))], exit: ['continue', around, [ref(1), ref(next)]] }
        const expected = looping([['if', [], ref(0), leaving, going]])
        assertStructurallySame(made(looping([define(3, outcome), ...dispatch(3)])), expected)
        // The same through a function called once where it is made, which captures what it reads.
        const called = thunk(choice(ref(6), array('return', ref(7)), array('normal', array(ref(7), sum(ref(7), 1)))),
            { captures: [{ binding: 6, value: ref(0) }, { binding: 7, value: ref(1) }] })
        assertStructurallySame(made(looping([define(2, called), define(3, ['()', ref(2), []]), ...dispatch(3)])), expected)
    },
    // A rest that yields nothing moves as a statement and the block goes on after it.
    movedYieldingNothing: () => {
        assertStructurallySame(made({ statements: [['block', [], { statements: [define(2, choice(ref(0), array(1), array(2))), define(3, item(ref(2), 0))], exit: ['yield', []] }]], exit: ['yield', []] }),
            { statements: [['block', [], { statements: [['if', [], ref(0), yields(), yields()]], exit: ['yield', []] }]], exit: ['yield', []] })
    },
    // A choice that is not of arrays alone, or of too many, is no choice of the pass; nor is one read whole.
    notChosen: () => {
        /** @type {(value: Value, reading?: Value) => void} */
        const whole = (value, reading = item(ref(2), 0)) => kept(answers([define(2, value)], reading))
        whole(choice(ref(0), 5, array(1)))
        whole(choice(ref(0), array(1), 5))
        whole(['if', ref(0), { statements: [define(3, 1)], exit: ['yield', [array(1)]] }, yields(array(2))])
        whole(['if', ref(0), yields(array(1)), yields(array(2), 3)])
        whole(generate(8, k => k).reduce((/** @type {Value} */ v) => choice(ref(0), array(1), v), array(2)))
        whole(choice(ref(0), array(1), array(2)), ref(2))
        whole(choice(ref(0), array(1), array(2, 3)), item(ref(2), 1))
        kept(answers([['define', 2, choice(ref(0), array(1), array(2)), 'lazy']], item(ref(2), 0)))
        kept(answers([define(2 ** 46, choice(ref(0), array(1), array(2)))], item(ref(2 ** 46), 0)))
    },
    // A rest that is long, makes a function, loops, declares much, or ends with more than one value does not move.
    notMoved: () => {
        const two = choice(ref(0), array(1), array(2))
        /** @type {(rest: readonly Statement[], exit?: Block['exit']) => void} */
        const stays = (rest, exit = ['return', target, item(ref(2), 0)]) => kept({ statements: [define(2, two), ...rest], exit })
        stays([define(3, generate(70, k => k).reduce((/** @type {Value} */ v) => sum(v, 1), 1))])
        stays([define(3, thunk(1))])
        stays([['loop', { target: around, parameters: [], initial: [], results: [], body: yields() }]])
        stays([], ['loop', { target: around, parameters: [], initial: [], results: [], body: { statements: [], exit: ['break', around, [item(ref(2), 0)]] } }])
        stays(generate(32, k => define(100 + k, 1)))
        stays([], ['yield', [item(ref(2), 0), 1]])
    },
    // The rest's own bindings have a number in each copy, a block's as a definition's, and what it reads from outside keeps its number.
    renamed: () => {
        const first = base + 2 * 64
        /** @type {(k: number) => Block} */
        const copy = k => ({ statements: [['block', [first + 2 * k + 1], yields(ref(1))]], exit: ['yield', [sum(k + 1, ref(first + 2 * k + 1))]] })
        assertStructurallySame(made(answers([define(2, choice(ref(0), array(1), array(2))), ['block', [3], yields(ref(1))]], sum(item(ref(2), 0), ref(3)))),
            answers([], ['if', ref(0), copy(0), copy(1)]))
    },
    // A captured `undefined` is the item, as any other reading is.
    capturedUndefined: () => assertStructurallySame(
        made(answers([define(2, thunk(array(ref(6)), { captures: [{ binding: 6, value: undefined }] })), define(3, ['()', ref(2), []])], item(ref(3), 0))),
        answers([], undefined)),
    // Only a function of nothing that answers a choice of arrays, called once with nothing, is its answer.
    notCalled: () => {
        const two = choice(ref(0), array(1), array(2))
        /** @type {(made: Value, call?: Value, reading?: Value) => void} */
        const stays = (made, call = ['()', ref(2), []], reading = 1) => {
            kept(answers([define(2, made), define(3, call)], reading))
            // beside a choice, for which the pass looks at each call of the block
            kept(answers([define(5, two), define(2, made), define(3, call)], sum(ref(5), reading)))
        }
        stays(array(1))
        stays(thunk(two, { parameters: [4] }))
        stays(thunk(two, { rest: 4 }))
        stays(thunk(two, { self: 4 }))
        stays(thunk(two, { group: [2] }))
        stays(thunk(two, { body: answers([define(4, 1)], two) }))
        stays(thunk(two, { body: { statements: [], exit: ['throw', two] } }))
        // an item that returns from the function before it answers would return from the caller
        stays(thunk(array(['block', { statements: [['if', [], ref(0), answers([], array(7)), yields()]], exit: ['yield', [1]] }])))
        stays(thunk(1))
        stays(thunk(choice(thunk(1), array(1), array(2))))
        stays(thunk(two, { captures: [{ binding: 4, value: sum(ref(0), 1) }] }))
        stays(thunk(two), ['()', ref(2), [1]])
        stays(thunk(two), ['()', sum(ref(2), 1), []])
        stays(thunk(two), ['()', ref(0), []])
        stays(thunk(two), ['()', ref(2), []], ref(2))
        stays(thunk(two), ['?.()', ref(2), []])
        // called in a block inside the one that makes it, where its answer would declare a binding twice
        kept(answers([define(2, thunk(array(['block', { statements: [define(5, sum(ref(0), 1))], exit: ['yield', [ref(5)]] }]))),
            ['block', [], { statements: [define(3, ['()', ref(2), []])], exit: ['yield', []] }]], 1))
        kept(answers([define(2, thunk(two)), ['define', 3, ['()', ref(2), []], 'lazy']], 1))
        // Called so, and its answer read in another way than by index, the call is still the answer.
        assertStructurallySame(made(answers([define(2, thunk(two)), define(3, ['()', ref(2), []])], ref(3))), answers([define(3, two)], ref(3)))
    },
    // A choice by a written boolean is its arm: the arm's statements and a definition for each value it yields,
    // and the arm's end where it leaves; an arm that ends in a loop stays under its choice.
    decided: () => {
        const known = define(2, array('a', sum(ref(0), 1)))
        const test = /** @type {Value} */ (['===', item(ref(2), 0), 'a'])
        const kept2 = define(part(2, 1), sum(ref(0), 1))
        /** @type {Block} */
        const other = yields(7)
        assertStructurallySame(made(answers([known, ['if', [3], test, { statements: [define(4, 1)], exit: ['yield', [ref(4)]] }, other]], ref(3))),
            answers([kept2, define(4, 1), define(3, ref(4))], ref(3)))
        assertStructurallySame(made(answers([known, ['if', [], test, answers([], 5), yields()], define(4, 1)], ref(4))), answers([kept2], 5))
        /** @type {Block} */
        const looping = { statements: [], exit: ['loop', { target: around, parameters: [], initial: [], results: [], body: { statements: [], exit: ['break', around, []] } }] }
        assertStructurallySame(made(answers([known, ['if', [], test, looping, yields()]], 1)), answers([kept2, ['if', [], true, looping, yields()]], 1))
        // As a value, the arm is the one value it yields, or a block.
        assertStructurallySame(made(answers([known], ['if', ['!==', item(ref(2), 0), 'a'], other, { statements: [define(4, 1)], exit: ['yield', [ref(4)]] }])),
            answers([kept2], ['block', { statements: [define(4, 1)], exit: ['yield', [ref(4)]] }]))
        // An item of anything else than the array stays a reading.
        assertStructurallySame(made(answers([known], sum(item(ref(2), 0), item(sum(ref(0), 1), 0)))), answers([kept2], sum('a', item(sum(ref(0), 1), 0))))
    },
    // A fourth look is the last one: an array five deep keeps its innermost array.
    looks: () => {
        const deep = [0, 1, 2, 3, 4].reduce((/** @type {Value} */ v) => array(v), sum(ref(0), 1))
        const read = [0, 1, 2, 3, 4].reduce((/** @type {Value} */ v) => item(v, 0), ref(2))
        const { statements } = made(answers([define(2, deep)], read))
        assertEq(statements.length, 1)
        assertStructurallySame(statements[0][2], array(sum(ref(0), 1)))
        // A definition of the pass that names `undefined` stays.
        assertStructurallySame(made(answers([define(2, array(array(undefined))), define(3, array(item(item(ref(2), 0), 0)))], item(ref(3), 0))),
            answers([define(part(3, 0), undefined)], ref(part(3, 0))))
    },
}
