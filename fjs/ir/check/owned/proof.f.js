/**
 * Proofs of the owned-stage check: hand-written IR that consumes each owned
 * value once on every path, and a refusal for each rule.
 *
 * @import { Fn, Module, Param, Term, Type } from '../../types.ts'
 */

import { assertEq, assertError, assertOk } from '../../../asserts/module.f.js'
import { any, l0, memory, string } from '../../l0/module.f.js'
import {
    add, block, bool, br, call, call_ref, codeOf, constant, f64, field, float, fn, get, if_, int, let_, lit, loop, lt, make, match, n, never, next, only, own, release, return_, seal, sealed, throw_, trap, true_,
    u, unit, unseal, variant, lends, slot,
} from '../../module.f.js'
import { EMPTY } from '../../runtime/box/module.f.js'
import { check } from '../module.f.js'
import { counting } from '../../testlib.f.js'
import { generate } from '../../../types/array/generate/module.f.js'

/** A module of one function `f` over L0, and any more functions before it. @type {(params: readonly Param[], result: Type, body: Term, more?: Module['functions']) => Module} */
const overL0 = (params, result, body, more = []) => ({
    imports: l0,
    functions: [...more, ['f', fn(params, result, body)]],
    exports: ['f'],
})

/** @type {(m: Module) => void} */
const fine = m => { assertOk(check(m)) }

/** @type {(m: Module) => string} */
const why = m => assertError(check(m))

/** @type {(a: Term, b: Term) => Term} */
const concat = (a, b) => call('String', 'concat', [a, b])

/** @type {(c: Term) => Term} */
const fromUnit = c => call('String', 'from_unit', [c])

/** @type {(v: Term) => Term} */
const drop = v => call('Any', 'drop', [v])

/** @type {(v: Term) => Term} */
const dup = v => call('Any', 'dup', [v])

/** @type {(s: Term) => Term} */
const length = s => call('String', 'length', [s])

/** A term of a type that never completes. @type {(t: Type) => Term} */
const stuck = t => block('X', t, trap('stuck'))

const c = get('c')
const a = get('a')
const b = get('b')
const k = get('k')
const one = lit(f64, 1)
const zero = lit(f64, 0)
const none = make([])

/** A term whose value is `v`, and which leaves the string `s` over. @type {(v: Term) => Term} */
const leak = v => let_('s', fromUnit(lit(u(16), 0x61n)), () => v)

const left = 'f: s is left over'

/** The names of twenty owned values, more than a row keeps in a list. @type {readonly string[]} */
const many = generate(20, j => `v${j}`)

/** The function's `own` parameters of those names, and a bool `b`, a unit `c` and a count `k`. @type {readonly Param[]} */
const manyOwned = [...many.map(v => own(v, any)), ['b', bool], ['c', u(16)], ['k', f64]]

/** The drops of some of those values in their order, then a term. @type {(names: readonly string[], then: Term) => Term} */
const dropping = (names, then) => names.reduceRight((rest, v) => let_(`d${v}`, drop(get(v)), () => rest), then)

/** `c`, a unit for `from_unit`, and `b`, a condition. */
const cb = /** @type {const} */ ([['c', u(16)], ['b', bool]])

/** `a`, a borrowed string, and `b`, a condition. */
const ab = /** @type {const} */ ([['a', string], ['b', bool]])

/** A module over L0 of constants and functions, which exports none. @type {(cs: NonNullable<Module['constants']>, fs?: Module['functions']) => Module} */
const withConstants = (cs, fs = []) => ({ imports: l0, constants: cs, functions: fs, exports: [] })

/** A constant of the module. @type {(name: string) => Term} */
const self = name => constant('self', name)

const letterA = lit(u(16), 0x61n)

/** A function that owns two values and drops them. @type {readonly [string, Fn]} */
const pair = ['g', fn([own('x', any), own('y', any)], unit, let_('d', drop(get('x')), () => drop(get('y'))))]

/** @type {(x: Term, y: Term) => Term} */
const both = (x, y) => call('self', 'g', [x, y])

/** A string that is never made: its block leaves the function first. */
const away = block('B', string, return_(none))

const stranded = 'f: g: the argument of y may leave before the call takes that of x over: bind it first'

/** A function `die` of no parameters that answers never. */
const die = /** @type {const} */ (['die', fn([], never, trap('die'))])

/** A counted type whose values are strings, sealed from their bits. */
const box = sealed('C', 'cell')

/** `counting`'s hooks over {@link box}, and `f`. @type {(f: Fn) => Module} */
const packing = f => ({
    imports: [],
    defines: { name: 'C', types: [['cell', { variants: ['string'], kind: 'tag', carrier: 'i64', dup: 'dup', drop: 'drop', copy: [] }]] },
    functions: [['tag', fn([['v', box]], int(0n, 0n), () => n(0n))], ...counting.functions.filter(([k]) => ['dup', 'drop'].includes(k)), ['f', f]],
    exports: [],
})

/** The empty string's short box. */
const emptyBox = seal(box, n(EMPTY))

