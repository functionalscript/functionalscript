/**
 * @import { BindingId, Block, Function as Fn, Value } from '../types.ts'
 */

import { assertStructurallySame as same } from '../../../asserts/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'
import { idFrom } from '../by_id/module.f.js'
import { after, collisions, declared, foldTree, renamed, targetIndices } from './module.f.js'

/** @type {(index: number) => BindingId} */
const id = index => index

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
const indices = declared

/** `n` statements, built without copying a growing array. @type {(n: number, make: (i: number) => Block['statements'][number]) => Block['statements']} */
const statementsOf = (n, make) => generate(n, make)

/** `n` nested functions around `body`. @type {(n: number, body: Block) => Block} */
const nest = (n, body) => n === 0 ? body
    : nest(n - 1, block([['define', id(100 + n - 1), fn({ parameters: [id(n - 1)], body }), 'required']]))

/** `n` nested blocks, each declaring `n - 1` down to `0`. @type {(n: number, body: Block) => Block} */
const nestBlocks = (n, body) => n === 0 ? body
    : nestBlocks(n - 1, block([['block', [], body], ['define', id(n - 1), 0, 'required']]))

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
    // a number two declarations have is named once, in the order they
    // first repeat
    collisions: () => {
        const one = id(1)
        const tree = block([
            ['define', one, fn({ parameters: [id(1), id(2)] }), 'required'],
            ['define', id(2), 0, 'required'],
            ['define', id(1), 0, 'required'],
            ['define', id(3), 0, 'required'],
        ])
        same(collisions(tree), [1, 2])
        // a capture under the number of a binding it does not read is one
        // more declaration of that number
        same(collisions(block([
            ['define', one, 0, 'required'],
            ['define', id(4), fn({ captures: [{ binding: id(1), value: ['ref', id(4)] }] }), 'required'],
        ])), [1])
        // a binding declared twice collides with itself
        same(collisions(block([['define', one, 0, 'required'], ['define', one, 0, 'required']])), [1])
    },
    // many statements, functions and blocks keep the order and the collisions
    long: () => {
        const statements = statementsOf(40, i => ['define', id(i), i, 'required'])
        const tree = block(statements)
        same(indices(tree), statements.map(statement => statement[1]))
        same(collisions(tree), [])
        same(after(tree), 40)
        const repeated = block([
            ...statements,
            ['define', id(3), 0, 'required'],
            ['define', id(7), 0, 'required'],
            ['define', id(3), 0, 'required'],
        ])
        same(collisions(repeated), [3, 7])
        // an index met four times is still one collision
        same(collisions(block([...statements, ...statements, ...statements.slice(3, 5), ...statements.slice(3, 4)])), statements.map(statement => statement[1]))
        const nested = nest(40, block([]))
        same(indices(nested).length, 80)
        const blocks = nestBlocks(40, block([]))
        same(indices(blocks), statementsOf(40, i => ['define', id(i), 0, 'required']).map(statement => statement[1]))
        same(indices(nested).slice(0, 4), [100, 0, 101, 1])
        same(indices(nested).slice(-2), [139, 39])
        same(collisions(nested), [])
        same(after(nested), 140)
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
    // every node of a tree, the bodies of its functions with it, and the
    // indices of the loops and functions that each is or holds
    targets: () => {
        same(targetIndices(1), [])
        same(targetIndices(['ref', id(1)]), [])
        const loop = /** @type {const} */ ({ target: { kind: 'loop', index: 4 }, parameters: [], initial: [], results: [], body: block([]) })
        const tree = block([['define', id(1), fn({ target: { kind: 'function', index: 7 }, body: block([['loop', { ...loop, target: { kind: 'loop', index: 5 } }]]) }), 'required']], ['loop', loop])
        same(foldTree(/** @type {(found: readonly number[], node: Value | Block) => readonly number[]} */ ((found, node) => [...found, ...targetIndices(node)]), [])(tree), [4, 7, 5])
    },
    // a copy under other names: each binding and each target that the maps
    // name, where it is declared and where it is read; any other stays
    renamed: () => {
        const around = /** @type {const} */ ({ kind: 'loop', index: 4 })
        const outer = /** @type {const} */ ({ kind: 'loop', index: 5 })
        const target = /** @type {const} */ ({ kind: 'function', index: 4, member: 1 })
        const kept = /** @type {const} */ ({ kind: 'function', index: 6 })
        /** The tree with its own bindings from `b` on, the outer binding `o`, and the targets `l` and `f`. @type {(b: number, o: number, l: { readonly kind: 'loop', readonly index: number }, f: typeof target | { readonly kind: 'function', readonly index: number, readonly member: number }) => Block} */
        const tree = (b, o, l, f) => block([
            ['define', id(b), ['ref', id(o)], 'required'],
            ['if', [id(b + 1)], ['ref', id(b)], block([], ['yield', [['+', ['ref', id(b)], 1]]]), block([], ['throw', ['ref', id(b)]])],
            ['block', [id(b + 2)], block([], ['yield', [['ref', id(b + 1)]]])],
            ['loop', { target: l, fold: { source: id(b), active: id(b + 3), item: id(b + 4) }, parameters: [id(b + 5)], initial: [['ref', id(b + 2)]], results: [id(b + 6)], body: block([
                ['if', [], ['ref', id(b + 5)], block([], ['continue', l, [['ref', id(b + 4)]]]), block([], ['break', outer, [['ref', id(b + 3)]]])],
            ], ['break', l, [0]]) }],
            ['define', id(b + 7), ['function', {
                group: [id(b + 7)], target: f, parameters: [id(b + 8)], rest: id(b + 9), self: id(b + 10),
                captures: [{ binding: id(b + 11), value: ['ref', id(b + 6)] }],
                body: block([['define', id(b + 12), fn({ target: kept, body: block([], ['return', kept, ['ref', id(b + 11)]]) }), 'required']], ['return', f, ['ref', id(b + 12)]]),
            }], 'required'],
        ], ['loop', { target: outer, parameters: [], initial: [], results: [], body: block([], ['continue', outer, []]) }])
        const names = idFrom(generate(13, i => /** @type {const} */ ([id(10 + i), id(40 + i)])))
        same(renamed(names, idFrom([[4, 8]]))(tree(10, 1, around, target)), tree(40, 1, { kind: 'loop', index: 8 }, { kind: 'function', index: 8, member: 1 }))
        // with no name for anything, the block is the one it was
        const same1 = tree(10, 1, around, target)
        same(renamed(null, null)(same1), same1)
    },
}
