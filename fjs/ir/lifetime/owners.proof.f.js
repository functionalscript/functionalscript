/**
 * Proofs of how the lifetime pass finds a local read later through a
 * borrow: a read of a borrow counts as a read of each local that it leans
 * on and that a region owns, where those are a few, and a borrow of more
 * is found from the locals that it reads. The checker takes each owned
 * stage.
 *
 * @import { Module, Param, Term, Type } from '../types.ts'
 */

import { assertEq, assertOk } from '../../asserts/module.f.js'
import { check } from '../check/module.f.js'
import { any, l0 } from '../l0/module.f.js'
import { bool, call, field, fn, get, if_, lends, let_, lit, make, match, never, only, own, trap, u } from '../module.f.js'
import { print } from '../print/module.f.js'
import { lifetime } from './module.f.js'

const string = only(any, 'string')

/**
 * `pick`, `pick2`, `pick5` and `pickAt`, each of which lends the first string
 * that it borrows, `eat`, which owns a string, `idn`, which reads a number, and
 * `die`, which borrows a string and answers nothing.
 */
const helpers = /** @type {Module['functions']} */ ([
    ['pick', lends(fn([['s', string]], string, s => s))],
    ['pick2', lends(fn([['s', string], ['t', string]], string, s => s))],
    ['pick5', lends(fn([['s', string], ['t', string], ['x', string], ['y', string], ['z', string]], string, s => s))],
    ['pickAt', lends(fn([['s', string], ['n', u(31)]], string, s => s))],
    ['eat', fn([own('s', string)], u(31), s => let_('d', call('Any', 'drop', [s]), () => lit(u(31), 0n)))],
    ['idn', fn([['n', u(31)]], u(31), n => n)],
    ['die', fn([['s', string]], never, trap('die'))],
])

/** A module of the helpers and one function `f` over L0. @type {(params: readonly Param[], result: Type, body: Term) => Module} */
const module_ = (params, result, body) => ({ imports: l0, functions: [...helpers, ['f', fn(params, result, body)]], exports: ['f'] })

/** `f`'s owned stage, as text, which the checker takes. @type {(m: Module, lines: readonly string[]) => void} */
const golden = (m, lines) => {
    const r = assertOk(lifetime(m))
    assertOk(check(r))
    assertEq(print({ imports: [], functions: r.functions.filter(([k]) => k === 'f'), exports: [] }), lines.map(line => `${line}\n`).join(''))
}

/** @type {(s: Term) => Term} */
const pick = s => call('self', 'pick', [s])

/** @type {(s: Term, t: Term) => Term} */
const pick2 = (s, t) => call('self', 'pick2', [s, t])

/** @type {(s: Term, t: Term, x: Term, y: Term, z: Term) => Term} */
const pick5 = (s, t, x, y, z) => call('self', 'pick5', [s, t, x, y, z])

/** @type {(s: Term, n: Term) => Term} */
const pickAt = (s, n) => call('self', 'pickAt', [s, n])

/** @type {(s: Term) => Term} */
const eat = s => call('self', 'eat', [s])

/** @type {(n: Term) => Term} */
const idn = n => call('self', 'idn', [n])

/** @type {(s: Term) => Term} */
const die = s => call('self', 'die', [s])

/** @type {(s: Term) => Term} */
const length = s => call('String', 'length', [s])

const c = get('c')
const made = call('String', 'from_unit', [c])
const t1 = get('t1')
const t2 = get('t2')
const t3 = get('t3')
const t4 = get('t4')
const t5 = get('t5')
const zero = lit(u(31), 0n)

/** A unit for `from_unit`. */
const unit = /** @type {const} */ ([['c', u(16)]])

/** Five strings that the function owns, `t1` to `t5`, around a body. @type {(body: Term) => Term} */
const five = body => let_('t1', made, () => let_('t2', made, () => let_('t3', made, () => let_('t4', made, () => let_('t5', made, () => body)))))

/** A borrow that leans on all five. */
const all = pick5(t1, t2, t3, t4, t5)

