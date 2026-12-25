/**
 * Proofs of borrowed results in the lifetime pass: a function that `lends`
 * answers a borrow of what its borrowed arguments lean on, which a `let`
 * binds as it is and nothing drops, and which a use copies where it keeps
 * it. The checker takes each owned stage.
 *
 * @import { Module, Param, Term, Type } from '../types.ts'
 */

import { assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { check } from '../check/module.f.js'
import { any, l0, memory } from '../l0/module.f.js'
import { bool, call, constant, eq, fn, get, if_, lends, let_, lit, loop, match, next, only, own, return_, seal, sealed, slot, trap, u, unseal } from '../module.f.js'
import { print } from '../print/module.f.js'
import { counting, token } from '../testlib.f.js'
import { lifetime } from './module.f.js'

const string = only(any, 'string')

/** `pick`, which lends the string that it borrows, and `pair`, which owns two values. */
const helpers = /** @type {Module['functions']} */ ([
    ['pick', lends(fn([['s', string]], string, s => s))],
    ['pair', fn([own('x', any), own('y', any)], u(31), (x, y) => let_('d', call('Any', 'drop', [x]), () => let_('e', call('Any', 'drop', [y]), () => lit(u(31), 0n))))],
])

/** A module of the helpers and one function `f` over L0. @type {(params: readonly Param[], result: Type, body: Term) => Module} */
const module_ = (params, result, body) => ({ imports: l0, functions: [...helpers, ['f', fn(params, result, body)]], exports: ['f'] })

/** `f`'s owned stage, as text, which the checker takes. @type {(m: Module) => string} */
const ownedF = m => {
    const r = assertOk(lifetime(m))
    assertOk(check(r))
    return print({ imports: [], functions: r.functions.filter(([k]) => k === 'f'), exports: [] })
}

/** A module's constants and `f`, in its owned stage, as text, which the checker takes. @type {(m: Module, lines: readonly string[]) => void} */
const whole = (m, lines) => {
    const r = assertOk(lifetime(m))
    assertOk(check(r))
    assertEq(print({ imports: [], constants: r.constants ?? [], functions: r.functions.filter(([k]) => k === 'f'), exports: [] }), lines.map(line => `${line}\n`).join(''))
}

/** @type {(m: Module, lines: readonly string[]) => void} */
const golden = (m, lines) => assertEq(ownedF(m), lines.map(line => `${line}\n`).join(''))

/** @type {(s: Term) => Term} */
const pick = s => call('self', 'pick', [s])

/** @type {(s: Term) => Term} */
const length = s => call('String', 'length', [s])

/** @type {(c: Term) => Term} */
const fromUnit = c => call('String', 'from_unit', [c])

/** @type {(x: Term, y: Term) => Term} */
const pair = (x, y) => call('self', 'pair', [x, y])

const a = get('a')
const b = get('b')
const c = get('c')
const letters = lit(string, 'ab')

/** `a`, a borrowed string, `b`, a condition, and `c`, a unit for `from_unit`. */
const abc = /** @type {const} */ ([['a', string], ['b', bool], ['c', u(16)]])

export const proof = {
    // A lent value that is only read needs no copy and no drop.
    read: () => golden(module_(abc, u(31), let_('x', pick(a), x => length(x))), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> u(31) =',
        '    let x = pick(a)',
        '    String.length(x)',
    ]),
    // A lent argument is named, and nothing drops it.
    argument: () => golden(module_(abc, u(31), length(pick(a))), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> u(31) =',
        '    let $0 = pick(a)',
        '    String.length($0)',
    ]),
    // What it leans on is dropped after its last use.
    ofOwned: () => golden(module_(abc, u(31), let_('s', fromUnit(c), s => let_('x', pick(s), x => length(x)))), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> u(31) =',
        '    let s = String.from_unit(c)',
        '    let $0 =',
        '        let x = pick(s)',
        '        String.length(x)',
        '    let $1 = Any.drop(s)',
        '    $0',
    ]),
    // A use that keeps it copies it: a function's result, from the call or from its local.
    kept: () => golden(module_(abc, string, pick(a)), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> any.only(string) =',
        '    Any.dup(pick(a))',
    ]),
    keptLocal: () => golden(module_(abc, string, let_('x', pick(a), x => x)), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> any.only(string) =',
        '    let x = pick(a)',
        '    Any.dup(x)',
    ]),
    // What it leans on lives while it does: `v` is copied, not moved, where `x` is used after it.
    sourceLives: () => golden(module_([own('v', string)], u(31), let_('x', pick(get('v')), x => pair(get('v'), x))), [
        'fn f(own v: any.only(string)) -> u(31) =',
        '    let $0 =',
        '        let x = pick(v)',
        '        pair(Any.dup(v), Any.dup(x))',
        '    let $1 = Any.drop(v)',
        '    $0',
    ]),
    // A match whose arms answer lent values, literals or nothing is lent; one with an owned arm is owned.
    match: () => golden(module_(abc, u(31), let_('x', if_(b, pick(a), letters), x => length(x))), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> u(31) =',
        '    let x = if b then pick(a) else "ab"',
        '    String.length(x)',
    ]),
    // So is a `let` whose body answers a lent value, where its local owns nothing: a plain one, or one lent too.
    afterPlain: () => golden(module_(abc, u(31), let_('x', let_('n', length(a), n => if_(eq(n, lit(u(31), 0n)), pick(a), letters)), x => length(x))), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> u(31) =',
        '    let x =',
        '        let n = String.length(a)',
        '        if eq(n, 0 as u(31)) then pick(a) else "ab"',
        '    String.length(x)',
    ]),
    afterLent: () => golden(module_([own('v', string)], u(31), let_('x', let_('y', pick(get('v')), y => pick(y)), x => pair(get('v'), x))), [
        'fn f(own v: any.only(string)) -> u(31) =',
        '    let $0 =',
        '        let x =',
        '            let y = pick(v)',
        '            pick(y)',
        '        pair(Any.dup(v), Any.dup(x))',
        '    let $1 = Any.drop(v)',
        '    $0',
    ]),
    // Through a chain of such terms too, each noted with what its value is read from.
    chain: () => golden(module_([own('v', string)], u(31), let_('x', let_('y', let_('z', pick(get('v')), z => pick(z)), y => y), x => pair(get('v'), x))), [
        'fn f(own v: any.only(string)) -> u(31) =',
        '    let $0 =',
        '        let x =',
        '            let y =',
        '                let z = pick(v)',
        '                pick(z)',
        '            y',
        '        pair(Any.dup(v), Any.dup(x))',
        '    let $1 = Any.drop(v)',
        '    $0',
    ]),
    // Where the local owns its value, that is dropped after the body, whose value is a copy then.
    afterOwned: () => golden(module_(abc, u(31), let_('x', let_('y', fromUnit(c), y => pick(y)), x => length(x))), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> u(31) =',
        '    let x =',
        '        let y = String.from_unit(c)',
        '        let $0 = Any.dup(pick(y))',
        '        let $1 = Any.drop(y)',
        '        $0',
        '    let $2 = String.length(x)',
        '    let $3 = Any.drop(x)',
        '    $2',
    ]),
    // A loop's parameter that only borrows is lent too, and what it leans on is dropped after the loop.
    loop: () => {
        golden(module_([own('v', string), ['b', bool]], u(31), loop('L', [['s', string, pick(get('v'))]], s => if_(b, next('L', [['s', pick(s)]]), length(s)))), [
            'fn f(own v: any.only(string), b: bool) -> u(31) =',
            '    let $0 =',
            '        loop L (s: any.only(string) = pick(v))',
            '            if b then br L { s: pick(s) } else String.length(s)',
            '    let $1 = Any.drop(v)',
            '    $0',
        ])
        // from a borrow of five owners, which it keeps with it
        const owners = /** @type {const} */ (['v0', 'v1', 'v2', 'v3', 'v4'])
        const text = ownedF(module_([...owners.map(x => own(x, string)), ['b', bool]], u(31), let_('m', owners.reduce((r, x) => if_(b, pick(get(x)), r), letters),
            m => loop('L', [['s', string, pick(m)]], s => if_(b, next('L', [['s', pick(s)]]), length(s))))))
        assertEq(text.includes('loop L (s: any.only(string) = pick(m))') && text.includes('br L { s: pick(s) }'), true)
    },
    trapArm: () => golden(module_(abc, u(31), let_('x', if_(b, pick(a), trap('no')), x => length(x))), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> u(31) =',
        "    let x = if b then pick(a) else trap('no')",
        '    String.length(x)',
    ]),
    ownedArm: () => golden(module_(abc, u(31), let_('x', if_(b, pick(a), fromUnit(c)), x => length(x))), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> u(31) =',
        '    let x = if b then Any.dup(pick(a)) else String.from_unit(c)',
        '    let $0 = String.length(x)',
        '    let $1 = Any.drop(x)',
        '    $0',
    ]),
    // A literal and a borrow are lent too.
    literal: () => golden(module_(abc, u(31), let_('x', letters, x => length(x))), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> u(31) =',
        '    let x = "ab"',
        '    String.length(x)',
    ]),
    borrow: () => golden(module_(abc, u(31), let_('x', a, x => length(x))), [
        'fn f(a: any.only(string), b: bool, c: u(16)) -> u(31) =',
        '    let x = a',
        '    String.length(x)',
    ]),
    // A constant is lent, and so is a match whose arm answers its name.
    constant: () => whole({ imports: l0, constants: [['k', { type: string, value: fromUnit(lit(u(16), 0x61n)) }]], functions: [['f', fn([], u(31), () => let_('x', constant('self', 'k'), x => length(x)))]], exports: [] }, [
        'const k: any.only(string) =',
        '    String.from_unit(97 as u(16))',
        '',
        'fn f() -> u(31) =',
        '    let x = self.k',
        '    String.length(x)',
    ]),
    binder: () => whole({ imports: l0, functions: [['f', fn([['v', any]], u(31), v => let_('x', match(v, [[['string'], 's', get('s')], [null, null, letters]]), x => length(x)))]], exports: [] }, [
        'fn f(v: any) -> u(31) =',
        '    let x =',
        '        match v',
        '          string as s =>',
        '            s',
        '          else =>',
        '            "ab"',
        '    String.length(x)',
    ]),
    // An operator borrows a lent value as it is.
    operand: () => {
        const cell = sealed('C', 'cell')
        const lend = slot('lend', lends(fn([['a', u(32)]], cell, p => seal(cell, call('Memory', 'load64', [p])))))
        const hooks = counting.functions.filter(([k]) => ['tag', 'dup', 'drop'].includes(k))
        whole({ ...counting, imports: [memory], functions: [...hooks, ['lend', lend], ['f', fn([['a', u(32)]], u(64), p => unseal(call('self', 'lend', [p])))]], exports: [] }, [
            'fn f(a: u(32)) -> u(64) =',
            '    unseal(lend(a))',
        ])
    },
    // A lent value of a linear type that a use would keep is refused: nothing copies it.
    linear: () => {
        const res = sealed('Token', 'res')
        const keep = lends(fn([['r', res]], res, r => r))
        assertEq(assertError(lifetime({ imports: [token], functions: [['keep', keep], ['f', fn([['r', res]], res, r => call('self', 'keep', [r]))]], exports: [] })),
            'f: a copy of self.keep is needed, and res is linear: nothing copies it')
    },
    // The body of a function that lends answers its borrow as it is.
    lender: () => {
        const r = assertOk(lifetime(module_(abc, u(31), lit(u(31), 0n))))
        assertEq(print({ imports: [], functions: r.functions.filter(([k]) => k === 'pick'), exports: [] }), 'fn pick(s: any.only(string)) -> any.only(string) =\n    s\n')
    },
    /** A `br` to `return` in a function that lends gives a borrow, as the body's value does. */
    returned: () => {
        const r = assertOk(lifetime({ imports: l0, functions: [['f', lends(fn([['s', string]], string, s => return_(s)))]], exports: ['f'] }))
        assertOk(check(r))
        assertEq(print({ imports: [], functions: r.functions, exports: [] }), 'fn f(s: any.only(string)) -> any.only(string) =\n    return s\n')
    },
}
