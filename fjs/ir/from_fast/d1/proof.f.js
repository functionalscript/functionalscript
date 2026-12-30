/**
 * Proofs of D1: the representation that it decides for
 * each literal of small programs, why, and along which path; its contexts
 * of inlined calls; joins of nested literals; its budget; and what the
 * lowering asks of it, a literal's representation by its entries.
 *
 * @import { Block, BindingId, FunctionTarget, LoopTarget, Value } from '../../../js/ast/types.ts'
 * @import { Fact, SiteReport } from './types.ts'
 */

import { assert, assertEq, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { sourceOf } from '../testlib.f.js'
import { decide, factsOf, functionKey, inContext, literalOf, otherNode, pathTo, represent, slotOf, solve, top } from './module.f.js'
import { calledFrom } from './bodies/module.f.js'

/** The bindings that a module's exit exports. @type {(fast: Block) => readonly BindingId[]} */
const exportedOf = fast => {
    const e = fast.exit
    if (e[0] !== 'yield') { return [] }
    const x = e[1][0]
    return x instanceof Array && x[0] === 'object' ? x[1].flatMap(y => y[0] === ':' && y[2] instanceof Array && y[2][0] === 'ref' ? [/** @type {BindingId} */ (y[2][1])] : []) : []
}

/** The FAST of a program's text. @type {(text: string) => Block} */
const fastOf = text => assertOk(sourceOf(text)).fast

/** The facts of a program, with call strings of `depth`. @type {(text: string, depth?: number) => readonly Fact[]} */
const factsOfText = (text, depth = 0) => {
    const fast = fastOf(text)
    return factsOf(fast, exportedOf(fast), depth)
}

/** D1's report of each site of a program. @type {(text: string, depth?: number, budget?: number) => readonly SiteReport[]} */
const sitesOf = (text, depth = 0, budget = 1_000_000) => {
    const facts = factsOfText(text, depth)
    return decide(facts, solve(facts, budget)).sites
}

/**
 * D1's proposal for each literal of a program, in the order of its first
 * site: `product` where every context of it is one, else `object (reason)`
 * of its first context that is an object.
 *
 * @type {(text: string, depth?: number, budget?: number) => readonly string[]}
 */
const proposals = (text, depth = 0, budget = 1_000_000) => {
    const sites = sitesOf(text, depth, budget)
    const literals = sites.reduce(/** @type {(xs: readonly string[], s: SiteReport) => readonly string[]} */ ((xs, s) => xs.includes(s.literal) ? xs : [...xs, s.literal]), [])
    return literals.map(l => {
        const own = sites.filter(s => s.literal === l)
        const object = own.find(s => s.proposed === 'object')
        return object === undefined ? 'product' : `object (${object.reason})`
    })
}

/** A program of `g`, which reads a field of a record, and `t`. @type {(t: string) => string} */
const pair = t => `const g = (o, a) => [o.x, a]\n${t}`

/** A function that gives one record to two calls of `name`. @type {(name: string) => string} */
const calls = name => `a => {\n const o = { x: 1 }\n return [${name}(o, 1), ${name}(o, a)]\n}`

/** The function that {@link named} calls. */
const calledTarget = /** @type {const} */ ({ kind: 'function', index: 1 })

/** The function of {@link named} that calls it. */
const callerTarget = /** @type {const} */ ({ kind: 'function', index: 2 })

/**
 * A call of the function 1 through a capture of `callee`: itself, or 2, another
 * name of it, as an import of a linked module is of another module's export.
 *
 * @type {(callee: BindingId) => Block}
 */
const named = callee => ({
    statements: [
        ['define', 1, ['function', { parameters: [3], rest: null, self: null, captures: [], target: calledTarget, body: { statements: [], exit: ['return', calledTarget, ['.', ['ref', 3], 'x']] } }], 'required'],
        ['define', 2, ['ref', 1], 'required'],
    ],
    exit: ['yield', [['object', [[':', 'f', ['function', {
        parameters: [], rest: null, self: null, captures: [{ binding: 4, value: ['ref', callee] }], target: callerTarget,
        body: { statements: [], exit: ['return', callerTarget, ['()', ['ref', 4], [['object', [[':', 'x', 1]]]]]] },
    }]]]]]],
})

export const proof = /** @type {const} */ ({
    names: () => {
        assertEq(inContext('b1', ''), 'b1')
        assertEq(inContext('b1', 'f2.x'), 'b1@f2.x')
        assertEq(calledFrom(0, 'f1', 'f2'), '')
        assertEq(calledFrom(1, '', 'f2'), 'f2')
        assertEq(calledFrom(1, 'f1', 'f2'), 'f2')
        assertEq(calledFrom(2, 'f1', 'f2'), 'f1|f2')
        assertEq(calledFrom(2, 'f0|f1', 'f2'), 'f1|f2')
        assertEq(literalOf('f1|f2§f3.x'), 'f3.x')
        assertEq(literalOf('f3.x'), 'f3.x')
        assertEq(slotOf('f3.x', 'v'), 'f3.x.v')
        assertEq(functionKey({ target: { kind: 'function', index: 3, member: 1 }, parameters: [], rest: null, self: null, captures: [], body: { statements: [], exit: ['yield', []] } }), 'f3.1')
        assertEq(top, '⊤')
        assertEq(otherNode, '#other')
    },
    // A literal read field by field, here or in a function that the lowering inlines, stays a product.
    products: () => {
        assertStructurallySame(proposals('const g = o => o.p + o.q\nexport const f = a => g({ p: 1, q: 2 }) + (a === 0 ? 1 : 0)'), ['product'])
        assertStructurallySame(proposals('export const f = a => {\n const o = { i: { v: 3 }, w: 4 }\n return a === 1 ? o.i.v : o.w\n}'), ['product', 'product'])
        // a field of a kind that the literal does not show is of no product that another literal shares
        assertStructurallySame(proposals('export const f = a => {\n let o = { x: 1 }\n let i = 0\n while (i < a) { o = { x: o.x + 1 }\n i = i + 1 }\n return o.x\n}'), ['object (join-incompatible)', 'object (join-incompatible)'])
    },
    // Each sink: where a value must be one of `any`, a literal that reaches it is an object.
    sinks: () => {
        assertStructurallySame(proposals('export const f = a => [{ x: a }]'), ['object (array-item:direct)'])
        assertStructurallySame(proposals('export const f = (a, b) => {\n const o = a === b ? { x: a } : { x: b }\n return [o.x, o]\n}'), ['object (array-item)', 'object (array-item)'])
        assertStructurallySame(proposals('export const f = a => {\n const o = { x: a }\n return o === o\n}'), ['object (identity-compare)'])
        // a static of a program without bound statics is an unknown callee
        assertStructurallySame(proposals('export const f = a => Object.is({ x: a }, a)'), ['object (call-arg-unknown:direct)'])
        assertStructurallySame(proposals('export const f = a => {\n const o = { x: a }\n return () => o.x\n}'), ['object (frame)'])
        assertStructurallySame(proposals('export const o = { x: 1 }'), ['object (module-export:direct)'])
        assertStructurallySame(proposals('export const f = a => {\n throw { x: a }\n}'), ['object (throw:direct)'])
        assertStructurallySame(proposals('export const f = (a, b) => {\n const o = { x: a }\n return o[Number(b)]\n}'), ['object (computed-read:direct)'])
        assertStructurallySame(proposals('export const f = a => ({ ...{ x: a } })'), ['object (result-boundary)', 'object (spread:direct)'])
        assertStructurallySame(proposals('export const f = a => [...[{ x: a }]]'), ['object (array-item:direct)'])
        assertStructurallySame(proposals('export const f = a => ({ [a]: { x: 1 } })'), ['object (result-boundary)', 'object (computed-key:direct)'])
        assertStructurallySame(proposals('export const f = a => typeof { x: a }'), ['object (operand:direct)'])
        assertStructurallySame(proposals('export const f = a => a({ x: 1 })'), ['object (call-arg-unknown:direct)'])
        assertStructurallySame(proposals('export const f = a => a?.({ x: 1 })'), ['object (call-arg-unknown)'])
        assertStructurallySame(proposals('export const f = a => a.g({ x: 1 })'), ['object (call-arg-unknown:direct)'])
        assertStructurallySame(proposals('export const f = a => Object.keys({ x: a })'), ['object (call-arg-unknown:direct)'])
        assertStructurallySame(proposals('const g = o => o\nexport const f = a => g({ x: a })'), ['object (result-boundary)'])
        assertStructurallySame(proposals('const g = (...xs) => xs.length\nexport const f = a => g({ x: a })'), ['object (array-item:direct)'])
        assertStructurallySame(proposals('const g = (n, o) => n === 0 ? o.x : g(n - 1, o)\nexport const f = a => g(a, { x: 1 })'), ['product'])
        assertStructurallySame(proposals('const g = (n, o) => n === 0 ? o.x : 1 + g(n - 1, o)\nexport const f = a => g(a, { x: 1 })'), ['object (call-arg-boundary:direct)'])
        assertStructurallySame(proposals('export const f = a => [(o => o)({ x: a })]'), ['object (array-item)'])
    },
    // Joins: of a literal and something unknown, of literals of two shapes, and with an object.
    joins: () => {
        assertStructurallySame(proposals('export const f = (a, b) => {\n const o = a === b ? { x: 1 } : { y: 2 }\n return o.x\n}'), ['object (join-incompatible)', 'object (join-incompatible)'])
        assertStructurallySame(proposals('export const f = (a, b) => {\n const o = a === b ? { x: 1 } : b\n return o.x\n}'), ['object (join-mixed)'])
        assertStructurallySame(proposals('export const f = (a, b) => {\n const o = a === b ? { x: 1 } : { x: 2 }\n return [o.x, a === b ? o : 1]\n}'), ['object (array-item)', 'object (array-item)'])
        assertStructurallySame(proposals('export const f = (a, b) => {\n const o = a === b ? { x: 1 } : { x: 2 }\n const p = a === b ? o : { x: 3 }\n return [p.x, o === b]\n}'), ['object (identity-compare)', 'object (identity-compare)', 'object (join-with-object)'])
        // a literal nested in an object is an object
        assertStructurallySame(proposals('export const f = a => [{ i: { v: a } }]'), ['object (array-item:direct)', 'object (nested)'])
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { x: 1 } : { x: 2 }).x'), ['product', 'product'])
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { x: 1 } : { x: "s" }).x'), ['object (join-incompatible)', 'object (join-incompatible)'])
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { x: 1 } : { x: a }).x'), ['object (join-incompatible)', 'object (join-incompatible)'])
        // a spread is a sink of what it spreads; its literal is of no product, which a join shows
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { x: 1, ...b } : { x: 1 }).x'), ['object (join-incompatible)', 'object (join-incompatible)'])
    },
    // Joins of literals that hold literals: one product type, where what their fields hold is compatible too.
    nested: () => {
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { p: { x: 1 } } : { p: { x: 2 } }).p.x'), ['product', 'product', 'product', 'product'])
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { p: { x: 1 } } : { p: { y: 2 } }).p'), ['object (join-incompatible)', 'object (result-boundary)', 'object (join-incompatible)', 'object (result-boundary)'])
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { p: { x: 1 } } : { p: { x: "s" } }).p.x'), ['object (join-incompatible)', 'object (join-incompatible)', 'object (join-incompatible)', 'object (join-incompatible)'])
        // a field whose kind the literal does not show, such as a binding's, is of no product that another shares
        assertStructurallySame(proposals('export const f = (a, b) => {\n const i = { x: 1 }\n const o = a === b ? { p: i } : { p: { x: 2 } }\n return [o.p.x, i === b]\n}'), ['object (identity-compare)', 'object (join-incompatible)', 'object (join-incompatible)', 'object (nested)'])
        // one inner literal is an object: so is the other, which the same field of a product holds
        assertStructurallySame(proposals('export const f = (a, b) => {\n const o1 = { p: { x: 1 } }\n const o2 = { p: { x: 2 } }\n const o = a === b ? o1 : o2\n return [o.p.x, o1.p]\n}'), ['product', 'object (join-with-object)', 'product', 'object (array-item)'])
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { p: { q: { r: { s: { t: 1 } } } } } : { p: { q: { r: { s: { t: 2 } } } } }).p.q.r.s.t'), ['product', 'product', 'product', 'product', 'product', 'product', 'product', 'product', 'product', 'product'])
        // past the nest limit, literals are compatible no further: a forced truncation makes the join and all it holds objects, and says so
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { p: { q: { r: { s: { t: { u: 1 } } } } } } : { p: { q: { r: { s: { t: { u: 2 } } } } } }).p.q.r.s.t.u'),
            ['object (depth-truncated)', 'object (nested)', 'object (nested)', 'object (nested)', 'object (nested)', 'object (nested)', 'object (depth-truncated)', 'object (nested)', 'object (nested)', 'object (nested)', 'object (nested)', 'object (nested)'])
        // a budget that runs out leaves a join's fields with no sites: they share nothing, and each literal is an object
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { p: { x: 1 } } : { p: { x: 2 } }).p.x', 1, 4), ['object (budget)', 'object (budget)', 'object (budget)', 'object (budget)'])
        // a truncation that a field of another kind would refuse anyway is no truncation
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { p: { q: { r: { s: { t: { u: 1 } } } } }, k: 1 } : { p: { q: { r: { s: { t: { u: 2 } } } } }, k: "s" }).p.q.r.s.t.u')[0], 'object (join-incompatible)')
    },
    // Contexts: a function that the lowering inlines is analysed per call, as the lowering lowers it.
    contexts: () => {
        /** @type {string} */
        const twice = 'const id = o => o\nexport const f = a => [id({ x: a }), id({ x: 1 }).x]'
        assertStructurallySame(proposals(twice, 0), ['object (array-item)', 'object (array-item)'])
        assertStructurallySame(proposals(twice, 1), ['object (array-item)', 'product'])
        /** @type {string} */
        const deeper = 'const id = o => o\nconst id2 = o => id(o)\nexport const f = a => [id2({ x: a }), id2({ x: 1 }).x]'
        assertStructurallySame(proposals(deeper, 1), ['object (array-item)', 'object (array-item)'])
        assertStructurallySame(proposals(deeper, 2), ['object (array-item)', 'product'])
        // a literal in an inlined function: one site per context, which the lowering makes per call
        /** @type {string} */
        const made = 'const t = (k, p) => ({ k, p })\nexport const f = (a, b) => [t(a, a === b), t(b, false).p]'
        assertStructurallySame(sitesOf(made, 1).map(s => `${s.site} ${s.context} ${s.proposed}`), ['f12.x.0§f3.x f12.x.0 object', 'f12.x.1.r§f3.x f12.x.1.r product'])
        assertStructurallySame(proposals(made, 0), ['object (array-item)'])
        assertStructurallySame(proposals(made, 1), ['object (array-item)'])
        // what a function captures is of no context
        assertStructurallySame(proposals('export const f = a => {\n const o = { x: a }\n const g = () => o\n return [g().x, g().x]\n}', 1), ['product'])
        // a function that no one calls has no context: none of its literals is a site
        assertStructurallySame(proposals('const g = a => ({ x: a })\nexport const f = a => a'), [])
    },
    // A function of the module that a table's method calls, which holds it in its frame, or that a call names by
    // another name, is called as a value: what it is given is an object. A call that names it itself inlines it.
    valued: () => {
        assertStructurallySame(proposals(pair(`export const f = ${calls('g')}`), 1), ['product'])
        assertStructurallySame(proposals(pair(`export const t = [${calls('g')}]`), 1), ['object (call-arg-boundary)'])
        assertStructurallySame(proposals(pair(`export const t = [b => ${calls('g')}]`), 1), ['object (call-arg-boundary)'])
        assertEq(represent(named(1)).stats.objects, 0)
        assertEq(represent(named(2)).stats.objects, 1)
        assertStructurallySame([1, 2].map(b => { const facts = factsOf(named(b), [], 1); return decide(facts, solve(facts, 100)).sites.map(x => x.proposed) }), [['product'], ['object']])
    },
    // The facts of a program are the same on each run, ids included.
    stable: () => {
        /** @type {string} */
        const text = 'const t = (k, p) => ({ k, p })\nexport const f = (a, b) => [t(a, a === b), t(b, false).p]'
        assertStructurallySame(factsOfText(text, 2), factsOfText(text, 2))
    },
    // The path by which a literal first reached where it must be an object.
    paths: () => {
        const facts = factsOfText('export const f = (a, b) => {\n const o = a === b ? { x: a } : { x: b }\n return [o.x, o]\n}')
        const solved = solve(facts, 1_000_000)
        const [site] = decide(facts, solved).sites
        assert(site !== undefined)
        const path = pathTo(solved, site.site, /** @type {string} */ (site.node))
        assertStructurallySame([path[0], path[Number(path.length - 1)], path.length > 2], [site.site, site.node, true])
        assertStructurallySame(pathTo(solved, site.site, 'nowhere'), ['nowhere'])
    },
    // A run past its budget proposes an object for every literal.
    budget: () => {
        /** @type {string} */
        const text = 'export const f = a => {\n const o = { x: a }\n return o.x\n}'
        assertStructurallySame(proposals(text), ['product'])
        assertStructurallySame(proposals(text, 0, 0), ['object (budget)'])
    },
    // What the lowering asks: each literal by its entries array of FAST, and what D1 counted.
    represent: () => {
        /** @type {string} */
        const text = 'export const f = a => {\n const o = { x: a }\n const p = { y: a }\n return [o.x, p]\n}'
        const fast = fastOf(text)
        const entries = factsOf(fast, exportedOf(fast), 1).flatMap(f => f[0] === 'site' ? [f[6]] : [])
        const full = represent(fast)
        assertStructurallySame(entries.map(full.of), ['product', 'object'])
        assertStructurallySame(full.stats, { sites: 2, literals: 2, objects: 1, products: 1, relaxedObjects: 1, truncated: 0, exhausted: false, steps: full.stats.steps })
        // relaxed: a field of an operator's result joins a number where neither holds a literal; one that holds one does not
        const loop = fastOf('export const f = a => {\n let o = { x: 1 }\n let i = 0\n while (i < a) { o = { x: o.x + 1 }\n i = i + 1 }\n return o.x\n}')
        const looped = represent(loop)
        const loopEntries = factsOf(loop, exportedOf(loop), 1).flatMap(f => f[0] === 'site' ? [f[6]] : [])
        assertStructurallySame([loopEntries.map(looped.of), loopEntries.map(looped.relaxed), looped.stats.objects, looped.stats.relaxedObjects], [['object', 'object'], ['product', 'product'], 2, 0])
        const holding = represent(fastOf('export const f = (a, b) => {\n const i = { y: 1 }\n const o = a === b ? { x: 1 } : { x: b ? i : a }\n return [o.x, i.y]\n}'))
        assertEq(holding.stats.relaxedObjects, holding.stats.objects)
        // entries that D1 never saw, such as those that a lowering makes itself, are an object
        assertEq(full.of([[':', 'x', 1]]), 'object')
        // a budget that runs out before the object requirement reaches `p` keeps no product: every literal is an object
        const short = represent(fast, 1, 2)
        assertStructurallySame(entries.map(short.of), ['object', 'object'])
        assertStructurallySame([short.stats.exhausted, short.stats.objects, short.stats.products], [true, 2, 0])
        // a join past the nest limit is counted as a truncation
        const deep = represent(fastOf('export const f = (a, b) => (a === b ? { p: { q: { r: { s: { t: { u: 1 } } } } } } : { p: { q: { r: { s: { t: { u: 2 } } } } } }).p.q.r.s.t.u'))
        assertStructurallySame([deep.stats.truncated, deep.stats.products], [2, 0])
    },
    // Each shape of FAST that D1 reads: kinds of fields, aliases, computed keys, guarded calls and steps, choices,
    // logical operators, numeric keys, calls of function literals, statics, groups, folds, rest parameters, missing
    // arguments, captures, loops, functions as values, throws, sequences, joins of a literal with another value,
    // local recursion, spreads, and a default export.
    shapes: () => {
        /** @type {readonly (readonly [string, readonly string[]])[]} */
        const cases = [
        ["export const f = a => {\n const o = { b: true, n: 1n, z: null, u: undefined, s: \"s\" }\n return o.b\n}", ["product"]],
        ["export const f = a => {\n const o = { x: a }\n const p = o\n return [p]\n}", ["object (array-item:direct)"]],
        ["export const f = a => ({ [a]: { x: 1 } })", ["object (result-boundary)","object (computed-key:direct)"]],
        ["export const f = a => a?.({ x: 1 })", ["object (call-arg-unknown)"]],
        ["export const f = a => a?.({ x: 1 }).y", ["object (call-arg-unknown)"]],
        ["export const f = a => (a ? { x: 1 } : { x: 2 }).x", ["product","product"]],
        ["export const f = a => (a && { x: 1 }).x", ["object (join-mixed)"]],
        ["export const f = a => ({ x: 1 })[0]", ["product"]],
        ["export const f = a => a?.b.c", []],
        ["export const f = a => a?.b({ x: 1 })", ["object (call-arg-unknown)"]],
        ["export const f = a => a?.b({ x: 1 }).c", ["object (call-arg-unknown)"]],
        ["export const f = a => (o => o.x)({ x: 1 })", ["product"]],
        ["export const f = a => Object.is({ x: 1 }, a)", ["object (call-arg-unknown:direct)"]],
        ["const even = n => n === 0 ? { x: 1 } : odd(n - 1)\nconst odd = n => n === 0 ? { x: 2 } : even(n - 1)\nexport const f = a => even(a).x", ["object (result-boundary)","object (result-boundary)"]],
        ["export const f = a => {\n let s = { x: 0 }\n for (const v of a) { s = { x: s.x + v } }\n return s.x\n}", ["object (array-item:direct)","object (array-item:direct)"]],
        ["const g = (x, ...r) => r\nexport const f = a => g({ x: 1 }, { y: 2 })", ["product","object (array-item:direct)"]],
        ["const g = (x, y) => y\nexport const f = a => g({ x: 1 })", ["product"]],
        ["export const f = a => {\n const k = { x: 1 }\n return (() => k.x)()\n}", ["product"]],
        ["export const f = a => {\n let i = 0\n while (true) { if (i > a) { break }\n i = i + 1 }\n return { x: i }.x\n}", ["product"]],
        ["export const f = (a, b) => {\n let o = { x: 1 }\n if (a) {\n if (b) { return 0 }\n o = { x: 2 }\n }\n return o.x\n}", ["product","product"]],
        ["export const f = a => {\n const g = () => ({ x: a })\n return g\n}", ["object (result-boundary)"]],
        ["const g = o => o\nexport const f = a => [g, g({ x: 1 }).x]", ["object (call-arg-boundary:direct)"]],
        ["export const f = a => { throw { x: 1 } }", ["object (throw:direct)"]],
        ["export const f = a => (a, { x: 1 }).x", ["product"]],
        ["export const f = (a, b) => (a === b ? { p: a } : { p: { x: 1 } }).p", ["object (join-incompatible)","object (join-incompatible)","object (result-boundary)"]],
        ["export const f = (a, b) => (a === b ? { p: { x: 1 } } : { p: a }).p", ["object (join-incompatible)","object (result-boundary)","object (join-incompatible)"]],
        ["export const f = a => {\n const g = n => n === 0 ? { x: 1 } : g(n - 1)\n return g(a).x\n}", ["product"]],
        ["export const f = a => ({ ...a, x: { y: 1 } })", ["object (result-boundary)","object (nested)"]],
        ["export default { x: { y: 1 } }", ["object (module-export:direct)","object (nested)"]],
        ["export const f = a => a?.b[Number(a)].c.d", []],
        ["export const f = a => a?.b[Number(a)]", []],
        ["export const f = a => (a || a)({ x: 1 })", ["object (call-arg-unknown:direct)"]],
        ["export const f = (a, ...r) => ({ x: r }).x", ["product"]],
        ["export const f = a => [{}]", ["object (array-item:direct)"]],
        ]
        for (const [text, expected] of cases) { assertStructurallySame(proposals(text, 1), expected) }
    },
    // Shapes of FAST that a normalized program of this slice does not make, but a module of FAST may hold: a
    // conditional, a sequence, a call of a function literal, a block statement, an alias, a loop of a fold.
    handmade: () => {
        /** @type {(k: string, v: Value) => Value} */
        const o = (k, v) => ['object', [[':', k, v]]]
        /** @type {(m: Block) => readonly string[]} */
        const reasons = m => {
            const facts = factsOf(m, [], 1)
            return decide(facts, solve(facts, 1_000_000)).sites.map(x => `${x.site} ${x.proposed}`)
        }
        /** @type {LoopTarget} */
        const loopTarget = { kind: 'loop', index: 0 }
        /** @type {FunctionTarget} */
        const fnTarget = { kind: 'function', index: 9 }
        assertStructurallySame(reasons({ statements: [], exit: ['yield', [['.', ['?:', 1, o('x', 1), o('x', 2)], 'x']]] }), ['m.x.0.r.a product', 'm.x.0.r.b product'])
        assertStructurallySame(reasons({ statements: [], exit: ['yield', [['.', [',', [1, o('x', 1)]], 'x'], [',', []]]] }), ['m.x.0.r.1 product'])
        const id = /** @type {Value} */ (['function', { parameters: [1], rest: null, self: null, captures: [], target: fnTarget, body: { statements: [], exit: ['return', fnTarget, ['ref', 1]] } }])
        assertStructurallySame(reasons({ statements: [], exit: ['yield', [['.', ['()', id, [o('x', 1)]], 'x']]] }), ['m.x.0.r.0 product'])
        assertStructurallySame(reasons({ statements: [['block', [5], { statements: [], exit: ['yield', [o('x', 1)]] }]], exit: ['yield', [['.', ['ref', 5], 'x']]] }), ['m.0.d.x.0 product'])
        assertStructurallySame(reasons({ statements: [['define', 5, o('x', 1), 'required'], ['define', 6, ['ref', 5], 'required']], exit: ['yield', [['.', ['ref', 6], 'x']]] }), ['m.0 product'])
        assertStructurallySame(reasons({ statements: [], exit: ['loop', { fold: { source: 1, active: 2, item: 3 }, target: loopTarget, parameters: [4], initial: [o('x', 1)], results: [], body: { statements: [], exit: ['continue', loopTarget, [['ref', 4]]] } }] }), ['m.x.i0 product'])
        assertStructurallySame(reasons({ statements: [], exit: ['yield', [['.', ['?:', 1, ['object', []], ['object', []]], 'x']]] }), ['m.x.0.r.a product', 'm.x.0.r.b product'])
        // a callee that is no binding and no function literal: an unknown one, whose arguments are sinks
        assertStructurallySame(reasons({ statements: [], exit: ['yield', [['()', ['.', ['ref', 1], 'b'], [o('x', 1)]]]] }), ['m.x.0.a.0 object'])
    },
    // A module whose exit is not an object of its exports.
    exits: () => {
        /** @type {(exit: Block['exit']) => readonly string[]} */
        const reasons = exit => {
            const facts = factsOf({ statements: [], exit }, [])
            return decide(facts, solve(facts, 100)).sites.map(s => `${s.site} ${s.reason}`)
        }
        assertStructurallySame(reasons(['yield', [['object', [[':', 'x', ['object', [[':', 'y', 1]]]]]]]]), ['m.x.0 module-export:direct'])
        assertStructurallySame(reasons(['yield', [['array', [['object', [[':', 'y', 1]]]]]]]), ['m.x.0.0 array-item:direct'])
        assertStructurallySame(reasons(['yield', [1]]), [])
        assertStructurallySame(reasons(['yield', [['object', [['...', ['object', [[':', 'y', 1]]]]]]]]), ['m.x.0 module-export:direct'])
        // what D1 tells the lowering of a module that exports nothing it can see
        assertEq(represent({ statements: [], exit: ['throw', ['object', [[':', 'y', 1]]]] }).stats.objects, 1)
        assertEq(represent({ statements: [], exit: ['yield', [1]] }).stats.literals, 0)
        assertEq(represent({ statements: [], exit: ['yield', [['object', [[':', 'x', ['object', [[':', 'y', 1]]]]]]]] }).stats.objects, 1)
        assertEq(represent({ statements: [], exit: ['yield', [['object', [['...', ['ref', 1]], [':', 'x', ['ref', 2]]]]]] }).stats.literals, 0)
    },
})
