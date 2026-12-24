/**
 * Proofs of the lifetime pass: plain IR, the owned stage that the pass
 * writes for it, as text, which the checker takes, and a refusal for each
 * value of a linear type that the pass would have to copy or drop.
 *
 * @import { Fn, Interface, Module, Param, Sealed, Term, Type } from '../types.ts'
 */

import { assertEq, assertError, assertNotNullish, assertOk } from '../../asserts/module.f.js'
import { check } from '../check/module.f.js'
import { any, builder, l0, memory } from '../l0/module.f.js'
import {
    add, as, block, bool, br, call, call_ref, code, code_at, code_bits, codeOf, codeUnit, code_unit_of, constant, countsBits, extractsCodeUnits, f64, field, float, fn, get, hint, if_, int, lends, let_, lit, loop, lt, make, match, n, never, next, only, or,
    own, release, return_, rootMark, seal as sealOf, sealed, signature, slot, throw_, trap, true_, trunc_sat, u, unit, variant,
} from '../module.f.js'
import { print } from '../print/module.f.js'
import { counting, guarded, holding, sealing, sharing, token } from '../testlib.f.js'
import { lifetime } from './module.f.js'

const string = only(any, 'string')

/** @type {Sealed} */
const res = sealed('Lin', 'res')

/**
 * A linear type, which nothing copies or drops: `open` makes a value of it,
 * `peek` borrows one and `close` owns one, `give` owns one and a value of
 * `any`, `it` is a constant of it, and its interface makes its literals.
 * `both` owns two values of `any`.
 *
 * @type {readonly [string, Interface]}
 */
const linear = ['Lin', {
    abi: 'test:lin',
    types: [['res', { variants: ['res'], kind: 'kind', carrier: 'i64', literal: { variant: 'res', module: 'Lin', member: 'make' } }]],
    constants: [['it', res]],
    functions: [
        ['kind', signature([['r', res]], int(0n, 0n))],
        ['open', signature([], res)],
        ['peek', signature([['r', res]], f64)],
        ['close', signature([own('r', res)], unit)],
        ['give', signature([own('r', res), own('v', any)], unit)],
        ['both', signature([own('a', any), own('b', any)], unit)],
    ],
}]

/** A module of one function `f` over L0 and the linear type, and any more functions before it. @type {(params: readonly Param[], result: Type, body: Term, more?: Module['functions']) => Module} */
const module_ = (params, result, body, more = []) => ({
    imports: [...l0, linear],
    functions: [...more, ['f', fn(params, result, body)]],
    exports: ['f'],
})

/** The functions of a module's owned stage, as text, which the checker takes. @type {(m: Module) => string} */
const owned = m => {
    const r = assertOk(lifetime(m))
    assertOk(check(r))
    return print({ imports: [], functions: r.functions, exports: [] })
}

/** @type {(m: Module, lines: readonly string[]) => void} */
const golden = (m, lines) => assertEq(owned(m), lines.map(line => `${line}\n`).join(''))

/** A module over L0 and the linear type of constants and functions, which exports none. @type {(cs: NonNullable<Module['constants']>, fs?: Module['functions']) => Module} */
const withConstants = (cs, fs = []) => ({ imports: [...l0, linear], constants: cs, functions: fs, exports: [] })

/** The constants and the functions of a module's owned stage, as text, which the checker takes. @type {(m: Module, lines: readonly string[]) => void} */
const constantsGolden = (m, lines) => {
    const r = assertOk(lifetime(m))
    assertOk(check(r))
    assertEq(print({ ...r, imports: [] }), lines.map(line => `${line}\n`).join(''))
}

/** A constant of the module. @type {(name: string) => Term} */
const self = name => constant('self', name)

/** @type {(m: Module, message: string) => void} */
const refused = (m, message) => assertEq(assertError(lifetime(m)), message)

/** @type {(a: Term, b: Term) => Term} */
const concat = (a, b) => call('String', 'concat', [a, b])

/** @type {(c: Term) => Term} */
const fromUnit = c => call('String', 'from_unit', [c])

/** @type {(s: Term) => Term} */
const length = s => call('String', 'length', [s])

const open = call('Lin', 'open', [])

/** @type {(r: Term) => Term} */
const peek = r => call('Lin', 'peek', [r])

/** @type {(r: Term) => Term} */
const close = r => call('Lin', 'close', [r])

const a = get('a')
const b = get('b')
const c = get('c')
const k = get('k')
const x = get('x')
const one = lit(f64, 1)
const zero = lit(f64, 0)
const none = make([])
const letterA = lit(u(16), 0x61n)

/** @type {(x: Term, y: Term) => Term} */
const both = (x, y) => call('Lin', 'both', [x, y])

/** Containers' `begin_array` of `k` items. @type {(k: Term) => Term} */
const begin = k => call('Containers', 'begin_array', [k])

/** Containers' `push` of `v` onto `b`, which gives `b` back. @type {(b: Term, v: Term) => Term} */
const push = (b, v) => call('Containers', 'push', [b, v])

/** Containers' `seal` of `b`. @type {(b: Term) => Term} */
const seal = b => call('Containers', 'seal', [b])

/** A string literal, which the pass copies where a push takes it over. */
const letters = lit(string, 'ab')

/** A string that is never made: its block leaves the function first. */
const away = block('B', string, return_(none))

/** A term that the pass refuses: a value of the linear type that is left over. @type {(name: string) => Term} */
const left = name => let_(name, open, r => peek(r))

/** The refusal of `left(name)`. @type {(name: string) => string} */
const leftOver = name => `f: ${name} is left over, and res is linear: nothing drops it`

/** A token of `token`, the interface of a resource that knows nothing of L0. */
const tok = sealed('Token', 'res')

/** A module of one function `f` that imports `token` alone. @type {(params: readonly Param[], result: Type, body: Term) => Module} */
const alone = (params, result, body) => ({ imports: [token], functions: [['f', fn(params, result, body)]], exports: [] })

/** @type {Term} */
const opens = call('Token', 'open', [])

/** @type {(r: Term) => Term} */
const closes = r => call('Token', 'close', [r])

/** A sum that holds a token or nothing. @type {Type} */
const maybeToken = ['sum', [['none', unit], ['some', tok]]]

