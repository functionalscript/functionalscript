/**
 * Proofs of D1 by bodies: for each program that the proofs of
 * [D1](../proof.f.js) read, with call strings of each length, every
 * literal has the representation that D1 decides for it, strict and
 * relaxed, and the counts are D1's.
 *
 * @import { BindingId, Block, Capture, Exit, Function as FastFunction, Statement, Value } from '../../../../js/ast/types.ts'
 */

import { assertEq, assertOk, assertStructurallySame } from '../../../../asserts/module.f.js'
import { sourceOf } from '../../testlib.f.js'
import { factsOf, represent as d1 } from '../module.f.js'
import { forOfLoops } from '../../../../edag/to_fast/source/for_of/module.f.js'
import { apart } from '../../apart/module.f.js'
import { valueExports } from '../../values/module.f.js'
import { represent } from './module.f.js'

/** The programs of D1's proofs. @type {readonly string[]} */
const texts = [
    'const add = a => b => a + b\nexport const f = x => add(x)(2)',
    'const ap = (g, x) => x === 0 ? 0 : g(x) + ap(g, x - 1)\nconst inc = x => x + 1\nexport const f = x => ap(inc, x)',
    'const id = g => g\nconst h = (g, x) => x === 0 ? 0 : id(g)(x) + h(g, x - 1)\nexport const f = (x, c) => h(c ? (y => y) : (y => y + 1), x)',
    'export const f = (g, xs) => g(xs.map(x => x + 1))',
    'const o = { run: x => x + 1 }\nexport const f = x => o.run(x)',
    'const mk = n => n === 0 ? { run: x => x } : { run: mk(n - 1).run }\nexport const f = x => mk(x).run(1)',
    'const run = (o, n) => n === 0 ? o.go(1) : 1 + run(o, n - 1)\nexport const f = x => run({ go: y => y }, x)',
    'const ap = (g, ...xs) => xs.length === 0 ? 0 : g(xs[0]) + ap(g)\nconst one = (g, x) => x === 0 ? 0 : g(x) + one(g, x - 1, y => y + 2)\nexport const f = x => ap(y => y, x, z => z) + one(y => y + 1, x, z => z)',
    'const ap = (g, x) => x === 0 ? 0 : g(x) + ap(g, x - 1)\nexport const f = (x, ...gs) => ap(...gs) + ap(y => y, x)',
    'const ap = (g, x) => x === 0 ? 0 : g(x) + ap(...[g, x - 1], y => y)\nexport const f = x => ap(y => y, x)',
    'const k = (g, x) => x === 0 ? g : k(g, x - 1)\nexport const f = (x, c) => { if (c === 0) { throw k(y => y, x) }\n return c === 1 ? [k(y => y + 1, x)] : c === 2 ? { ...k(y => y + 2, x) } : { [c]: k(y => y + 3, x) } }',
    'const k = (g, x) => x === 0 ? g?.(1) + g.length(2) : k(g, x - 1)\nexport const f = x => k(y => y, x)',
    'const k = (g, x) => x === 0 ? g(y => y + 1) : k(g, x - 1)\nexport const f = (x, h) => h(g => k(g, x))',
    'const h = (g, x) => x === 0 ? 0 : g(x) + h(g, x - 1) + h(g, x - 2)\nconst all = (g, ...xs) => xs.length === 0 ? g(1) : 1 + all(g, y => y)\nexport const f = x => { const o = { a: 1 }\n return h(y => y + 1, x) + all(y => y + 2) + o.a(x) }',
    'const one = (g, x) => x === 0 ? g(1) : 1 + one(g, x - 1, y => y)\nconst all = (g, ...xs) => xs.length === 0 ? g(1) : 1 + all(g)\nexport const f = x => one(y => y + 1, x, z => z) + all(y => y + 2, z => z + 1)',
    'const g = o => o.p + o.q\nexport const f = a => g({ p: 1, q: 2 }) + (a === 0 ? 1 : 0)',
    'export const f = a => {\n const o = { i: { v: 3 }, w: 4 }\n return a === 1 ? o.i.v : o.w\n}',
    'export const f = a => {\n let o = { x: 1 }\n let i = 0\n while (i < a) { o = { x: o.x + 1 }\n i = i + 1 }\n return o.x\n}',
    'export const f = a => [{ x: a }]',
    'export const f = (a, b) => {\n const o = a === b ? { x: a } : { x: b }\n return [o.x, o]\n}',
    'export const f = a => {\n const o = { x: a }\n return o === o\n}',
    'export const f = a => Object.is({ x: a }, a)',
    'export const f = a => {\n const o = { x: a }\n return () => o.x\n}',
    'export const o = { x: 1 }',
    'export const f = a => {\n throw { x: a }\n}',
    'export const f = (a, b) => {\n const o = { x: a }\n return o[Number(b)]\n}',
    'export const f = a => ({ ...{ x: a } })',
    'export const f = a => [...[{ x: a }]]',
    'export const f = a => ({ [a]: { x: 1 } })',
    'export const f = a => typeof { x: a }',
    'export const f = a => a({ x: 1 })',
    'export const f = a => a?.({ x: 1 })',
    'export const f = a => a.g({ x: 1 })',
    'export const f = a => Object.keys({ x: a })',
    'const g = o => o\nexport const f = a => g({ x: a })',
    'const g = (...xs) => xs.length\nexport const f = a => g({ x: a })',
    'const g = (n, o) => n === 0 ? o.x : g(n - 1, o)\nexport const f = a => g(a, { x: 1 })',
    'const g = (n, o) => n === 0 ? o.x : 1 + g(n - 1, o)\nexport const f = a => g(a, { x: 1 })',
    'export const f = a => [(o => o)({ x: a })]',
    'export const f = (a, b) => {\n const o = a === b ? { x: 1 } : { y: 2 }\n return o.x\n}',
    'export const f = (a, b) => {\n const o = a === b ? { x: 1 } : b\n return o.x\n}',
    'export const f = (a, b) => {\n const o = a === b ? { x: 1 } : { x: 2 }\n return [o.x, a === b ? o : 1]\n}',
    'export const f = (a, b) => {\n const o = a === b ? { x: 1 } : { x: 2 }\n const p = a === b ? o : { x: 3 }\n return [p.x, o === b]\n}',
    'export const f = a => [{ i: { v: a } }]',
    'export const f = (a, b) => (a === b ? { x: 1 } : { x: 2 }).x',
    'export const f = (a, b) => (a === b ? { x: 1 } : { x: "s" }).x',
    'export const f = (a, b) => (a === b ? { x: 1 } : { x: a }).x',
    'export const f = (a, b) => (a === b ? { x: 1, ...b } : { x: 1 }).x',
    'export const f = (a, b) => (a === b ? { p: { x: 1 } } : { p: { x: 2 } }).p.x',
    'export const f = (a, b) => (a === b ? { p: { x: 1 } } : { p: { y: 2 } }).p',
    'export const f = (a, b) => (a === b ? { p: { x: 1 } } : { p: { x: "s" } }).p.x',
    'export const f = (a, b) => {\n const i = { x: 1 }\n const o = a === b ? { p: i } : { p: { x: 2 } }\n return [o.p.x, i === b]\n}',
    'export const f = (a, b) => {\n const o1 = { p: { x: 1 } }\n const o2 = { p: { x: 2 } }\n const o = a === b ? o1 : o2\n return [o.p.x, o1.p]\n}',
    'export const f = (a, b) => (a === b ? { p: { q: { r: { s: { t: 1 } } } } } : { p: { q: { r: { s: { t: 2 } } } } }).p.q.r.s.t',
    'export const f = (a, b) => (a === b ? { p: { x: 1 }, p: a } : { p: { x: 2 }, p: a }).p',
    'export const f = (a, b) => (a === b ? { p: { q: { r: { s: { t: { u: 1 } } } } } } : { p: { q: { r: { s: { t: { u: 2 } } } } } }).p.q.r.s.t.u',
    'export const f = (a, b) => (a === b ? { p: { q: { r: { s: { t: { u: 1 } } } } }, k: 1 } : { p: { q: { r: { s: { t: { u: 2 } } } } }, k: "s" }).p.q.r.s.t.u',
    'export const f = a => {\n const o = { x: a }\n const g = () => o\n return [g().x, g().x]\n}',
    'const g = a => ({ x: a })\nexport const f = a => a',
    'const g = (o, a) => [o.x, a]\nexport const t = { m: a => {\n const o = { x: 1 }\n return [g(o, 1), g(o, a)]\n} }',
    'const g = (o, a) => [o.x, a]\nconst t = [a => () => {\n const o = { x: 1 }\n return [g(o, 1), g(o, a)]\n}]\nexport const f = a => t[0](a)()',
    'export const f = (a, b) => {\n const i = { y: 1 }\n const o = a === b ? { x: 1 } : { x: b ? i : a }\n return [o.x, i.y]\n}',
    "export const f = a => {\n const o = { b: true, n: 1n, z: null, u: undefined, s: \"s\" }\n return o.b\n}",
    "export const f = a => {\n const o = { x: a }\n const p = o\n return [p]\n}",
    "export const f = a => ({ [a]: { x: 1 } })",
    "export const f = a => a?.({ x: 1 })",
    "export const f = a => a?.({ x: 1 }).y",
    "export const f = a => (a ? { x: 1 } : { x: 2 }).x",
    "export const f = a => (a && { x: 1 }).x",
    "export const f = a => ({ x: 1 })[0]",
    "export const f = a => a?.b.c",
    "export const f = a => a?.b({ x: 1 })",
    "export const f = a => a?.b({ x: 1 }).c",
    "export const f = a => (o => o.x)({ x: 1 })",
    "export const f = a => Object.is({ x: 1 }, a)",
    "const even = n => n === 0 ? { x: 1 } : odd(n - 1)\nconst odd = n => n === 0 ? { x: 2 } : even(n - 1)\nexport const f = a => even(a).x",
    "export const f = a => {\n let s = { x: 0 }\n for (const v of a) { s = { x: s.x + v } }\n return s.x\n}",
    "const g = (x, ...r) => r\nexport const f = a => g({ x: 1 }, { y: 2 })",
    "const g = (x, y) => y\nexport const f = a => g({ x: 1 })",
    "export const f = a => {\n const k = { x: 1 }\n return (() => k.x)()\n}",
    "export const f = a => {\n let i = 0\n while (true) { if (i > a) { break }\n i = i + 1 }\n return { x: i }.x\n}",
    "export const f = (a, b) => {\n let o = { x: 1 }\n if (a) {\n if (b) { return 0 }\n o = { x: 2 }\n }\n return o.x\n}",
    "export const f = a => {\n const g = () => ({ x: a })\n return g\n}",
    "const g = o => o\nexport const f = a => [g, g({ x: 1 }).x]",
    "export const f = a => { throw { x: 1 } }",
    "export const f = a => (a, { x: 1 }).x",
    "export const f = (a, b) => (a === b ? { p: a } : { p: { x: 1 } }).p",
    "export const f = (a, b) => (a === b ? { p: { x: 1 } } : { p: a }).p",
    "export const f = a => {\n const g = n => n === 0 ? { x: 1 } : g(n - 1)\n return g(a).x\n}",
    "export const f = a => ({ ...a, x: { y: 1 } })",
    "export default { x: { y: 1 } }",
    "export const f = a => a?.b[Number(a)].c.d",
    "export const f = a => a?.b[Number(a)]",
    "export const f = a => (a || a)({ x: 1 })",
    "export const f = (a, ...r) => ({ x: r }).x",
    "export const f = a => [{}]",
    'const id = o => o\nexport const f = a => [id({ x: a }), id({ x: 1 }).x]',
    'const id = o => o\nconst id2 = o => id(o)\nexport const f = a => [id2({ x: a }), id2({ x: 1 }).x]',
    'const t = (k, p) => ({ k, p })\nexport const f = (a, b) => [t(a, a === b), t(b, false).p]',
    'export const f = a => {\n const o = { x: a }\n return o.x\n}',
    'export const f = a => {\n const o = { x: a }\n const p = { y: a }\n return [o.x, p]\n}',
    "export const f = a => [['ref', a, a], ['function', a], ['define', a], ['()', a]]",
    "export const f = a => {\n for (const v of a) { if (v) { return { x: 1 } } }\n return { x: 2 }\n}",
    "export const f = a => {\n const o = { x: 1 }\n a(o)\n return o\n}",
    "const k = [1]\nexport const f = a => ({ x: k }).x",
    "export const f = a => a(1)({ x: 2 })",
    "export const f = a => {\n let i = 0\n while (true) {\n if (i > a) { return { x: i }.x }\n i = i + 1\n }\n}",
    "const g = a => { throw a }\nexport const f = a => g(a)",
    "const g = a => { throw a }\nexport const f = a => [{ x: g(a) }]",
    "const g = x => x\nexport const f = a => [{ h: g }, { h: g }.h]",
    "export const f = a => {\n let s = { x: 0 }\n for (const v of a) { s = v ? { x: v } : s }\n return s\n}",
]

