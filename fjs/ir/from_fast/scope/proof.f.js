/**
 * Proofs of [the scope helpers](./module.f.js): the refusal, L1's linked
 * names, and the binding of terms that do something, in order, at any
 * depth of a record literal too.
 *
 * @import { Value } from '../../../js/ast/types.ts'
 * @import { Lit, Param, Term } from '../../types.ts'
 * @import { _LoweredTerm, _Scope, _Wanted } from '../types.ts'
 * @import { Given } from './types.ts'
 */

import { assert, assertEq, assertNotNullish, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { any, builder, l0 } from '../../l0/module.f.js'
import { call, cast, constant, f64, false_, field, get, let_, lit, make, n, only, product, signature, true_ } from '../../module.f.js'
import {
    bindTerm, bodyIn, castCall, depthHint, getOf, givenOf, hasFunction, inTurn, isPure, isSpread, knowing, l1Of, letIn, linking, mapTyped, okCall, okDeep, okTyped, passed, passes, passing, pastOf, pure, refuse, settled, settledDeep, settledParts, signatureOf, standIn, standsFor,
    lowerThen, typeAt, typeHint, values, wantedOf, withPast, withoutType,
} from './module.f.js'
import { prepare } from '../../check/module.f.js'

/** A scope of the lowering of `f`, with these locals and functions. @type {(locals: readonly Param[], functions: readonly string[]) => _Scope} */
const scopeOf = (locals, functions) => ({
    ir: { name: 'f', locals, functions: functions.map(k => [k, signature([], any)]), imports: l0 },
    bindings: [],
    outer: () => null,
    imported: () => null,
    depth: 0,
    loops: [],
    inlining: [],
    building: [],
    module: () => error('no module'),
    closureOf: () => null,
})

/** A term that does something: a builder of no items. */
const begun = call('Containers', 'begin_array', [n(0n)])

/**
 * A lowering of values that this proof spells: a number is its literal,
 * `'begun'` is {@link begun}, `'bad'` is refused, and any other string is
 * a term that does not type-check.
 *
 * @type {(scope: _Scope, v: Value) => _LoweredTerm}
 */
const lowerValue = (_, v) => typeof v === 'number' ? ok(n(BigInt(v)))
    : v === 'begun' ? ok(begun)
    : v === 'bad' ? error('bad')
    : v === 'record' ? ok(make([['a', begun], ['b', make([['c', n(3n)], ['d', begun]])]]))
    : ok(get('missing'))

const empty = scopeOf([], [])

/** That scope as a build has it: the type that came with a term is taken as it is. @type {_Scope} */
const trusted = { ...empty, trusted: true }

/** What `rest` reads, as a product: the terms in order. @type {(s: _Scope, xs: readonly Term[]) => _LoweredTerm} */
const made = (_, xs) => ok(make(xs.map((x, k) => [`f${k}`, x])))

/** A literal of a float, as one term of its own type. @type {(v: number | string) => Lit} */
const litF64 = v => ['lit', f64, v]

/** What arguments that are such literals tell of a call. @type {(...vs: readonly (number | string)[]) => readonly Given[]} */
const on = (...vs) => vs.map(v => [f64, litF64(v)])

export const proof = {
    refuse: () => assertStructurallySame(refuse(empty)('no'), error('f: no')),
    // L1's names in a program, `get` of L1 itself, and none.
    linked: () => {
        const program = scopeOf([], ['l1.get', 'main'])
        assertEq(l1Of(program, 'get'), 'l1.get')
        assertEq(l1Of(program, 'add'), null)
        assert(linking(program) && !linking(empty))
        assertEq(getOf(program), 'l1.get')
        assertEq(getOf(scopeOf([], ['get'])), 'get')
        assertEq(getOf(empty), null)
    },
    standsFor: () => {
        const id = 0
        assertStructurallySame(standsFor(empty, id, ['local', 'a']).bindings, [[id, ['local', 'a']]])
    },
    // A stand-in made where another is in reach has another number, so
    // that each read finds its own term by the number alone; none is a
    // whole number, which every FAST binding is, one below zero too.
    standIn: () => {
        const outer = standIn(empty)
        const held = standsFor(empty, outer, ['local', 'a'])
        const inner = standIn(held)
        const both = standsFor(held, inner, ['local', 'b'])
        assertStructurallySame([outer, inner, standIn(both)], [-0.5, -1.5, -2.5])
        // a scope that holds FAST bindings numbered where the stand-ins
        // were, `-1` and `-2`, gives a stand-in that is neither
        const taken = standsFor(standsFor(empty, -2, ['local', 'p']), -1, ['local', 'q'])
        const fresh = standIn(taken)
        assert(!Number.isInteger(fresh) && !taken.bindings.some(([b]) => b === fresh))
        assertStructurallySame(standsFor(taken, fresh, ['local', 'r']).bindings.find(([b]) => b === fresh)?.[1], ['local', 'r'])
        for (const [id, name] of /** @type {const} */ ([[outer, 'a'], [inner, 'b']])) {
            assertStructurallySame(both.bindings.find(([b]) => b === id)?.[1], ['local', name])
        }
    },
    isPure: () => {
        for (const t of [get('a'), n(1n), constant('Any', 'undefined'), false_, true_, make([['a', n(1n)]]), field(get('a'), 'x')]) { assert(isPure(t)) }
        for (const t of [begun, make([['a', begun]]), field(begun, 'x')]) { assert(!isPure(t)) }
    },
    // A term that does something is bound to `#0`, unless the rest is only it.
    // Outside a build the checker is asked too, and a type that is not its own is a defect of the lowering.
    throw: {
        typeAt: () => typeAt(empty, begun, f64),
        refused: () => typeAt(empty, get('missing'), f64),
    },
    typeAt: () => {
        assertStructurallySame(typeAt(empty, begun, undefined), ok(builder))
        assertStructurallySame(typeAt(empty, begun, builder), ok(builder))
        assertStructurallySame(typeAt(trusted, begun, f64), ok(f64))
    },
    bindTerm: () => {
        assertStructurallySame(bindTerm(empty, begun, (_, name) => ok(make([['a', get(name)]]))), okTyped(let_('#0', begun, make([['a', get('#0')]])), product([['a', builder]])))
        // The rest that is only the local is the term, of the type that the local would be of.
        assertStructurallySame(bindTerm(empty, begun, (_, name) => ok(get(name))), okTyped(begun, builder))
        assertEq(typeHint(bindTerm(trusted, begun, (_, name) => ok(get(name)), f64)), f64)
        assertStructurallySame(bindTerm(empty, begun, () => error('later')), error('later'))
        assertEq(bindTerm(empty, get('missing'), () => ok(n(0n)))[0], 'error')
    },
    // The type of a lowered term goes with it where the lowering knows it, and a `let` around a term of a known type is of that type.
    typed: () => {
        assertStructurallySame(okTyped(begun, null), ok(begun))
        assertEq(typeHint(ok(begun)), undefined)
        assertEq(typeHint(error('no')), undefined)
        assertEq(typeHint(okTyped(begun, f64)), f64)
        assertStructurallySame(withoutType(okTyped(begun, f64)), ok(begun))
        assertStructurallySame(withoutType(error('no')), error('no'))
        // a refused `continue` names the parameters to widen, and what is lowered around it, or in its place, keeps them
        /** @type {_Wanted} */
        const wanted = [{ kind: 'loop', index: 2 }, [true, false]]
        /** @type {_LoweredTerm} */
        const refused = ['error', 'no', { wanted }]
        assertEq(wantedOf(refused), wanted)
        assertEq(wantedOf(error('no')), undefined)
        assertEq(wantedOf(ok(begun)), undefined)
        assertEq(wantedOf(lowerThen(/** @type {(x: Term) => _LoweredTerm} */ (x => ok(x)))(refused)), wanted)
        assertEq(wantedOf(bindTerm(empty, begun, () => refused)), wanted)
        assertStructurallySame(withoutType(refused), error('no'))
        // what is lowered around a term keeps its own type
        assertStructurallySame(lowerThen(/** @type {(x: Term) => _LoweredTerm} */ (x => okTyped(x, builder)))(okTyped(begun, f64)), okTyped(begun, builder))
        assertStructurallySame(lowerThen(/** @type {(x: Term) => _LoweredTerm} */ (x => ok(x)))(error('no')), error('no'))
        // A depth beside the type, or with none; a refusal stays as it is.
        assertEq(typeHint(okDeep(okTyped(begun, f64), 3)), f64)
        assertEq(typeHint(okDeep(ok(begun), 3)), undefined)
        assertEq(depthHint(okDeep(ok(begun), 3)), 3)
        assertEq(depthHint(okTyped(begun, f64)), undefined)
        assertEq(depthHint(error('no')), undefined)
        assertStructurallySame(okDeep(error('no'), 3), error('no'))
        const [tag, x] = okTyped(begun, f64)
        assertEq(tag, 'ok')
        assertEq(x, begun)
        // A term made of another is of the type that its maker says, and a refusal stays one; a call is of what the signature says.
        const boxed = mapTyped(/** @type {(x: Term) => Term} */ (x => call('Any', 'from_f64', [x])), any)
        assertStructurallySame(boxed(okTyped(get('x'), f64)), okTyped(call('Any', 'from_f64', [get('x')]), any))
        assertStructurallySame(boxed(error('no')), error('no'))
        assertStructurallySame(okCall(scopeOf([], ['g']), 'g', [begun]), okTyped(call('self', 'g', [begun]), any))
        assertStructurallySame(okCall(empty, 'g', []), ok(call('self', 'g', [])))
        const bound = bindTerm(trusted, begun, (_, name) => okTyped(make([['a', get(name)]]), f64))
        assertStructurallySame(bound, okTyped(let_('#0', begun, make([['a', get('#0')]])), f64))
        // not where the checker refuses the `let` whatever its body is: its local is bound already
        assertEq(typeHint(bindTerm({ ...scopeOf([['#0', f64]], []), trusted: true }, begun, () => okTyped(n(0n), f64))), undefined)
        // a known type of the term is the local's, and the checker is not asked: `missing` is no local
        assertStructurallySame(withoutType(bindTerm(trusted, get('missing'), (s, name) => ok(make([['a', get(name)], ['b', n(BigInt(s.ir.locals.length))]])), f64)),
            ok(let_('#0', get('missing'), make([['a', get('#0')], ['b', n(1n)]]))))
        assertStructurallySame(pure(trusted, begun, (s, y) => okTyped(y, assertNotNullish(s.ir.locals[0])[1]), f64), okTyped(begun, f64))
        assertStructurallySame(settled(() => okTyped(begun, f64), trusted, [0], (s, xs) => okTyped(xs[0], assertNotNullish(s.ir.locals[0])[1])), okTyped(begun, f64))
        assertStructurallySame(settled(() => okTyped(begun, f64), trusted, [0], (s, xs) => okTyped(xs[0], assertNotNullish(s.ir.locals[0])[1]), settledDeep), okTyped(begun, f64))
        assertStructurallySame(settledParts(() => okTyped(begun, f64), trusted, [0], (_, x) => ok(x), (s, parts) => okTyped(parts[0][1], assertNotNullish(s.ir.locals[0])[1])), okTyped(begun, f64))
    },
    // What the lowering found of the calls that pass the bound goes with a lowered term, whatever else goes with it, into the scope of the next.
    past: () => {
        /** @type {readonly Given[]} */
        const one = [[any, null]]
        /** @type {readonly Given[]} */
        const two = [[any, null], [f64, litF64(1)]]
        const past = passing(empty, 'f', one, builder)
        const scope = /** @type {const} */ ({ ...empty, past })
        const more = passing({ ...scope, past: passing(scope, 'g', two, any) }, 'f', two, f64)
        const later = /** @type {const} */ ({ ...empty, past: more })
        assertEq(passed(empty, 'f', one), null)
        assert(!passes(empty, 'f') && passes({ ...empty, past }, 'f') && !passes({ ...empty, past }, 'g'))
        assertStructurallySame([passed(scope, 'f', one), passed(scope, 'f', two), passed(scope, 'f', [[any, litF64(1)]]), passed(scope, 'g', one)], [builder, null, null, null])
        assertStructurallySame([passed(later, 'f', one), passed(later, 'f', two), passed(later, 'g', two)], [builder, f64, any])
        // Calls of one text, as those on 0 and -0, are told apart, and a string is no part of the text of the next argument.
        const texts = passing({ ...empty, past: passing(empty, 'f', on(0), any) }, 'f', on(-0), f64)
        assertStructurallySame([on(0), on(-0), on(1)].map(xs => passed({ ...empty, past: texts }, 'f', xs)), [any, f64, null])
        assertEq(passed({ ...empty, past: passing(empty, 'f', on('a,b', 'c'), any) }, 'f', on('a', 'b,c')), null)
        /** @type {readonly Given[]} */
        const zero = [[any, ['constant', 'M', 'zero']]]
        const constants = /** @type {const} */ ({ ...empty, past: passing(empty, 'f', zero, f64) })
        assertStructurallySame([passed(constants, 'f', zero), passed(constants, 'f', [[any, ['constant', 'M', 'one']]])], [f64, null])
        for (const r of [ok(begun), okTyped(begun, f64), okDeep(okTyped(begun, f64), 3), okDeep(ok(begun), 3)]) {
            const carried = withPast(r, past)
            assertEq(pastOf(r), undefined)
            assertEq(withPast(r, undefined), r)
            assertEq(pastOf(carried), past)
            assertEq(typeHint(carried), typeHint(r))
            assertEq(depthHint(carried), depthHint(r))
            assertEq(pastOf(okDeep(carried, 5)), past)
            assertEq(knowing(empty, r), empty)
            assertEq(knowing(empty, carried).past, past)
            assertEq(knowing(scope, carried), scope)
        }
        assertEq(pastOf(withPast(error('no'), past)), past)
        // Each value is lowered with what the ones before it found, and the last says what all of them did.
        /** @type {(s: _Scope, v: Value) => _LoweredTerm} */
        const finding = (s, v) => withPast(ok(begun), passing(s, `${v}`, one, any))
        const [rs, { past: found }] = inTurn(finding, empty, ['a', 'b'])
        assertStructurallySame(rs.map(r => passed({ ...empty, past: pastOf(r) }, 'b', one)), [null, any])
        assertStructurallySame(pastOf(values(finding, empty, ['a', 'b'])), found)
        for (const r of [
            settled(finding, empty, ['a', 'b'], (_, xs) => ok(make([['x', xs[0]]]))),
            settledParts(finding, empty, ['a', 'b'], (_, x) => ok(x), (_, xs) => ok(xs[0][1])),
            bindTerm({ ...empty, past: found }, begun, (_, name) => ok(get(name))),
            letIn(empty, 'x', begun, builder, withPast(ok(get('x')), found)),
            letIn(empty, 'x', begun, builder, withPast(okTyped(get('x'), builder), found)),
        ]) { assertStructurallySame(pastOf(r), found) }
    },
    // What the arguments of a call tell of the body inlined on them: a local of its own or one that the call binds by its type, a literal and a constant by the term too.
    given: () => {
        const scope = scopeOf([['a', any], ['b', any]], [])
        assertStructurallySame(givenOf(scope, [ok(get('b')), ok(begun), ok(get('a')), ok(lit(f64, 1))]), [[any, null], [builder, null], [any, null], [assertOk(typeAt(scope, lit(f64, 1), undefined)), lit(f64, 1)]])
        // Not one local twice, a record or a boolean that does nothing, a refusal, or a term that the checker refuses.
        for (const rs of [[ok(get('a')), ok(get('a'))], [ok(make([['x', get('a')]]))], [ok(true_)], [error('no')], [ok(get('missing'))]]) { assertEq(givenOf(scope, rs), null) }
        const body = make([['x', get('#4')]])
        assertEq(bodyIn(body, 3, 0), body)
        assertEq(bodyIn(let_('#3', begun, let_('#4', begun, body)), 3, 2), body)
        assertEq(bodyIn(let_('#3', begun, begun), 3, 2), null)
        assertEq(bodyIn(let_('#4', begun, body), 3, 1), null)
    },
    // The last body of `let`s is asked for its type once, and each `let` around it has it; a `let` around a body that the checker refuses has none.
    lastBody: () => {
        const two = bindTerm(empty, begun, s => bindTerm(s, begun, (_, name) => ok(make([['a', get(name)]]))))
        assertStructurallySame(two, okTyped(let_('#0', begun, let_('#1', begun, make([['a', get('#1')]]))), product([['a', builder]])))
        assertEq(typeHint(bindTerm(empty, begun, () => ok(get('missing')))), undefined)
        assertEq(typeHint(bindTerm(empty, begun, () => ok(let_('x', get('missing'), n(0n))))), undefined)
    },
    // A `let` of a local of a declared type around a body that came with its type: typed where its value is of the declared type.
    letIn: () => {
        assertStructurallySame(letIn(empty, 'x', begun, builder, okTyped(get('x'), builder)), okTyped(let_('x', begun, get('x')), builder))
        assertStructurallySame(letIn(empty, 'x', begun, builder, ok(get('x'))), ok(let_('x', begun, get('x'))))
        assertStructurallySame(letIn(empty, 'x', begun, f64, okTyped(get('x'), f64)), ok(let_('x', begun, get('x'))))
        assertStructurallySame(letIn(empty, 'x', get('missing'), builder, okTyped(get('x'), builder)), ok(let_('x', get('missing'), get('x'))))
        assertStructurallySame(letIn(empty, 'x', begun, builder, error('no')), error('no'))
    },
    // The functions of a scope by name: by the checker's view of them where the scope holds it, else by the list.
    functions: () => {
        const listed = scopeOf([], ['l1.get', 'main'])
        const functions = listed.ir.functions
        /** @type {_Scope} */
        const viewed = { ...listed, ir: { ...listed.ir, prepared: prepare(functions, l0, null) } }
        for (const s of [listed, viewed, { ...viewed, ir: { ...viewed.ir, functions: [...functions] } }]) {
            assertStructurallySame(signatureOf(s, 'main'), signature([], any))
            assertEq(signatureOf(s, 'other'), undefined)
            assert(hasFunction(s, 'l1.get') && !hasFunction(s, 'l1'))
            assert(linking(s))
            assertEq(l1Of(s, 'get'), 'l1.get')
            assertEq(getOf(s), 'l1.get')
        }
        // names before and after L1's in the order of names are none of L1
        const others = scopeOf([], ['l0.x', 'l1', 'l2.x', 'main'])
        assert(!linking({ ...others, ir: { ...others.ir, prepared: prepare(others.ir.functions, l0, null) } }))
        const last = scopeOf([], ['a', 'b', 'l1.x'])
        assert(linking({ ...last, ir: { ...last.ir, prepared: prepare(last.ir.functions, l0, null) } }))
    },
    values: () => {
        assertStructurallySame(values(lowerValue, empty, [1, 'begun']), ok([n(1n), begun]))
        assertStructurallySame(values(lowerValue, empty, [1, 'bad']), error('bad'))
    },
    pure: () => {
        assertStructurallySame(withoutType(pure(empty, n(1n), (_, y) => ok(make([['a', y]])))), ok(make([['a', n(1n)]])))
        assertStructurallySame(withoutType(pure(empty, begun, (_, y) => ok(make([['a', y]])))), ok(let_('#0', begun, make([['a', get('#0')]]))))
    },
    // Each argument in order, one that does something bound before the next.
    settled: () => {
        assertStructurallySame(withoutType(settled(lowerValue, empty, [1, 'begun', 2], made)), ok(let_('#0', begun, make([['f0', n(1n)], ['f1', get('#0')], ['f2', n(2n)]]))))
        assertStructurallySame(withoutType(settled(lowerValue, empty, ['bad', 1], made)), error('bad'))
        // A record literal's fields at any depth, each bound in its order, the literals kept.
        assertStructurallySame(withoutType(settled(lowerValue, empty, ['begun', 'record'], made, settledDeep)), ok(let_('#0', begun, let_('#1', begun, let_('#2', begun,
            make([['f0', get('#0')], ['f1', make([['a', get('#1')], ['b', make([['c', n(3n)], ['d', get('#2')]])]])]]))))))
        assertStructurallySame(withoutType(settled(lowerValue, empty, ['record'], made)), ok(let_('#0', make([['a', begun], ['b', make([['c', n(3n)], ['d', begun]])]]), make([['f0', get('#0')]]))))
    },
    isSpread: () => {
        assert(isSpread(['...', 1]))
        assert(!isSpread(1) && !isSpread(['ref', 0]))
    },
    // A spread is `spread` of its value, which may refuse it.
    settledParts: () => {
        /** @type {(s: _Scope, x: Term) => _LoweredTerm} */
        const spread = (_, x) => x[0] === 'lit' && x[2] === 0n ? error('no spread') : ok(field(x, 'all'))
        /** @type {(s: _Scope, parts: readonly (readonly [boolean, Term])[]) => _LoweredTerm} */
        const parts = (_, ps) => ok(make(ps.map(([many, x], k) => [`${many ? 'many' : 'one'}${k}`, x])))
        assertStructurallySame(settledParts(lowerValue, empty, [1, ['...', 2]], spread, parts), ok(make([['one0', n(1n)], ['many1', field(n(2n), 'all')]])))
        assertStructurallySame(settledParts(lowerValue, empty, [['...', 0]], spread, parts), error('no spread'))
        assertStructurallySame(settledParts(lowerValue, empty, ['bad'], spread, parts), error('bad'))
    },
    // A local holding more kinds than a parameter takes is cast, once.
    castCall: () => {
        const wide = only(any, 'bigint', 'number')
        const scope = scopeOf([['a', wide], ['b', only(any, 'bigint')], ['c', any], ['x', f64]], [])
        /** @type {(v: Value) => _LoweredTerm} */
        const read = v => ok(get(/** @type {string} */ (v)))
        const big = only(any, 'bigint')
        assertStructurallySame(
            castCall((_, v) => read(v), scope, 'BigInt', 'add', [['p', big], ['q', big]], ['a', 'a']),
            ok(cast(big, get('a'), 'a.bigint', call('BigInt', 'add', [get('a.bigint'), get('a.bigint')]))))
        // a local of every kind
        assertStructurallySame(
            castCall((_, v) => read(v), scope, 'BigInt', 'negate', [['p', big]], ['c']),
            ok(cast(big, get('c'), 'c.bigint', call('BigInt', 'negate', [get('c.bigint')]))))
        const two = only(any, 'bigint', 'string')
        const three = only(any, 'bigint', 'number', 'string')
        const s = scopeOf([['a', three]], [])
        assertStructurallySame(
            castCall((_, v) => read(v), s, 'Any', 'same', [['p', two]], ['a']),
            ok(cast(two, get('a'), 'a.same', call('Any', 'same', [get('a.same')]))))
        // a parameter of any kind, an argument that holds only what it takes, or none of it, or no local
        assertStructurallySame(
            castCall((_, v) => v === 1 ? ok(lit(f64, 1)) : read(v), scope, 'M', 'f', [['p', any], ['q', big], ['r', only(any, 'string')], ['s', big], ['t', big]], ['a', 'b', 'a', 1, 'x']),
            ok(call('M', 'f', [get('a'), get('b'), get('a'), lit(f64, 1), get('x')])))
    },
}
