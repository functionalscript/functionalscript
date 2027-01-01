/**
 * @import { Int, SealedDef, Term, Typed, TypedTerm } from './types.ts'
 */

import { assert, assertEq } from '../asserts/module.f.js'
import { generate } from '../types/array/generate/module.f.js'
import {
    abs, add, as, asInt, assumed, block, brandOfName, brandWidth, binders, collect, collectTyped, bool, br, call, call_ref, cast, code, code_at, code_bits, codeOf, codeUnit, code_unit_of, compareIn, constant, div, eq, equal, exact, extractsCodeUnits, f64, f64c, false_, field, fits, float, fn,
    fieldName, freshName, get, hint, i, id6, id6_of, if_, inside, int, isCopy, isLocalName, isNever, isOwn, isWithin, le, leaves, lends, let_, lit, loop, lt, make, mapTerms, mapTyped, mayFail, match, misuse, mul, n, ne, neg, never, next, not, only, own, plainOf, product, return_,
    definedBy, interfacesOf, release, sameBlock, seal, rootMark, sealed, signature, slot, sqrt, sub, terms, throw_, trap, true_, trunc_sat, u, unit, unit7, unit7_of, unseal, variant, someTerm, walked, withTerms,
} from './module.f.js'

/** A term with each `x` read as `y`. */
const renamed = walked(t => t[0] === 'get' && t[1] === 'x' ? get('y') : t)

/** A term of each kind that holds `v`. @type {(v: Term) => readonly Term[]} */
const holders = v => [
    v, let_('a', v, v), add(v, v), trunc_sat(u(8), v), call('self', 'f', [v]), call_ref(v, [v]), make([['a', v]]), field(v, 'a'),
    variant(bool, 'true', v), match(v, [[null, null, v]]), block('l', f64, v), loop('l', [['i', f64, v]], v), br('l', v),
]