/** The decisions of D1 and of this module for each site of a module's facts. @type {(fast: Block, depth: number, budget: number) => void} */
const same = (fast, depth, budget) => {
    const expected = d1(fast, depth, budget)
    const found = represent(fast, depth, budget)
    const e = fast.exit
    const x = e[0] === 'yield' ? e[1][0] : undefined
    const exported = x instanceof Array && x[0] === 'object' ? x[1].flatMap(y => y[0] === ':' && y[2] instanceof Array && y[2][0] === 'ref' ? [y[2][1]] : []) : []
    const sites = factsOf(fast, exported, depth).flatMap(f => f[0] === 'site' ? [f[6]] : [])
    assertStructurallySame(sites.map(found.of), sites.map(expected.of))
    assertStructurallySame(sites.map(found.relaxed), sites.map(expected.relaxed))
    const { sites: count, literals, objects, products, relaxedObjects, exhausted } = expected.stats
    assertStructurallySame({ ...found.stats, steps: 0 }, { sites: count, literals, objects, products, relaxedObjects, exhausted, steps: 0 })
}

/** A block of FAST. @type {(statements: readonly Statement[], exit: Exit) => Block} */
const block = (statements, exit) => ({ statements, exit })

/** A function of FAST. @type {(index: number, parameters: readonly BindingId[], body: Block, captures?: readonly Capture[]) => FastFunction} */
const fn = (index, parameters, body, captures = []) => ({ parameters, rest: null, self: null, body, target: { kind: 'function', index }, captures })

