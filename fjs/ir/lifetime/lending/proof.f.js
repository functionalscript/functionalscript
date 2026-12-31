/**
 * Proofs of [which parameters of loops borrow](./module.f.js), by the owned
 * stage that the [lifetime pass](../module.f.js) writes, which the checker
 * takes.
 *
 * @import { Module, Param, Term, Type } from '../../types.ts'
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { check } from '../../check/module.f.js'
import { any, l0, string } from '../../l0/module.f.js'
import { add, block, bool, br, call, constant, f64, field, fn, get, if_, lends, let_, lit, loop, lt, make, match, never, next, own, trap, u } from '../../module.f.js'
import { print } from '../../print/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'
import { lifetime } from '../module.f.js'

/** `pick`, which lends the string that it borrows. */
const helpers = /** @type {Module['functions']} */ ([['pick', lends(fn([['s', string]], string, s => s))]])

/** @type {(s: Term) => Term} */
const pick = s => call('self', 'pick', [s])

/** @type {(s: Term) => Term} */
const length = s => call('String', 'length', [s])

/** @type {(c: Term) => Term} */
const fromUnit = c => call('String', 'from_unit', [c])

const a = get('a')
const b = get('b')
const c = get('c')
const k = get('k')
const v = get('v')
const zero = lit(f64, 0)
const one = lit(f64, 1)

/** @type {readonly Param[]} */
const params = [['a', string], ['b', bool], ['c', u(16)], ['k', f64], own('v', string), ['w', any]]

/** `f`'s owned stage, as text, which the checker takes. @type {(result: Type, body: Term) => string} */
const owned = (result, body) => {
    const r = assertOk(lifetime({ imports: l0, constants: [['text', { type: string, value: fromUnit(lit(u(16), 0x61n)) }]], functions: [...helpers, ['f', fn(params, result, body)]], exports: ['f'] }))
    assertOk(check(r))
    return print({ imports: [], functions: r.functions.filter(([x]) => x === 'f'), exports: [] })
}

/** A loop that counts to `k`, with a string from `first`, whose next is what `step` gives, and whose value is its length. @type {(first: Term, step: (s: Term) => Term) => Term} */
const walking = (first, step) => loop('L', [['s', string, first], ['i', f64, zero]], (s, i) =>
    if_(lt(i, k), next('L', [['s', step(s)], ['i', add(i, one)]]), length(s)))

/** Whether the loop's string is borrowed: nothing copies it on its way in, and nothing drops it. @type {(body: Term) => void} */
const borrows = body => {
    const text = owned(u(31), body)
    assertEq(text.includes('Any.dup'), false)
    assertEq(text.includes('Any.drop(s)'), false)
}

/** Whether the loop owns its string, and drops it. @type {(body: Term) => void} */
const owns = body => assertEq(owned(u(31), body).includes('Any.drop(s)'), true)