export const proof = {
    // A guarded constant stays guarded.
    guarded: () => assertEq((assertOk(lifetime(guarded)).constants ?? []).map(([k, c]) => `${k}${c.guarded === true ? '!' : ''}`).join(), 'c,d,j,k!'),
    // A guarded constant's read keeps its place among a call's arguments: a later one that leaves a block is
    // bound after it, so the read, which may trap before `init` evaluates the constant, still comes first.
    guardedOrder: () => assertEq(print(assertOk(lifetime({
        imports: [],
        constants: [
            ['j', { type: f64, value: block('out', f64, call('self', 'ignore', [constant('self', 'k'), block('arg', f64, br('out', one))])) }],
            ['k', { type: f64, value: add(one, one), guarded: true }],
        ],
        functions: [
            ['ignore', fn([['x', f64], ['y', f64]], f64, () => one)],
            ['readJ', fn([], f64, constant('self', 'j'))],
        ],
        exports: ['readJ'],
    }))).split('\n').slice(0, 4).join('\n'), [
        'const j: f64 =',
        '    block out: f64',
        '        let $0 = self.k',
        '        let $1 =',
    ].join('\n')),
    // `code_at` keeps the code type that it makes, so the owned stage checks as the plain one does.
    codeAt: () => {
        const unary = code([], f64)
        const m = assertOk(lifetime({
            imports: [],
            defines: { name: 'T', types: [['small', { variants: ['a'], carrier: 'i32' }]] },
            functions: [
                ['f', fn([], f64, call_ref(code_at(unary, code_bits(codeOf('g'))), []))],
                ['g', fn([], f64, lit(f64, 1))],
            ],
            exports: ['f'],
        }))
        assertOk(check(m))
        assertEq(print(m).includes('code_at(code([], f64), code_bits(code(g)))'), true)
    },
    // A never `call_ref` of a code that `code_at` makes holds the index before the drops,
    // and makes the code again in the call, so the owned stage still checks.
    codeAtNever: () => {
        const m = assertOk(lifetime({
            imports: l0,
            defines: { name: 'T', types: [['small', { variants: ['a'], carrier: 'i32' }]] },
            functions: [
                ['f', fn([own('v', any)], never, () => call_ref(code_at(code([], never), code_bits(codeOf('g'))), []))],
                ['g', fn([], never, trap('g'))],
            ],
            exports: ['f'],
        }))
        assertOk(check(m))
        assertEq(print(m).includes('call_ref(code_at(code([], never), $'), true)
    },
    // The same for a code that `code_at` makes and gives to an import that answers never.
    codeAtToImport: () => {
        const unary = code([], f64)
        const die = /** @type {const} */ (['Die', { abi: 'test:die', types: [], constants: [], functions: [['die', { ...signature([['borrow', unary]], never), fails: true }]] }])
        const m = assertOk(lifetime({
            imports: [...l0, die],
            defines: { name: 'T', types: [['small', { variants: ['a'], carrier: 'i32' }]] },
            functions: [
                ['f', fn([own('v', any)], never, () => call('Die', 'die', [code_at(unary, code_bits(codeOf('g')))]))],
                ['g', fn([], f64, lit(f64, 1))],
            ],
            exports: ['f'],
        }))
        assertOk(check(m))
        assertEq(print(m).includes('Die.die(code_at(code([], f64), $'), true)
    },
    // A `call_ref` of a code that `code_at` makes, whose argument may leave the function, binds the index
    // before the argument, not the code, so the owned stage still checks.
    codeAtSettled: () => {
        const unary = code([['borrow', f64]], f64)
        const m = assertOk(lifetime({
            imports: [],
            defines: { name: 'T', types: [['small', { variants: ['a'], carrier: 'i32' }]] },
            functions: [
                ['f', fn([['b', bool]], f64, b => call_ref(code_at(unary, code_bits(codeOf('g'))), [if_(b, return_(lit(f64, 0)), lit(f64, 1))]))],
                ['g', fn([['x', f64]], f64, x => x)],
            ],
            exports: ['f'],
        }))
        assertOk(check(m))
        assertEq(print(m).includes('call_ref(code_at(code([f64], f64), $0), $1)'), true)
    },
    // A function's inline hint stays, for the emitter, which copies a hook hinted `always`.
    hint: () => {
        const m = assertOk(lifetime({ imports: [], functions: [['f', hint({ inline: 'never' }, fn([['x', f64]], f64, x => x))], ['g', fn([['x', f64]], f64, x => x)]], exports: ['f', 'g'] }))
        assertEq(m.functions.map(([k, f]) => `${k}:${f.inline}`).join(' '), 'f:never g:undefined')
    },
    // An extractsCodeUnits mark stays, so the owned-stage check still accepts code_unit_of of a non-literal.
    extractsCodeUnits: () => {
        /** @type {Module} */
        const plain = {
            imports: [],
            functions: [['f', extractsCodeUnits(fn([['x', u(16)]], codeUnit, x => code_unit_of(x)))]],
            exports: [],
        }
        const owned = assertOk(lifetime(plain))
        assertEq(assertNotNullish(owned.functions[0])[1].extractsCodeUnits, true)
        assertOk(check(owned))
    },
    // `as` keeps the type that it opens to, so the owned-stage check still accepts a widen.
    as: () => {
        /** @type {Module} */
        const plain = {
            imports: [],
            functions: [['f', fn([], u(64), () => as(u(64), n(1n)))]],
            exports: [],
        }
        const owned = assertOk(lifetime(plain))
        assertOk(check(owned))
        assertEq(print(owned).includes('as(u(64), 1)'), true)
    },
    // A slot function's mark stays, and its store takes the value that it releases over: an owned `v` moves into the
    // word, and a borrowed one is copied there, so the caller keeps its own.
    slot: () => {
        const cell = sealed('C', 'cell')
        /** `counting`, importing L0's Memory, with one more function, `f`, a slot function that stores `v`. @type {(v: Param) => Module} */
        const storing = v => ({
            ...counting,
            imports: [memory],
            functions: [...counting.functions, ['f', slot('store', fn([['a', u(32)], v], unit, (a, x) => call('Memory', 'store64', [a, release(x)])))]],
        })
        /** `f` after the pass: its mark and its body. @type {(m: Module) => string} */
        const after = m => {
            const r = assertOk(lifetime(m))
            assertOk(check(r))
            const f = assertNotNullish(r.functions.at(-1))[1]
            return `${f.slot} ${print({ imports: [], functions: [['f', f]], exports: [] })}`
        }
        assertEq(after(storing(own('v', cell))), 'store fn f(a: u(32), own v: cell) -> unit =\n    Memory.store64(a, release(v))\n')
        assertEq(after(storing(['v', cell])), 'store fn f(a: u(32), v: cell) -> unit =\n    Memory.store64(a, release(seal(cell, dup(unseal(v)))))\n')
        // a function of the Heap's root table keeps its mark too, which a slot function's forms read
        const parked = assertOk(lifetime({ imports: [], functions: [['parked', rootMark('parked', fn([['h', u(32)]], u(64), () => lit(u(64), 0n)))]], exports: [] }))
        assertEq(assertNotNullish(parked.functions[0])[1].root, 'parked')
    },
    // What the pass writes, which the checker takes.
    accept: {
        // Both arguments of concat borrow, and the caller owns its result, so nothing is copied or dropped.
        borrows: () => golden(module_([['a', string]], string, concat(a, a)), [
            'fn f(a: any.only(string)) -> any.only(string) =',
            '    String.concat(a, a)',
        ]),
        // A local moves at its last use, where its context takes it over.
        moved: () => golden(module_([['c', u(16)]], string, let_('s', fromUnit(c), s => s)), [
            'fn f(c: u(16)) -> any.only(string) =',
            '    let s = String.from_unit(c)',
            '    s',
        ]),
        // A local that its scope still owns where it ends is dropped there, after the scope's value.
        dropped: () => golden(module_([['c', u(16)]], u(31), let_('s', fromUnit(c), s => length(s))), [
            'fn f(c: u(16)) -> u(31) =',
            '    let s = String.from_unit(c)',
            '    let $0 = String.length(s)',
            '    let $1 = Any.drop(s)',
            '    $0',
        ]),
        // A use that takes a local over before its last use is a copy, and each copy is dropped where its scope ends.
        copied: () => golden(module_([['c', u(16)]], string, let_('s', fromUnit(c), s => let_('t', s, t => concat(s, t)))), [
            'fn f(c: u(16)) -> any.only(string) =',
            '    let s = String.from_unit(c)',
            '    let $2 =',
            '        let t = Any.dup(s)',
            '        let $0 = String.concat(s, t)',
            '        let $1 = Any.drop(t)',
            '        $0',
            '    let $3 = Any.drop(s)',
            '    $2',
        ]),
        // A parameter that owns its argument takes a borrow as a copy, and the callee drops what it does not give away.
        ownParam: () => golden(module_([['a', string]], unit, call('self', 'g', [a]), [['g', fn([own('v', any)], unit, none)]]), [
            'fn g(own v: any) -> unit =',
            '    let $0 = {}',
            '    let $1 = Any.drop(v)',
            '    $0',
            '',
            'fn f(a: any.only(string)) -> unit =',
            '    g(Any.dup(a))',
        ]),
        // A value of Any's copy variants, here `undefined`, `null` and `boolean`, needs no copy and no drop: a parameter that
        // owns one gives it to two parameters that own theirs, and one that its callee does not give away is not dropped.
        copyVariants: () => golden(module_([own('b', only(any, 'boolean', 'null'))], unit, call('Lin', 'both', [get('b'), get('b')]), [['g', fn([own('v', only(any, 'undefined'))], unit, none)]]), [
            'fn g(own v: any.only(undefined)) -> unit =',
            '    {}',
            '',
            'fn f(own b: any.only(boolean, null)) -> unit =',
            '    Lin.both(b, b)',
        ]),
        // An arm that narrows a counted operand to copy variants names a copy value, which needs no copy either.
        copyArm: () => golden(module_([['v', any]], unit, match(get('v'), [[['boolean'], 'b', call('Lin', 'both', [get('b'), get('b')])], [null, null, none]])), [
            'fn f(v: any) -> unit =',
            '    match v',
            '      boolean as b =>',
            '        Lin.both(b, b)',
            '      else =>',
            '        {}',
        ]),
        // A `call_ref` of a `code` value is an indirect call; nothing is counted for the code itself.
        callRef: () => golden({
            imports: l0,
            functions: [
                ['sum', fn([['a', f64], ['b', f64]], f64, (a, b) => add(a, b))],
                ['f', fn([['a', f64], ['b', f64]], f64, (a, b) => call_ref(codeOf('sum'), [a, b]))],
            ],
            exports: ['f'],
        }, [
            'fn sum(a: f64, b: f64) -> f64 =',
            '    add(a, b)',
            '',
            'fn f(a: f64, b: f64) -> f64 =',
            '    call_ref(code(sum), a, b)',
        ]),
        // A `call_ref` that answers never drops what the function owns first.
        callRefNever: () => golden({
            imports: l0,
            functions: [
                ['die', fn([], never, trap('die'))],
                ['f', fn([own('v', any)], never, call_ref(codeOf('die'), []))],
            ],
            exports: ['f'],
        }, [
            'fn die() -> never =',
            "    trap('die')",
            '',
            'fn f(own v: any) -> never =',
            '    let $0 = Any.drop(v)',
            '    call_ref(code(die))',
        ]),
        // A never `call_ref` keeps what it borrows; a non-value argument is bound first.
        callRefNeverLends: () => golden(module_([own('v', any), ['a', string]], never, let_('t', concat(a, a), t => call_ref(codeOf('die'), [t])),
            [['die', fn([['x', any]], never, x => throw_(x))]]), [
            'fn die(x: any) -> never =',
            '    Functions.throw(Any.dup(x))',
            '',
            'fn f(own v: any, a: any.only(string)) -> never =',
            '    let t = String.concat(a, a)',
            '    let $0 = Any.drop(v)',
            '    call_ref(code(die), t)',
        ]),
        // A never `call_ref` whose argument is not a value binds it before the drops.
        callRefNeverExpr: () => golden({
            imports: l0,
            functions: [
                ['die', fn([['x', f64]], never, () => trap('die'))],
                ['f', fn([own('v', any), ['a', f64]], never, (v, a) => call_ref(codeOf('die'), [add(a, a)]))],
            ],
            exports: ['f'],
        }, [
            'fn die(x: f64) -> never =',
            "    trap('die')",
            '',
            'fn f(own v: any, a: f64) -> never =',
            '    let $0 = add(a, a)',
            '    let $1 = Any.drop(v)',
            '    call_ref(code(die), $0)',
        ]),
        // A `call_ref` of a sealed borrow that is not already a value names that temporary.
        callRefTemporary: () => golden(module_([['c', u(16)]], u(31), call_ref(codeOf('len'), [fromUnit(c)]),
            [['len', fn([['s', string]], u(31), s => length(s))]]), [
            'fn len(s: any.only(string)) -> u(31) =',
            '    String.length(s)',
            '',
            'fn f(c: u(16)) -> u(31) =',
            '    let $0 = String.from_unit(c)',
            '    let $1 = call_ref(code(len), $0)',
            '    let $2 = Any.drop($0)',
            '    $1',
        ]),
        // A `call_ref` nested as a borrowed argument reads through `free`.
        callRefNested: () => golden({
            imports: l0,
            functions: [
                ['sum', fn([['a', f64], ['b', f64]], f64, (a, b) => add(a, b))],
                ['id', fn([['x', f64]], f64, x => x)],
                ['f', fn([['a', f64], ['b', f64]], f64, (a, b) => call('self', 'id', [call_ref(codeOf('sum'), [a, b])]))],
            ],
            exports: ['f'],
        }, [
            'fn sum(a: f64, b: f64) -> f64 =',
            '    add(a, b)',
            '',
            'fn id(x: f64) -> f64 =',
            '    x',
            '',
            'fn f(a: f64, b: f64) -> f64 =',
            '    id(call_ref(code(sum), a, b))',
        ]),
        // The callee is done before the arguments, so a trapping callee never runs an argument's effect.
        callRefCalleeFirst: () => golden(module_([['c', u(16)]], u(31), call_ref(call('self', 'pick', [true_]), [fromUnit(c)]), [
            ['len', fn([['s', string]], u(31), s => length(s))],
            ['pick', fn([['b', bool]], code([['borrow', string]], u(31)), b => if_(b, trap('no'), codeOf('len')))],
        ]), [
            'fn len(s: any.only(string)) -> u(31) =',
            '    String.length(s)',
            '',
            'fn pick(b: bool) -> code([any.only(string)], u(31)) =',
            "    if b then trap('no') else code(len)",
            '',
            'fn f(c: u(16)) -> u(31) =',
            '    let $0 = pick(true)',
            '    let $1 = String.from_unit(c)',
            '    let $2 = call_ref($0, $1)',
            '    let $3 = Any.drop($1)',
            '    $2',
        ]),
        // A match lends its operand to its arms, so the function drops it after the match's value.
        lends: () => golden(module_([own('v', any)], u(31), match(get('v'), [[['string'], 's', length(get('s'))], [null, null, lit(u(31), 0n)]])), [
            'fn f(own v: any) -> u(31) =',
            '    let $0 =',
            '        match v',
            '          string as s =>',
            '            String.length(s)',
            '          else =>',
            '            0 as u(31)',
            '    let $1 = Any.drop(v)',
            '    $0',
        ]),
        // What one arm of a match consumes, each other arm drops.
        arms: () => golden(module_([own('v', any), ['b', bool]], any, if_(b, get('v'), fromUnit(letterA))), [
            'fn f(own v: any, b: bool) -> any =',
            '    if b',
            '    then',
            '        v',
            '    else',
            '        let $0 = String.from_unit(97 as u(16))',
            '        let $1 = Any.drop(v)',
            '        $0',
        ]),
        // An arm that names no operand borrows nothing of it, so it moves what the operand read: here the arms of an if, whose condition reads s.
        condition: () => golden(module_([['a', string]], string, let_('s', concat(a, a), s => if_(lt(lit(u(31), 2n), length(s)), s, a))), [
            'fn f(a: any.only(string)) -> any.only(string) =',
            '    let s = String.concat(a, a)',
            '    if lt(2 as u(31), String.length(s))',
            '    then',
            '        s',
            '    else',
            '        let $0 = Any.dup(a)',
            '        let $1 = Any.drop(s)',
            '        $0',
        ]),
        // A temporary that a call only borrows gets a name, which its scope drops, and so does every argument before it that does something.
        temporaries: () => golden(module_([['c', u(16)], ['x', f64]], f64, call('self', 'g', [add(x, one), fromUnit(c), x]), [['g', fn([['y', f64], ['s', string], ['z', f64]], f64, get('y'))]]), [
            'fn g(y: f64, s: any.only(string), z: f64) -> f64 =',
            '    y',
            '',
            'fn f(c: u(16), x: f64) -> f64 =',
            '    let $0 = add(x, 1.0 as f64)',
            '    let $1 = String.from_unit(c)',
            '    let $2 = g($0, $1, x)',
            '    let $3 = Any.drop($1)',
            '    $2',
        ]),
        // So does the operand of a match.
        operand: () => golden(module_([['c', u(16)]], u(31), match(fromUnit(c), [[['string'], 's', length(get('s'))]])), [
            'fn f(c: u(16)) -> u(31) =',
            '    let $0 = String.from_unit(c)',
            '    let $1 =',
            '        match $0',
            '          string as s =>',
            '            String.length(s)',
            '    let $2 = Any.drop($0)',
            '    $1',
        ]),
        // A loop owns its string, which a repeat moves and the last iteration gives as the result.
        loop: () => golden(module_([['a', string], ['k', f64]], string, loop('L', [['s', string, concat(a, a)], ['i', f64, one]], (s, i) =>
            if_(lt(i, k), let_('t', concat(s, s), t => next('L', [['s', t], ['i', add(i, one)]])), s))), [
            'fn f(a: any.only(string), k: f64) -> any.only(string) =',
            '    loop L (s: any.only(string) = String.concat(a, a), i: f64 = 1.0 as f64)',
            '        if lt(i, k)',
            '        then',
            '            let t = String.concat(s, s)',
            '            let $0 = add(i, 1.0 as f64)',
            '            let $1 = Any.drop(s)',
            '            br L { s: t, i: $0 }',
            '        else',
            '            s',
        ]),
        // A counted parameter whose first value is copy owns it, so a later iteration may give it a counted value.
        copyFirst: () => golden(module_([['a', string], ['k', f64]], any, loop('L', [['x', any, constant('Any', 'null')], ['i', f64, one]], (x, i) =>
            if_(lt(i, k), next('L', [['x', concat(a, a)], ['i', add(i, one)]]), x))), [
            'fn f(a: any.only(string), k: f64) -> any =',
            '    loop L (x: any = Any.null, i: f64 = 1.0 as f64)',
            '        if lt(i, k)',
            '        then',
            '            let $0 = String.concat(a, a)',
            '            let $1 = add(i, 1.0 as f64)',
            '            let $2 = Any.drop(x)',
            '            br L { x: $0, i: $1 }',
            '        else',
            '            x',
        ]),
        // A path that leaves the function early drops what it owns first, after its value.
        early: () => golden(module_([['a', string], ['b', bool]], f64, let_('t', concat(a, a), t =>
            let_('x', if_(b, return_(zero), one), x => add(x, float(length(t)))))), [
            'fn f(a: any.only(string), b: bool) -> f64 =',
            '    let t = String.concat(a, a)',
            '    let $1 =',
            '        let x =',
            '            if b',
            '            then',
            '                let $0 = Any.drop(t)',
            '                return 0.0 as f64',
            '            else',
            '                1.0 as f64',
            '        add(x, float(String.length(t)))',
            '    let $2 = Any.drop(t)',
            '    $1',
        ]),
        // A br to a block drops what the block owns, and a br that gives a local moves it.
        exit: () => golden(module_([['c', u(16)], ['b', bool]], f64, block('L', f64, let_('s', fromUnit(c), s => if_(b, br('L', zero), float(length(s)))))), [
            'fn f(c: u(16), b: bool) -> f64 =',
            '    block L: f64',
            '        let s = String.from_unit(c)',
            '        let $1 =',
            '            if b',
            '            then',
            '                let $0 = Any.drop(s)',
            '                br L 0.0 as f64',
            '            else',
            '                float(String.length(s))',
            '        let $2 = Any.drop(s)',
            '        $1',
        ]),
        exitMoves: () => golden(module_([['c', u(16)], ['b', bool]], string, block('L', string, let_('s', fromUnit(c), s => if_(b, br('L', s), concat(s, s))))), [
            'fn f(c: u(16), b: bool) -> any.only(string) =',
            '    block L: any.only(string)',
            '        let s = String.from_unit(c)',
            '        let $0 = if b then br L s else String.concat(s, s)',
            '        let $1 = Any.drop(s)',
            '        $0',
        ]),
        // Inside a block, the locals around it are lent, so a use that takes one over copies it.
        lent: () => golden(module_([['c', u(16)]], string, let_('s', fromUnit(c), s => block('L', string, s))), [
            'fn f(c: u(16)) -> any.only(string) =',
            '    let s = String.from_unit(c)',
            '    let $0 =',
            '        block L: any.only(string)',
            '            Any.dup(s)',
            '    let $1 = Any.drop(s)',
            '    $0',
        ]),
        // A br out of a loop drops what the loop and the regions around it own, and a loop that never ends drops nothing after it.
        out: () => golden(module_([['c', u(16)], ['k', f64]], f64, let_('s', fromUnit(c), s => loop('L', [['t', string, concat(s, s)], ['i', f64, zero]], (t, i) =>
            if_(lt(i, k), next('L', [['t', t], ['i', add(i, one)]]), return_(float(length(t))))))), [
            'fn f(c: u(16), k: f64) -> f64 =',
            '    let s = String.from_unit(c)',
            '    loop L (t: any.only(string) = String.concat(s, s), i: f64 = 0.0 as f64)',
            '        if lt(i, k)',
            '        then',
            '            br L { t: t, i: add(i, 1.0 as f64) }',
            '        else',
            '            let $0 = float(String.length(t))',
            '            let $1 = Any.drop(t)',
            '            let $2 = Any.drop(s)',
            '            return $0',
        ]),
        // A product takes its fields over: a local still read after it is copied into it, and the product's field is dropped where its scope ends.
        leans: () => golden(module_([['c', u(16)]], string, let_('s', fromUnit(c), s => let_('p', make([['x', s]]), p => let_('t', s, t => concat(t, field(p, 'x')))))), [
            'fn f(c: u(16)) -> any.only(string) =',
            '    let s = String.from_unit(c)',
            '    let p = { x: Any.dup(s) }',
            '    let $2 =',
            '        let t = s',
            '        let $0 = String.concat(t, p.x)',
            '        let $1 = Any.drop(t)',
            '        $0',
            '    let $3 = Any.drop(p.x)',
            '    $2',
        ]),
        // A field that may leave the product: what the fields before it own is in locals, which the br drops.
        fieldLeaves: () => golden(module_([['c', u(16)], ['b', bool]], f64, block('L', f64, let_('p', make([['x', fromUnit(c)], ['y', if_(b, br('L', one), one)]]), p => field(p, 'y')))), [
            'fn f(c: u(16), b: bool) -> f64 =',
            '    block L: f64',
            '        let p =',
            '            let $0 = String.from_unit(c)',
            '            let $1 =',
            '                if b',
            '                then',
            '                    let $2 = Any.drop($0)',
            '                    br L 1.0 as f64',
            '                else',
            '                    1.0 as f64',
            '            { x: $0, y: $1 }',
            '        let $3 = p.y',
            '        let $4 = Any.drop(p.x)',
            '        $3',
        ]),
        // A product that is computed where its field is read is bound to a local first, which takes it over, so the
        // field is read from a local and moves out of it at its last use.
        projected: () => golden(module_([['s', string], ['b', bool]], string, let_('p', make([['inner', make([['s', get('s')]])]]), p => let_('q', field(if_(b, p, p), 'inner'), q => field(q, 's')))), [
            'fn f(s: any.only(string), b: bool) -> any.only(string) =',
            '    let p = { inner: { s: Any.dup(s) } }',
            '    let q =',
            '        let $0 = if b then p else p',
            '        $0.inner',
            '    q.s',
        ]),
        borrowedWhole: () => golden(module_([['s', string], ['b', bool]], string, let_('p', make([['inner', make([['s', get('s')]])]]), p => let_('q', field(if_(b, p, p), 'inner'), q => let_('r', make([['a', q]]), r => field(field(r, 'a'), 's'))))), [
            'fn f(s: any.only(string), b: bool) -> any.only(string) =',
            '    let p = { inner: { s: Any.dup(s) } }',
            '    let q =',
            '        let $0 = if b then p else p',
            '        $0.inner',
            '    let r = { a: q }',
            '    r.a.s',
        ]),
        // A call that answers never borrows a field of such a product, and nothing that it reads is dropped before it.
        borrowedThrows: () => golden(module_([['c', u(16)], ['b', bool]], never, let_('s', fromUnit(c), s => let_('p', make([['inner', make([['s', s]])]]), p => let_('q', field(if_(b, p, p), 'inner'), q => call('self', 'die', [field(q, 's')])))),
            [['die', fn([['x', string]], never, x => throw_(x))]]), [
            'fn die(x: any.only(string)) -> never =',
            '    Functions.throw(Any.dup(x))',
            '',
            'fn f(c: u(16), b: bool) -> never =',
            '    let s = String.from_unit(c)',
            '    let p = { inner: { s: s } }',
            '    let q =',
            '        let $0 = if b then p else p',
            '        $0.inner',
            '    die(q.s)',
        ]),
        // Another field of the computed product, which nothing reads, is dropped where the field is read.
        borrowedSibling: () => golden(module_([['c', u(16)], ['b', bool]], never, let_('s', fromUnit(c), s => let_('p', make([['inner', make([['s', s]])], ['extra', fromUnit(c)]]), p => let_('q', field(if_(b, p, p), 'inner'), q => call('self', 'die', [field(q, 's')])))),
            [['die', fn([['x', string]], never, x => throw_(x))]]), [
            'fn die(x: any.only(string)) -> never =',
            '    Functions.throw(Any.dup(x))',
            '',
            'fn f(c: u(16), b: bool) -> never =',
            '    let s = String.from_unit(c)',
            '    let p = { inner: { s: s }, extra: String.from_unit(c) }',
            '    let q =',
            '        let $0 = if b then p else p',
            '        let $1 = $0.inner',
            '        let $2 = Any.drop($0.extra)',
            '        $1',
            '    die(q.s)',
        ]),
        // So it is for a block, whose value is its body's or what a `br` leaves it with: each gives a copy of the product.
        borrowedBlock: () => golden(module_([['c', u(16)], ['b', bool]], never, let_('s', fromUnit(c), s => let_('p', make([['inner', make([['s', s]])], ['extra', fromUnit(c)]]), p => let_('q', field(block('L', ['product', [['inner', ['product', [['s', string]]]], ['extra', string]]], if_(b, br('L', p), p)), 'inner'), q => call('self', 'die', [field(q, 's')])))),
            [['die', fn([['x', string]], never, x => throw_(x))]]), [
            'fn die(x: any.only(string)) -> never =',
            '    Functions.throw(Any.dup(x))',
            '',
            'fn f(c: u(16), b: bool) -> never =',
            '    let s = String.from_unit(c)',
            '    let p = { inner: { s: s }, extra: String.from_unit(c) }',
            '    let q =',
            '        let $0 =',
            '            block L: { inner: { s: any.only(string) }, extra: any.only(string) }',
            '                if b then br L { inner: { s: Any.dup(p.inner.s) }, extra: Any.dup(p.extra) } else { inner: { s: Any.dup(p.inner.s) }, extra: Any.dup(p.extra) }',
            '        let $1 = $0.inner',
            '        let $2 = Any.drop($0.extra)',
            '        $1',
            '    let $3 = q.s',
            '    let $4 = Any.drop(p.inner.s)',
            '    let $5 = Any.drop(p.extra)',
            '    die($3)',
        ]),
        // A borrow of a borrow leans on what the first leans on.
        borrowOfBorrow: () => golden(module_([['a', string], ['b', bool]], u(31), let_('q', if_(b, a, a), q => let_('r', q, r => length(r)))), [
            'fn f(a: any.only(string), b: bool) -> u(31) =',
            '    let q = if b then a else a',
            '    let r = q',
            '    String.length(r)',
        ]),
        // A borrow that a call lends leans on all that the call reads, a field of a plain product among it.
        borrowOfPlain: () => golden(module_([['a', string], ['k', f64]], u(31), let_('p', make([['a', get('k')]]), p => let_('x', call('self', 'pick', [a, field(p, 'a')]), x => length(x))),
            [['pick', lends(fn([['s', string], ['n', f64]], string, s => s))]]), [
            'fn pick(s: any.only(string), n: f64) -> any.only(string) =',
            '    s',
            '',
            'fn f(a: any.only(string), k: f64) -> u(31) =',
            '    let p = { a: k }',
            '    let x = pick(a, p.a)',
            '    String.length(x)',
        ]),
        // An owned local that a borrow leans on is live while the borrow is read: a taker before that takes a copy.
        borrowKeeps: () => golden(module_([['c', u(16)], ['k', f64]], u(31), let_('t', fromUnit(c), t => let_('x', call('self', 'pick', [t, get('k')]), x => let_('d', call('Any', 'drop', [t]), () => length(x)))),
            [['pick', lends(fn([['s', string], ['n', f64]], string, s => s))]]), [
            'fn pick(s: any.only(string), n: f64) -> any.only(string) =',
            '    s',
            '',
            'fn f(c: u(16), k: f64) -> u(31) =',
            '    let t = String.from_unit(c)',
            '    let $0 =',
            '        let x = pick(t, k)',
            '        let d = Any.drop(Any.dup(t))',
            '        String.length(x)',
            '    let $1 = Any.drop(t)',
            '    $0',
        ]),
        // A borrow of a borrow keeps what the first leans on live, as the first does.
        borrowOfBorrowKeeps: () => golden(module_([['c', u(16)], ['k', f64]], u(31), let_('t', fromUnit(c), t => let_('x', call('self', 'pick', [t, get('k')]), x => let_('y', x, y => let_('d', call('Any', 'drop', [t]), () => length(y))))),
            [['pick', lends(fn([['s', string], ['n', f64]], string, s => s))]]), [
            'fn pick(s: any.only(string), n: f64) -> any.only(string) =',
            '    s',
            '',
            'fn f(c: u(16), k: f64) -> u(31) =',
            '    let t = String.from_unit(c)',
            '    let $0 =',
            '        let x = pick(t, k)',
            '        let y = x',
            '        let d = Any.drop(Any.dup(t))',
            '        String.length(y)',
            '    let $1 = Any.drop(t)',
            '    $0',
        ]),
        // A borrow that is not read again keeps nothing: the local that it leans on moves at its last use.
        borrowEnds: () => golden(module_([['c', u(16)], ['k', f64]], u(31), let_('t', fromUnit(c), t => let_('x', call('self', 'pick', [t, get('k')]), x => let_('n', length(x), n => let_('d', call('Any', 'drop', [t]), () => n)))),
            [['pick', lends(fn([['s', string], ['n', f64]], string, s => s))]]), [
            'fn pick(s: any.only(string), n: f64) -> any.only(string) =',
            '    s',
            '',
            'fn f(c: u(16), k: f64) -> u(31) =',
            '    let t = String.from_unit(c)',
            '    let x = pick(t, k)',
            '    let n = String.length(x)',
            '    let d = Any.drop(t)',
            '    n',
        ]),
        // A block in a block that an owned local is around: a `br` to either drops nothing of that local's region.
        blockInBlock: () => golden(module_([['c', u(16)], ['b', bool], ['k', f64]], f64, let_('s', fromUnit(c), s => let_('n', block('A', f64, block('B', f64, if_(b, br('A', get('k')), br('B', get('k'))))), n => add(n, float(length(s)))))), [
            'fn f(c: u(16), b: bool, k: f64) -> f64 =',
            '    let s = String.from_unit(c)',
            '    let $0 =',
            '        let n =',
            '            block A: f64',
            '                block B: f64',
            '                    if b then br A k else br B k',
            '        add(n, float(String.length(s)))',
            '    let $1 = Any.drop(s)',
            '    $0',
        ]),
        // An arm that owns a local of its own consumes it there: the other arms drop only what it took from outside.
        armLocal: () => golden(module_([['c', u(16)], ['b', bool]], unit, let_('s', fromUnit(c), s => if_(b, let_('t', fromUnit(c), t => call('Any', 'drop', [t])), call('Any', 'drop', [s])))), [
            'fn f(c: u(16), b: bool) -> unit =',
            '    let s = String.from_unit(c)',
            '    if b',
            '    then',
            '        let $0 =',
            '            let t = String.from_unit(c)',
            '            Any.drop(t)',
            '        let $1 = Any.drop(s)',
            '        $0',
            '    else',
            '        Any.drop(s)',
        ]),
        // A field of a `let` that ends with its product: the product's fields stay until the field is read.
        projectedLet: () => golden(module_([['c', u(16)]], f64, let_('s', fromUnit(c), s => let_('t', field(let_('p', make([['x', s]]), p => p), 'x'), t => float(length(t))))), [
            'fn f(c: u(16)) -> f64 =',
            '    let s = String.from_unit(c)',
            '    let t =',
            '        let $0 =',
            '            let p = { x: s }',
            '            p',
            '        $0.x',
            '    let $1 = float(String.length(t))',
            '    let $2 = Any.drop(t)',
            '    $1',
        ]),
        // A field of a product that is made in place is read from that field's value alone.
        borrowedMade: () => golden(module_([['c', u(16)], ['b', bool]], never, let_('s', fromUnit(c), s => let_('p', make([['inner', make([['s', s]])], ['extra', fromUnit(c)]]), p => let_('q', field(make([['inner', field(p, 'inner')], ['extra', field(p, 'extra')]]), 'inner'), q => call('self', 'die', [field(q, 's')])))),
            [['die', fn([['x', string]], never, x => throw_(x))]]), [
            'fn die(x: any.only(string)) -> never =',
            '    Functions.throw(Any.dup(x))',
            '',
            'fn f(c: u(16), b: bool) -> never =',
            '    let s = String.from_unit(c)',
            '    let p = { inner: { s: s }, extra: String.from_unit(c) }',
            '    let q = p.inner',
            '    let $0 = q.s',
            '    let $1 = Any.drop(p.extra)',
            '    die($0)',
        ]),
        // So a linear value that is only borrowed there is not copied.
        madeField: () => golden(module_([['r', res]], f64, field(make([['r', get('r')], ['n', one]]), 'n')), [
            'fn f(r: res) -> f64 =',
            '    1.0 as f64',
        ]),
        // A field of a product that holds no counted value is read where the product is computed, as it is.
        plainField: () => golden(module_([['c', u(16)], ['b', bool], ['k', f64]], f64, let_('s', fromUnit(c), s => let_('t', field(if_(b, make([['a', get('k')]]), make([['a', one]])), 'a'), t => add(t, float(length(s)))))), [
            'fn f(c: u(16), b: bool, k: f64) -> f64 =',
            '    let s = String.from_unit(c)',
            '    let $0 =',
            '        let t = (if b then { a: k } else { a: 1.0 as f64 }).a',
            '        add(t, float(String.length(s)))',
            '    let $1 = Any.drop(s)',
            '    $0',
        ]),
        // A field of a local that is a product of no counted value is read from the local, which owns nothing: an
        // owned local moves at its last use while the field is still read.
        plainLive: () => golden(module_([['c', u(16)], ['k', f64]], f64, let_('p', make([['a', get('k')]]), p => let_('s', fromUnit(c), s => let_('q', s, q => add(float(length(q)), field(p, 'a')))))), [
            'fn f(c: u(16), k: f64) -> f64 =',
            '    let p = { a: k }',
            '    let s = String.from_unit(c)',
            '    let q = s',
            '    let $0 = add(float(String.length(q)), p.a)',
            '    let $1 = Any.drop(q)',
            '    $0',
        ]),
        // A product local moves whole at its last use where some of its fields are counted and some are not.
        mixedMove: () => golden(module_([['c', u(16)], ['k', f64]], f64, let_('p', make([['s', fromUnit(c)], ['n', get('k')]]), p => let_('q', p, q => add(field(q, 'n'), float(length(field(q, 's'))))))), [
            'fn f(c: u(16), k: f64) -> f64 =',
            '    let p = { s: String.from_unit(c), n: k }',
            '    let q = p',
            '    let $0 = add(q.n, float(String.length(q.s)))',
            '    let $1 = Any.drop(q.s)',
            '    $0',
        ]),
        // A function that lends answers a borrow of what it does not own, and drops what it owns before it.
        lendsKeeps: () => golden(module_([['a', string]], u(31), length(call('self', 'g', [get('a'), lit(u(16), 65n)])), [['g', lends(fn([['s', string], ['c', u(16)]], string, let_('t', fromUnit(c), () => get('s'))))]]), [
            'fn g(s: any.only(string), c: u(16)) -> any.only(string) =',
            '    let t = String.from_unit(c)',
            '    let $0 = s',
            '    let $1 = Any.drop(t)',
            '    $0',
            '',
            'fn f(a: any.only(string)) -> u(31) =',
            '    let $0 = g(a, 65 as u(16))',
            '    String.length($0)',
        ]),
        // So it does where a `br` to `return` gives the borrow.
        lendsLeaves: () => golden(module_([['a', string]], u(31), length(call('self', 'g', [get('a'), lit(u(16), 65n)])), [['g', lends(fn([['s', string], ['c', u(16)]], string, let_('t', fromUnit(c), () => return_(get('s')))))]]), [
            'fn g(s: any.only(string), c: u(16)) -> any.only(string) =',
            '    let t = String.from_unit(c)',
            '    let $0 = Any.drop(t)',
            '    return s',
            '',
            'fn f(a: any.only(string)) -> u(31) =',
            '    let $0 = g(a, 65 as u(16))',
            '    String.length($0)',
        ]),
        // A product local of its own that the result is not read from is dropped before it too.
        lendsParts: () => golden(module_([['a', string]], u(31), length(call('self', 'g', [get('a')])), [['g', lends(fn([['s', string]], string, let_('p', make([['s', get('s')]]), () => get('s'))))]]), [
            'fn g(s: any.only(string)) -> any.only(string) =',
            '    let p = { s: Any.dup(s) }',
            '    let $0 = s',
            '    let $1 = Any.drop(p.s)',
            '    $0',
            '',
            'fn f(a: any.only(string)) -> u(31) =',
            '    let $0 = g(a)',
            '    String.length($0)',
        ]),
        // What the body reads on the way and does not give is not what the result is read from.
        lendsAside: () => golden(module_([['a', string]], u(31), length(call('self', 'g', [get('a')])), [['g', lends(fn([['s', string]], string, let_('t', concat(get('s'), get('s')), t => let_('n', length(t), () => get('s')))))]]), [
            'fn g(s: any.only(string)) -> any.only(string) =',
            '    let t = String.concat(s, s)',
            '    let $0 =',
            '        let n = String.length(t)',
            '        s',
            '    let $1 = Any.drop(t)',
            '    $0',
            '',
            'fn f(a: any.only(string)) -> u(31) =',
            '    let $0 = g(a)',
            '    String.length($0)',
        ]),
        // A local that borrows stands for what it borrows.
        lendsVia: () => golden(module_([['a', string]], u(31), length(call('self', 'g', [get('a')])), [['g', lends(fn([['s', string]], string, let_('t', concat(get('s'), get('s')), () => let_('v', get('s'), v => v))))]]), [
            'fn g(s: any.only(string)) -> any.only(string) =',
            '    let t = String.concat(s, s)',
            '    let $0 =',
            '        let v = s',
            '        v',
            '    let $1 = Any.drop(t)',
            '    $0',
            '',
            'fn f(a: any.only(string)) -> u(31) =',
            '    let $0 = g(a)',
            '    String.length($0)',
        ]),
        // The same in the arms of a `match`: each arm gives what its own body gives.
        lendsArms: () => golden(module_([['a', string], ['c', bool]], u(31), length(call('self', 'g', [get('a'), get('c')])), [['g', lends(fn([['s', string], ['b', bool]], string, let_('t', concat(get('s'), get('s')), t => if_(get('b'), let_('n', length(t), () => get('s')), get('s')))))]]), [
            'fn g(s: any.only(string), b: bool) -> any.only(string) =',
            '    let t = String.concat(s, s)',
            '    let $0 =',
            '        if b',
            '        then',
            '            let n = String.length(t)',
            '            s',
            '        else',
            '            s',
            '    let $1 = Any.drop(t)',
            '    $0',
            '',
            'fn f(a: any.only(string), c: bool) -> u(31) =',
            '    let $0 = g(a, c)',
            '    String.length($0)',
        ]),
        // And in a block: its value is what its body gives.
        lendsBlock: () => golden(module_([['a', string]], u(31), length(call('self', 'g', [get('a')])), [['g', lends(fn([['s', string]], string, let_('t', concat(get('s'), get('s')), t => block('L', string, let_('n', length(t), () => get('s'))))))]]), [
            'fn g(s: any.only(string)) -> any.only(string) =',
            '    let t = String.concat(s, s)',
            '    let $0 =',
            '        block L: any.only(string)',
            '            let n = String.length(t)',
            '            s',
            '    let $1 = Any.drop(t)',
            '    $0',
            '',
            'fn f(a: any.only(string)) -> u(31) =',
            '    let $0 = g(a)',
            '    String.length($0)',
        ]),
        // A result of no counted type borrows nothing, whatever it is read from.
        lendsPlain: () => golden(module_([['c', u(16)]], u(31), call('self', 'g', [c]), [['g', lends(fn([['c', u(16)]], u(31), let_('t', fromUnit(c), t => length(t))))]]), [
            'fn g(c: u(16)) -> u(31) =',
            '    let t = String.from_unit(c)',
            '    let $0 = String.length(t)',
            '    let $1 = Any.drop(t)',
            '    $0',
            '',
            'fn f(c: u(16)) -> u(31) =',
            '    g(c)',
        ]),
        // A parameter of a loop may be a product that holds no counted value.
        plainParam: () => golden(module_([['k', f64]], f64, loop('L', [['v', ['product', [['a', f64]]], make([['a', get('k')]])]], v => field(v, 'a'))), [
            'fn f(k: f64) -> f64 =',
            '    loop L (v: { a: f64 } = { a: k })',
            '        v.a',
        ]),
        // A product local that still owns every field moves whole at its last use.
        whole: () => golden(module_([['c', u(16)]], string, let_('p', make([['x', fromUnit(c)], ['y', fromUnit(c)]]), p => let_('q', p, q => concat(field(q, 'x'), field(q, 'y'))))), [
            'fn f(c: u(16)) -> any.only(string) =',
            '    let p = { x: String.from_unit(c), y: String.from_unit(c) }',
            '    let q = p',
            '    let $0 = String.concat(q.x, q.y)',
            '    let $1 = Any.drop(q.x)',
            '    let $2 = Any.drop(q.y)',
            '    $0',
        ]),
        // A field that may throw: what the fields before it own is in locals, which the throw drops.
        fieldThrows: () => golden(module_([['c', u(16)], ['b', bool]], f64, let_('s', fromUnit(c), s => let_('p', make([['x', s], ['w', fromUnit(c)], ['y', if_(b, throw_(lit(string, 'no')), one)]]), p => field(p, 'y')))), [
            'fn f(c: u(16), b: bool) -> f64 =',
            '    let s = String.from_unit(c)',
            '    let p =',
            '        let $0 = String.from_unit(c)',
            '        let $1 =',
            '            if b',
            '            then',
            '                let $2 = Any.dup("no")',
            '                let $3 = Any.drop(s)',
            '                let $4 = Any.drop($0)',
            '                Functions.throw($2)',
            '            else',
            '                1.0 as f64',
            '        { x: s, w: $0, y: $1 }',
            '    let $5 = p.y',
            '    let $6 = Any.drop(p.x)',
            '    let $7 = Any.drop(p.w)',
            '    $5',
        ]),
        // Two paths of fields never share a name, whatever their keys hold: each is dropped.
        paths: () => golden(module_([['c', u(16)]], string, let_('p', make([['x', make([['y', fromUnit(c)]])], ['x][y', fromUnit(c)]]), p => field(field(p, 'x'), 'y'))), [
            'fn f(c: u(16)) -> any.only(string) =',
            '    let p = { x: { y: String.from_unit(c) }, x][y: String.from_unit(c) }',
            '    let $0 = p.x.y',
            '    let $1 = Any.drop(p.x][y)',
            '    $0',
        ]),
        // A field of a product local is a local of its own: it moves at its last use, and is read as it is where it is borrowed or of no sealed type.
        field: () => golden(module_([['c', u(16)]], string, let_('s', fromUnit(c), s => let_('p', make([['x', s], ['n', one]]), p =>
            let_('y', add(field(p, 'n'), float(length(field(p, 'x')))), () => field(p, 'x'))))), [
            'fn f(c: u(16)) -> any.only(string) =',
            '    let s = String.from_unit(c)',
            '    let p = { x: s, n: 1.0 as f64 }',
            '    let y = add(p.n, float(String.length(p.x)))',
            '    p.x',
        ]),
        // A name that the function binds is no new name.
        fresh: () => golden(module_([['c', u(16)]], u(31), let_('$0', lit(u(31), 0n), () => length(fromUnit(c)))), [
            'fn f(c: u(16)) -> u(31) =',
            '    let $0 = 0 as u(31)',
            '    let $1 = String.from_unit(c)',
            '    let $2 = String.length($1)',
            '    let $3 = Any.drop($1)',
            '    $2',
        ]),
        // A value of no sealed type is neither copied nor dropped.
        plain: () => golden(module_([['x', f64]], bool, let_('n', trunc_sat(u(31), x), n => let_('m', add(n, n), () => let_('y', true_, y => y)))), [
            'fn f(x: f64) -> bool =',
            '    let n = trunc_sat(u(31), x)',
            '    let m = add(n, n)',
            '    let y = true',
            '    y',
        ]),
        // A module that defines Any keeps its definition, and `seal` the type that it makes.
        sealing: () => golden(sealing, [
            'fn carrierOf(v: any.only(undefined, null, boolean, number)) -> u(64) =',
            '    unseal(v)',
            '',
            'fn isReference(v: any) -> bool =',
            '    eq(and(unseal(v), 18442240474082181123), 9218868437227405314)',
            '',
            'fn boxOf(x: f64c) -> any.only(number) =',
            '    seal(any.only(number), to_bits(x))',
        ]),
        // A counted type that the module defines is copied and dropped on its bits, by the module's own hooks.
        counting: () => golden(counting, [
            'fn tag(v: cell) -> u(1) =',
            '    and(unseal(v), 1)',
            '',
            'fn dup(b: u(64)) -> u(64) =',
            '    b',
            '',
            'fn drop(b: u(64)) -> unit =',
            '    {}',
            '',
            'fn small() -> cell.only(small) =',
            '    seal(cell.only(small), 0)',
            '',
            'fn keep(v: cell) -> cell =',
            '    seal(cell, dup(unseal(v)))',
            '',
            'fn forget(own v: cell) -> u(8) =',
            '    let $0 = 1',
            '    let $1 = drop(release(v))',
            '    $0',
            '',
            'fn size(own v: cell) -> u(8) =',
            '    let $0 =',
            '        match v',
            '          small =>',
            '            1',
            '          big =>',
            '            2',
            '    let $1 = drop(release(v))',
            '    $0',
        ]),
        // A `br` drops what it leaves, and each arm of an `if` what the other consumed, through the module's own hooks.
        countingPaths: () => golden({ ...counting, functions: [...counting.functions.filter(([k]) => ['tag', 'dup', 'drop'].includes(k)),
            ['early', fn([own('v', sealed('C', 'cell')), ['k', bool]], u(8), (v, k) => block('out', u(8), let_('w', v, () => if_(k, br('out', n(0n)), n(1n)))))],
            ['both', fn([['v', sealed('C', 'cell')], ['k', bool]], sealed('C', 'cell'), (v, k) => if_(k, v, call('self', 'keep', [v])))],
            ['keep', fn([own('v', sealed('C', 'cell'))], sealed('C', 'cell'), v => v)],
        ], exports: [] }, [
            'fn tag(v: cell) -> u(1) =',
            '    and(unseal(v), 1)',
            '',
            'fn dup(b: u(64)) -> u(64) =',
            '    b',
            '',
            'fn drop(b: u(64)) -> unit =',
            '    {}',
            '',
            'fn early(own v: cell, k: bool) -> u(8) =',
            '    let $3 =',
            '        block out: u(8)',
            '            let w = seal(cell, dup(unseal(v)))',
            '            let $1 =',
            '                if k',
            '                then',
            '                    let $0 = drop(release(w))',
            '                    br out 0',
            '                else',
            '                    1',
            '            let $2 = drop(release(w))',
            '            $1',
            '    let $4 = drop(release(v))',
            '    $3',
            '',
            'fn both(v: cell, k: bool) -> cell =',
            '    if k then seal(cell, dup(unseal(v))) else keep(seal(cell, dup(unseal(v))))',
            '',
            'fn keep(own v: cell) -> cell =',
            '    v',
        ]),
        // A seal of a new owner's bits makes a value as a call does: the function answers it, a parameter that owns it takes
        // it over, and what nothing takes is dropped.
        newOwners: () => {
            golden({ ...counting, imports: [['Cells', { abi: 'test:cells', types: [], functions: [['fresh', countsBits('new', signature([['n', u(8)]], u(32)))]] }]],
                functions: [...counting.functions.filter(([k]) => ['tag', 'dup', 'drop', 'forget'].includes(k)),
                    ['made', fn([], sealed('C', 'cell'), () => sealOf(sealed('C', 'cell'), or(n(0x7FF9_0000_0000_0002n), call('Cells', 'fresh', [n(8n)]))))],
                    ['wasted', fn([], u(8), () => let_('c', sealOf(sealed('C', 'cell'), call('Cells', 'fresh', [n(8n)])), () => n(1n)))],
                    ['passed', fn([], u(8), () => call('self', 'forget', [sealOf(sealed('C', 'cell'), call('Cells', 'fresh', [n(8n)]))]))],
                ], exports: [] }, [
                'fn tag(v: cell) -> u(1) =',
                '    and(unseal(v), 1)',
                '',
                'fn dup(b: u(64)) -> u(64) =',
                '    b',
                '',
                'fn drop(b: u(64)) -> unit =',
                '    {}',
                '',
                'fn forget(own v: cell) -> u(8) =',
                '    let $0 = 1',
                '    let $1 = drop(release(v))',
                '    $0',
                '',
                'fn made() -> cell =',
                '    seal(cell, or(9221401712017801218, Cells.fresh(8)))',
                '',
                'fn wasted() -> u(8) =',
                '    let c = seal(cell, Cells.fresh(8))',
                '    let $0 = 1',
                '    let $1 = drop(release(c))',
                '    $0',
                '',
                'fn passed() -> u(8) =',
                '    forget(seal(cell, Cells.fresh(8)))',
            ])
            // The linker-produced heap.alloc keeps counts:`new` after the pass (H3d).
            const linked = /** @type {Module} */ ({
                ...counting,
                functions: [
                    ...counting.functions.filter(([k]) => ['tag', 'dup', 'drop'].includes(k)),
                    ['heap.alloc', /** @type {Fn} */ ({ ...fn([['n', u(8)]], u(32), () => n(8n)), counts: /** @type {const} */ ('new') })],
                    ['made', fn([], sealed('C', 'cell'), () => sealOf(sealed('C', 'cell'), or(n(0x7FF9_0000_0000_0002n), call('self', 'heap.alloc', [n(8n)]))))],
                ],
                exports: [],
            })
            assertEq(assertOk(lifetime(linked)).functions.find(([k]) => k === 'heap.alloc')?.[1].counts, 'new')
        },
        // A value of the linear type that a parameter that owns it takes over.
        // A constant owns its value, so a term that takes one over takes a dup of it, and one that reads it reads it as it is. A
        // constant's term drops what it owns, as a body does, and a constant of a float is plain.
        constants: () => constantsGolden(withConstants([
            ['a', { type: string, value: fromUnit(letterA) }],
            ['aa', { type: string, value: concat(self('a'), self('a')) }],
            ['n', { type: only(any, 'null'), value: constant('Any', 'null') }],
            ['x', { type: f64, value: one }],
            ['len', { type: u(31), value: let_('s', fromUnit(letterA), s => length(s)) }],
        ], [
            ['f', fn([], string, self('aa'))],
            ['g', fn([], u(31), length(self('a')))],
            ['h', fn([], f64, self('x'))],
            ['p', fn([], f64, peek(constant('Lin', 'it')))],
        ]), [
            'const a: any.only(string) =',
            '    String.from_unit(97 as u(16))',
            '',
            'const aa: any.only(string) =',
            '    String.concat(self.a, self.a)',
            '',
            'const n: any.only(null) =',
            '    Any.null',
            '',
            'const x: f64 =',
            '    1.0 as f64',
            '',
            'const len: u(31) =',
            '    let s = String.from_unit(97 as u(16))',
            '    let $0 = String.length(s)',
            '    let $1 = Any.drop(s)',
            '    $0',
            '',
            'fn f() -> any.only(string) =',
            '    Any.dup(self.aa)',
            '',
            'fn g() -> u(31) =',
            '    String.length(self.a)',
            '',
            'fn h() -> f64 =',
            '    self.x',
            '',
            'fn p() -> f64 =',
            '    Lin.peek(Lin.it)',
        ]),
        // A string literal is a borrow, as a constant is: a term that takes one over takes a dup of it, and one that reads it
        // reads it as it is. A let binds one as it is, a borrow, which a use that keeps it copies.
        literals: () => constantsGolden(withConstants([
            ['s', { type: string, value: lit(string, 'a') }],
        ], [
            ['f', fn([], string, lit(string, 'abc'))],
            ['g', fn([], u(31), length(lit(string, '')))],
            ['h', fn([], string, let_('t', lit(string, 'é'), t => concat(t, t)))],
            ['k', fn([], string, let_('t', lit(string, '😀'), t => t))],
        ]), [
            'const s: any.only(string) =',
            '    Any.dup("a")',
            '',
            'fn f() -> any.only(string) =',
            '    Any.dup("abc")',
            '',
            'fn g() -> u(31) =',
            '    String.length("")',
            '',
            'fn h() -> any.only(string) =',
            '    let t = "é"',
            '    String.concat(t, t)',
            '',
            'fn k() -> any.only(string) =',
            '    let t = "😀"',
            '    Any.dup(t)',
        ]),
        linear: () => golden(module_([], f64, let_('r', open, r => let_('x', peek(r), x => let_('d', close(r), () => x)))), [
            'fn f() -> f64 =',
            '    let r = Lin.open()',
            '    let x = Lin.peek(r)',
            '    let d = Lin.close(r)',
            '    x',
        ]),
        // A part that may leave by a br is bound, after what the parts before it give, which the br drops: an
        // argument, an owned local that the call would take over, a loop's first value and a repeat's next value.
        leaving: {
            argument: () => golden(module_([['c', u(16)]], unit, both(fromUnit(c), away)), [
                'fn f(c: u(16)) -> unit =',
                '    let $0 = String.from_unit(c)',
                '    let $1 =',
                '        block B: any.only(string)',
                '            let $2 = {}',
                '            let $3 = Any.drop($0)',
                '            return $2',
                '    Lin.both($0, $1)',
            ]),
            moved: () => golden(module_([['c', u(16)]], unit, let_('s', fromUnit(c), s => both(s, away))), [
                'fn f(c: u(16)) -> unit =',
                '    let s = String.from_unit(c)',
                '    let $0 =',
                '        block B: any.only(string)',
                '            let $1 = {}',
                '            let $2 = Any.drop(s)',
                '            return $1',
                '    Lin.both(s, $0)',
            ]),
            first: () => golden(module_([['c', u(16)]], unit, loop('L', [['x', any, fromUnit(c)], ['y', any, away]], (x, y) => both(x, y))), [
                'fn f(c: u(16)) -> unit =',
                '    let $0 = String.from_unit(c)',
                '    let $1 =',
                '        block B: any.only(string)',
                '            let $2 = {}',
                '            let $3 = Any.drop($0)',
                '            return $2',
                '    loop L (x: any = $0, y: any = $1)',
                '        Lin.both(x, y)',
            ]),
            next: () => golden(module_([['c', u(16)], ['k', f64]], unit, loop('L', [['s', string, fromUnit(c)], ['i', f64, zero]], (s, i) =>
                if_(lt(i, k), next('L', [['s', concat(s, s)], ['i', block('B', f64, return_(none))]]), none))), [
                'fn f(c: u(16), k: f64) -> unit =',
                '    loop L (s: any.only(string) = String.from_unit(c), i: f64 = 0.0 as f64)',
                '        let $6 =',
                '            if lt(i, k)',
                '            then',
                '                let $0 = String.concat(s, s)',
                '                let $1 =',
                '                    block B: f64',
                '                        let $2 = {}',
                '                        let $3 = Any.drop(s)',
                '                        let $4 = Any.drop($0)',
                '                        return $2',
                '                let $5 = Any.drop(s)',
                '                br L { s: $0, i: $1 }',
                '            else',
                '                {}',
                '        let $7 = Any.drop(s)',
                '        $6',
            ]),
        },
        // Containers' builder is linear: each push takes it over and gives it back, and seal ends it, while the items that
        // it takes over are copies of what the function borrows.
        builders: {
            items: () => golden(module_([['a', any]], any, seal(push(push(begin(n(2n)), a), letters))), [
                'fn f(a: any) -> any =',
                '    Containers.seal(Containers.push(Containers.push(Containers.begin_array(2), Any.dup(a)), Any.dup("ab")))',
            ]),
            bound: () => golden(module_([['a', any]], any, let_('b', begin(n(1n)), b => let_('c', push(b, a), seal))), [
                'fn f(a: any) -> any =',
                '    let b = Containers.begin_array(1)',
                '    let c = Containers.push(b, Any.dup(a))',
                '    Containers.seal(c)',
            ]),
            loop: () => golden(module_([['a', any], ['k', u(8)]], any, loop('L', [['b', builder, begin(k)], ['i', f64, zero]], (b, i) =>
                if_(lt(i, float(k)), next('L', [['b', push(b, a)], ['i', add(i, one)]]), seal(b)))), [
                'fn f(a: any, k: u(8)) -> any =',
                '    loop L (b: builder = Containers.begin_array(k), i: f64 = 0.0 as f64)',
                '        if lt(i, float(k)) then br L { b: Containers.push(b, Any.dup(a)), i: add(i, 1.0 as f64) } else Containers.seal(b)',
            ]),
        },
        // A call that answers never, as a throw does, drops what the function owns first, after its arguments, but what
        // it borrows: what the regions around it own, and a loop's parameters, which it does not take over.
        throws: {
            drops: () => golden(module_([own('v', any), ['a', string]], never, let_('t', concat(a, a), () => throw_(lit(string, 'no')))), [
                'fn f(own v: any, a: any.only(string)) -> never =',
                '    let t = String.concat(a, a)',
                '    let $0 = Any.dup("no")',
                '    let $1 = Any.drop(v)',
                '    let $2 = Any.drop(t)',
                '    Functions.throw($0)',
            ]),
            lends: () => golden(module_([own('v', any), ['a', string]], never, let_('t', concat(a, a), t => call('self', 'g', [t])),
                [['g', fn([['x', any]], never, x => throw_(x))]]), [
                'fn g(x: any) -> never =',
                '    Functions.throw(Any.dup(x))',
                '',
                'fn f(own v: any, a: any.only(string)) -> never =',
                '    let t = String.concat(a, a)',
                '    let $0 = Any.drop(v)',
                '    g(t)',
            ]),
            block: () => golden(module_([['a', string], ['b', bool]], f64, let_('t', concat(a, a), t =>
                add(float(length(t)), block('L', f64, let_('s', concat(t, t), s => if_(b, throw_(s), br('L', float(length(s))))))))), [
                'fn f(a: any.only(string), b: bool) -> f64 =',
                '    let t = String.concat(a, a)',
                '    let $3 =',
                '        add(',
                '            float(String.length(t)),',
                '            block L: f64',
                '                let s = String.concat(t, t)',
                '                if b',
                '                then',
                '                    let $0 = Any.drop(t)',
                '                    Functions.throw(s)',
                '                else',
                '                    let $1 = float(String.length(s))',
                '                    let $2 = Any.drop(s)',
                '                    br L $1',
                '        )',
                '    let $4 = Any.drop(t)',
                '    $3',
            ]),
            loop: () => golden(module_([['a', string], ['k', f64]], f64, loop('L', [['s', string, concat(a, a)], ['i', f64, zero]], (s, i) =>
                if_(lt(i, k), next('L', [['s', concat(s, s)], ['i', add(i, one)]]), throw_(s)))), [
                'fn f(a: any.only(string), k: f64) -> f64 =',
                '    loop L (s: any.only(string) = String.concat(a, a), i: f64 = 0.0 as f64)',
                '        if lt(i, k)',
                '        then',
                '            let $0 = String.concat(s, s)',
                '            let $1 = add(i, 1.0 as f64)',
                '            let $2 = Any.drop(s)',
                '            br L { s: $0, i: $1 }',
                '        else',
                '            Functions.throw(s)',
            ]),
        },
    },
    // A linear resource and a counted one whose interfaces import nothing of L0
    // (todo/independent-ir-examples.md, I5): what the pass writes, and what it refuses, by the same rules as `Lin`.
    independent: {
        // Transfer through own parameters, two levels deep, one arm or the other consuming the token, a token per
        // turn of a loop, and a trap after the token is opened: the pass closes nothing before a trap.
        holding: () => golden(holding, [
            'fn take(own r: res) -> unit =',
            '    Token.close(r)',
            '',
            'fn pass(own r: res) -> unit =',
            '    take(r)',
            '',
            'fn basic() -> f64 =',
            '    let r = Token.open()',
            '    let a = Token.peek(r)',
            '    let b = Token.peek(r)',
            '    let d = take(r)',
            '    add(a, b)',
            '',
            'fn nested() -> f64 =',
            '    let r = Token.open()',
            '    let a = Token.peek(r)',
            '    let d = pass(r)',
            '    a',
            '',
            'fn branch(b: bool) -> u(2) =',
            '    let r = Token.open()',
            '    if b',
            '    then',
            '        let d = take(r)',
            '        1',
            '    else',
            '        let d = Token.close(r)',
            '        2',
            '',
            'fn repeat(k: u(8)) -> f64 =',
            '    loop L (i: u(8) = 0, s: f64 = 0.0 as f64)',
            '        if lt(i, k)',
            '        then',
            '            let r = Token.open()',
            '            let a = Token.peek(r)',
            '            let d = Token.close(r)',
            '            br L { i: and(add(i, 1), 255), s: add(s, a) }',
            '        else',
            '            s',
            '',
            'fn trapped() -> f64 =',
            '    let r = Token.open()',
            '    let a = Token.peek(r)',
            '    trap(\'after open\')',
        ]),
        // A counted value: the pass copies it for an own parameter and drops it, through the interface's hooks.
        sharing: () => golden(sharing, [
            'fn sink(own c: cnt) -> unit =',
            '    let $0 = {}',
            '    let $1 = Cnt.drop(c)',
            '    $0',
            '',
            'fn share() -> f64 =',
            '    let c = Cnt.make()',
            '    let $0 =',
            '        let d = sink(Cnt.dup(c))',
            '        Cnt.read(c)',
            '    let $1 = Cnt.drop(c)',
            '    $0',
        ]),
        refuse: {
            // An owner that nothing takes over.
            abandoned: () => refused(alone([], f64, let_('r', opens, r => call('Token', 'peek', [r]))), 'f: r is left over, and res is linear: nothing drops it'),
            // Two closes of one token.
            twice: () => refused(alone([], unit, let_('r', opens, r => let_('d', closes(r), () => closes(r)))), 'f: a copy of r is needed, and res is linear: nothing copies it'),
            // A peek after the close.
            afterClose: () => refused(alone([], f64, let_('r', opens, r => let_('d', closes(r), () => call('Token', 'peek', [r])))), 'f: a copy of r is needed, and res is linear: nothing copies it'),
            // An arm that closes the token where the other does not.
            join: () => refused(alone([['b', bool]], unit, let_('r', opens, r => if_(get('b'), closes(r), none))), 'f: r is left over, and res is linear: nothing drops it'),
            // A token taken out of a product: the product owns its field, which moves at its last use.
            field: () => golden(alone([], unit, let_('p', make([['x', opens]]), p => closes(field(p, 'x')))), [
                'fn f() -> unit =',
                '    let p = { x: Token.open() }',
                '    Token.close(p.x)',
            ]),
            // A product that holds a token, as a parameter: the checker refuses it before the pass.
            product: () => refused(alone([own('p', ['product', [['x', tok]]])], unit, none), 'f: { x: res } is not in this slice'),
            // A sum that holds a token: bool is the one sum that the checker takes.
            sum: () => refused(alone([], unit, match(variant(maybeToken, 'some', opens), [[['some'], 'r', closes(get('r'))], [['none'], null, none]])),
                'f: a variant of sum({ none: unit, some: res }): the one sum of this slice is bool'),
        },
    },
    // What the pass refuses: a copy or a drop of a value of a linear type.
    refuse: {
        // A builder that is never sealed.
        unsealed: () => refused(module_([['a', any]], int(0n, 8n), let_('b', begin(n(0n)), () => call('Any', 'kind', [a]))), 'f: b is left over, and builder is linear: nothing drops it'),
        // A local of a linear type that its scope still owns where it ends.
        left: () => refused(module_([], f64, left('r')), leftOver('r')),
        // A use that takes a local of a linear type over before its last use.
        copy: () => refused(module_([], unit, let_('r', open, r => let_('d', close(r), () => close(r)))), 'f: a copy of r is needed, and res is linear: nothing copies it'),
        // A field of a linear type that is taken over: the product took it over from its local, and gives it on.
        fieldMoves: () => golden(module_([], unit, let_('r', open, r => let_('p', make([['x', r]]), p => close(field(p, 'x'))))), [
            'fn f() -> unit =',
            '    let r = Lin.open()',
            '    let p = { x: r }',
            '    Lin.close(p.x)',
        ]),
        // A parameter of a loop that is a product of a counted value would borrow its fields: the checker refuses it, and so does the pass.
        productParam: () => refused(module_([['c', u(16)]], u(31), let_('s', fromUnit(c), s => loop('L', [['v', ['product', [['s', string]]], make([['s', s]])]], v => length(field(v, 's'))))),
            'f: v of loop L is a product that holds a sealed value: not in this slice'),
        // A product local of a linear field that is taken over twice would have to copy the field.
        productCopy: () => refused(module_([], f64, let_('p', make([['r', open]]), p => let_('q', p, q => let_('w', p, w => add(peek(field(q, 'r')), peek(field(w, 'r'))))))),
            'f: a copy of p[r] is needed, and res is linear: nothing copies it'),
        // A function that lends answers a borrow, so none of a value that it owns and drops: a local of its own,
        lendsLocal: () => refused(module_([['c', u(16)]], u(31), length(call('self', 'g', [c])), [['g', lends(fn([['c', u(16)]], string, let_('t', fromUnit(c), t => t)))]]), 'g: the function lends its result, which is read from t, a value that it owns'),
        // one that a `br` to `return` gives,
        lendsReturn: () => refused(module_([['c', u(16)]], u(31), length(call('self', 'g', [c])), [['g', lends(fn([['c', u(16)]], string, let_('t', fromUnit(c), t => return_(t))))]]), 'g: the function lends its result, which is read from t, a value that it owns'),
        // and a field of a product local, which owns a copy of what it was made of.
        lendsField: () => refused(module_([['a', string]], u(31), length(call('self', 'g', [get('a')])), [['g', lends(fn([['s', string]], string, let_('p', make([['s', get('s')]]), p => field(p, 's'))))]]), 'g: the function lends its result, which is read from p[s], a value that it owns'),
        // and a local that takes one of its own over.
        lendsMoved: () => refused(module_([['c', u(16)]], u(31), length(call('self', 'g', [c])), [['g', lends(fn([['c', u(16)]], string, let_('t', fromUnit(c), t => let_('v', t, v => v))))]]), 'g: the function lends its result, which is read from v, a value that it owns'),
        // A constant's local is named as a function's is.
        constantLocalName: () => refused(withConstants([['a', { type: f64, value: let_('p[x]', one, y => y) }]]), "a: a local is named p[x], and a name with [ is a field's"),
        // A local's name is not one that a field's may be.
        localName: () => refused(module_([], unit, let_('p[x]', open, r => close(r))), "f: a local is named p[x], and a name with [ is a field's"),
        // A field of a linear type that is read again after it is taken over would have to be copied.
        fieldCopy: () => refused(module_([], unit, let_('r', open, r => let_('p', make([['x', r]]), p => let_('u', close(field(p, 'x')), () => close(field(p, 'x')))))),
            'f: a copy of p[x] is needed, and res is linear: nothing copies it'),
        // A parameter that owns a value of a linear type, and does not give it away.
        ownParam: () => refused(module_([own('r', res)], f64, peek(get('r'))), leftOver('r')),
        // A drop that one arm of a match needs, where another consumed the value.
        arm: () => refused(module_([['b', bool]], unit, let_('r', open, r => if_(b, none, close(r)))), leftOver('r')),
        // A br that leaves a region that owns a value of the linear type.
        exit: () => refused(module_([], f64, block('L', f64, let_('r', open, r => br('L', peek(r))))), leftOver('r')),
        // A parameter of a loop of the linear type, left over where the loop ends.
        loop: () => refused(module_([], f64, loop('L', [['r', res, open]], r => peek(r))), leftOver('r')),
        // A throw that would have to drop a value of a linear type.
        throwing: () => refused(module_([], never, let_('r', open, () => throw_(lit(string, 'no')))), leftOver('r')),
        // A never `call_ref` that would have to drop a value of a linear type.
        callRefThrowing: () => refused({
            imports: [...l0, linear],
            functions: [
                ['die', fn([], never, trap('die'))],
                ['f', fn([], never, let_('r', open, () => call_ref(codeOf('die'), [])))],
            ],
            exports: ['f'],
        }, leftOver('r')),
        // A `call_ref` that takes a linear field moves it, as a call does.
        callRefField: () => golden({
            imports: [...l0, linear],
            functions: [
                ['take', fn([own('r', res)], unit, r => close(r))],
                ['f', fn([], unit, let_('r', open, r => let_('p', make([['x', r]]), p => call_ref(codeOf('take'), [field(p, 'x')]))))],
            ],
            exports: ['f'],
        }, [
            'fn take(own r: res) -> unit =',
            '    Lin.close(r)',
            '',
            'fn f() -> unit =',
            '    let r = Lin.open()',
            '    let p = { x: r }',
            '    call_ref(code(take), p.x)',
        ]),
        // A br that leaves before the call takes a linear value over would have to drop it.
        leaving: () => refused(module_([], unit, call('Lin', 'give', [open, away])), leftOver('$0')),
        // A refusal inside each kind of term reaches the function.
        inside: {
            letValue: () => refused(module_([], f64, let_('y', left('r'), y => y)), leftOver('r')),
            op: () => refused(module_([], f64, add(left('r'), one)), leftOver('r')),
            args: () => refused(module_([], f64, call('self', 'g', [left('r'), left('q')]), [['g', fn([['y', f64], ['z', f64]], f64, get('y'))]]), leftOver('r')),
            make: () => refused(module_([], f64, field(make([['y', left('r')]]), 'y')), leftOver('r')),
            callRef: () => refused(module_([], f64, call_ref(codeOf('g'), [left('r')]), [['g', fn([['y', f64]], f64, get('y'))]]), leftOver('r')),
            variant: () => refused(module_([], bool, variant(bool, 'true', let_('r', open, () => none))), leftOver('r')),
            operand: () => refused(module_([], f64, if_(lt(left('r'), one), one, zero)), leftOver('r')),
            arm: () => refused(module_([['b', bool]], f64, if_(b, left('r'), one)), leftOver('r')),
            block: () => refused(module_([], f64, block('L', f64, left('r'))), leftOver('r')),
            first: () => refused(module_([], f64, loop('L', [['i', f64, left('r')]], i => i)), leftOver('r')),
            body: () => refused(module_([], f64, loop('L', [['i', f64, one]], () => left('r'))), leftOver('r')),
            br: () => refused(module_([], f64, block('L', f64, br('L', left('r')))), leftOver('r')),
        },
        // A literal of a linear type, which a term takes over.
        literal: () => refused(module_([], only(res, 'res'), lit(only(res, 'res'), 'x')), 'f: a copy of "x" is needed, and res.only(res) is linear: nothing copies it'),
        // A constant of a linear type, which a term takes over, and a constant's term that leaves a value of one over.
        constant: () => refused(withConstants([], [['f', fn([], res, constant('Lin', 'it'))]]), 'f: a copy of Lin.it is needed, and res is linear: nothing copies it'),
        constantLeft: () => refused(withConstants([['k', { type: f64, value: left('r') }]]), 'k: r is left over, and res is linear: nothing drops it'),
        // The checker refuses the plain stage before the pass sees it.
        plain: () => refused(module_([], f64, get('nope')), 'f: no local nope'),
    },
}