/** A literal of one field. @type {(key: string, v: Value) => Value} */
const literal = (key, v) => ['object', [[':', key, v]]]

/** A reference. @type {(b: BindingId) => Value} */
const ref = b => ['ref', b]

/**
 * A module of forms that FAST has and the programs above do not reach:
 * a binding that reads another, a block and a terminal loop among the
 * statements, a capture of a value, a conditional and a comma, a function
 * literal called where it stands, arms that yield nothing, a loop with a
 * fold and with a parameter that has no first value, a jump to no loop, a
 * body that yields, and returns of different values.
 *
 * @type {(exit: (f: FastFunction) => Exit) => Block}
 */
const forms = exit => {
    const nowhere = block([], ['throw', 1])
    // `g`: a conditional of two literals.
    const g = fn(1, [10], block([], ['return', { kind: 'function', index: 1 }, ['?:', ref(10), literal('x', 1), literal('x', 2)]]))
    // `two`: a literal where its parameter holds, another otherwise.
    const two = fn(2, [11], block(
        [['if', [], ref(11), block([], ['return', { kind: 'function', index: 2 }, literal('x', 1)]), block([], ['yield', []])]],
        ['return', { kind: 'function', index: 2 }, literal('y', 2)]))
    // `never`: a loop that no `break` leaves.
    const never = fn(3, [12], block([], ['loop', {
        target: { kind: 'loop', index: 2 },
        parameters: [13],
        initial: [ref(12)],
        results: [],
        body: block([], ['return', { kind: 'function', index: 3 }, literal('z', ref(13))]),
    }]))
    const called = fn(4, [30], block([], ['return', { kind: 'function', index: 4 }, ref(30)]))
    const f = fn(5, [20], block([
        ['define', 22, ['()', ref(2), [ref(20)]], 'required'],
        ['define', 23, [',', [ref(20), literal('x', 3)]], 'required'],
        ['define', 24, ['()', ['function', called], [ref(23)]], 'required'],
        ['define', 25, ['if', ref(20), nowhere, nowhere], 'required'],
        ['if', [26], ref(20), nowhere, nowhere],
        ['define', 33, ['()', ['.', ref(20), 'm'], [['()', ref(4), [ref(20)]], ['()', ref(5), [ref(21)]]]], 'required'],
        ['loop', {
            fold: { source: 20, active: 31, item: 32 },
            target: { kind: 'loop', index: 1 },
            parameters: [27, 28],
            initial: [ref(24)],
            results: [29],
            body: block(
                [['if', [], ref(32), block([], ['break', { kind: 'loop', index: 99 }, [ref(28)]]), block([], ['yield', []])]],
                ['break', { kind: 'loop', index: 1 }, [ref(27)]]),
        }],
    ], ['yield', [ref(29)]]), [{ binding: 21, value: literal('c', 1) }])
    return block([
        ['define', 1, ['function', g], 'required'],
        ['define', 2, ref(1), 'required'],
        ['block', [3], block([], ['yield', [literal('y', 1)]])],
        ['block', [6], nowhere],
        ['define', 4, ['function', two], 'required'],
        ['define', 5, ['function', never], 'required'],
    ], exit(f))
}

