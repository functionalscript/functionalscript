/**
 * @import { Checked, Module, Term, Typed } from '../types.ts'
 */

import { assert, assertOk } from '../../asserts/module.f.js'
import { check } from '../check/module.f.js'
import { any, l0 } from '../l0/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import {
    add, assumed, block, bool, br, call, call_ref, codeOf, constant, div, equal, f64, field, fn, get, if_, inside, int, le, let_, lit, loop, lt,
    make, match, misuse, n, next, only, true_, u,
} from '../module.f.js'
import { assume } from './module.f.js'

const word = u(32)

/** A module, checked. @type {(m: Module) => Checked} */
const checked = m => assertOk(check(assertOk(lifetime(m))))

/**
 * A typed term without its types: its kind, the names and literals that it
 * holds itself, and its parts. The pass keeps the types of what it keeps,
 * which a test that it took away narrowed, so the checker types the same
 * term written without the test more widely.
 *
 * @type {(x: Typed) => unknown}
 */
const bare = ([, t]) => [t.filter(x => !(x instanceof Array)), inside(t).map(bare)]

/** What a checked module holds, without the types of its terms, as data that `equal` compares. @type {(m: Checked) => unknown} */
const shown = m => [
    m.constants.map(([k, c]) => [k, c.type, bare(c.value)]),
    m.functions.map(([k, f]) => [k, f.params, f.result, bare(f.body), f.fails]),
]

/** A module of one constant and the functions `fs`, checked. @type {(fs: Module['functions']) => Checked} */
const of = fs => checked({
    imports: l0,
    constants: [['limit', { type: word, value: n(7n) }]],
    functions: fs,
    exports: fs.map(([k]) => k),
})

/** Whether the functions `before`, through the pass, are the functions `after`, but for the types that a test narrowed. @type {(before: Module['functions'], after: Module['functions']) => void} */
const same = (before, after) => assert(equal(shown(assume(of(before))), shown(of(after))))

/** A function of two words that answers a word. @type {(body: (a: Term, b: Term) => Term) => Module['functions'][number][1]} */
const two = body => fn([['a', word], ['b', word]], word, body)

