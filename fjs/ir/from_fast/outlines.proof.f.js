/**
 * The proofs of a program's bound on inlining (`inlineLimit` of
 * [`lower`](./module.f.js)): which calls of the helpers of
 * [`outlines.f.js`](./outlines.f.js) are calls of their IR functions, and
 * which stay inlined. The [host proof](./proof.mjs) runs them as WASM.
 *
 * @import { Fn } from '../types.ts'
 * @import { _Made } from './types.ts'
 */

import { assert, assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { generate } from '../../types/array/generate/module.f.js'
import { any } from '../l0/module.f.js'
import { fn, get } from '../module.f.js'
import { print } from '../print/module.f.js'
import { lowerMade } from './module.f.js'
import { sourceOf } from './testlib.f.js'
import { programRuntime } from './stand_in.f.js'
import { over } from './program.proof.f.js'

/** @type {(text: string, limit: number) => string} */
const bounded = (text, limit) => print(assertOk(over({}, text, { ...programRuntime, inlineLimit: limit })))

/** That module as a build has it: the type that came with a term is taken as it is. @type {(text: string, limit: number) => string} */
const trusted = (text, limit) => print(assertOk(over({}, text, { ...programRuntime, inlineLimit: limit, trusted: true })))

const twice = /** @type {const} */ ('const twice = x => [x, x]\n')

export const proof = /** @type {const} */ ({
    outlines: () => {
        // Past the bound, a call is of the helper's IR function, its float boxed, a missing argument `undefined`.
        {
            const text = `${twice}const listed = (a, b, c) => [a, b, c]\nexport const f = a => [twice(1.5), listed(a, a)]`
            const p = bounded(text, 0)
            assert(p.includes('#o0(self.#n'))
            assert(p.includes('#o1(p0, p0, self.any.undefined)'))
            assert(p.includes('fn #o0(p0: any) -> any ='))
            // Within it, each stays inlined, and no IR function is made.
            assert(!bounded(text, 1_000_000).includes('#o'))
            // With no bound, the same.
            assert(!print(assertOk(over({}, text, programRuntime))).includes('#o'))
        }
        // An argument past the parameters, or one that is no value of `any` once boxed, keeps the body inlined.
        assert(!bounded(`${twice}export const f = a => twice(a, a)`, 0).includes('#o'))
        assert(!bounded('const big = x => x === 3n\nexport const f = a => big(1n + 2n)', 0).includes('#o'))
        // A body that answers what no value of `any` holds stays inlined too; a record of values that `any` holds does not.
        assert(!bounded('const h = x => ({ n: 1n })\nexport const f = a => h(a).n === 1n', 0).includes('#o'))
        assert(bounded('const h = x => ({ n: x, m: [x] })\nexport const f = a => h(a).m', 0).includes('#o0(p0)'))
        // A body that lowers only with its arguments' own types, not of `any` alone, stays inlined (lowered again without its IR function).
        assert(!bounded('const h = x => [Math.sqrt(x)]\nexport const f = a => h(2)', 0).includes('#o'))
        assert(!bounded('const h = x => [x | 0]\nexport const f = a => h(2)', 0).includes('#o'))
        // A body that answers a number or a boolean stays inlined, so that its caller reads that type, not `any`.
        assert(!bounded('const h = x => x + 1\nexport const f = a => Math.sqrt(h(2))', 0).includes('#o'))
        assert(!bounded('const h = x => x === 1\nexport const f = a => h(a) ? 1 : 2', 0).includes('#o'))
        // One that answers `any` of every kind is called as it is.
        assert(bounded('const h = x => x.a\nexport const f = a => h(a)', 0).includes('-> any =\n    #o0(p0)\n'))
        // One that answers `any` of some kinds only, such as a string that a key of buildObject needs, is called and cast back to them.
        assert(bounded("import { buildObject } from '../l0/module.f.js'\nconst key = x => 'k'\nexport const f = a => buildObject(1, a, x => x, x => key(x), x => x)", 0).includes('string as #o0.kind =>'))
        // A body that the lowering refuses inlined is refused as it is with no bound.
        assertEq(assertError(over({}, 'const h = x => x ** 1n\nexport const f = a => h(a)', { ...programRuntime, inlineLimit: 0 })), 'f: ** is not in this slice')
        // One whose type the checker refuses stays inlined, and is refused where it is.
        assertEq(assertError(over({}, 'const h = x => ({ a: 1 }).b\nexport const f = a => h(a)', { ...programRuntime, inlineLimit: 0 })), 'f: { a: f64c } has no field b')
        // A function that calls itself, one with a rest parameter, and a module with no runtime have no such IR function.
        assert(!bounded('const r = (...xs) => xs\nexport const f = a => r(a)', 0).includes('#o'))
        assert(!print(assertOk(over({}, `${twice}export const f = a => twice(a)`, { l0: programRuntime.l0, native: programRuntime.native, arrays: programRuntime.arrays, inlineLimit: 0 }))).includes('#o'))
    },
    // The arguments of a call past the bound are lowered once for the call inlined and for the one of its IR function.
    arguments: () => {
        // A function literal that the body calls once is not among them: its body is inlined at that call.
        assert(bounded(`${twice}const called = (x, g) => [twice(x), g(x)]\nexport const f = a => called(a, x => [x])`, 0).includes('#o0(p0)'))
        // Calls in the first arguments of one another: were each lowered twice, 40 would never end.
        const deep = generate(40, i => i).reduce(s => `twice(${s})`, 'a')
        assertEq(bounded(`${twice}export const f = a => ${deep}`, 0).split('#o0(').length, 42)
    },
    // A limit for each function, by its name, and functions that an earlier lowering made, kept.
    adaptive: () => {
        const text = `${twice}export const f = a => twice(a)\nexport const g = a => twice(a)`
        const p = print(assertOk(over({}, text, { ...programRuntime, inlineLimit: name => name === 'f' ? 0 : 1_000_000 })))
        assert(p.includes('fn bracket.body.f(p0: any) -> any =\n    match #o0(p0)\n      array as #o0.kind'))
        assert(!p.includes('fn bracket.body.g(p0: any) -> any =\n    match #o0(p0)'))
        // `g` as an earlier lowering made it, here the identity, and `f` lowered again.
        const reuse = (/** @type {string} */ name) => name === 'g' ? fn([['p0', any]], any, get('p0')) : undefined
        const kept = print(assertOk(over({}, text, { ...programRuntime, inlineLimit: 0, reuse })))
        assert(kept.includes('fn bracket.body.g(p0: any) -> any =\n    p0\n'))
        assert(kept.includes('fn bracket.body.f(p0: any) -> any =\n    match #o0(p0)\n      array as #o0.kind'))
        // A function that is no prior one is lowered, and a refusal stays one.
        assertEq(assertError(over({}, 'export const f = a => a ** 1n', { ...programRuntime, reuse })), 'f: ** is not in this slice')
    },
    // A lowering that keeps the functions that an earlier one made, and lowers again only those whose limit changed,
    // makes the module that a lowering from scratch with the same limits makes: the same `#o<k>`, closure codes and
    // constants.
    reuse: () => {
        const { fast, imports } = assertOk(sourceOf(`${twice}const listed = (a, b) => [twice(a), b]
export const f = a => [twice(a), listed(a, a)]
export const g = a => twice(listed(a, 1))
export const h = a => {
    const k = x => listed([x, a], twice(x))
    return k
}`))
        /** @type {(limitOf: (name: string) => number, reuse?: (name: string) => Fn | undefined) => _Made} */
        const lowered = (limitOf, reuse) => assertOk(lowerMade({}, { ...programRuntime, inlineLimit: limitOf, ...(reuse === undefined ? {} : { reuse }) })(fast, imports))
        const first = lowered(() => 1_000_000)
        /** @type {(name: string) => Fn | undefined} */
        const earlier = name => first.made.find(([k]) => k === name)?.[1]
        assert(first.made.length > 3)
        assertEq(print(lowered(() => 1_000_000, earlier).module), print(first.module))
        for (const name of ['f', 'g', 'h']) {
            /** @type {(n: string) => number} */
            const limitOf = n => n === name ? 0 : 1_000_000
            const kept = lowered(limitOf, n => n === name ? undefined : earlier(n))
            assertEq(print(kept.module), print(lowered(limitOf).module))
        }
    },
    // A call whose body passed the bound for an earlier call of the function on arguments of the same types is not
    // measured again: the module is the one that a lowering that measures each call makes.
    remembered: () => {
        const helpers = `${twice}const listed = (a, b) => [twice(a), b, twice(b)]\nconst rest = (x, ...ys) => [twice(x), ys]\nconst called = (x, f) => [twice(x), f(x)]\nconst same = x => x\n`
        for (const body of [
            // Locals, of `any` and of an array, and one that two parameters read.
            '[listed(a, b), listed(b, a), listed(a, a), listed(a, a)]',
            '{ const c = [a]\nreturn [twice(c), twice(a), twice(c), listed(c, a), listed(a, c), listed(c, b)] }',
            // An argument that does something, first or last, a literal, one missing and one past the parameters.
            '[listed(twice(a), twice(b)), listed(a, twice(b)), listed(b, twice(a)), twice(a.x), twice(b.x)]',
            '[twice(1), twice(1), listed(a), listed(b), listed(a, b, a), listed(a, 2)]',
            // A function that answers its argument, which is all that the call inlined is; a rest parameter, a function that the body calls once, and one that the function defines.
            '[same([a, b]), same([a, b]), same(a), same([twice(a), b])]',
            '[rest(a, b), rest(a, b), called(a, x => [x, b]), called(b, x => [x, a])]',
            '{ const k = x => listed(x, b)\nreturn [k(a), k(b), k] }',
            // In a condition, in both of its arms, after it, in a loop, and in the operands of an operator.
            // In the values of object literals, one in another, and of one that stays a record, whose values are lowered where they stand.
            '{ const r = { a: { b: listed(a, b), c: { d: listed(b, a) } }, e: twice(a) }\nreturn [r, r.a.c.d, listed(a, b)] }',
            '{ const r = { n: a === 1, m: 1n, l: Number(a) * 2 }\nreturn [r.n, r.m === 1n, r.l, listed(a, b)] }',
            'listed(a, b) ? listed(b, a) : twice(a) ?? twice(b)',
            '{ if (a === 1) { return listed(a, b) }\nconst c = b === 2 ? twice(a) : twice(b)\nreturn [twice(c), listed(b, c)] }',
            '{ let r = twice(a)\nfor (const x of b) { if (x === 1) { break }\nr = listed(r, x) }\nreturn [r, twice(r)] }',
            'listed(a, b).length + twice(a).length * twice(b).length',
        ]) {
            const text = `${helpers}export const f = (a, b) => ${body}`
            for (const limit of [0, 12]) { assertEq(trusted(text, limit), bounded(text, limit)) }
        }
        // Object literals in one another, each lowered once: were one lowered twice, and so each in it, 24 would never end.
        const deep = generate(24, i => i).reduce(s => `{ b: [a], a: ${s} }`, 'a')
        assert(trusted(`export const f = a => (${deep})`, 40).includes('begin_object'))
        // Functions that each call the one before twice, so that measuring each call would double the work with each more.
        const chain = generate(60, i => `const f${i} = x => ${i === 0 ? '[x]' : `x > ${i} ? f${i - 1}(x) : f${i - 1}([x, ${i}])`}\n`).join('')
        assert(trusted(`${chain}export const f = a => f59(a)`, 40).includes('#o'))
    },
})
