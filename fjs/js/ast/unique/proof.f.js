/**
 * @import { BindingId, Block, Function as Fn, Value } from '../types.ts'
 */

import { assertStructurallySame as same } from '../../../asserts/module.f.js'
import { after, collisions, declared } from './module.f.js'

/** @type {(index: number) => BindingId} */
const id = index => ({ index })

/** @type {(statements: Block['statements'], exit?: Block['exit']) => Block} */
const block = (statements, exit = ['yield', []]) => ({ statements, exit })

/** @type {(parts: Partial<Fn>) => Value} */
const fn = parts => ['function', {
    target: { kind: 'function', index: 0 },
    parameters: [],
    rest: null,
    self: null,
    captures: [],
    body: block([]),
    ...parts,
}]

/** The indices a tree declares, in order. @type {(root: Value | Block) => readonly number[]} */
const indices = root => declared(root).map(({ index }) => index)

export const proof = {
    // a primitive and an operator declare nothing
    values: () => {
        same(indices(1), [])
        same(indices(null), [])
        same(indices(['array', [1, ['ref', id(7)]]]), [])
    },
    // a block declares what its statements do, in order, and what its
    // terminal loop does
    block: () => {
        const tree = block([
            ['define', id(1), 1, 'required'],
            ['block', [id(2), id(3)], block([['define', id(4), 2, 'lazy']])],
            ['if', [id(5)], true, block([]), block([['define', id(6), 3, 'required']])],
            ['loop', { target: { kind: 'loop', index: 0 }, parameters: [id(7)], initial: [0], results: [id(8)], body: block([['define', id(9), 4, 'required']]) }],
        ], ['loop', { target: { kind: 'loop', index: 1 }, parameters: [id(10)], initial: [0], results: [], body: block([['define', id(11), 5, 'required']]) }])
        same(indices(tree), [1, 2, 3, 5, 7, 8, 10, 4, 6, 9, 11])
        same(collisions(tree), [])
    },
    // a function declares its parameters, rest, self and captures, then
    // its body's, and a function it makes the same way after it
    functions: () => {
        const nine = id(9)
        const inner = fn({ parameters: [id(20)], body: block([['define', id(21), 1, 'required']]) })
        const tree = fn({
            parameters: [id(1), id(2)],
            rest: id(3),
            self: id(4),
            // the second hands `nine` on as itself, and declares nothing
            captures: [{ binding: id(5), value: 0 }, { binding: nine, value: ['ref', nine] }, { binding: id(8), value: ['ref', nine] }],
            body: block([['define', id(6), inner, 'required']]),
        })
        same(indices(tree), [1, 2, 3, 4, 5, 8, 6, 20, 21])
        same(collisions(tree), [])
    },
    // an index two declarations have is named once, in the order they
    // first repeat, whichever objects carry it
    collisions: () => {
        const one = id(1)
        const tree = block([
            ['define', one, fn({ parameters: [id(1), id(2)] }), 'required'],
            ['define', id(2), 0, 'required'],
            ['define', id(1), 0, 'required'],
            ['define', id(3), 0, 'required'],
        ])
        same(collisions(tree), [1, 2])
        // a capture under another binding of the index it reads is one more
        // declaration of that index
        same(collisions(block([
            ['define', one, 0, 'required'],
            ['define', id(4), fn({ captures: [{ binding: id(1), value: ['ref', one] }] }), 'required'],
        ])), [1])
        // the same object declared twice collides with itself
        same(collisions(block([['define', one, 0, 'required'], ['define', one, 0, 'required']])), [1])
    },
    // the first number after everything declared or read, in the tree and
    // in the functions it makes; negative indices leave it at zero
    after: () => {
        same(after(1), 0)
        same(after(['array', [1, ['ref', id(7)]]]), 8)
        same(after(['ref', id(-3)]), 0)
        same(after(block([['define', id(2), ['ref', id(1)], 'required']], ['yield', [['ref', id(4)]]])), 5)
        const inner = fn({ parameters: [id(3)], body: block([['define', id(21), ['ref', id(30)], 'required']]) })
        same(after(block([['define', id(6), inner, 'required']])), 31)
        same(after(fn({ rest: id(9), captures: [{ binding: id(5), value: ['ref', id(12)] }] })), 13)
    },
}