export const proof = {
    // A test that leads only to an assumed trap goes, whichever arm traps.
    taken: () => {
        same(
            [['f', two((a, b) => if_(le(a, b), a, assumed('no')))], ['g', two((a, b) => if_(lt(a, b), assumed('no'), let_('x', b, x => x)))]],
            [['f', two(a => a)], ['g', two((a, b) => let_('x', b, x => x))]])
    },
    // A chain of tests that ends in an assumed trap loses its last test, and an arm that binds locals before the trap is assumed too.
    chain: () => {
        same(
            [['f', two((a, b) => if_(le(a, n(1n)), b, if_(le(a, n(2n)), a, let_('x', add(a, b), () => assumed('no')))))]],
            [['f', two((a, b) => if_(le(a, n(1n)), b, a))]])
    },
    // An operand of literals, locals, constants, fields, variants and branches of those only computes.
    computing: () => {
        const p = make([['a', n(1n)], ['b', n(2n)]])
        same(
            [
                ['f', two((a, b) => let_('p', p, q => if_(le(field(q, 'a'), constant('self', 'limit')), a, assumed('no'))))],
                ['g', two((a, b) => if_(if_(le(a, b), true_, le(b, n(3n))), a, assumed('no')))],
                ['i', two((a, b) => if_(le(field(if_(le(a, b), make([['a', a], ['b', b]]), make([['a', b], ['b', a]])), 'a'), n(9n)), a, assumed('no')))],
                ['h', fn([['a', word], ['t', bool]], word, (a, t) => if_(match(t, [[['true'], null, true_], [null, null, le(a, n(3n))]]), a, assumed('no')))],
            ],
            [
                ['f', two((a, b) => let_('p', p, () => a))],
                ['g', two(a => a)],
                ['i', two(a => a)],
                ['h', fn([['a', word], ['t', bool]], word, a => a)],
            ])
    },
    // An operand that only computes once its own assumed test is away goes with it, however deep.
    nested: () => {
        same(
            [['f', two((a, b) => if_(if_(if_(le(a, b), true_, assumed('no')), le(a, n(9n)), assumed('no')), a, assumed('no')))]],
            [['f', two(a => a)]])
    },
    // A `match` that tests a tag calls the kind of its type, which may fail, so it stays, and so does a test over it.
    kinds: () => {
        /** @type {Module['functions']} */
        const fs = [
            ['tested', fn([['v', any]], word, v => match(v, [[['boolean'], null, n(1n)], [null, null, assumed('no')]]))],
            ['over', fn([['v', any]], word, v => if_(match(v, [[['boolean'], null, true_], [null, null, le(n(1n), n(2n))]]), n(1n), assumed('no')))],
        ]
        same(fs, fs)
        // one arm for every variant tests no tag
        same(
            [['f', fn([['v', any]], word, v => if_(match(v, [[null, null, true_]]), n(1n), assumed('no')))]],
            [['f', fn([['v', any]], word, () => n(1n))]])
    },
    // A test stays where its operand calls or divides, where an arm names the operand, where two arms answer, and where the trap is not assumed.
    kept: () => {
        /** @type {Module['functions']} */
        const fs = [
            ['id', two(a => a)],
            ['called', two((a, b) => if_(le(call('self', 'id', [a, b]), b), a, assumed('no')))],
            ['nested', two((a, b) => if_(if_(le(call('self', 'id', [a, b]), b), true_, le(a, b)), a, assumed('no')))],
            ['divided', fn([['a', f64], ['b', f64]], f64, (a, b) => if_(lt(div(a, b), lit(f64, 1)), a, assumed('no')))],
            ['named', fn([['v', any]], only(any, 'boolean'), v => match(v, [[['boolean'], 'x', get('x')], [null, null, assumed('no')]]))],
            ['both', fn([['t', int(0n, 2n)], ['a', word]], word, (t, a) => if_(le(t, n(0n)), a, if_(le(t, n(1n)), n(1n), assumed('no'))))],
            ['misused', two((a, b) => if_(le(a, b), a, misuse('no')))],
            ['alone', fn([['t', bool], ['a', word]], word, (t, a) => match(t, [[null, null, a]]))],
        ]
        // `both` loses its last test, and the others stay as they are.
        same(fs, fs.map(([k, f]) => k === 'both' ? [k, fn([['t', int(0n, 2n)], ['a', word]], word, (t, a) => if_(le(t, n(0n)), a, n(1n)))] : [k, f]))
    },
    // A read of a guarded constant traps before `init` reaches it, so a test over one stays, and one over a plain constant goes.
    guarded: () => {
        /** @type {(value: Term, body: Term) => Checked} */
        const m = (value, body) => checked({
            imports: [],
            constants: [['early', { type: word, value }], ['later', { type: word, value: n(7n), guarded: true }]],
            functions: [['f', fn([], word, () => body)]],
            exports: ['f'],
        })
        /** @type {(name: string) => Term} */
        const over = name => if_(le(constant('self', name), n(7n)), n(1n), assumed('no'))
        assert(equal(shown(assume(m(over('later'), over('early')))), shown(m(over('later'), n(1n)))))
    },
    // The pass writes every part of every term, and a constant's value.
    everywhere: () => {
        /** @type {(a: Term) => Term} */
        const t = a => if_(le(a, n(9n)), a, assumed('no'))
        /** @type {(wrap: (x: (a: Term) => Term) => Module) => void} */
        const through = wrap => assert(equal(shown(assume(checked(wrap(t)))), shown(checked(wrap(a => a)))))
        through(x => ({
            imports: [],
            constants: [['c', { type: word, value: let_('v', n(3n), x) }]],
            functions: [
                ['id', fn([['a', word]], word, a => a)],
                ['call', fn([['a', word]], word, a => call('self', 'id', [x(a)]))],
                ['ref', fn([['a', word]], word, a => call_ref(codeOf('id'), [x(a)]))],
                ['made', fn([['a', word]], word, a => let_('p', make([['a', x(a)], ['b', n(0n)]]), p => field(p, 'a')))],
                ['looped', fn([['a', word]], word, a => loop('l', [['j', word, x(a)]], j => if_(lt(j, n(3n)), next('l', [['j', n(5n)]]), x(j))))],
                ['left', fn([['a', word]], word, a => block('out', word, br('out', x(a))))],
                ['summed', fn([['a', word]], u(33), a => add(x(a), n(1n)))],
            ],
            exports: ['call', 'ref', 'made', 'looped', 'left', 'summed'],
        }))
    },
}