export const proof = {
    // What consumes each owned value once on every path.
    accept: {
        // Both arguments of concat borrow, and the caller owns its result.
        concat: () => fine(overL0([['a', string]], string, concat(a, a))),
        // from_unit answers an owned string, which drop consumes.
        fromUnitDrop: () => fine(overL0([['c', u(16)]], unit, let_('s', fromUnit(c), s => drop(s)))),
        // A dup of a borrow is owned, keeps its argument's type, and may be the result.
        dup: () => fine(overL0([['a', string]], u(31), let_('t', dup(a), t => let_('n', length(t), n => let_('d', drop(t), () => n))))),
        dupResult: () => fine(overL0([['v', any]], any, dup(get('v')))),
        // An own parameter is consumed by a drop, by a let that takes it over, or as the result.
        ownDrop: () => fine(overL0([own('v', any)], unit, drop(get('v')))),
        ownMoved: () => fine(overL0([own('v', any)], any, let_('w', get('v'), w => w))),
        // A match lends its operand, whose arm's name is used before the operand is consumed.
        lends: () => fine(overL0([own('v', any)], u(31), match(get('v'), [
            [['string'], 'v.s', let_('n', length(get('v.s')), n => let_('d', drop(get('v')), () => n))],
            [null, null, let_('d', drop(get('v')), () => lit(u(31), 0n))],
        ]))),
        // A borrow may be passed through a match, a block or a product, and leans on no more than its parts.
        borrows: () => fine(overL0(ab, u(31), length(if_(b, a, a)))),
        exitBorrows: () => fine(overL0(ab, u(31), length(block('L', string, if_(b, br('L', a), a))))),
        product: () => fine(overL0([['a', string]], u(31), let_('p', make([['x', a], ['n', one]]), p => length(field(p, 'x'))))),
        // A field of a product local is a local of its own: it borrows, moves and is dropped alone.
        productField: () => fine(overL0([['a', string]], u(31), let_('p', make([['x', concat(a, a)], ['y', concat(a, a)]]),
            p => let_('d', drop(field(p, 'y')), () => let_('n', length(field(p, 'x')), n => let_('e', drop(field(p, 'x')), () => n)))))),
        // A loop may answer a product of owned values, which the let around it then owns field by field.
        productOut: () => fine(overL0([['a', string]], u(31), let_('r', loop('L', [['s', string, concat(a, a)]], s => make([['x', s], ['n', one]])),
            r => let_('n', length(field(r, 'x')), n => let_('d', drop(field(r, 'x')), () => n))))),
        // The exits of a block agree: each consumes v, and each owns its value.
        exits: () => fine(overL0([own('v', any), ['b', bool]], unit, block('L', unit, if_(b, br('L', drop(get('v'))), drop(get('v')))))),
        exitOwns: () => fine(overL0(cb, string, block('L', string, if_(b, br('L', fromUnit(c)), fromUnit(c))))),
        // A br consumes only what the regions it leaves own: v, alive before the block, is alive after it.
        exitKeeps: () => fine(overL0([own('v', any), ['b', bool]], f64, let_('x', block('L', f64, if_(b, br('L', one), zero)), x => let_('d', drop(get('v')), () => x)))),
        // A path that leaves the function drops what it owns first, and the paths that go on agree.
        early: () => fine(overL0(ab, f64, let_('t', concat(a, a), t =>
            let_('x', if_(b, let_('d', drop(t), () => return_(zero)), one), x =>
                let_('n', float(length(t)), n => let_('e', drop(t), () => add(x, n))))))),
        // A trap abandons what the function owns.
        trap: () => fine(overL0([['c', u(16)]], unit, let_('s', fromUnit(c), () => trap('abandon')))),
        // A loop owns its string: each repeat drops the old one and passes the new one on.
        loopOwns: () => fine(overL0([['c', u(16)], ['k', f64]], string, loop('L', [['s', string, fromUnit(c)], ['i', f64, zero]], (s, i) =>
            if_(lt(i, k), let_('t', concat(s, s), t => let_('d', drop(s), () => next('L', [['s', t], ['i', add(i, one)]]))), s)))),
        // A counted parameter whose first value is copy owns it, so the next value may be owned.
        loopCopyFirst: () => fine(overL0([['a', string], ['k', f64]], any, loop('L', [['x', any, constant('Any', 'null')], ['i', f64, zero]], (x, i) =>
            if_(lt(i, k), let_('t', concat(a, a), t => let_('d', drop(x), () => next('L', [['x', t], ['i', add(i, one)]]))), x)))),
        // The name of an arm that narrows its operand to copy variants is plain, so a parameter that owns its argument takes it.
        matchCopy: () => fine(overL0([['v', any]], unit, match(get('v'), [[['boolean', 'null'], 'b', drop(get('b'))], [null, null, none]]))),
        // A loop borrows a parameter that its first value borrows, and passes the borrow on.
        loopBorrows: () => fine(overL0([['a', string], ['k', f64]], f64, loop('L', [['s', string, a], ['i', f64, zero]], (s, i) =>
            if_(lt(i, k), next('L', [['s', s], ['i', add(i, one)]]), float(length(s)))))),
        // A br may leave several blocks, and a match whose arms all leave completes no more than they do.
        nested: () => fine(overL0([], f64, block('M', f64, block('L', f64, br('M', one))))),
        noArm: () => fine(overL0([['b', bool]], f64, if_(b, trap('yes'), trap('no')))),
        // An arm that never completes is left out of the join, so the arm that moves v agrees with nothing.
        armTraps: () => fine(overL0([own('v', any)], any, match(get('v'), [[['string'], null, get('v')], [null, null, trap('no')]]))),
        variant: () => fine(overL0([], bool, true_)),
        // A constant owns its value: a string that from_unit answers, a dup of a constant, or a float, which is plain.
        // A term borrows a constant, and a function answers a dup of one.
        constants: () => fine(withConstants([
            ['a', { type: string, value: fromUnit(letterA) }],
            ['n', { type: only(any, 'null'), value: dup(constant('Any', 'null')) }],
            ['x', { type: f64, value: one }],
        ], [
            ['f', fn([], string, dup(self('a')))],
            ['g', fn([], u(31), length(self('a')))],
            ['h', fn([], f64, self('x'))],
        ])),
        // A copy value is owned by no one, so a constant may be one.
        constantCopy: () => fine(withConstants([['k', { type: only(any, 'null'), value: constant('Any', 'null') }]])),
        // A string literal is a borrow, as a constant is: a term passes it on, and a function answers a dup of it.
        literals: () => fine(withConstants([['a', { type: string, value: dup(lit(string, 'a')) }]], [
            ['f', fn([], string, concat(lit(string, 'a'), lit(string, '')))],
            ['g', fn([], u(31), let_('s', lit(string, 'abc'), s => length(s)))],
            ['h', fn([], string, dup(lit(string, 'a')))],
        ])),
        // A part that may leave by a br before anything is owned leaves nothing behind, and so does one that the
        // owned values before it are locals around: the br drops them, and the call takes them over after it.
        leaving: {
            first: () => fine(overL0([['c', u(16)]], unit, both(away, fromUnit(c)), [pair])),
            bound: () => fine(overL0([['c', u(16)]], unit, let_('s', fromUnit(c), s => let_('t', block('B', string, let_('d', drop(s), () => return_(none))), t => both(s, t))), [pair])),
        },
        // A call that never returns, and terms that never complete, end the paths they are on.
        never: () => fine(overL0([['x', f64]], f64, call('self', 'g', [get('x')]), [['g', fn([['x', f64]], ['sum', []], trap('g'))]])),
        // A `call_ref` of a code value borrows its arguments and the code.
        callRef: () => fine({
            imports: l0,
            functions: [
                ['sum', fn([['a', f64], ['b', f64]], f64, (a, b) => add(a, b))],
                ['f', fn([['a', f64], ['b', f64]], f64, (a, b) => call_ref(codeOf('sum'), [a, b]))],
            ],
            exports: ['f'],
        }),
        // A `call_ref` that answers never ends the path.
        callRefNever: () => fine({
            imports: l0,
            functions: [
                ['die', fn([], never, trap('die'))],
                ['f', fn([own('v', any)], never, let_('d', drop(get('v')), () => call_ref(codeOf('die'), [])))],
            ],
            exports: ['f'],
        }),
        // A call that answers never may lend an owned local: the lifetime pass drops only what it does not borrow.
        neverLends: () => fine(overL0([own('v', any)], never, call('self', 'die', [get('v')]), [['die', fn([['v', any]], never, trap('die'))]])),
        // A stuck argument of a `call_ref` ends the path before the call.
        callRefStuck: () => fine({
            imports: l0,
            functions: [
                ['id', fn([['a', f64]], f64, a => a)],
                ['f', fn([], f64, call_ref(codeOf('id'), [stuck(f64)]))],
            ],
            exports: ['f'],
        }),
        // An owned result of a `call_ref` is taken over as the function's result.
        callRefOwned: () => fine({
            imports: l0,
            functions: [
                ['box', fn([['a', f64]], any, call('Any', 'from_f64', [get('a')]))],
                ['f', fn([['a', f64]], any, call_ref(codeOf('box'), [get('a')]))],
            ],
            exports: ['f'],
        }),
        // A `call_ref` of a code type with an `own` parameter consumes that argument.
        callRefTake: () => fine({
            imports: l0,
            functions: [
                ['take', fn([own('v', any)], unit, drop(get('v')))],
                ['f', fn([own('v', any)], unit, call_ref(codeOf('take'), [get('v')]))],
            ],
            exports: ['f'],
        }),
        stuck: {
            argument: () => fine(overL0([], u(31), length(stuck(string)))),
            operand: () => fine(overL0([], f64, add(stuck(f64), one))),
            field: () => fine(overL0([], f64, field(make([['x', stuck(f64)]]), 'x'))),
            let: () => fine(overL0([], f64, let_('x', stuck(f64), x => x))),
            match: () => fine(overL0([], f64, if_(stuck(bool), one, zero))),
            first: () => fine(overL0([], f64, loop('L', [['i', f64, stuck(f64)]], i => i))),
            exit: () => fine(overL0([], f64, block('L', f64, br('L', stuck(f64))))),
            repeat: () => fine(overL0([], f64, loop('L', [['i', f64, zero]], () => next('L', [['i', stuck(f64)]])))),
            result: () => fine(overL0([], f64, return_(stuck(f64)))),
            forever: () => fine(overL0([], f64, loop('L', [['i', f64, zero]], i => next('L', [['i', i]])))),
        },
    },
    // One refusal per rule.
    refuse: {
        // A call that answers never, as a throw does, leaves the function: what it owns is consumed first, as a br's regions are.
        // A trap abandons it instead.
        neverLeaves: () => {
            assertEq(why(overL0([own('v', any)], never, call('self', 'die', []), [die])), 'f: die answers never, and v is left over')
            assertEq(why({ imports: l0, functions: [die, ['f', fn([own('v', any)], never, call_ref(codeOf('die'), []))]], exports: ['f'] }), 'f: call_ref answers never, and v is left over')
            assertEq(why(overL0([own('v', any), own('w', any)], never, call('self', 'die', []), [die])), 'f: die answers never, and v, w are left over')
            fine(overL0([own('v', any)], never, trap('abandoned')))
        },
        // A value that `seal` makes is owned, as a call's result is: once taken, it is gone, and a term that only reads it leaves it over.
        sealed: () => {
            const cell = /** @type {const} */ (['sealed', 'T', 'cell', null])
            /** A module that defines `T.cell`, a linear type, with `f`. @type {(f: Fn) => Module} */
            const defining = f => ({
                imports: [],
                defines: { name: 'T', types: [['cell', { variants: ['small'], carrier: 'i64' }]] },
                functions: [['eat', fn([own('v', cell)], cell, v => v)], ['f', f]],
                exports: ['f'],
            })
            fine(defining(fn([['b', u(64)]], cell, b => let_('x', seal(cell, b), x => call('self', 'eat', [x])))))
            assertEq(why(defining(fn([['b', u(64)]], cell, b => let_('x', seal(cell, b), x => let_('y', call('self', 'eat', [x]), () => call('self', 'eat', [x])))))), 'f: x is used after it was consumed')
            assertEq(why(defining(fn([['b', u(64)]], u(64), b => unseal(seal(cell, b))))), 'f: seal answers an owned value that nothing takes over: bind it first')
        },
        // A short box holds no block, so nothing owns one: it may be dropped, kept, only read, given twice, or lent.
        pack: () => {
            fine(packing(fn([], box, () => emptyBox)))
            fine(packing(fn([], u(64), () => unseal(emptyBox))))
            fine(packing(fn([], u(64), () => let_('x', emptyBox, x => unseal(x)))))
            fine(packing(fn([], unit, () => let_('x', emptyBox, x => call('self', 'drop', [release(x)])))))
            fine(packing(fn([], unit, () => let_('x', emptyBox, x => let_('d', call('self', 'drop', [release(x)]), () => call('self', 'drop', [release(x)]))))))
            fine(packing(lends(fn([], box, () => emptyBox))))
            // where one arm owns its value and the other gives a short box, both are taken over
            fine(packing(fn([['b', bool], own('v', box)], box, (b, v) => if_(b, v, let_('d', call('self', 'drop', [release(v)]), () => emptyBox)))))
        },
        // A constant owns its value, which a borrow is not, and its term leaves nothing over.
        constantBorrowed: () => assertEq(why(withConstants([['a', { type: string, value: fromUnit(letterA) }], ['k', { type: string, value: self('a') }]])), 'k: the value is borrowed, and the constant would own it'),
        constantLeft: () => assertEq(why(withConstants([['k', { type: f64, value: leak(one) }]])), 'k: s is left over'),
        // Nothing owns a string literal: not a constant, not the caller, not a drop.
        literalBorrowed: () => assertEq(why(withConstants([['k', { type: string, value: lit(string, 'a') }]])), 'k: the value is borrowed, and the constant would own it'),
        literalResult: () => assertEq(why(overL0([], string, lit(string, 'a'))), 'f: the result is borrowed, and its caller would own it'),
        literalDropped: () => assertEq(why(overL0([], unit, drop(lit(string, 'a')))), "f: Any.drop's v is own, and its argument is borrowed"),
        // A function that answers a constant answers a borrow.
        constantResult: () => assertEq(
            why(withConstants([['a', { type: string, value: fromUnit(letterA) }]], [['f', fn([], string, self('a'))]])),
            'f: the result is borrowed, and its caller would own it',
        ),
        // A refusal inside a term is the term's, wherever the term stands.
        inside: {
            field: () => assertEq(why(overL0([], f64, field(make([['x', leak(one)]]), 'x'))), left),
            operand: () => assertEq(why(overL0([], f64, add(leak(one), one))), left),
            argument: () => assertEq(why(overL0([], unit, call('self', 'g', [leak(one), one]), [['g', fn([['x', f64], ['y', f64]], unit, none)]])), left),
            callRef: () => assertEq(why({
                imports: l0,
                functions: [
                    ['sum', fn([['a', f64], ['b', f64]], f64, (a, b) => add(a, b))],
                    ['f', fn([], f64, call_ref(codeOf('sum'), [leak(one), one]))],
                ],
                exports: ['f'],
            }), left),
            match: () => assertEq(why(overL0([], f64, if_(leak(true_), one, zero))), left),
            payload: () => assertEq(why(overL0([], bool, variant(bool, 'true', leak(none)))), left),
            first: () => assertEq(why(overL0([], f64, loop('L', [['i', f64, leak(one)]], i => i))), left),
            repeat: () => assertEq(why(overL0([], f64, loop('L', [['i', f64, zero]], () => next('L', [['i', leak(one)]])))), left),
            exit: () => assertEq(why(overL0([], f64, block('L', f64, br('L', leak(one))))), left),
            result: () => assertEq(why(overL0([], f64, return_(leak(one)))), left),
        },
        // A br out of a part would leave behind what a part before it gave, owned and not yet taken over.
        stranded: {
            argument: () => assertEq(why(overL0([['c', u(16)]], unit, both(fromUnit(c), away), [pair])), stranded),
            moved: () => assertEq(why(overL0([['c', u(16)]], unit, let_('s', fromUnit(c), s => both(s, away)), [pair])), stranded),
            first: () => assertEq(
                why(overL0([['c', u(16)]], unit, loop('L', [['x', string, fromUnit(c)], ['y', string, away]], (x, y) => both(x, y)), [pair])),
                'f: the first y of loop L may leave before the loop takes the first x over: bind it first',
            ),
            next: () => assertEq(
                why(overL0([['c', u(16)], ['k', f64]], unit, loop('L', [['s', string, fromUnit(c)], ['i', f64, zero]], (s, i) =>
                    if_(lt(i, k), let_('d', drop(s), () => next('L', [['s', fromUnit(c)], ['i', block('B', f64, return_(none))]])), drop(s))))),
                'f: the next i of loop L may leave before the loop takes the next s over: bind it first',
            ),
        },
        // Only an owned value may be consumed.
        borrowedDrop: () => assertEq(why(overL0([['a', string]], unit, drop(a))), "f: Any.drop's v: a is borrowed"),
        borrowedArgument: () => assertEq(why(overL0(ab, unit, drop(if_(b, a, a)))), "f: Any.drop's v is own, and its argument is borrowed"),
        // An owned value is consumed once, and a borrow does not outlive it.
        afterConsume: () => assertEq(
            why(overL0([['c', u(16)]], unit, let_('s', fromUnit(c), s => let_('d', drop(s), () => drop(s))))),
            'f: s is used after it was consumed',
        ),
        callRefAfterTake: () => assertEq(why({
            imports: l0,
            functions: [
                ['take', fn([own('v', any)], unit, drop(get('v')))],
                ['f', fn([own('v', any)], unit, let_('d', call_ref(codeOf('take'), [get('v')]), () => drop(get('v'))))],
            ],
            exports: ['f'],
        }), 'f: v is used after it was consumed'),
        callRefBorrowedOwn: () => assertEq(why({
            imports: l0,
            functions: [
                ['take', fn([own('v', any)], unit, drop(get('v')))],
                ['f', fn([['a', string]], unit, call_ref(codeOf('take'), [a]))],
            ],
            exports: ['f'],
        }), "f: call_ref's own: a is borrowed"),
        callRefBorrowedOwnExpr: () => assertEq(why({
            imports: l0,
            functions: [
                ['take', fn([own('v', any)], unit, drop(get('v')))],
                ['f', fn(ab, unit, call_ref(codeOf('take'), [if_(b, a, a)]))],
            ],
            exports: ['f'],
        }), "f: call_ref's own is own, and its argument is borrowed"),
        callRefStranded: () => assertEq(why({
            imports: l0,
            functions: [
                ['pair', fn([own('x', any), own('y', any)], unit, let_('d', drop(get('x')), () => drop(get('y'))))],
                ['f', fn([['c', u(16)]], unit, call_ref(codeOf('pair'), [fromUnit(c), away]))],
            ],
            exports: ['f'],
        }), 'f: call_ref: the argument of parameter 1 may leave before the call takes that of parameter 0 over: bind it first'),
        callRefLentAndConsumed: () => assertEq(why({
            imports: l0,
            functions: [
                ['g', fn([['x', any], own('y', any)], unit, drop(get('y')))],
                ['f', fn([own('v', any)], unit, call_ref(codeOf('g'), [get('v'), get('v')]))],
            ],
            exports: ['f'],
        }), 'f: call_ref borrows v, which an argument of the call consumes'),
        borrowAfter: () => assertEq(
            why(overL0([['a', string]], u(31), let_('t', concat(a, a), t => match(t, [
                [['string'], 't.s', let_('d', drop(t), () => length(get('t.s')))],
            ])))),
            'f: t.s is used after t, which it borrows, was consumed',
        ),
        lentAndConsumed: () => assertEq(
            why(overL0([own('v', any)], unit, call('self', 'g', [get('v'), get('v')]), [['g', fn([['x', any], own('y', any)], unit, drop(get('y')))]])),
            'f: g borrows v, which an argument of the call consumes',
        ),
        // A value that nothing takes over is bound first.
        temporary: () => assertEq(
            why(overL0([['a', string]], u(31), length(concat(a, a)))),
            'f: String.concat answers an owned value that nothing takes over: bind it first',
        ),
        callRefTemporary: () => assertEq(why({
            imports: l0,
            functions: [
                ['one', fn([], string, fromUnit(letterA))],
                ['f', fn([], u(31), length(call_ref(codeOf('one'), [])))],
            ],
            exports: ['f'],
        }), 'f: call_ref answers an owned value that nothing takes over: bind it first'),
        // A product that a let takes over takes its fields over, so a field moves its local.
        productAfter: () => assertEq(
            why(overL0([['a', string]], u(31), let_('t', concat(a, a), t => let_('p', make([['x', t]]), p => let_('d', drop(t), () => length(field(p, 'x'))))))),
            'f: t is used after it was consumed',
        ),
        // A product that is only read borrows its fields, which no later field may consume.
        productConsumed: () => assertEq(
            why(overL0([['a', string]], u(31), let_('t', concat(a, a), t => length(field(make([['x', t], ['d', drop(t)]]), 'x'))))),
            'f: a product borrows t, which one of its fields consumes',
        ),
        // Each field that a product local owns is consumed by the end of its scope.
        productLeft: () => assertEq(
            why(overL0([['a', string]], f64, let_('p', make([['x', concat(a, a)], ['n', one]]), () => one))),
            'f: p[x] is left over',
        ),
        // A field that may leave the product strands what a field before it owns.
        productStrands: () => assertEq(
            why(overL0([['a', string], ['b', bool]], f64, block('L', f64, let_('p', make([['x', concat(a, a)], ['y', if_(b, br('L', one), one)]]), p => let_('u', drop(field(p, 'x')), () => field(p, 'y')))))),
            'f: a product: the field y may leave before the product takes the field x over: bind it first',
        ),
        // So does a field that may throw.
        productThrows: () => assertEq(
            why(overL0([['a', string], ['b', bool]], f64, let_('p', make([['x', concat(a, a)], ['y', if_(b, throw_(concat(a, a)), one)]]), p => let_('u', drop(field(p, 'x')), () => field(p, 'y'))))),
            'f: a product: the field y may leave before the product takes the field x over: bind it first',
        ),
        // A product local that still owns every field moves whole.
        productWhole: () => fine(overL0([['a', string]], unit, let_('p', make([['x', concat(a, a)], ['y', concat(a, a)]]), p => let_('q', p, q => let_('u', drop(field(q, 'x')), () => drop(field(q, 'y'))))))),
        // So it does with fields that it borrows and plain ones, which move with it as they are.
        productWholeMixed: () => fine(overL0([['a', string]], unit, let_('p', make([['x', concat(a, a)], ['n', one], ['y', a]]), p => let_('q', p, q => drop(field(q, 'x')))))),
        // A field that borrows what was consumed does not move.
        productWholeGone: () => assertEq(
            why(overL0([['a', string]], unit, let_('t', concat(a, a), t => let_('p', make([['x', concat(a, a)], ['y', call('self', 'id', [t])]]), p => let_('d', drop(t), () => let_('q', p, q => drop(field(q, 'x')))))),
                [['id', lends(fn([['x', string]], string, x => x))]])),
            'f: p[y] is used after t, which it borrows, was consumed',
        ),
        // A product local that is read whole lends each field, while each is alive.
        productRead: () => fine(overL0([['a', string]], u(31), let_('p', make([['x', concat(a, a)]]), p => let_('n', length(field(field(make([['in', p]]), 'in'), 'x')), n => let_('d', drop(field(p, 'x')), () => n))))),
        productReadGone: () => assertEq(
            why(overL0([['a', string]], u(31), let_('p', make([['x', concat(a, a)], ['y', concat(a, a)]]), p => let_('d', drop(field(p, 'x')), () => let_('n', length(field(field(make([['in', p]]), 'in'), 'y')), n => let_('e', drop(field(p, 'y')), () => n)))))),
            'f: p[x] is used after it was consumed',
        ),
        // The arms of a match that each give a product give one, whose fields are what the arms' fields are.
        productJoin: () => fine(overL0(ab, unit, let_('p', if_(b, make([['x', concat(a, a)]]), make([['x', concat(a, a)]])), p => drop(field(p, 'x'))))),
        // The arms of a match agree field by field: a field that one owns and another borrows is neither.
        productArms: () => assertEq(
            why(overL0(ab, u(31), let_('p', if_(b, make([['x', concat(a, a)]]), make([['x', a]])), p => length(field(p, 'x'))))),
            'f: one arm of a match owns its value and another borrows it',
        ),
        // A field of a product that is never made has no value to own or to borrow.
        productStuck: () => fine(overL0([], string, field(stuck(['product', [['x', string]]]), 'x'))),
        // The exits of the parts of a term are all the term's: two to one block, to a block that only the second part
        // leaves for, and where the first part leaves for fewer blocks than the second.
        exitsMeet: () => {
            fine(overL0([['b', bool]], f64, block('L', f64, if_(b, br('L', one), br('L', zero)))))
            fine(overL0([['b', bool]], f64, block('A', f64, block('B', f64, add(if_(b, br('A', one), one), if_(b, br('B', zero), one))))))
            fine(overL0([['b', bool]], f64, block('A', f64, block('B', f64, add(if_(b, br('A', one), one), if_(b, br('A', zero), if_(b, br('B', zero), one)))))))
        },
        // The second of two parts is walked from what the first leaves, and no part after one that never completes.
        partsInOrder: () => {
            assertEq(why(overL0([['a', string]], unit, let_('t', concat(a, a), t => both(t, t)), [pair])), 'f: t is used after it was consumed')
            fine(overL0([], f64, field(make([['a', stuck(f64)], ['b', one], ['c', one]]), 'a')))
        },
        // A name that a match, a loop or a function binds is a local's, as a let's is.
        localNames: () => {
            /** @type {string} */
            const message = "f: a local is named p[x], and a name with [ is a field's"
            assertEq(why(overL0([own('v', any)], u(31), match(get('v'), [[['string'], 'p[x]', length(get('p[x]'))], [null, null, lit(u(31), 0n)]]))), message)
            assertEq(why(overL0([], f64, loop('L', [['p[x]', f64, one]], () => one))), message)
            assertEq(why(overL0([['p[x]', f64]], f64, one)), message)
        },
        // Two paths of fields never share a name, whatever their keys hold.
        productPaths: () => assertEq(
            why(overL0([['a', string]], unit, let_('p', make([['x', make([['y', concat(a, a)]])], ['x][y', concat(a, a)]]), p => drop(field(field(p, 'x'), 'y'))))),
            'f: p[\\4:x][y] is left over',
        ),
        // A local's name is not one that a field's may be.
        localName: () => assertEq(why(overL0([], f64, let_('p[x]', one, () => one))), "f: a local is named p[x], and a name with [ is a field's"),
        // Every owned value is consumed by the end of its scope, or of the function.
        leftOver: () => assertEq(why(overL0([['c', u(16)]], f64, let_('s', fromUnit(c), () => one))), 'f: s is left over'),
        ownLeft: () => assertEq(why(overL0([own('v', any), own('w', any)], unit, none)), 'f: v, w are left over'),
        exitLeft: () => assertEq(why(overL0([['c', u(16)]], f64, block('L', f64, let_('s', fromUnit(c), () => br('L', one))))), 'f: s is left over'),
        returnLeft: () => assertEq(why(overL0([['c', u(16)]], f64, let_('s', fromUnit(c), () => return_(one)))), 'f: s is left over'),
        // The function owns a result of a sealed type.
        borrowedResult: () => assertEq(why(overL0([['a', string]], string, a)), 'f: the result is borrowed, and its caller would own it'),
        borrowedReturn: () => assertEq(why(overL0([['a', string]], string, return_(a))), 'f: the result is borrowed, and its caller would own it'),
        // The arms of a match, and the exits of a block, agree.
        arms: () => assertEq(
            why(overL0(cb, unit, let_('s', fromUnit(c), s => if_(b, drop(s), none)))),
            'f: s is consumed on one arm of a match and not on another',
        ),
        armsOwning: () => assertEq(why(overL0(ab, string, if_(b, a, concat(a, a)))), 'f: one arm of a match owns its value and another borrows it'),
        exits: () => assertEq(
            why(overL0(cb, unit, let_('s', fromUnit(c), s => block('L', unit, if_(b, br('L', drop(s)), none))))),
            'f: s is consumed on one exit of block L and not on another',
        ),
        exitsOwning: () => assertEq(
            why(overL0(ab, string, block('L', string, if_(b, br('L', a), concat(a, a))))),
            'f: one exit of block L owns its value and another borrows it',
        ),
        // A loop owns or borrows each parameter, and an iteration leaves what was alive before it.
        loopProduct: () => assertEq(
            why(overL0([['a', string]], f64, loop('L', [['p', ['product', [['s', string]]], make([['s', a]])]], () => one))),
            'f: p of loop L is a product that holds a sealed value: not in this slice',
        ),
        loopFirsts: () => assertEq(
            why(overL0([['a', string]], unit, let_('t', concat(a, a), t => match(t, [
                [['string'], 't.s', loop('L', [['x', string, get('t.s')], ['y', string, t]], (_, y) => drop(y))],
            ])))),
            "f: a parameter of loop L borrows t, which another's first value consumes",
        ),
        loopMoved: () => assertEq(
            why(overL0([['a', string]], unit, let_('t', concat(a, a), t => loop('L', [['s', string, t]], s => let_('d', drop(t), () => drop(s)))))),
            'f: t is used after it was consumed',
        ),
        loopLeft: () => assertEq(why(overL0([['c', u(16)]], f64, loop('L', [['s', string, fromUnit(c)]], () => one))), 'f: s is left over'),
        repeatBorrowed: () => assertEq(
            why(overL0([['a', string], ['c', u(16)], ['k', f64]], unit, loop('L', [['s', string, fromUnit(c)], ['i', f64, zero]], (s, i) =>
                if_(lt(i, k), let_('d', drop(s), () => next('L', [['s', a], ['i', add(i, one)]])), drop(s))))),
            'f: s of loop L is owned, and its next value is borrowed',
        ),
        repeatWider: () => assertEq(
            why(overL0([['a', string], ['k', f64]], f64, let_('t', concat(a, a), t =>
                let_('r', loop('L', [['s', string, a], ['i', f64, zero]], (s, i) =>
                    if_(lt(i, k), next('L', [['s', t], ['i', add(i, one)]]), float(length(s)))), r =>
                    let_('d', drop(t), () => r))))),
            'f: the next s of loop L borrows more than its first value',
        ),
        repeatLeft: () => assertEq(
            why(overL0([['c', u(16)], ['k', f64]], f64, loop('L', [['i', f64, zero]], i =>
                if_(lt(i, k), let_('s', fromUnit(c), () => next('L', [['i', add(i, one)]])), one)))),
            'f: s is left over',
        ),
        repeatConsumed: () => assertEq(
            why(overL0([['c', u(16)], ['k', f64]], unit, let_('s', fromUnit(c), s => loop('L', [['i', f64, zero]], i =>
                if_(lt(i, k), let_('d', drop(s), () => next('L', [['i', add(i, one)]])), drop(s)))))),
            'f: loop L repeats after s was consumed',
        ),
    },
    // `release` takes its operand over, as the drop of a counted type that the module defines does.
    release: () => {
        const cell = sealed('C', 'cell')
        const v = get('v')
        /** `counting`'s hooks and one more function, `f`, in the owned stage. @type {(params: readonly Param[], result: Type, body: Term) => Module} */
        const hooked = (params, result, body) => ({ ...counting, functions: [...counting.functions.filter(([k]) => ['tag', 'dup', 'drop'].includes(k)), ['f', fn(params, result, body)]], exports: [] })
        /** The drop of `x`, as the lifetime pass writes it. @type {(x: Term) => Term} */
        const gone = x => call('self', 'drop', [release(x)])
        fine(hooked([own('v', cell)], unit, gone(v)))
        fine(hooked([own('v', cell)], cell, let_('w', seal(cell, call('self', 'dup', [unseal(v)])), w => let_('d', gone(v), () => w))))
        assertEq(why(hooked([['v', cell]], unit, gone(v))), 'f: release: v is borrowed')
        assertEq(why(hooked([['v', cell]], unit, match(v, [[null, 'w', gone(get('w'))]]))), 'f: release: w is borrowed')
        assertEq(why(hooked([['v', cell]], unit, gone(field(make([['c', v]]), 'c')))), "f: release's operand is borrowed")
        assertEq(why(hooked([own('v', cell)], unit, let_('d', gone(v), () => gone(v)))), 'f: v is used after it was consumed')
        assertEq(why(hooked([own('v', cell)], u(64), let_('d', gone(v), () => unseal(v)))), 'f: v is used after it was consumed')
        assertEq(why(hooked([own('v', cell)], unit, make([]))), 'f: v is left over')
    },

    // A function that lends answers a borrow of what its borrowed arguments lean on, which nothing drops.
    lends: () => {
        const pick = /** @type {const} */ (['pick', lends(fn([['s', string]], string, s => s))])
        /** @type {(s: Term) => Term} */
        const picked = s => call('self', 'pick', [s])
        const v = get('v')
        fine(overL0([['a', string]], u(31), let_('x', picked(a), x => length(x)), [pick]))
        fine(overL0([own('v', string)], u(31), let_('x', picked(v), x => let_('n', length(x), n => let_('d', drop(v), () => n))), [pick]))
        fine(overL0([['a', string]], string, dup(picked(a)), [pick]))
        assertEq(why(overL0([own('v', string)], u(31), let_('x', picked(v), x => let_('d', drop(v), () => length(x))), [pick])), 'f: x is used after v, which it borrows, was consumed')
        assertEq(why(overL0([['a', string]], unit, let_('x', picked(a), x => drop(x)), [pick])), "f: Any.drop's v: x is borrowed")
        assertEq(why(overL0([['a', string]], string, picked(a), [pick])), 'f: the result is borrowed, and its caller would own it')
        // its end borrows its value: an owned one would never be dropped
        assertEq(why(overL0([['c', u(16)]], u(31), lit(u(31), 0n), [['made', lends(fn([['c', u(16)]], string, c => fromUnit(c)))]])), 'made: the result is owned, and the function lends it: its caller would never drop it')
        // a slot function's lend seals the word that a slot holds, which the slot keeps owning
        const cell = sealed('C', 'cell')
        /** `counting`'s hooks over L0's Memory, with more functions, in the owned stage. @type {(fs: Module['functions']) => Module} */
        const plus = fs => ({ ...counting, imports: [memory], functions: [...counting.functions.filter(([k]) => ['tag', 'dup', 'drop'].includes(k)), ...fs], exports: [] })
        const lend = /** @type {const} */ (['lend', slot('lend', lends(fn([['a', u(32)]], cell, p => seal(cell, call('Memory', 'load64', [p])))))])
        fine(plus([lend, ['f', fn([['a', u(32)]], u(64), p => let_('x', call('self', 'lend', [p]), x => unseal(x)))]]))
        assertEq(why(plus([lend, ['f', fn([['a', u(32)]], unit, p => let_('x', call('self', 'lend', [p]), x => call('self', 'drop', [release(x)])))]])), 'f: release: x is borrowed')
        assertEq(why(plus([['copy', slot('lend', lends(fn([['w', cell]], cell, w => seal(cell, call('self', 'dup', [unseal(w)])))))]])), 'copy: the result is owned, and the function lends it: its caller would never drop it')
    },

    // Twenty owned values alive at once, which a row keeps in trees: the same rules, by the same names.
    manyAlive: {
        // The arms consume the same values in another order, and a block's exits agree.
        agree: () => {
            fine(overL0(manyOwned, unit, if_(b, dropping(many, none), dropping(many.toReversed(), none))))
            fine(overL0(manyOwned, unit, let_('r', block('L', unit, if_(b, dropping(many.slice(0, 3), br('L', none)), dropping(many.slice(0, 3).toReversed(), none))), () => dropping(many.slice(3), none))))
            fine(overL0(manyOwned, unit, let_('s', fromUnit(c), s => dropping(many, drop(s)))))
        },
        // One arm leaves a value that the other consumes: the first such value is named, as the arms hold them.
        arms: () => {
            assertEq(why(overL0(manyOwned, unit, if_(b, dropping(many, none), dropping(many.filter(v => v !== 'v7' && v !== 'v12'), let_('r', none, () => dropping(['v12'], none)))))),
                'f: v7 is consumed on one arm of a match and not on another')
            assertEq(why(overL0(manyOwned, unit, let_('r', if_(b, dropping(['v3'], none), none), () => dropping(many, none)))),
                'f: v3 is consumed on one arm of a match and not on another')
            assertEq(why(overL0(manyOwned, unit, if_(b, dropping(many.filter(v => v !== 'v7'), none), dropping(many, none)))),
                'f: v7 is consumed on one arm of a match and not on another')
        },
        exits: () => assertEq(
            why(overL0(manyOwned, unit, let_('r', block('L', unit, if_(b, dropping(['v3'], br('L', none)), none)), () => dropping(many, none)))),
            'f: v3 is consumed on one exit of block L and not on another',
        ),
        // A value made in a block is left over where a `br` leaves the block, and at the function's end.
        left: () => {
            assertEq(why(overL0(manyOwned, unit, let_('r', block('L', unit, let_('s', fromUnit(c), () => br('L', none))), () => dropping(many, none)))), 'f: s is left over')
            assertEq(why(overL0(manyOwned, unit, dropping(many.filter(v => v !== 'v4' && v !== 'v15'), none))), 'f: v4, v15 are left over')
            assertEq(why(overL0(manyOwned, unit, let_('s', fromUnit(c), () => dropping(many, none)))), 'f: s is left over')
        },
        // A loop repeats with what was alive where it began, and with nothing more.
        repeats: () => {
            const i = get('i')
            assertEq(why(overL0(manyOwned, unit, let_('r', loop('L', [['i', f64, zero]], () => if_(lt(i, k), dropping(['v9'], next('L', [['i', add(i, one)]])), none)), () => dropping(many, none)))),
                'f: loop L repeats after v9 was consumed')
            assertEq(why(overL0(manyOwned, unit, let_('r', loop('L', [['i', f64, zero]], () => if_(lt(i, k), let_('s', fromUnit(c), () => next('L', [['i', add(i, one)]])), none)), () => dropping(many, none)))),
                'f: s is left over')
            fine(overL0(manyOwned, unit, let_('r', loop('L', [['i', f64, zero]], () => if_(lt(i, k), next('L', [['i', add(i, one)]]), none)), () => dropping(many, none))))
        },
        // A value is read while it is alive, and a product that took it over leaves it consumed.
        reads: () => {
            assertEq(why(overL0(manyOwned, unit, dropping(many, let_('z', drop(get('v11')), () => none)))), 'f: v11 is used after it was consumed')
            assertEq(why(overL0(manyOwned, unit, let_('q', make([['x', get('v5')]]), q => dropping(many, drop(field(q, 'x')))))), 'f: v5 is used after it was consumed')
        },
    },
}
