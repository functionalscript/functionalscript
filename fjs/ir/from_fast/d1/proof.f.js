/**
 * Proofs of D1 in shadow mode: the representation that it proposes for
 * each literal of small programs, why, and along which path; its contexts
 * of inlined calls; joins of nested literals; and its budget.
 *
 * @import { Block, BindingId } from '../../../js/ast/types.ts'
 * @import { Fact, SiteReport } from './types.ts'
 */

import { assert, assertEq, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { sourceOf } from '../testlib.f.js'
import { calledFrom, decide, factsOf, functionKey, inContext, literalOf, otherNode, pathTo, slotOf, solve, top } from './module.f.js'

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

export const proof = {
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
        // past the nest limit, literals are compatible no further
        assertStructurallySame(proposals('export const f = (a, b) => (a === b ? { p: { q: { r: { s: { t: { u: 1 } } } } } } : { p: { q: { r: { s: { t: { u: 2 } } } } } }).p.q.r.s.t.u'),
            ['object (join-incompatible)', 'object (nested)', 'object (nested)', 'object (nested)', 'object (nested)', 'object (nested)', 'object (join-incompatible)', 'object (nested)', 'object (nested)', 'object (nested)', 'object (nested)', 'object (nested)'])
    },
    // Contexts: a function that the lowering inlines is analysed per call, as the lowering lowers it.
    contexts: () => {
        const twice = 'const id = o => o\nexport const f = a => [id({ x: a }), id({ x: 1 }).x]'
        assertStructurallySame(proposals(twice, 0), ['object (array-item)', 'object (array-item)'])
        assertStructurallySame(proposals(twice, 1), ['object (array-item)', 'product'])
        const deeper = 'const id = o => o\nconst id2 = o => id(o)\nexport const f = a => [id2({ x: a }), id2({ x: 1 }).x]'
        assertStructurallySame(proposals(deeper, 1), ['object (array-item)', 'object (array-item)'])
        assertStructurallySame(proposals(deeper, 2), ['object (array-item)', 'product'])
        // a literal in an inlined function: one site per context, which the lowering makes per call
        const made = 'const t = (k, p) => ({ k, p })\nexport const f = (a, b) => [t(a, a === b), t(b, false).p]'
        assertStructurallySame(sitesOf(made, 1).map(s => `${s.site} ${s.context} ${s.proposed}`), ['f12.x.0§f3.x f12.x.0 object', 'f12.x.1.r§f3.x f12.x.1.r product'])
        assertStructurallySame(proposals(made, 0), ['object (array-item)'])
        assertStructurallySame(proposals(made, 1), ['object (array-item)'])
        // what a function captures is of no context
        assertStructurallySame(proposals('export const f = a => {\n const o = { x: a }\n const g = () => o\n return [g().x, g().x]\n}', 1), ['product'])
        // a function that no one calls has no context: none of its literals is a site
        assertStructurallySame(proposals('const g = a => ({ x: a })\nexport const f = a => a'), [])
    },
    // The facts of a program are the same on each run, ids included.
    stable: () => {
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
        const text = 'export const f = a => {\n const o = { x: a }\n return o.x\n}'
        assertStructurallySame(proposals(text), ['product'])
        assertStructurallySame(proposals(text, 0, 0), ['object (budget)'])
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
    },
}