export const proof = {
    // two layouts of an encoding's static blocks are the same part for part: the block's, and the wide one's
    // where either has one
    sameBlock: () => {
        const block = /** @type {const} */ ({ header: 8n, length: 4n, unit: 1n, most: 0xFFFFn })
        const wide = /** @type {const} */ ({ header: 4n, length: 4n, unit: 2n, mark: 0x8000_0000n })
        assert(sameBlock(block, { ...block }))
        assert(sameBlock({ ...block, wide }, { ...block, wide: { ...wide } }))
        for (const other of [{ ...block, header: 4n }, { ...block, length: 8n }, { ...block, unit: 2n }, { ...block, most: 0xFFFEn }, { ...block, wide }]) {
            assert(!sameBlock(block, other))
            assert(!sameBlock(other, block))
        }
        for (const other of [{ ...wide, header: 8n }, { ...wide, length: 8n }, { ...wide, unit: 1n }, { ...wide, mark: 1n }]) {
            assert(!sameBlock({ ...block, wide }, { ...block, wide: other }))
        }
    },
    types: () => {
        assert(equal(u(8), int(0n, 0xffn)))
        assert(equal(i(8), int(-0x80n, 0x7fn)))
        assert(equal(f64, ['f64']))
        assert(equal(f64c, ['f64c']))
        assert(equal(unit, ['product', []]))
        assert(equal(never, ['sum', []]))
        assert(isNever(never))
        assert(!isNever(bool))
        assert(equal(bool, ['sum', [['false', unit], ['true', unit]]]))
        assert(equal(code([['borrow', f64], ['own', unit]], f64), ['code', [['borrow', f64], ['own', unit]], f64]))
    },
    // A hint is one more part of the function, beside the parts that it keeps.
    hint: () => {
        const f = fn([['x', f64]], f64, x => x)
        assertEq(hint({ inline: 'always' }, f).inline, 'always')
        assert(equal(hint({ inline: 'never' }, f).body, f.body))
    },
    // A slot mark is one more part of the function, as a hint is.
    slot: () => {
        const f = fn([['x', f64]], f64, x => x)
        assertEq(slot('load', f).slot, 'load')
        assertEq(lends(f).lends, true)
        assert(equal(slot('drop', f).body, f.body))
    },
    // A root mark is one more part of a function or a signature.
    rootMark: () => {
        const f = fn([['h', u(32)]], u(64), h => h)
        assertEq(rootMark('parked', f).root, 'parked')
        assert(equal(rootMark('unroot', f).body, f.body))
        assertEq(rootMark('park', signature([['b', u(64)]], u(32))).root, 'park')
    },
    // Closed brands and their intros: checker-local until named; mark is extractsCodeUnits.
    brands: () => {
        assert(equal(codeUnit, ['brand', 'CodeUnit']))
        assert(equal(unit7, ['brand', 'Unit7']))
        assert(equal(id6, ['brand', 'Id6']))
        assert(equal(brandWidth(codeUnit), u(16)))
        assert(equal(brandWidth('Unit7'), u(7)))
        assert(equal(brandWidth(id6), u(6)))
        assert(equal(asInt(codeUnit), u(16)))
        assert(equal(asInt(u(8)), u(8)))
        assertEq(asInt(f64), null)
        assertEq(brandOfName(codeUnit), 'code_unit_of')
        assertEq(brandOfName(unit7), 'unit7_of')
        assertEq(brandOfName('Id6'), 'id6_of')
        assert(equal(code_unit_of(n(0x41n)), ['op', 'code_unit_of', [n(0x41n)]]))
        assert(equal(unit7_of(n(1n)), ['op', 'unit7_of', [n(1n)]]))
        assert(equal(id6_of(n(2n)), ['op', 'id6_of', [n(2n)]]))
        assert(equal(as(u(16), code_unit_of(n(0n))), ['op', 'as', [code_unit_of(n(0n))], u(16)]))
        const f = fn([['x', u(16)]], codeUnit, x => code_unit_of(x))
        assertEq(extractsCodeUnits(f).extractsCodeUnits, true)
        assert(equal(extractsCodeUnits(f).body, f.body))
    },
    // An unknown brand name is not Id6: brandWidth / brandOfName refuse it.
    throw: {
        brandWidth: () => brandWidth(/** @type {import('./types.ts').BrandName} */ (/** @type {unknown} */ ('Bogus'))),
        brandOfName: () => brandOfName(/** @type {import('./types.ts').BrandName} */ (/** @type {unknown} */ ('Bogus'))),
    },
    equal: () => {
        assert(equal([1, [2n, 'a']], [1, [2n, 'a']]))
        assert(!equal([1, 2], [1]))
        assert(!equal([1, 2], [1, 3]))
        assert(!equal([1], 1))
        assert(equal('a', 'a'))
        // A type is recognized by its parts, never by its names.
        assert(!equal(bool, ['sum', [['true', unit], ['false', unit]]]))
    },
    fits: () => {
        // Unsigned where a range holds no negative integer.
        assert(fits(32)(u(32)))
        assert(!fits(32)(int(0n, 1n << 32n)))
        // Two's complement where it does.
        assert(fits(32)(i(32)))
        assert(!fits(32)(int(-1n, 0xffff_ffffn)))
        assert(fits(64)(int(-1n, 0x7fff_ffffn)))
        // the bounds of 64 bits, and of a width that is no word of the machine's
        assert(fits(64)(i(64)))
        assert(!fits(64)(int(-1n, 1n << 63n)))
        assert(fits(8)(int(-0x80n, 0x7fn)))
        assert(!fits(8)(int(-0x81n, 0n)))
        assert(!fits(8)(int(-1n, 0x80n)))
        assert(fits(8)(int(0n, 0xffn)))
        assert(!fits(8)(int(0n, 0x100n)))
    },
    compareIn: () => {
        /** @type {(a: Int, b: Int) => string} */
        const at = (a, b) => {
            const w = compareIn(a, b)
            return w === null ? 'none' : `${w.signed ? 'i' : 'u'}${w.bits}`
        }
        assertEq(at(u(32), u(32)), 'u32')
        assertEq(at(u(31), i(32)), 'i32')
        // `u(32)` and `i(32)` fit no 32-bit word together.
        assertEq(at(u(32), i(32)), 'i64')
        assertEq(at(u(64), u(8)), 'u64')
        assertEq(at(i(64), u(63)), 'i64')
        assertEq(at(u(64), i(64)), 'none')
        assertEq(at(i(32), u(64)), 'none')
    },
    terms: () => {
        assert(equal(lit(f64c, 1), ['lit', f64c, 1]))
        assert(equal(n(5n), ['lit', int(5n, 5n), 5n]))
        assert(equal(get('x'), ['get', 'x']))
        assert(equal(add(n(1n), n(2n)), ['op', 'add', [n(1n), n(2n)]]))
        assert(equal(
            [sub, mul, div, neg, abs, sqrt, eq, lt, le, float].map(o => o(get('x'))),
            ['sub', 'mul', 'div', 'neg', 'abs', 'sqrt', 'eq', 'lt', 'le', 'float'].map(k => ['op', k, [get('x')]])))
        assert(equal(call('self', 'f', [n(1n)]), ['call', 'self', 'f', [n(1n)]]))
        assert(equal(codeOf('f'), ['code', 'f']))
        assert(equal(call_ref(codeOf('f'), [n(1n)]), ['call_ref', ['code', 'f'], [n(1n)]]))
        assert(equal(make([['a', n(1n)]]), ['make', [['a', n(1n)]]]))
        assert(equal(variant(bool, 'true', make([])), true_))
        assert(equal(false_, ['variant', bool, 'false', ['make', []]]))
        assert(equal(match(get('b'), [[null, null, n(1n)]]), ['match', get('b'), [[null, null, n(1n)]]]))
        assert(equal(block('l', f64, n(1n)), ['block', 'l', f64, n(1n)]))
        assert(equal(br('l', n(1n)), ['br', 'l', n(1n)]))
        assert(equal(constant('Any', 'null'), ['constant', 'Any', 'null']))
        assert(equal([unseal(get('v')), release(get('v'))], [['op', 'unseal', [get('v')]], ['op', 'release', [get('v')]]]))
        assert(equal(seal(sealed('C', 'cell'), get('b')), ['op', 'seal', [get('b')], sealed('C', 'cell')]))
        const unary = code([['borrow', f64]], f64)
        assert(equal(code_bits(codeOf('f')), ['op', 'code_bits', [codeOf('f')]]))
        assert(equal(code_at(unary, get('i')), ['op', 'code_at', [get('i')], unary]))
    },
    // A term that holds a term of a kind, at each place that a term holds one, and one that holds none.
    someTerm: () => {
        const reads = someTerm(t => t[0] === 'get' && t[1] === 'x')
        const x = get('x')
        const y = get('y')
        assert(reads(x))
        assert(!reads(y))
        assert(reads(let_('a', x, y)) && reads(let_('a', y, x)) && !reads(let_('a', y, y)))
        assert(reads(add(y, x)) && !reads(add(y, y)))
        assert(reads(call('self', 'f', [y, x])) && !reads(call('self', 'f', [y])))
        assert(reads(call_ref(x, [y])) && reads(call_ref(y, [x])) && !reads(call_ref(y, [y])))
        assert(reads(make([['a', y], ['b', x]])) && !reads(make([['a', y]])))
        assert(reads(field(x, 'a')) && !reads(field(y, 'a')))
        assert(reads(variant(bool, 'true', x)) && !reads(true_))
        assert(reads(block('l', f64, x)) && !reads(block('l', f64, y)))
        assert(reads(match(x, [[null, null, y]])) && reads(match(y, [[null, null, x]])) && !reads(match(y, [[null, null, y]])))
        assert(reads(loop('l', [['i', f64, x]], y)) && reads(loop('l', [['i', f64, y]], x)) && !reads(loop('l', [['i', f64, y]], y)))
        assert(reads(br('l', x)) && !reads(br('l', y)))
        assert(!reads(constant('Any', 'null')))
    },
    // Every answer of a term and of the terms inside it, depth first, and the first free name.
    collect: () => {
        const t = let_('v', call('self', 'f', [get('x')]), call('self', 'g', [call('self', 'h', [])]))
        assert(equal(collect(x => x[0] === 'call' ? [x[2]] : [])(t), ['f', 'g', 'h']))
        // A long chain of `let`s, each answer once and in its order.
        const names = generate(2000, k => `v${k}`)
        const chain = names.reduceRight((body, v) => let_(v, call('self', v, []), body), get('x'))
        assertEq(collect(x => x[0] === 'call' ? [x[2]] : [])(chain).join(), names.join())
        /** @type {Typed} */
        const typed = [f64, ['let', 'a', [f64, ['call', 'self', 'f', []]], [f64, ['call', 'self', 'g', [[f64, ['call', 'self', 'h', []]]]]]]]
        assertEq(collectTyped(([, x]) => x[0] === 'call' ? [x[2]] : x[0] === 'let' ? [x[1]] : [])(typed).join(), 'a,f,g,h')
        assert(equal(freshName(x => x !== 'a0' && x !== 'a1', k => `a${k}`, 0), ['a2', 3]))
        assert(equal(freshName(() => true, k => `a${k}`, 5), ['a5', 6]))
    },
    // Each `x` of every kind of term is read as `y`, the inner terms first, and a term is told with what it was.
    walked: () => {
        assert(equal(holders(get('x')).map(renamed), holders(get('y'))))
        const kept = br('l', get('x'))
        assert(equal(walked((t, was) => was === kept ? t : was)(kept), kept))
        assertEq(walked((_, was) => was === kept ? get('it') : was)(block('l', f64, kept))[0], 'block')
    },
    // The plain form of a typed term drops the types, but an operator's target, and writes an arm's variants as the term wrote them.
    plainOf: () => {
        const x = get('x')
        /** @type {Typed} */
        const tx = [f64, ['get', 'x']]
        const host = sealed('Host', 'h')
        /** @type {readonly (readonly [Typed, Term])[]} */
        const forms = [
            [tx, x],
            [[u(8), ['op', 'trunc_sat', [tx]]], trunc_sat(u(8), x)],
            [[host, ['op', 'seal', [tx]]], seal(host, x)],
            [[code([], f64), ['op', 'code_at', [tx]]], code_at(code([], f64), x)],
            [[u(16), ['op', 'as', [tx]]], as(u(16), x)],
            [[f64, ['op', 'add', [tx, tx]]], add(x, x)],
            [[f64, ['match', tx, [[['a'], 'b', tx, null], [['c'], null, tx, ['c', 'd']]]]], match(x, [[null, 'b', x], [['c', 'd'], null, x]])],
            [[f64, ['let', 'y', tx, [f64, ['call', 'self', 'f', [tx]]]]], let_('y', x, call('self', 'f', [x]))],
            [[f64, ['loop', 'l', [['i', f64, tx]], [never, ['br', 'l', [product([['i', f64]]), ['make', [['i', tx]]]]]]]], loop('l', [['i', f64, x]], br('l', make([['i', x]])))],
        ]
        assert(forms.every(([typed, plain]) => equal(plainOf(typed), plain)))
    },
    // The terms that a term holds, in their order, and the typed terms in the same places of a typed term.
    parts: () => {
        const [x, y, z] = [get('x'), get('y'), get('z')]
        /** @type {readonly (readonly [Term, readonly Term[]])[]} */
        const plain = [
            [let_('v', x, y), [x, y]],
            [add(x, y), [x, y]],
            [call('self', 'f', [x, y]), [x, y]],
            [call_ref(x, [y, z]), [x, y, z]],
            [codeOf('f'), []],
            [make([['a', x], ['b', y]]), [x, y]],
            [field(x, 'a'), [x]],
            [variant(bool, 'true', x), [x]],
            [block('l', f64, x), [x]],
            [match(x, [[null, null, y], [['true'], 'b', z]]), [x, y, z]],
            [loop('l', [['i', f64, x], ['j', f64, y]], z), [x, y, z]],
            [br('l', x), [x]],
            [n(1n), []],
            [x, []],
            [trap('no'), []],
            [constant('self', 'c'), []],
        ]
        assert(plain.every(([t, parts]) => equal(terms(t), parts)))
        // the same term over other terms holds those, and is the term again over its own
        /** @type {(parts: readonly Term[]) => readonly Term[]} */
        const other = parts => parts.map((_, j) => get(`w${j}`))
        assert(plain.every(([t, parts]) => equal(terms(withTerms(t, other(parts))), other(parts)) && equal(withTerms(t, parts), t)))
        /** @type {readonly [Typed, Typed, Typed]} */
        const [tx, ty, tz] = [[f64, ['get', 'x']], [f64, ['get', 'y']], [f64, ['get', 'z']]]
        /** @type {readonly (readonly [TypedTerm, readonly Typed[]])[]} */
        const typed = [
            [['let', 'v', tx, ty], [tx, ty]],
            [['op', 'add', [tx, ty]], [tx, ty]],
            [['call', 'self', 'f', [tx, ty]], [tx, ty]],
            [['call_ref', tx, [ty, tz]], [tx, ty, tz]],
            [['code', 'f'], []],
            [['make', [['a', tx], ['b', ty]]], [tx, ty]],
            [['field', tx, 'a'], [tx]],
            [['variant', bool, 'true', tx], [tx]],
            [['block', 'l', f64, tx], [tx]],
            [['match', tx, [[['false'], null, ty, null], [['true'], 'b', tz, ['true']]]], [tx, ty, tz]],
            [['loop', 'l', [['i', f64, tx], ['j', f64, ty]], tz], [tx, ty, tz]],
            [['br', 'l', tx], [tx]],
            [['get', 'x'], []],
            [['constant', 'self', 'c'], []],
        ]
        assert(typed.every(([t, parts]) => equal(inside(t), parts)))
        // a term that `f` changes nothing in is the same term, and one that it changes keeps its type and all else
        assert(plain.every(([t]) => mapTerms(q => q, t) === t))
        assert(typed.every(([t]) => {
            /** @type {Typed} */
            const whole = [f64, t]
            return mapTyped(q => q, whole) === whole
        }))
        assert(equal(mapTyped(q => q === ty ? tz : q, [bool, typed[9][0]]), [bool, ['match', tx, [[['false'], null, tz, null], [['true'], 'b', tz, ['true']]]]]))
    },
    // A term with others of its terms keeps what it says besides: an operator's target, a loop's types, an arm's variants and name.
    mapTerms: () => {
        const [x, y, z] = [get('x'), get('y'), get('z')]
        /** @type {(t: Term) => Term} */
        const swap = t => mapTerms(q => q === y ? z : q, t)
        assert(equal(swap(as(u(8), y)), as(u(8), z)))
        assert(equal(swap(add(x, y)), add(x, z)))
        assert(equal(swap(match(x, [[['a'], null, y], [null, 'b', x]])), match(x, [[['a'], null, z], [null, 'b', x]])))
        assert(equal(swap(loop('l', [['i', f64, y], ['j', u(8), x]], y)), loop('l', [['i', f64, z], ['j', u(8), x]], z)))
    },
    // The names that a term binds itself, not those that the terms in it bind.
    binders: () => {
        const x = get('x')
        assertEq(binders(let_('v', x, let_('w', x, x))).join(), 'v')
        assertEq(binders(match(x, [[['a'], 'p', x], [['b'], null, x], [null, 'q', x]])).join(), 'p,q')
        assertEq(binders(loop('l', [['i', f64, x], ['j', f64, x]], x)).join(), 'i,j')
        assertEq(binders(block('l', f64, x)).length, 0)
    },
    // A term leaves to the labels of its `br`s that no region inside it binds, however deep they stand.
    leaves: () => {
        /** @type {Typed} */
        const one = [f64, ['lit', f64, 1]]
        /** @type {(label: string) => Typed} */
        const out = label => [never, ['br', label, one]]
        /** @type {readonly (readonly [Typed, readonly string[]])[]} */
        const cases = [
            [one, []],
            [out('return'), ['return']],
            [[f64, ['op', 'add', [one, out('L')]]], ['L']],
            [[f64, ['block', 'L', f64, out('L')]], []],
            [[f64, ['block', 'L', f64, [f64, ['op', 'add', [out('L'), out('M')]]]]], ['M']],
            [[f64, ['loop', 'L', [['i', f64, out('M')]], out('L')]], ['M']],
            [[f64, ['let', 'x', one, [never, ['br', 'return', out('L')]]]], ['return', 'L']],
        ]
        assert(cases.every(([t, labels]) => equal(leaves(t), labels)))
    },
    sealed: () => {
        const any = sealed('Any', 'any')
        assert(equal(any, ['sealed', 'Any', 'any', null]))
        assert(equal(only(any, 'number', 'string'), ['sealed', 'Any', 'any', ['number', 'string']]))
        assert(equal(trap('no'), ['trap', 'no']))
        // A trap on misuse is a trap with a mark.
        assert(equal(misuse('no'), ['trap', 'no', 'misuse']))
        // A trap that a release build assumes away has its own mark.
        assert(equal(assumed('no'), ['trap', 'no', 'assumed']))
        // A cast is a `match` whose other arm traps, and a cast to every variant is a `let`.
        assert(equal(cast(only(any, 'number'), get('v'), 'x', x => x), match(get('v'), [[['number'], 'x', get('x')], [null, null, trap('not number')]])))
        assert(equal(cast(only(any, 'null', 'undefined'), get('v'), 'x', n(1n)), match(get('v'), [[['null', 'undefined'], 'x', n(1n)], [null, null, trap('not null or undefined')]])))
        assert(equal(cast(any, get('v'), 'x', get('x')), let_('x', get('v'), get('x'))))
        // A sealed type is copy when its interface names each of its variants as copy: a subset may be, the whole type not.
        /** @type {SealedDef} */
        const def = { variants: ['a', 'b', 'c'], carrier: 'i64', dup: 'dup', drop: 'drop', copy: ['a', 'b'] }
        assert(isCopy(def, only(any, 'b', 'a')))
        assert(!isCopy(def, only(any, 'a', 'c')))
        assert(!isCopy(def, any))
        /** @type {SealedDef} */
        const counted = { variants: ['a'], carrier: 'i64' }
        assert(!isCopy(counted, only(any, 'a')))
    },
    let_: () => {
        // The body is a term, or a function of the local.
        assert(equal(let_('x', n(1n), get('x')), ['let', 'x', n(1n), get('x')]))
        assert(equal(let_('x', n(1n), x => add(x, x)), ['let', 'x', n(1n), add(get('x'), get('x'))]))
    },
    derived: () => {
        assert(equal(if_(get('c'), n(1n), n(2n)), ['match', get('c'), [[['true'], null, n(1n)], [['false'], null, n(2n)]]]))
        assert(equal(not(get('b')), if_(get('b'), false_, true_)))
        assert(equal(ne(get('a'), get('b')), not(eq(get('a'), get('b')))))
        assert(equal(return_(n(1n)), br('return', n(1n))))
    },
    loop: () => {
        // The body is a term, or a function of the parameters' locals in their order.
        assert(equal(loop('l', [['i', f64, n(0n)]], get('i')), ['loop', 'l', [['i', f64, n(0n)]], get('i')]))
        const params = /** @type {const} */ ([['i', f64, n(0n)], ['s', f64, n(1n)]])
        assert(equal(loop('l', params, (i, s) => add(i, s)), ['loop', 'l', params, add(get('i'), get('s'))]))
        assert(equal(next('l', [['i', n(1n)]]), br('l', make([['i', n(1n)]]))))
        // `trunc_sat` is the one operator that names a range.
        assert(equal(trunc_sat(u(8), get('x')), ['op', 'trunc_sat', [get('x')], u(8)]))
    },
    exact: () => {
        /** The test of a float `y` that `exact` writes. @type {(y: Term) => Term} */
        const test = y => let_('k', trunc_sat(u(8), y), if_(eq(float(get('k')), y), get('k'), trap('inexact')))
        // A local or a literal is read where it stands, twice; any other float is bound first.
        assert(equal(exact(u(8), get('x'), 'k', k => k), test(get('x'))))
        assert(equal(exact(u(8), lit(f64c, 3), 'k', k => k), test(lit(f64c, 3))))
        assert(equal(exact(u(8), add(get('x'), get('y')), 'k', k => k), let_('k.float', add(get('x'), get('y')), test(get('k.float')))))
    },
    fn: () => {
        const params = /** @type {const} */ ([['a', f64], ['b', f64]])
        assert(equal(fn(params, f64, (a, b) => add(a, b)).body, add(get('a'), get('b'))))
        const f = fn(params, f64, get('a'))
        assert(equal([f.params, f.result, f.body], [params, f64, get('a')]))
        const s = signature(params, bool)
        assert(equal([s.params, s.result], [params, bool]))
    },
    // An interface's function that may fail says so, and a throw is a call of `Functions.throw`.
    fails: () => {
        const v = own('v', sealed('Any', 'any'))
        const s = mayFail(signature([v], never))
        assert(equal([s.params, s.result, s.fails], [[v], never, true]))
        assertEq(signature([v], never).fails, undefined)
        assert(equal(throw_(get('x')), ['call', 'Functions', 'throw', [get('x')]]))
    },
    // A parameter that the callee owns says so, and a plain one borrows.
    own: () => {
        const v = own('v', f64)
        assert(equal(v, ['v', f64, 'own']))
        assertEq(`${isOwn(v)} ${isOwn(['w', f64])}`, 'true false')
    },
    // A module that defines a type sees it as one more interface, whose functions are the module's own that its kinds name.
    defines: () => {
        const cell = sealed('T', 'cell')
        const functions = /** @type {const} */ ([['tag', signature([['v', cell]], u(1))], ['tag', signature([['v', cell]], u(2))], ['other', signature([], u(1))]])
        /** @type {SealedDef} */
        const def = { variants: ['small', 'big'], kind: 'tag', carrier: 'i64' }
        const [only, ...rest] = interfacesOf({ imports: [], defines: { name: 'T', types: [['cell', def], ['plain', { variants: ['a'], carrier: 'i32' }]] }, functions })
        assertEq(rest.length, 0)
        assertEq(`${only[0]} ${only[1].abi} ${only[1].types.map(([k]) => k).join()} ${only[1].functions.map(([k, s]) => `${k}: ${s.result[2]}`).join()}`, 'T T cell,plain tag: 1')
        assertEq(interfacesOf({ imports: [], functions }).length, 0)
        assertEq(`${definedBy({ defines: { name: 'T', types: [] } })} ${definedBy({})}`, 'T null')
    },
    // The name of a field of a local in the passes of ownership: no local's name, and one that no other path shares.
    fieldNames: () => {
        assertEq(fieldName('p', 'x'), 'p[x]')
        assertEq(fieldName(fieldName('p', 'x'), 'y'), 'p[x][y]')
        // a key of the brackets that would spell that path is told from it by its length
        assertEq(fieldName('p', 'x][y'), 'p[\\4:x][y]')
        assertEq(fieldName('p', 'a[b'), 'p[\\3:a[b]')
        assertEq(fieldName('p', 'a\\b'), 'p[\\3:a\\b]')
        assert(isLocalName('p'))
        assert(!isLocalName(fieldName('p', 'x')))
        const within = isWithin('p')
        assert(within('p'))
        assert(within('p[x][y]'))
        assert(!within('pq'))
        assert(!within('q[p]'))
    },
}