export const proof = /** @type {const} */ ({
    // Forms of FAST that those programs do not reach, in a module that exports a function, one that yields a
    // function, and one that yields nothing.
    forms: () => {
        for (const depth of [0, 1, 2]) {
            same(forms(f => ['yield', [['object', [[':', 'f', ['function', f]], ['...', ref(3)]]]]]), depth, 1_000_000)
            same(forms(f => ['yield', [['function', f]]]), depth, 1_000_000)
            same(forms(() => ['throw', 1]), depth, 1_000_000)
        }
    },
    // Each program of D1's proofs, with one context, with the last call and with the last two.
    programs: () => {
        for (const text of texts) {
            const { fast } = assertOk(sourceOf(text))
            for (const depth of [0, 1, 2]) { same(fast, depth, 1_000_000) }
        }
    },
    // The same programs as the lowering reads them, their loops over arrays recovered.
    loops: () => {
        for (const text of texts) { same(apart(forOfLoops(valueExports(() => false)(assertOk(sourceOf(text)).fast))), 1, 1_000_000) }
    },
    // A run past its budget keeps no product.
    budget: () => {
        const { fast } = assertOk(sourceOf('export const f = a => {\n const o = { x: a }\n return o.x\n}'))
        const found = represent(fast, 1, 0)
        assertEq(found.stats.exhausted, true)
        assertEq(found.of([[':', 'x', 1]]), 'object')
        assertStructurallySame([found.stats.objects, found.stats.products], [1, 0])
    },
    // Entries that the analysis never saw, such as those that a lowering makes itself, are an object.
    unseen: () => {
        const { fast } = assertOk(sourceOf('export const f = a => ({ x: a }).x'))
        assertEq(represent(fast).of([[':', 'x', 1]]), 'object')
    },
})