export const proof = /** @type {const} */ ({
    // A parameter of the function, or a constant, whose next value is read from the loop's own.
    down: () => {
        borrows(walking(a, pick))
        borrows(walking(pick(a), pick))
        borrows(walking(lit(string, 'ab'), s => s))
        borrows(walking(constant('self', 'text'), pick))
        borrows(walking(a, () => a))
        // through locals, and through the arms of a condition
        borrows(walking(a, s => let_('n', length(s), n => let_('t', pick(s), t => if_(b, t, if_(lt(zero, get('i')), let_('m', n, () => pick(t)), a))))))
        // an arm that never completes gives nothing
        borrows(walking(a, s => if_(b, pick(s), trap('no'))))
    },
    // The name of an arm borrows the operand; what a field of a product leans on is not told.
    names: () => {
        borrows(walking(match(get('w'), [[['string'], 's0', get('s0')], [null, null, a]]), s => match(get('w'), [[['string'], 's1', pick(get('s1'))], [null, null, s]])))
        owns(let_('p', make([['x', fromUnit(c)]]), p => walking(pick(field(p, 'x')), pick)))
    },
    golden: () => assertEq(owned(u(31), walking(a, pick)), [
        'fn f(a: any.only(string), b: bool, c: u(16), k: f64, own v: any.only(string), w: any) -> u(31) =',
        '    let $0 =',
        '        loop L (s: any.only(string) = a, i: f64 = 0.0 as f64)',
        '            if lt(i, k) then br L { s: pick(s), i: add(i, 1.0 as f64) } else String.length(s)',
        '    let $1 = Any.drop(v)',
        '    $0',
        '',
    ].join('\n')),
    // What the first value leans on lives past the loop, and no other first value takes it over.
    root: () => {
        assertEq(owned(u(31), walking(pick(v), pick)), [
            'fn f(a: any.only(string), b: bool, c: u(16), k: f64, own v: any.only(string), w: any) -> u(31) =',
            '    let $0 =',
            '        loop L (s: any.only(string) = pick(v), i: f64 = 0.0 as f64)',
            '            if lt(i, k) then br L { s: pick(s), i: add(i, 1.0 as f64) } else String.length(s)',
            '    let $1 = Any.drop(v)',
            '    $0',
            '',
        ].join('\n'))
        const both = owned(u(31), loop('L', [['s', string, pick(v)], ['t', string, v], ['i', f64, zero]], (s, _, i) =>
            if_(lt(i, k), next('L', [['s', pick(s)], ['t', fromUnit(c)], ['i', add(i, one)]]), length(s))))
        assertEq(both.includes('s: any.only(string) = pick(v), t: any.only(string) = Any.dup(v)'), true)
    },
    // A first value that is owned, or a next one that is, or that leans on what the iteration owns or on another root.
    owns: () => {
        owns(walking(fromUnit(c), pick))
        owns(walking(v, pick))
        owns(walking(a, () => fromUnit(c)))
        owns(walking(a, s => if_(b, pick(s), fromUnit(c))))
        owns(walking(a, () => let_('t', fromUnit(c), t => pick(t))))
        owns(walking(a, () => pick(v)))
        owns(walking(a, () => block('B', string, br('B', a))))
        owns(walking(if_(b, a, fromUnit(c)), pick))
    },
    // A loop in a loop starts from the outer one's: where that owns, so may the inner one not lean past the iteration.
    nested: () => {
        /** @type {(outer: (s: Term) => Term) => Term} */
        const twice = outer => loop('M', [['o', string, a], ['j', f64, zero]], (o, j) =>
            if_(lt(j, k), let_('n', walking(o, pick), () => next('M', [['o', outer(o)], ['j', add(j, one)]])), length(o)))
        borrows(twice(pick))
        const text = owned(u(31), twice(() => fromUnit(c)))
        assertEq(text.includes('Any.drop(o)'), true)
        // the inner loop's borrow leans on `o`, which lives past it
        assertEq(text.includes('s: any.only(string) = o'), true)
        // two parameters that change places borrow, each being the other's root's
        borrows(loop('L', [['s', string, a], ['t', string, lit(string, 'ab')], ['i', f64, zero]], (s, t, i) =>
            if_(lt(i, k), next('L', [['s', t], ['t', s], ['i', add(i, one)]]), length(s))))
        // and one that owns makes the other own, on the next walk of the function
        const swap = owned(u(31), loop('L', [['s', string, a], ['t', string, fromUnit(c)], ['i', f64, zero]], (s, t, i) =>
            if_(lt(i, k), next('L', [['s', t], ['t', s], ['i', add(i, one)]]), length(s))))
        assertEq(swap.includes('Any.drop(s)') && swap.includes('Any.drop(t)'), true)
    },
    // Two loops that name a parameter alike: it borrows in both or in neither, whichever comes first.
    alike: () => {
        const lent = walking(a, pick)
        const kept = walking(fromUnit(c), pick)
        borrows(if_(b, lent, lent))
        for (const both of [if_(b, lent, kept), if_(b, kept, lent)]) {
            // each drops it where it repeats and where it ends
            assertEq(owned(u(31), both).split('Any.drop(s)').length, 5)
        }
    },
    // A chain of parameters that takes a walk for each to settle: past the walks that are made, none borrows.
    rounds: () => {
        /** @type {(count: number) => string} */
        const chain = count => {
            const names = generate(count, j => `p${j}`)
            const last = /** @type {const} */ ([['z', pick(get('z'))], ['i', add(get('i'), one)]])
            const steps = [...names.map((x, j) => /** @type {const} */ ([x, j === 0 ? fromUnit(c) : get(`p${j - 1}`)])), ...last]
            return owned(u(31), loop('L', [...names.map(x => /** @type {const} */ ([x, string, a])), ['z', string, a], ['i', f64, zero]], () =>
                if_(lt(get('i'), k), next('L', steps), length(get('z')))))
        }
        assertEq(chain(2).includes('Any.drop(z)'), false)
        assertEq(chain(20).includes('Any.drop(z)'), true)
    },
    // A borrow that leans on more owners than the choice tells is a copy.
    many: () => {
        /** @type {(count: number) => string} */
        const joined = count => {
            const names = generate(count, j => `w${j}`)
            const first = names.reduce((r, x) => if_(b, pick(get(x)), r), a)
            return owned(u(31), names.reduce((r, x) => let_(x, fromUnit(c), () => r), walking(first, pick)))
        }
        assertEq(joined(4).includes('Any.drop(s)'), false)
        assertEq(joined(5).includes('Any.drop(s)'), true)
    },
    // A loop's label is told from a block's, and a loop that never repeats borrows.
    labels: () => {
        borrows(block('B', u(31), loop('L', [['s', string, a]], s => if_(b, br('B', length(s)), length(s)))))
        assertEq(owned(never, loop('L', [['s', string, a]], s => next('L', [['s', pick(s)]]))).includes('Any.dup'), false)
    },
})
