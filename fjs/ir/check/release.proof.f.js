/**
 * Proofs of a module's own `release` of a linear type that it defines,
 * beside [proof.f.js](./proof.f.js), which holds the rest of the checker's.
 *
 * @import { Module, Param, Term, Type } from '../types.ts'
 */

import { assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { inline } from '../inline/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { add, and, block, br, call, eq, fn, get, hint, if_, let_, loop, lt, make, match, n, next, only, own, release, seal, sealed, trap, u, unit, unseal } from '../module.f.js'
import { show } from '../print/module.f.js'
import { check, checkPlain } from './module.f.js'

const token = sealed('L', 'token')
const v = get('v')

/** A module that defines a linear `token` on `carrier`, with one function, `f`. @type {(params: readonly Param[], result: Type, body: Term, carrier?: 'i32' | 'i64') => Module} */
const linear = (params, result, body, carrier = 'i32') => ({
    imports: [],
    defines: { name: 'L', types: [['token', { variants: ['a', 'b'], carrier }]] },
    functions: [['f', fn(params, result, body)]],
    exports: ['f'],
})

/** The type of `f`'s body in the plain stage. @type {(m: Module) => string} */
const bodyType = m => show(assertOk(checkPlain(m)).functions[0][1].body[0])

/** Why the owned stage of a module is refused. @type {(m: Module) => string} */
const why = m => assertError(check(m))

/** A module that defines a linear `token` with a kind, and functions `fs`. @type {(fs: Module['functions']) => Module} */
const tagged = fs => ({
    imports: [],
    defines: { name: 'L', types: [['token', { variants: ['a', 'b'], carrier: 'i32', kind: 'kind' }]] },
    functions: [['kind', fn([['v', token]], u(1), v => and(unseal(v), n(1n)))], ...fs],
    exports: fs.map(([k]) => k),
})

/** `tagged` with one function `f` of an owned `v`. @type {(result: Type, body: (v: Term) => Term) => Module} */
const ownF = (result, body) => tagged([['f', fn([own('v', token)], result, body)]])

/** Why the lifetime pass, after the inline pass or not, refuses a module; `''` where both pipelines pass. @type {(m: Module) => string} */
const passed = m => {
    const [plain, inlined] = [m, assertOk(inline(m))].map(x => { const r = lifetime(x); return r[0] === 'ok' ? (assertOk(check(r[1])), '') : r[1] })
    assertEq(plain, inlined)
    return plain
}

/** The plain checker's refusal of a release that only the pass may write. @type {string} */
const released = "f: release: only the lifetime pass releases a value, as the argument of its type's drop"

/** The bit `c` of the functions that take one. */
const c = get('c')

/** The pass's refusal of an owner that a path leaves. @type {string} */
const leftOver = 'f: v is left over, and token is linear: nothing drops it'

/** The pass's refusal of an owner that is needed twice. @type {string} */
const copied = 'f: a copy of v is needed, and token is linear: nothing copies it'

/** A loop of three repeats, which hands `x` on as `step(x)` and ends with `last(x)`. @type {(step: (x: Term) => Term, last: (x: Term) => Term) => Module} */
const looped = (step, last) => ownF(u(32), v => loop('L', [['x', token, v], ['i', u(32), n(0n)]], (x, i) => if_(lt(i, n(3n)), next('L', [['x', step(x)], ['i', add(i, n(1n))]]), last(x))))

/** `f` calls an inlined `g`, which ends its owner, `k` times. @type {(k: 1 | 2) => Module} */
const inlinedEnds = k => tagged([
    ['g', hint({ inline: 'always' }, fn([own('v', token)], u(32), v => release(v)))],
    ['f', fn([own('v', token)], u(64), v => k === 1 ? call('self', 'g', [v]) : add(call('self', 'g', [v]), call('self', 'g', [v])))],
])

/** A function `g` that ends its owner. */
const g = /** @type {const} */ (['g', fn([own('v', token)], u(32), v => release(v))])

/** `tagged` with `g` and one function `f` of an owned `v` and a bit `c`. @type {(result: Type, body: (v: Term) => Term) => Module} */
const joined = (result, body) => tagged([g, ['f', fn([own('v', token), ['c', u(1)]], result, body)]])

/** `f` of no parameters, beside `mk`, which makes a token. @type {(body: Term) => Module} */
const made = body => tagged([['mk', fn([], token, seal(only(token, 'a'), n(0n)))], ['f', fn([], u(32), body)]])

/** A call of `mk`: a new owner. */
const mk = call('self', 'mk', [])

/** A counted `token` with a copy variant. */
const cell = /** @type {const} */ ({ variants: ['a', 'b'], carrier: 'i32', kind: 'kind', dup: 'dup', drop: 'drop', copy: ['a'] })

/** A module that defines `token` counted, with its hooks and `fs`. @type {(fs: Module['functions']) => Module} */
const counted = fs => ({ ...tagged([['dup', fn([['b', u(32)]], u(32), b => b)], ['drop', fn([['b', u(32)]], unit, make([]))], ...fs]), defines: { name: 'L', types: [['token', cell]] } })

export const proof = {
    /** The module that defines a linear type ends an owner of it with `release`, which gives its bits. */
    linear: () => {
        // the plain stage and the owned stage, as the lifetime pass leaves it
        for (const m of [linear([own('v', token)], u(32), release(v)), linear([own('v', token)], u(32), and(unseal(v), release(v)))]) {
            assertEq(bodyType(m), 'u(32)')
            assertOk(check(assertOk(lifetime(m))))
        }
        assertEq(bodyType(linear([own('v', token)], u(64), release(v), 'i64')), 'u(64)')
        assertEq(bodyType(linear([own('v', token)], token, seal(only(token, 'a'), and(release(v), n(0n))))), 'token.only(a)')
    },
    /** The owner is taken over once, and a borrow is no owner. */
    once: () => {
        assertEq(why(linear([['v', token]], u(32), release(v))), 'f: release: v is borrowed')
        assertEq(why(linear([own('v', token)], u(32), and(release(v), release(v)))), 'f: v is used after it was consumed')
        assertEq(why(linear([own('v', token)], u(32), and(release(v), unseal(v)))), 'f: v is used after it was consumed')
        assertEq(assertError(lifetime(linear([['v', token]], u(32), release(v)))), 'f: a copy of v is needed, and token is linear: nothing copies it')
    },
    /** Of anything else, only the lifetime pass releases. */
    others: () => {
        assertEq(why(linear([['b', u(32)]], u(32), release(get('b')))), released)
        assertEq(why(linear([own('v', token)], u(32), ['op', 'release', [v, v]])), released)
        assertEq(why(linear([own('v', token)], u(32), ['op', 'release', []])), released)
        assertEq(why({ imports: [['L', { abi: 'L', types: [['token', { variants: ['a', 'b'], carrier: 'i32' }]], functions: [] }]], functions: [['f', fn([own('v', token)], u(32), release(v))]], exports: [] }), released)
    },
    /** In control flow: every path ends the owner once, by the pass and by the owned check written by hand. */
    paths: () => {
        // both arms end it, of a match and of an if
        assertEq(passed(ownF(u(32), v => match(v, [[['a'], null, release(v)], [['b'], null, release(v)]]))), '')
        assertEq(passed(tagged([['f', fn([own('v', token), ['c', u(1)]], u(32), v => if_(eq(c, n(0n)), release(v), and(release(v), n(1n))))]])), '')
        // one arm leaves it
        const one = ownF(u(32), v => match(v, [[['a'], null, release(v)], [['b'], null, n(0n)]]))
        assertEq(passed(one), leftOver)
        assertEq(why(one), 'f: v is consumed on one arm of a match and not on another')
        // an arm's name borrows the operand
        assertEq(why(ownF(u(32), v => match(v, [[['a'], 'x', release(get('x'))], [['b'], null, release(v)]]))), 'f: release: x is borrowed')
        // a br or a throw out of the function leaves it; a trap abandons it
        assertEq(passed(ownF(u(32), () => block('B', u(32), br('B', n(0n))))), leftOver)
        assertEq(passed(ownF(u(32), () => trap('abandoned'))), '')
        // a loop's owned parameter is ended or handed on on every repeat
        assertEq(passed(looped(x => seal(token, release(x)), x => release(x))), '')
        assertEq(passed(looped(x => x, () => n(0n))), 'f: x is left over, and token is linear: nothing drops it')
        assertEq(why(looped(x => x, () => n(0n))), 'f: x is left over')
        // a product that a let takes over takes its field over, so its field is the owner
        assertOk(check(ownF(u(32), v => let_('p', make([['x', v]]), p => release(['field', p, 'x'])))))
        assertEq(why(ownF(u(32), v => let_('p', make([['x', v]]), () => n(0n)))), 'f: p[x] is left over')
        // an inlined end is still one end
        assertEq(passed(inlinedEnds(1)), '')
        assertEq(passed(inlinedEnds(2)), copied)
        assertEq(why(inlinedEnds(2)), 'f: v is used after it was consumed')
        // the pass lends an outer local inside a block, so it ends it only outside; the owned check accepts either
        const inside = ownF(u(32), v => block('B', u(32), br('B', release(v))))
        assertEq(passed(inside), copied)
        assertOk(check(inside))
    },
    /** The review's extension: aliases, joins, temporaries, counted types and the trusted boundary. */
    review: () => {
        // an arm's alias does not outlive its operand; ending the operand in an arm that names it needs a copy
        const after = ownF(u(32), v => match(v, [[['a'], 'x', and(release(v), unseal(get('x')))], [['b'], null, release(v)]]))
        assertEq(passed(after), copied)
        assertEq(why(after), 'f: x is used after v, which it borrows, was consumed')
        const before = ownF(u(32), v => match(v, [[['a'], 'x', and(unseal(get('x')), release(v))], [['b'], null, release(v)]]))
        assertEq(passed(before), copied)
        assertOk(check(before))
        // a join: each branch ends the owner its own way, or one does not
        assertEq(passed(joined(u(32), v => if_(eq(c, n(0n)), release(v), call('self', 'g', [v])))), '')
        assertEq(passed(joined(token, v => if_(eq(c, n(0n)), seal(token, release(v)), v))), '')
        const half = joined(u(32), v => let_('r', if_(eq(c, n(0n)), call('self', 'g', [v]), n(0n)), r => r))
        assertEq(passed(half), 'f: v is left over, and token is linear: nothing drops it')
        assertEq(why(half), 'f: v is consumed on one arm of a match and not on another')
        // a call's result is a new owner: ended, left over, or read without a binding
        assertEq(passed(made(release(mk))), '')
        assertEq(passed(made(let_('x', mk, () => n(0n)))), 'f: x is left over, and token is linear: nothing drops it')
        assertEq(why(made(unseal(mk))), 'f: mk answers an owned value that nothing takes over: bind it first')
        // a counted type's release stays the pass's, inlined or not, and so does a copy variant's
        assertEq(why(counted([['f', fn([own('v', token)], u(32), v => release(v))]])), released)
        assertEq(why(counted([['g', hint({ inline: 'always' }, fn([own('v', token)], u(32), v => release(v)))], ['f', fn([own('v', token)], u(32), v => call('self', 'g', [v]))]])), released.replace('f:', 'g:'))
        assertEq(why(counted([['f', fn([own('v', only(token, 'a'))], u(32), v => release(v))]])), released)
        // the trusted boundary: release ends the owner statically and frees nothing; the definer may drop its bits or seal them twice
        assertEq(passed(ownF(u(32), v => let_('b', release(v), () => n(0n)))), '')
        assertEq(passed(tagged([g, ['f', fn([own('v', token)], u(64), v => let_('b', release(v), b =>
            let_('p', seal(token, b), p => let_('q', seal(token, b), q => add(call('self', 'g', [p]), call('self', 'g', [q]))))))]])), '')
    },
}
