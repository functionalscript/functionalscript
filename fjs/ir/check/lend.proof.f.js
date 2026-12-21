/**
 * Proofs of the checker's marks of borrowed results: a function that
 * `lends` owns no parameter, a slot function of the form `lend` lends and
 * seals the word that a slot holds as it is, and both marks stay with the
 * typed function for the lifetime pass and the owned check.
 *
 * @import { Fn, Module } from '../types.ts'
 */

import { assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { memory } from '../l0/module.f.js'
import { call, call_ref, codeOf, fn, get, lends, let_, own, seal, sealed, slot, u, unseal } from '../module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { print } from '../print/module.f.js'
import { counting } from '../testlib.f.js'
import { check, checkPlain } from './module.f.js'

const cell = sealed('C', 'cell')

/** A read of the word at `a`. @type {(a: import('../types.ts').Term) => import('../types.ts').Term} */
const load = a => call('Memory', 'load64', [a])

/** `counting`, importing L0's Memory, with more functions. @type {(fs: Module['functions']) => Module} */
const plus = fs => ({ ...counting, imports: [memory], functions: [...counting.functions, ...fs] })

/** A slot function that lends the value that the word at `a` holds. @type {Fn} */
const lend = slot('lend', lends(fn([['a', u(32)]], cell, a => seal(cell, load(a)))))

/** Why the plain stage of a module is refused. @type {(m: Module) => string} */
const plainWhy = m => assertError(checkPlain(m))

export const proof = {
    // The lend's form through both stages: the pass writes no copy, and the owned check takes the borrow.
    lend: () => {
        const m = plus([['lend', lend], ['f', fn([['a', u(32)]], u(64), a => let_('x', call('self', 'lend', [a]), x => unseal(x)))]])
        const typed = assertOk(checkPlain(m))
        assertEq(typed.functions.find(([k]) => k === 'lend')?.[1].lends, true)
        assertEq(typed.functions.find(([k]) => k === 'f')?.[1].lends, undefined)
        const owned = assertOk(lifetime(m))
        assertOk(check(owned))
        assertEq(print({ imports: [], functions: owned.functions.filter(([k]) => k === 'lend' || k === 'f'), exports: [] }), [
            'fn lend(a: u(32)) -> cell =',
            '    seal(cell, Memory.load64(a))',
            '',
            'fn f(a: u(32)) -> u(64) =',
            '    let x = lend(a)',
            '    unseal(x)',
            '',
        ].join('\n'))
    },
    // Only a slot function of the form `lend` seals a slot's word without a copy.
    unmarked: () => {
        const sealed_ = 'f: seal of cell: a counted cell is sealed from a new owner, seal(t, f(…)) or seal(t, or(c, f(…))) where f counts new, or from an address-free pack (a String short box of branded leaves, or a short BigInt with a normalized sign), or let the pass copy'
        assertEq(plainWhy(plus([['f', lends(fn([['a', u(32)]], cell, a => seal(cell, load(a))))]])), sealed_)
        assertEq(plainWhy(plus([['f', slot('load', fn([['a', u(32)]], cell, a => seal(cell, load(a))))]])), sealed_)
        // a lend's other seals are a module's, as anywhere else, and its read is checked as any other term
        assertEq(plainWhy(plus([['f', slot('lend', lends(fn([['a', u(32)]], cell, () => seal(cell, load(get('nope'))))))]])), 'f: no local nope')
        assertEq(plainWhy(plus([['f', slot('lend', lends(fn([['w', cell]], cell, w => seal(cell, call('self', 'dup', [unseal(w)])))))]])), 'f: seal of cell: only the lifetime pass copies a counted cell, as seal(t, self.dup(unseal(e)))')
    },
    // A lend is marked `lends`, and a function that lends owns no parameter.
    marks: () => {
        assertEq(plainWhy(plus([['f', slot('lend', fn([['a', u(32)]], cell, a => seal(cell, load(a))))]])), 'f: a slot function that lends is marked lends')
        assertEq(plainWhy(plus([['f', lends(fn([own('v', cell)], cell, () => get('v')))]])), 'f lends its result, so it owns no parameter')
        // a code value says nothing of a borrowed result, so none names a function that lends (Codex P1 on #4827)
        assertEq(plainWhy(plus([['lend', lend], ['f', fn([['a', u(32)]], u(64), a => unseal(call_ref(codeOf('lend'), [a])))]])), 'f: code of lend: lend lends its result, which a code value would answer as owned')
    },
}
