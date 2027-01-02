/**
 * The proofs of a full call of a curried function, `f(a)(b)`: each stage is
 * inlined where the call stands, and past a program's bound on inlining the
 * code of the last stage is called with its captures as arguments, so that
 * no function value is built for the call.
 */

import { assert, assertOk } from '../../asserts/module.f.js'
import { print } from '../print/module.f.js'
import { programRuntime } from './stand_in.f.js'
import { over } from './program.proof.f.js'

/** The functions of a module lowered with a bound on inlining. @type {(text: string, limit: number) => string} */
const bounded = (text, limit) => print(assertOk(over({}, text, { ...programRuntime, inlineLimit: limit })))

/** The module's exported `f`, as its body is printed. @type {(p: string) => string} */
const body = p => p.split('\nfn bracket.body.f(')[1].split('\n\nfn ')[0]

const find = /** @type {const} */ ('const find = c => v => a => [c(v), a, v]\nconst cmp = x => [x]\n')

export const proof = /** @type {const} */ ({
    // Within the bound every stage is inlined, and an argument that names a function of the module is that function in the body.
    inlined: () => {
        const p = body(bounded(`${find}export const f = (a, v) => find(cmp)(v)(a)`, 1_000_000))
        assert(p.includes('let #2 = any.array_of_1(p1)\n    any.array_of_3(#2, p0, p1)'))
        assert(!p.includes('call'))
    },
    // Past the bound the last stage's code is called with its captures before its arguments, a missing argument `undefined`.
    direct: () => {
        const p = bounded(`${find}export const f = (a, v) => find(cmp)(v)(a)`, 0)
        assert(body(p).includes('#f2$d(self.#v3, p1, p0)'))
        assert(p.includes('fn #f2$d(#d0: any, #d1: any, #d2: any) -> any ='))
        assert(!body(p).includes('function_push'))
        assert(body(bounded('const r = c => (v, w) => [c, v, w, [c]]\nexport const f = (a, v) => r(a)(v)', 0)).includes('#f1$d(p0, p1, self.any.undefined)'))
    },
    // A literal with a rest parameter, a call with more arguments than parameters, and one whose answer is no value of `any` are calls of the function value.
    value: () => {
        assert(body(bounded('const r = c => v => [c] === v\nexport const f = (a, v) => r(a)(v) ? 1 : 2', 0)).includes('any.call_1(#0, p1)'))
        assert(body(bounded('const r = c => (...xs) => [c, xs]\nexport const f = (a, v) => r(a)(v)', 0)).includes('any.call_1(#0, p1)'))
        assert(body(bounded('const r = c => v => [c, v, [c]]\nexport const f = (a, v) => r(a)(v, v)', 0)).includes('any.call_2(#0, p1, p1)'))
    },
    // A full call bound to a name is the same call, and the stages before the last, bound to a name, are a function with no value where it is only called.
    bound: () => {
        const whole = body(bounded(`${find}export const f = (a, v) => {\n    const t = find(cmp)(v)(a)\n    return [t, t]\n}`, 1_000_000))
        assert(whole.includes('let #2 = any.array_of_1(p1)\n        any.array_of_3(#2, p0, p1)'))
        const stage = body(bounded(`${find}export const f = (a, v) => {\n    const g = find(cmp)(v)\n    return [g(a), g(v)]\n}`, 0))
        assert(stage.includes('#f2$d(self.#v3, p1, p0)'))
        assert(stage.includes('#f2$d(self.#v3, p1, p1)'))
        assert(!stage.includes('function_push'))
    },
    // A full call among the items of an array is bound as a block, whose statements stand where the block does.
    block: () => {
        const p = body(bounded(`${find}export const f = (a, v) => [find(cmp)(v)(a), find(cmp)(a)(v)]`, 1_000_000))
        assert(p.includes('any.array_of_3(#2, p0, p1)'))
        assert(!p.includes('call'))
        // One whose first stage is not known where the call stands is a call of a value.
        const picked = 'const one = a => b => [a, b]\nconst other = a => b => [b, a]\n'
        assert(body(bounded(`${picked}export const f = (a, v) => [(a > v ? one : other)(a)(v), 1]`, 1_000_000)).includes('any.call_1('))
    },
    // A function literal given to a parameter is inlined at its one call in a loop, and no closure is built.
    loop: () => {
        const each = 'const each = (n, k) => {\n    let t = 0\n    for (let i = 0; i < n; i = i + 1) { t = t + k(i) }\n    return t\n}\n'
        const p = bounded(`${each}export const f = (a, m) => each(a, x => x * m)`, 1_000_000)
        assert(body(p).includes('loop L0'))
        assert(!p.includes('function_push'))
    },
    // One that a function literal captures and calls, where that literal is a value, is made where it is read.
    captured: () => {
        const p = body(bounded('const keep = (n, k) => {\n    const g = () => k(n)\n    return [g, g]\n}\nexport const f = (a, m) => keep(a, x => [x, m])', 1_000_000))
        assert(p.includes('let #0 = any.function_push(any.fixed_begin_1(code(#f3), 1, 1, self.any.undefined), p1)'))
        assert(p.includes('any.array_of_2(#0, #0)'))
    },
})