export const proof = /** @type {const} */ ({
    // A borrow that is read no more keeps nothing: what it leans on moves at its last use.
    unread: () => golden(module_(unit, u(31), let_('t1', made, () => let_('x', pick(t1), () => eat(t1)))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let x = pick(t1)',
        '    eat(t1)',
    ]),
    // One that is read later keeps what it leans on, which is copied where it is taken over.
    read: () => golden(module_(unit, u(31), let_('t1', made, () => let_('x', pick(t1), x => let_('n', eat(t1), () => length(x))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let $0 =',
        '        let x = pick(t1)',
        '        let n = eat(Any.dup(t1))',
        '        String.length(x)',
        '    let $1 = Any.drop(t1)',
        '    $0',
    ]),
    // So does a borrow of a borrow.
    through: () => golden(module_(unit, u(31), let_('t1', made, () => let_('x', pick(t1), x => let_('y', pick(x), y => let_('n', eat(t1), () => length(y)))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let $0 =',
        '        let x = pick(t1)',
        '        let y = pick(x)',
        '        let n = eat(Any.dup(t1))',
        '        String.length(y)',
        '    let $1 = Any.drop(t1)',
        '    $0',
    ]),
    // A borrow of two borrows of one local leans on the one.
    twice: () => golden(module_(unit, u(31), let_('t1', made, () => let_('x1', pick(t1), x1 => let_('x2', pick(t1), x2 => let_('z', pick2(x1, x2), z => let_('n', eat(t1), () => length(z))))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let $0 =',
        '        let x1 = pick(t1)',
        '        let x2 = pick(t1)',
        '        let z = pick2(x1, x2)',
        '        let n = eat(Any.dup(t1))',
        '        String.length(z)',
        '    let $1 = Any.drop(t1)',
        '    $0',
    ]),
    // A borrow that one arm reads keeps what it leans on in that arm only.
    arms: () => golden(module_([['c', u(16)], ['b', bool]], u(31), let_('t1', made, () => let_('x', pick(t1), x => if_(get('b'), eat(t1), length(x))))), [
        'fn f(c: u(16), b: bool) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let x = pick(t1)',
        '    if b',
        '    then',
        '        eat(t1)',
        '    else',
        '        let $0 = String.length(x)',
        '        let $1 = Any.drop(t1)',
        '        $0',
    ]),
    // A borrow of more than a few owners keeps what it is read from while it is in scope, read later or not: each is copied where it is taken over.
    many: () => golden(module_(unit, u(31), five(let_('w', all, () => eat(t1)))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let $8 =',
        '        let t2 = String.from_unit(c)',
        '        let $6 =',
        '            let t3 = String.from_unit(c)',
        '            let $4 =',
        '                let t4 = String.from_unit(c)',
        '                let $2 =',
        '                    let t5 = String.from_unit(c)',
        '                    let $0 =',
        '                        let w = pick5(t1, t2, t3, t4, t5)',
        '                        eat(Any.dup(t1))',
        '                    let $1 = Any.drop(t5)',
        '                    $0',
        '                let $3 = Any.drop(t4)',
        '                $2',
        '            let $5 = Any.drop(t3)',
        '            $4',
        '        let $7 = Any.drop(t2)',
        '        $6',
        '    let $9 = Any.drop(t1)',
        '    $8',
    ]),
    // So it does where it is read later.
    manyRead: () => golden(module_(unit, u(31), five(let_('w', all, w => let_('n', eat(t1), () => length(w))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let $8 =',
        '        let t2 = String.from_unit(c)',
        '        let $6 =',
        '            let t3 = String.from_unit(c)',
        '            let $4 =',
        '                let t4 = String.from_unit(c)',
        '                let $2 =',
        '                    let t5 = String.from_unit(c)',
        '                    let $0 =',
        '                        let w = pick5(t1, t2, t3, t4, t5)',
        '                        let n = eat(Any.dup(t1))',
        '                        String.length(w)',
        '                    let $1 = Any.drop(t5)',
        '                    $0',
        '                let $3 = Any.drop(t4)',
        '                $2',
        '            let $5 = Any.drop(t3)',
        '            $4',
        '        let $7 = Any.drop(t2)',
        '        $6',
        '    let $9 = Any.drop(t1)',
        '    $8',
    ]),
    // And whatever else is read later.
    manyBeside: () => golden(module_(unit, u(31), five(let_('w', all, () => let_('n', eat(t1), n => let_('m', length(t2), () => idn(n)))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let $8 =',
        '        let t2 = String.from_unit(c)',
        '        let $6 =',
        '            let t3 = String.from_unit(c)',
        '            let $4 =',
        '                let t4 = String.from_unit(c)',
        '                let $2 =',
        '                    let t5 = String.from_unit(c)',
        '                    let $0 =',
        '                        let w = pick5(t1, t2, t3, t4, t5)',
        '                        let n = eat(Any.dup(t1))',
        '                        let m = String.length(t2)',
        '                        idn(n)',
        '                    let $1 = Any.drop(t5)',
        '                    $0',
        '                let $3 = Any.drop(t4)',
        '                $2',
        '            let $5 = Any.drop(t3)',
        '            $4',
        '        let $7 = Any.drop(t2)',
        '        $6',
        '    let $9 = Any.drop(t1)',
        '    $8',
    ]),
    // A borrow of many that reads a borrow of a few keeps the owners of that one.
    manyOfFew: () => golden(module_(unit, u(31), five(let_('x', pick(t1), x => let_('w', pick5(x, t2, t3, t4, t5), w => let_('n', eat(t1), () => length(w)))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let $8 =',
        '        let t2 = String.from_unit(c)',
        '        let $6 =',
        '            let t3 = String.from_unit(c)',
        '            let $4 =',
        '                let t4 = String.from_unit(c)',
        '                let $2 =',
        '                    let t5 = String.from_unit(c)',
        '                    let $0 =',
        '                        let x = pick(t1)',
        '                        let w = pick5(x, t2, t3, t4, t5)',
        '                        let n = eat(Any.dup(t1))',
        '                        String.length(w)',
        '                    let $1 = Any.drop(t5)',
        '                    $0',
        '                let $3 = Any.drop(t4)',
        '                $2',
        '            let $5 = Any.drop(t3)',
        '            $4',
        '        let $7 = Any.drop(t2)',
        '        $6',
        '    let $9 = Any.drop(t1)',
        '    $8',
    ]),
    // A borrow that reads a borrow of many is one of many: it keeps what it reads besides, and the other keeps its own.
    fewOfMany: () => golden(module_(unit, u(31), five(let_('w', all, w => let_('y', pick2(w, t1), y => let_('n', eat(t1), () => let_('m', eat(t2), () => length(y))))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let $8 =',
        '        let t2 = String.from_unit(c)',
        '        let $6 =',
        '            let t3 = String.from_unit(c)',
        '            let $4 =',
        '                let t4 = String.from_unit(c)',
        '                let $2 =',
        '                    let t5 = String.from_unit(c)',
        '                    let $0 =',
        '                        let w = pick5(t1, t2, t3, t4, t5)',
        '                        let y = pick2(w, t1)',
        '                        let n = eat(Any.dup(t1))',
        '                        let m = eat(Any.dup(t2))',
        '                        String.length(y)',
        '                    let $1 = Any.drop(t5)',
        '                    $0',
        '                let $3 = Any.drop(t4)',
        '                $2',
        '            let $5 = Any.drop(t3)',
        '            $4',
        '        let $7 = Any.drop(t2)',
        '        $6',
        '    let $9 = Any.drop(t1)',
        '    $8',
    ]),
    // One that reads a field of a local that owns nothing, too.
    fieldOfMany: () => golden(module_(unit, u(31), five(let_('w', all, w => let_('q', make([['n', zero]]), q => let_('y', pickAt(w, field(q, 'n')), y => let_('n', eat(t1), () => length(y))))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let $8 =',
        '        let t2 = String.from_unit(c)',
        '        let $6 =',
        '            let t3 = String.from_unit(c)',
        '            let $4 =',
        '                let t4 = String.from_unit(c)',
        '                let $2 =',
        '                    let t5 = String.from_unit(c)',
        '                    let $0 =',
        '                        let w = pick5(t1, t2, t3, t4, t5)',
        '                        let q = { n: 0 as u(31) }',
        '                        let y = pickAt(w, q.n)',
        '                        let n = eat(Any.dup(t1))',
        '                        String.length(y)',
        '                    let $1 = Any.drop(t5)',
        '                    $0',
        '                let $3 = Any.drop(t4)',
        '                $2',
        '            let $5 = Any.drop(t3)',
        '            $4',
        '        let $7 = Any.drop(t2)',
        '        $6',
        '    let $9 = Any.drop(t1)',
        '    $8',
    ]),
    // Where the scope of the borrow ends, what it kept moves at its last use again.
    manyEnds: () => golden(module_(unit, u(31), five(let_('n', let_('w', all, w => length(w)), () => eat(t1)))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let t2 = String.from_unit(c)',
        '    let $6 =',
        '        let t3 = String.from_unit(c)',
        '        let $4 =',
        '            let t4 = String.from_unit(c)',
        '            let $2 =',
        '                let t5 = String.from_unit(c)',
        '                let $0 =',
        '                    let n =',
        '                        let w = pick5(t1, t2, t3, t4, t5)',
        '                        String.length(w)',
        '                    eat(t1)',
        '                let $1 = Any.drop(t5)',
        '                $0',
        '            let $3 = Any.drop(t4)',
        '            $2',
        '        let $5 = Any.drop(t3)',
        '        $4',
        '    let $7 = Any.drop(t2)',
        '    $6',
    ]),
    // Two borrows of many keep the same.
    manyTwice: () => golden(module_(unit, u(31), five(let_('w1', all, w1 => let_('w2', all, () => let_('n', eat(t1), () => length(w1)))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let $8 =',
        '        let t2 = String.from_unit(c)',
        '        let $6 =',
        '            let t3 = String.from_unit(c)',
        '            let $4 =',
        '                let t4 = String.from_unit(c)',
        '                let $2 =',
        '                    let t5 = String.from_unit(c)',
        '                    let $0 =',
        '                        let w1 = pick5(t1, t2, t3, t4, t5)',
        '                        let w2 = pick5(t1, t2, t3, t4, t5)',
        '                        let n = eat(Any.dup(t1))',
        '                        String.length(w1)',
        '                    let $1 = Any.drop(t5)',
        '                    $0',
        '                let $3 = Any.drop(t4)',
        '                $2',
        '            let $5 = Any.drop(t3)',
        '            $4',
        '        let $7 = Any.drop(t2)',
        '        $6',
        '    let $9 = Any.drop(t1)',
        '    $8',
    ]),
    // A call that answers nothing leaves what a borrow that it borrows keeps, and drops the rest first.
    neverFew: () => golden(module_(unit, u(31), let_('t1', made, () => let_('t2', made, () => let_('x', pick(t1), x => die(x))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let t2 = String.from_unit(c)',
        '    let x = pick(t1)',
        '    let $0 = Any.drop(t2)',
        '    die(x)',
    ]),
    // So it leaves what a borrow of many in scope keeps.
    neverMany: () => golden(module_(unit, u(31), five(let_('w', all, w => let_('t6', made, () => die(w))))), [
        'fn f(c: u(16)) -> u(31) =',
        '    let t1 = String.from_unit(c)',
        '    let t2 = String.from_unit(c)',
        '    let t3 = String.from_unit(c)',
        '    let t4 = String.from_unit(c)',
        '    let t5 = String.from_unit(c)',
        '    let w = pick5(t1, t2, t3, t4, t5)',
        '    let t6 = String.from_unit(c)',
        '    let $0 = Any.drop(t6)',
        '    die(w)',
    ]),
    // Inside an argument that a call borrows, a local from outside it is read after: by the call.
    argument: () => golden(module_([own('s', string)], u(31), idn(eat(get('s')))), [
        'fn f(own s: any.only(string)) -> u(31) =',
        '    let $0 = idn(eat(Any.dup(s)))',
        '    let $1 = Any.drop(s)',
        '    $0',
    ]),
    // A local of the argument itself moves at its last use there.
    argumentLocal: () => golden(module_(unit, u(31), idn(let_('s', made, s => eat(s)))), [
        'fn f(c: u(16)) -> u(31) =',
        '    idn(',
        '        let s = String.from_unit(c)',
        '        eat(s)',
        '    )',
    ]),
    // An arm that names the operand, the largest part of its `match`: what is read around it comes of the whole.
    named: () => golden(module_([own('v', any), ['c', u(16)]], u(31), let_('t1', made, () => let_('t2', made, () => match(get('v'), [[['string'], 's', let_('n', length(get('s')), () => let_('m', eat(t1), () => length(t2)))], [null, null, zero]])))), [
        'fn f(own v: any, c: u(16)) -> u(31) =',
        '    let $4 =',
        '        let t1 = String.from_unit(c)',
        '        let t2 = String.from_unit(c)',
        '        let $2 =',
        '            match v',
        '              string as s =>',
        '                let n = String.length(s)',
        '                let m = eat(t1)',
        '                String.length(t2)',
        '              else =>',
        '                let $0 = 0 as u(31)',
        '                let $1 = Any.drop(t1)',
        '                $0',
        '        let $3 = Any.drop(t2)',
        '        $2',
        '    let $5 = Any.drop(v)',
        '    $4',
    ]),
    // An operand that reads more than the arms that name it.
    operand: () => golden(module_([own('v', any)], u(31), match(get('v'), [[['string'], 's', lit(u(31), 1n)], [null, null, zero]])), [
        'fn f(own v: any) -> u(31) =',
        '    let $0 =',
        '        match v',
        '          string as s =>',
        '            1 as u(31)',
        '          else =>',
        '            0 as u(31)',
        '    let $1 = Any.drop(v)',
        '    $0',
    ]),
})

