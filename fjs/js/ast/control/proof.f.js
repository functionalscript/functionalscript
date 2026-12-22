/**
 * Helper inventories preserve lexical identities and order while respecting
 * ordinary function boundaries. Escape facts retain unreachable syntax and
 * distinguish normal loop exits from enclosing control transfers.
 *
 * @import { BindingId, Block, Function as FastFunction, Loop, Value } from '../types.ts'
 */

import { assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { children, countNodes, exitValues, foldNodes, freeBindings, freeLoopBindings, hasLoopTransfer, mapBlocks, mapOwnBlocks, mapOwnValues, mapValues, reads as readsOf, rebuild, someBlock } from './module.f.js'
import { done, run } from '../task/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { generate } from '../../../types/array/module.f.js'

const a = 0
const b = 1
const c = 2
const local = 3
const result = 4
const state = 5
const innerState = 6
const innerResult = 7
const target = /** @type {const} */ ({ kind: 'function', index: 0 })
const nestedTarget = /** @type {const} */ ({ kind: 'function', index: 0 })
const outer = /** @type {const} */ ({ kind: 'loop', index: 0 })
const inner = /** @type {const} */ ({ kind: 'loop', index: 0 })

/** @type {(value: Value) => Block} */
const yielding = value => ({ statements: [], exit: ['yield', [value]] })

/** @type {(captures: FastFunction['captures'], body: Block) => Value} */
const fn = (captures, body) => ['function', { target: nestedTarget, parameters: [], rest: null, self: null, captures, body }]

/** @type {(value: Value) => Block} */
const returning = value => ({ statements: [], exit: ['return', target, value] })

/** @type {(value: Value) => Block} */
const nestedReturning = value => ({ statements: [], exit: ['return', nestedTarget, value] })

/** @type {(bindings: readonly BindingId[], expected: readonly BindingId[]) => void} */
const identities = (bindings, expected) => {
    assertEq(bindings.length, expected.length)
    for (const [i, binding] of bindings.map((binding, i) => /** @type {const} */ ([i, binding]))) { assertEq(binding, expected[Number(i)]) }
}

/** Every binding a `ref` reads, in the order the walk meets it, repeats kept. */
const reads = foldNodes(
    /** @type {(found: readonly BindingId[], node: Value | Block) => readonly BindingId[]} */
    (found, node) => node instanceof Array && node[0] === 'ref' ? [...found, node[1]] : found,
    [])

/** How many nodes the walk meets. */
const count = foldNodes(/** @type {(n: number) => number} */ (n => n + 1), 0)

/** @type {(exit: Block['exit']) => Block} */
const ending = exit => ({ statements: [], exit })

/** A block with every kind of value, statement and exit, each reading `id`. @type {(id: BindingId) => Block} */
const everyKind = id => {
    /** @type {Value} */
    const read = ['ref', id]
    return {
        statements: [
            ['define', local, ['+', read, 1], 'required'],
            ['define', result, fn([{ binding: state, value: read }], nestedReturning(read)), 'lazy'],
            ['define', innerState, ['block', yielding(read)], 'required'],
            ['define', innerResult, ['if', read, ending(['throw', read]), yielding(read)], 'required'],
            ['block', [8], yielding(read)],
            ['if', [], read, ending(['break', outer, [read]]), ending(['continue', outer, [read]])],
            ['loop', { target: inner, parameters: [9], initial: [read], results: [10], body: ending(['break', inner, [read]]) }],
        ],
        exit: ['loop', { target: inner, parameters: [11], initial: [read], results: [], body: returning(read) }],
    }
}

/** @type {<T>(node: T) => import('./types.ts').Rebuilt<T>} */
const kept = node => done(ok(node))

export const proof = {
    // A walk that changes nothing answers the block it was given; one that
    // changes a leaf rebuilds every node above it, a function's body with it.
    rebuild: () => {
        const block = everyKind(a)
        assertEq(assertOk(run(rebuild({ value: kept, statement: kept, block: kept })(block))), block)
        assertEq(mapValues(value => value)(block), block)
        assertStructurallySame(mapValues(value => value instanceof Array && value[0] === 'ref' && value[1] === a ? ['ref', b] : value)(block), everyKind(b))
    },
    // Every block is handed over once what it holds is rebuilt, a nested
    // function's body and a terminal loop's among them, the root last.
    mapBlocks: () => {
        const block = everyKind(a)
        assertEq(mapBlocks(block => block)(block), block)
        /** @type {(block: Block) => Block} */
        const ended = block => block.exit[0] === 'return' ? { ...block, exit: ['throw', block.exit[2]] } : block
        const { statements, exit } = mapBlocks(ended)(block)
        const made = statements[1]
        assertEq(made[0] === 'define' && made[2] instanceof Array && made[2][0] === 'function' && made[2][1].body.exit[0], 'throw')
        assertEq(exit[0] === 'loop' && exit[1].body.exit[0], 'throw')
        assertEq(mapBlocks(() => block)({ statements, exit }), block)
    },
    // A walk over a block's own regions rebuilds a function's captures and
    // leaves its body, which runs in another invocation, the body it was.
    ownRegions: () => {
        const block = everyKind(a)
        assertEq(mapOwnValues(value => value)(block), block)
        assertEq(mapOwnBlocks(block => block)(block), block)
        /** The functions a block makes. */
        const made = foldNodes(/** @type {(found: readonly FastFunction[], node: Value | Block) => readonly FastFunction[]} */ ((found, node) =>
            node instanceof Array && node[0] === 'function' ? [...found, node[1]] : found), [])
        const [before] = made(block)
        const renamed = mapOwnValues(value => value instanceof Array && value[0] === 'ref' && value[1] === a ? ['ref', b] : value)(block)
        const [after] = made(renamed)
        assertStructurallySame(after.captures, [{ binding: state, value: ['ref', b] }])
        assertEq(after.body, before.body)
        assertEq(readsOf(a)(renamed), 0)
        /** @type {(block: Block) => Block} */
        const ended = block => block.exit[0] === 'return' ? { ...block, exit: ['throw', block.exit[2]] } : block
        const thrown = mapOwnBlocks(ended)(block)
        assertEq(made(thrown)[0], before)
        assertEq(thrown.exit[0] === 'loop' && thrown.exit[1].body.exit[0], 'throw')
    },
    // Each rebuilt statement and block reaches its hook, and the first
    // refusal is the answer.
    rebuildHooks: () => {
        const block = everyKind(a)
        /** @type {Block} */
        const empty = { statements: [], exit: ['yield', []] }
        assertEq(assertOk(run(rebuild({ value: kept, statement: kept, block: () => kept(empty) })(block))), empty)
        const defined = assertOk(run(rebuild({ value: kept, block: kept, statement: statement => kept(statement[0] === 'define' ? statement : block.statements[0]) })(block)))
        assertEq(defined.statements.every(statement => statement[0] === 'define'), true)
        assertEq(assertError(run(rebuild({ value: value => done(value === 1 ? error('one') : ok(value)), statement: kept, block: kept })(block))), 'one')
    },
    // Reads are counted where the walk meets them: a capture, not a body.
    reads: () => {
        const block = everyKind(a)
        assertEq(readsOf(a)(block), 14)
        assertEq(readsOf(b)(block), 0)
        assertEq(countNodes(node => node === block)(block), 1)
    },
    transferKindsKeepLoopOwnershipAndFunctionBoundaries: () => {
        assertEq(hasLoopTransfer.length, 2)
        const continued = /** @type {Block} */ ({ statements: [], exit: ['continue', outer, []] })
        const stopped = /** @type {Block} */ ({ statements: [], exit: ['break', outer, []] })
        assertEq(hasLoopTransfer(continued, outer, 'continue'), true)
        assertEq(hasLoopTransfer(continued, outer, 'break'), false)
        assertEq(hasLoopTransfer(stopped, outer, 'break'), true)
        assertEq(hasLoopTransfer(stopped, outer, 'continue'), false)
        const mixed = /** @type {Block} */ ({ statements: [['if', [], true, stopped, continued]], exit: ['yield', []] })
        assertEq(hasLoopTransfer(mixed, outer, 'continue'), true)
        assertEq(hasLoopTransfer(mixed, outer, 'break'), true)
        assertEq(hasLoopTransfer(mixed, inner, 'continue'), false)
        for (const value of /** @type {readonly (Value | Block)[]} */ ([
            ['block', continued], ['if', false, yielding(0), continued],
            fn([{ binding: local, value: ['block', continued] }], nestedReturning(0)),
            { statements: [['define', local, ['block', continued], 'lazy']], exit: ['yield', []] },
            { statements: [['loop', { target: inner, parameters: [], initial: [], results: [], body: continued }]], exit: ['yield', []] },
        ])) { assertEq(hasLoopTransfer(value, outer, 'continue'), true) }
        for (const value of /** @type {readonly (Value | Block)[]} */ ([
            fn([], nestedReturning(['block', continued])),
            { statements: [['loop', { target: inner, parameters: [], initial: [], results: [], body: { statements: [], exit: ['continue', inner, []] } }]], exit: ['yield', []] },
        ])) { assertEq(hasLoopTransfer(value, outer, 'continue'), false) }
    },
    terminalLoopsKeepTheirLexicalDependencies: () => {
        /** @type {Loop} */
        const loop = { target: outer, parameters: [state], initial: [['ref', a]], results: [], body: {
            statements: [['define', local, ['ref', state], 'required']],
            exit: ['continue', outer, [['array', [['ref', local], ['ref', b]]]]],
        } }
        /** @type {Block} */
        const terminal = { statements: [], exit: ['loop', loop] }
        assertEq(exitValues(terminal.exit), loop.initial)
        identities(freeBindings(terminal), [a, b])
        assertEq(hasLoopTransfer(terminal, outer), true)
        assertEq(hasLoopTransfer(terminal, inner), false)
        /** @type {Loop} */
        const captured = { ...loop, initial: [], body: returning(fn([], nestedReturning(['block', loop.body]))) }
        assertEq(hasLoopTransfer({ statements: [], exit: ['loop', captured] }, outer), false)
    },
    loopTransferOwners: () => {
        const escaping = /** @type {Block} */ ({ statements: [], exit: ['continue', outer, [['ref', a]]] })
        const stopped = /** @type {Block} */ ({ statements: [], exit: ['break', outer, []] })
        const returned = returning(['ref', a])
        const nested = /** @type {Loop} */ ({ target: inner, parameters: [], initial: [null], results: [], body: escaping })
        for (const value of /** @type {readonly (Value | Block)[]} */ ([
            escaping, stopped, ['block', escaping],
            ['if', false, yielding(1), escaping],
            fn([{ binding: local, value: ['block', escaping] }], nestedReturning(0)),
            { statements: [['define', local, ['block', escaping], 'required']], exit: ['yield', []] },
            { statements: [['block', [], escaping]], exit: ['yield', []] },
            { statements: [['if', [], true, yielding(1), escaping]], exit: ['yield', []] },
            { statements: [['loop', nested]], exit: ['yield', []] },
        ])) { assertEq(hasLoopTransfer(value, outer), true) }
        for (const value of /** @type {readonly (Value | Block)[]} */ ([
            null, undefined, ['ref', a], ['array', [1, ['ref', a]]], returned,
            fn([], nestedReturning(['block', escaping])),
            ['block', { statements: [], exit: ['break', inner, []] }],
            { statements: [['loop', { ...nested, initial: [], body: yielding(1) }]], exit: ['throw', 1] },
        ])) { assertEq(hasLoopTransfer(value, outer), false) }
    },
    references: () => {
        const value = /** @type {Value} */ (['array', [
            ['ref', b],
            ['ref', a],
            ['ref', b],
            fn([{ binding: local, value: ['ref', c] }], nestedReturning(['ref', local])),
            ['block', { statements: [['define', local, ['ref', a], 'required']], exit: ['yield', [['ref', local]]] }],
            ['if', ['ref', b], yielding(['ref', a]), yielding(['ref', c])],
            null,
        ]])
        identities(freeBindings(yielding(value)), [b, a, c])
        identities(freeBindings(yielding(value), [a, b, c]), [])
        identities(freeBindings(yielding(undefined)), [])
        // a binding read twice is free once
        identities(freeBindings(yielding(['array', [['ref', a], ['ref', a]]])), [a])
    },
    deepOperators: () => {
        const value = generate(20_000, () => undefined).reduce((/** @type {Value} */ value) => /** @type {Value} */ (['!', value]), /** @type {Value} */ (['ref', a]))
        identities(freeBindings(yielding(value)), [a])
    },
    lexicalResults: () => {
        const block = /** @type {Block} */ ({
            statements: [
                ['define', local, ['ref', a], 'lazy'],
                ['block', [result], yielding(['ref', local])],
                ['if', [innerResult], ['ref', b], yielding(['ref', result]), yielding(['ref', c])],
            ],
            exit: ['yield', [['array', [['ref', result], ['ref', innerResult]]]]],
        })
        identities(freeBindings(block), [a, b, c])
        identities(freeBindings({ statements: [], exit: ['throw', ['ref', b]] }), [b])
        identities(freeBindings(returning(['ref', c])), [c])
        identities(freeBindings({ statements: [], exit: ['continue', outer, [['ref', a]]] }), [a])
    },
    loopScopes: () => {
        const nested = /** @type {Loop} */ ({
            target: inner, parameters: [innerState], initial: [['ref', state]], results: [innerResult],
            body: { statements: [], exit: ['break', inner, [['array', [['ref', innerState], ['ref', c], ['ref', state]]]]] },
        })
        const loop = /** @type {Loop} */ ({
            target: outer, parameters: [state], initial: [['ref', a]], results: [result],
            body: { statements: [['define', local, ['ref', b], 'required'], ['loop', nested]], exit: ['break', outer, [['array', [['ref', local], ['ref', innerResult]]]]] },
        })
        identities(freeBindings({ statements: [['loop', loop]], exit: ['yield', [['ref', result]]] }), [a, b, c])
        identities(freeLoopBindings(loop), [b, c])
        identities(freeLoopBindings(nested), [c, state])
    },
    foldBindings: () => {
        /** @type {Loop} */
        const loop = {
            target: outer, fold: { source: a, active: local, item: innerState },
            parameters: [state], initial: [['ref', b]], results: [result],
            body: ending(['break', outer, [['array', [['ref', local], ['ref', innerState], ['ref', state], ['ref', c]]]]]),
        }
        identities(freeBindings({ statements: [['loop', loop]], exit: ['yield', [['ref', result]]] }), [a, b, c])
        identities(freeLoopBindings(loop), [c])
    },
    groupCapturesAreLocalToTheirDeclarations: () => {
        // a binding outside the group
        const external = 20
        const group = [a, b]
        /** @type {(peer: BindingId) => Value} */
        const member = peer => ['function', {
            group, target, parameters: [], rest: null, self: null,
            captures: [{ binding: local, value: ['ref', peer] }, { binding: state, value: ['ref', external] }],
            body: returning(['array', [['ref', local], ['ref', state]]]),
        }]
        const first = member(b)
        /** @type {Block} */
        const block = { statements: [
            ['define', a, first, 'required'], ['define', b, member(a), 'required'], ['block', [], yielding(['ref', b])],
        ], exit: ['yield', []] }
        identities(freeBindings(block), [external])
        identities(freeBindings({ ...block, statements: block.statements.slice(0, 1) }), [b, external])
        identities(freeBindings(yielding(first)), [b, external])
    },
    // The one children table: operands, captures without the body, a
    // block's statement values and regions, its exit's values and a
    // terminal loop's body; nothing for a primitive or a reference.
    children: () => {
        const body = returning(['ref', local])
        assertEq(children(null).length, 0)
        assertEq(children(1).length, 0)
        assertEq(children(['ref', a]).length, 0)
        const captured = /** @type {Value} */ (['ref', c])
        const kids = children(fn([{ binding: local, value: captured }], body))
        assertEq(kids.length, 1)
        assertEq(kids[0], captured)
        const inside = yielding(1)
        const block = children(['block', inside])
        assertEq(block[0], inside)
        const condition = /** @type {Value} */ (['ref', a])
        const then = yielding(2)
        const otherwise = yielding(3)
        const branches = children(/** @type {Value} */ (['if', condition, then, otherwise]))
        assertEq(branches[0], condition)
        assertEq(branches[1], then)
        assertEq(branches[2], otherwise)
        const loop = /** @type {Loop} */ ({ target: outer, parameters: [state], initial: [['ref', a]], results: [result], body: yielding(4) })
        const statements = /** @type {Block} */ ({
            statements: [
                ['define', local, 5, 'required'],
                ['loop', loop],
                ['block', [result], inside],
                ['if', [innerResult], 6, then, otherwise],
            ],
            exit: ['loop', loop],
        })
        const all = children(statements)
        assertEq(all.length, 9)
        assertEq(all[0], 5)
        assertEq(all[1], loop.initial[0])
        assertEq(all[2], loop.body)
        assertEq(all[3], inside)
        assertEq(all[4], 6)
        assertEq(all[5], then)
        assertEq(all[6], otherwise)
        assertEq(all[7], loop.initial[0])
        assertEq(all[8], loop.body)
        assertEq(children(['!', ['ref', b]]).length, 1)
    },
    // Blocks are asked in preorder, a function's body never, and the walk
    // carries any depth.
    someBlock: () => {
        const inner = yielding(1)
        const outer = yielding(['block', inner])
        assertEq(someBlock(block => block === inner)(outer), true)
        assertEq(someBlock(block => block === inner)(fn([], inner)), false)
        assertEq(someBlock(() => false)(outer), false)
        assertEq(someBlock(() => true)(1), false)
        const deep = generate(20_000, () => undefined).reduce((/** @type {Value} */ value) => /** @type {Value} */ (['!', value]), /** @type {Value} */ (['block', inner]))
        assertEq(someBlock(block => block === inner)(deep), true)
    },
    // Every node, the root first, in preorder: a block's statement values
    // before its exit's, a condition before its branches, and a function's
    // captures without its body; the walk carries any depth.
    foldNodes: () => {
        const body = returning(['ref', b])
        const block = /** @type {Block} */ ({
            statements: [['define', local, ['ref', a], 'required']],
            exit: ['yield', [['if', ['ref', b], yielding(['ref', c]), yielding(fn([{ binding: local, value: ['ref', a] }], body))]]],
        })
        identities(reads(block), [a, b, c, a])
        assertEq(count(1), 1)
        const deep = generate(20_000, () => undefined).reduce((/** @type {Value} */ value) => /** @type {Value} */ (['!', value]), /** @type {Value} */ (['ref', a]))
        assertEq(count(deep), 20_001)
    },
    // A scope, a free list and a group past the scan limits keep the same
    // identities and order: the tree path, not only the short scan.
    largeScopes: () => {
        const many = generate(70, i => i)
        identities(freeBindings(yielding(['ref', 3]), many), [])
        identities(freeBindings(yielding(['ref', 80]), many), [80])
        const statements = many.map(id => /** @type {const} */ (['define', id, 0, 'required']))
        identities(freeBindings({ statements, exit: ['yield', [['ref', 0], ['ref', 80]]] }), [80])
        const refs = generate(40, i => /** @type {Value} */ (['ref', i]))
        identities(freeBindings(yielding(['array', refs])), generate(40, i => i))
        const group = generate(40, i => i)
        /** @type {(peer: BindingId) => Value} */
        const member = peer => ['function', {
            group, target, parameters: [], rest: null, self: null,
            captures: [{ binding: local, value: ['ref', peer] }],
            body: returning(['ref', local]),
        }]
        /** @type {Block} */
        const grouped = {
            statements: group.map(id => /** @type {const} */ (['define', id, member(id === 0 ? 1 : 0), 'required'])),
            exit: ['yield', []],
        }
        identities(freeBindings(grouped), [])
        identities(freeBindings({ ...grouped, statements: grouped.statements.slice(0, 1) }), [1])
        identities(freeBindings({ statements: [...grouped.statements, ['block', [], yielding(['ref', 0])]], exit: ['yield', []] }), [])
        const wide = generate(40, i => i + 100)
        /** @type {Block} */
        const mixed = {
            statements: [
                ...wide.map(id => /** @type {const} */ (['define', id, 0, 'required'])),
                ['define', a, member(1), 'required'],
                ['define', b, member(0), 'required'],
            ],
            exit: ['yield', []],
        }
        identities(freeBindings(mixed), [])
        const outside = 200
        identities(freeBindings({
            statements: [
                ['define', outside, 0, 'required'],
                ...wide.map(id => /** @type {const} */ (['define', id, 0, 'required'])),
                ['define', a, ['function', {
                    group, target, parameters: [], rest: null, self: null,
                    captures: [{ binding: local, value: ['ref', outside] }, { binding: state, value: ['ref', 201] }],
                    body: returning(['ref', local]),
                }], 'required'],
            ],
            exit: ['yield', []],
        }), [201])
        identities(freeBindings({
            statements: [['define', 0, ['function', {
                group, target, parameters: [], rest: null, self: null,
                captures: [{ binding: local, value: ['ref', 80] }],
                body: returning(['ref', local]),
            }], 'required']],
            exit: ['yield', []],
        }, many), [80])
        identities(freeBindings({
            statements: [
                ['define', a, ['function', {
                    group: [a, b], target, parameters: [], rest: null, self: null,
                    captures: [{ binding: local, value: ['ref', 80] }],
                    body: returning(['ref', local]),
                }], 'required'],
                ['define', b, 0, 'required'],
            ],
            exit: ['yield', []],
        }, many), [80])
        const wideGroup = generate(40, i => i + 300)
        identities(freeBindings({
            statements: [
                ['define', 299, 0, 'required'],
                ['define', 300, ['function', {
                    group: wideGroup, target, parameters: [], rest: null, self: null,
                    captures: [{ binding: local, value: ['ref', 301] }],
                    body: returning(['ref', local]),
                }], 'required'],
            ],
            exit: ['yield', []],
        }, many), [301])
        /** @type {Loop} */
        const plain = { target: outer, parameters: [state], initial: [['ref', 80]], results: [result], body: ending(['break', outer, [['ref', state]]]) }
        /** @type {Loop} */
        const folded = { target: inner, fold: { source: 87, active: local, item: innerState }, parameters: [innerResult], initial: [['ref', 81]], results: [8], body: ending(['break', inner, [['ref', innerResult]]]) }
        identities(freeBindings({
            statements: [
                ...generate(40, i => /** @type {const} */ (['define', i + 400, 0, 'required'])),
                ['loop', plain],
                ['loop', folded],
                ['block', [9], yielding(['ref', 82])],
                ['if', [10], ['ref', 83], yielding(['ref', 84]), yielding(['ref', 85])],
            ],
            exit: ['loop', { target: outer, parameters: [11], initial: [['ref', 86]], results: [], body: ending(['return', target, ['ref', 11]]) }],
        }), [80, 87, 81, 82, 83, 84, 85, 86])
        /** @type {(peer: BindingId) => Value} */
        const shortMember = peer => ['function', {
            group: [a, b], target, parameters: [], rest: null, self: null,
            captures: [{ binding: local, value: ['ref', peer] }],
            body: returning(['ref', local]),
        }]
        identities(freeBindings({
            statements: [
                ...generate(40, i => /** @type {const} */ (['define', i + 500, 0, 'required'])),
                ['define', a, shortMember(b), 'required'],
                ['define', b, shortMember(a), 'required'],
            ],
            exit: ['yield', []],
        }), [])
        identities(freeBindings({
            statements: generate(70, i => /** @type {const} */ (['define', i, 0, 'required'])),
            exit: ['yield', [['ref', /** @type {BindingId} */ (/** @type {unknown} */ (undefined))]]],
        }), [/** @type {BindingId} */ (/** @type {unknown} */ (undefined))])
        const odd = /** @type {BindingId} */ (/** @type {unknown} */ (undefined))
        identities(freeBindings(yielding(['array', [
            ...generate(31, i => /** @type {Value} */ (['ref', i])),
            ['ref', odd],
            ...generate(31, i => /** @type {Value} */ (['ref', i])),
            ['ref', 31],
            ['ref', 32],
            ['ref', 32],
            ['ref', odd],
        ]])), [...generate(31, i => i), odd, 31, 32])
        identities(freeBindings(yielding(['array', [
            ...generate(33, i => /** @type {Value} */ (['ref', i])),
            ['ref', odd],
            ['ref', odd],
            ['ref', 33],
        ]])), [...generate(33, i => i), odd, 33])
        const innerGroup = generate(40, i => i + 100)
        /** @type {(peer: BindingId) => Value} */
        const innerMember = peer => ['function', {
            group: innerGroup, target, parameters: [], rest: null, self: null,
            captures: [{ binding: local, value: ['ref', peer] }],
            body: returning(['ref', local]),
        }]
        identities(freeBindings({
            statements: [
                ['define', 0, ['function', {
                    group, target, parameters: [], rest: null, self: null,
                    captures: [{ binding: local, value: ['block', {
                        statements: innerGroup.map(id => /** @type {const} */ (['define', id, innerMember(id === 100 ? 1 : 100), 'required'])),
                        exit: ['yield', []],
                    }] }],
                    body: returning(['ref', local]),
                }], 'required'],
                ...group.slice(1).map(id => /** @type {const} */ (['define', id, 0, 'required'])),
            ],
            exit: ['yield', []],
        }), [])
        const rebuilt = mapValues(value => value)({ statements: generate(40, i => /** @type {const} */ (['define', i, i, 'required'])), exit: ['yield', []] })
        assertEq(rebuilt.statements.length, 40)
        const changedWide = mapValues(value => value === 0 ? 1 : value)({ statements: generate(40, i => /** @type {const} */ (['define', i, 0, 'required'])), exit: ['yield', [0]] })
        assertEq(changedWide.statements[0][0] === 'define' && changedWide.statements[0][2], 1)
        assertEq(changedWide.exit[0] === 'yield' && changedWide.exit[1][0], 1)
        const changed = mapValues(value => value === 0 ? 1 : value)({ statements: [['define', a, 0, 'required'], ['define', b, 2, 'required']], exit: ['yield', [0]] })
        assertStructurallySame(changed, { statements: [['define', a, 1, 'required'], ['define', b, 2, 'required']], exit: ['yield', [1]] })
    },
}
