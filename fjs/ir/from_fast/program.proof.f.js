/**
 * The proofs of slice 11a's programs: the IR that the lowering makes of an
 * untyped program over a stand-in for L1, its refusals, [`link`](./module.f.js),
 * and the originals of [`programs.f.js`](./programs.f.js), which the
 * [host proof](./proof.mjs) runs against what the lowering makes of them.
 * They stand apart from [`proof.f.js`](./proof.f.js), which is near the
 * size that a file of the website may have.
 *
 * @module
 *
 * @import { Module, Param, Signature, Term, Type } from '../types.ts'
 * @import { _LowerRuntime } from './types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { generate } from '../../types/array/module.f.js'
import { any } from '../l0/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import {
    add, block, bool, br, call, call_ref, codeOf, constant, f64, f64c, false_, field, fn, get, int, let_, lit, loop as repeat, make, match,
    signature, trap, true_, trunc_sat, u,
} from '../module.f.js'
import { print } from '../print/module.f.js'
import { link } from './link/module.f.js'
import { lower, lowerMade } from './module.f.js'
import {
    apply as applyP, both as bothP, called as calledP, differ as differP, either as eitherP, first as firstP, kind as kindP, maybe as maybeP, method as methodP, mixed as mixedP, nested as nestedP, not as notP, opposite as oppositeP, order as orderP, otherwise as otherwiseP, pair as pairP, record as recordP, sign as signP, size as sizeP, sum3 as sum3P, twice as twiceP,
} from './programs.f.js'
import { programRuntime, standIn } from './stand_in.f.js'
import { runtime, sourceOf } from './testlib.f.js'
import {
    adder as adderC, applied as appliedC, callTwice as callTwiceC, viaCallback as viaCallbackC, given as givenC, constant as constantC, pair as pairC, methods as methodsC, nested as nestedC, usesModule as usesModuleC, local as localC, returned as returnedC, compose as composeC, doubler as doublerC, sameModule as sameModuleC, sameRecursive as sameRecursiveC, recursiveLocal as recursiveLocalC, sameLocal as sameLocalC, listed as listedC,
} from './closures.f.js'
import { read as readE, has as hasE, held as heldE, asValue as asValueE, passed as passedE } from './entries.f.js'
import { readEmpty, setRead, many, asValue as asValueR } from './refmaps.f.js'
import { properties, fromEntries as fromEntriesS, tests, maths, units, asValues as asValuesS } from './statics.f.js'
import { sum as sumF, firstPast } from './folds.f.js'
import {
    prepend as prependS, around as aroundS, chars as charsS, spreadCall as spreadCallS, spreadMixed as spreadMixedS, merged as mergedS, copied as copiedS, nestedSpread as nestedSpreadS, restLifted as restLiftedS, restInlined as restInlinedS, restEmpty as restEmptyS, restModule as restModuleS, forwarded as forwardedS, restCaptured as restCapturedS, swapped as swappedS, second as secondS,
} from './spreads.f.js'
import {
    pair as pairR, counted as countedR, both as bothR, nested as nestedR, whole as wholeR, missing as missingR, twice as twiceR, given as givenR, chosen as chosenR, reordered as reorderedR, kept as keptR,
} from './records.f.js'

/** The signatures of a module of one function, `f`. @type {(params: readonly Param[], result: Type) => Readonly<Record<string, Signature>>} */
export const only = (params, result) => ({ f: signature(params, result) })

/** What the lowering makes of a module's text, with its imports, over the runtime `r`. @type {(signatures: Readonly<Record<string, Signature>>, text: string, r?: Parameters<typeof lower>[1]) => ReturnType<ReturnType<typeof lower>>} */
export const over = (signatures, text, r = runtime) => {
    const { fast, imports } = assertOk(sourceOf(text))
    return lower(signatures, r)(fast, imports)
}

// programs

export const anyTwo = /** @type {const} */ ([['a', any], ['b', any]])

/**
 * A linked program as the program goldens read it: without Any's defines
 * and `any.*` / `string.*` / `heap.*` / `bracket.*` bodies, and with each
 * linked `any.X` / `string.length` / `string.unit` written as `Any.X` /
 * `String.*` again so the golden still shows the import form, and each
 * export as the body that its bracket moved aside (no-Rust L3). Heap
 * linking, short-path / heap String and the brackets are proved in
 * [`link/proof.f.js`](./link/proof.f.js) and the string IR proofs.
 *
 * @type {(m: Module) => Module}
 */
export const withoutLinkedAny = m => {
    /** @type {(name: string) => readonly [string, string] | null} */
    const linked = name => name.startsWith('any.') ? /** @type {const} */ (['Any', name.slice(4)])
        : name.startsWith('string.') ? /** @type {const} */ (['String', name.slice(7)])
        : null
    /** @type {(t: Term) => Term} */
    const rewrite = u => {
        switch (u[0]) {
            case 'let': { return ['let', u[1], rewrite(u[2]), rewrite(u[3])] }
            case 'op': { return u[3] === undefined ? ['op', u[1], u[2].map(rewrite)] : ['op', u[1], u[2].map(rewrite), u[3]] }
            case 'call': {
                const hit = u[1] === 'self' ? linked(u[2]) : null
                if (hit !== null) { return ['call', hit[0], hit[1], u[3].map(rewrite)] }
                // An internal call of a moved export body reads as the export's own name.
                if (u[1] === 'self' && u[2].startsWith('bracket.body.')) {
                    return ['call', 'self', u[2].slice(13), u[3].map(rewrite)]
                }
                return ['call', u[1], u[2], u[3].map(rewrite)]
            }
            case 'code': {
                // A code redirected to the entry that brackets it (L3), bracket.code.f, reads as the function's own
                // name in goldens.
                return u[1].startsWith('bracket.code.') ? ['code', u[1].slice(13)] : u
            }
            case 'call_ref': { return ['call_ref', rewrite(u[1]), u[2].map(rewrite)] }
            case 'make': { return ['make', u[1].map(([k, x]) => /** @type {const} */ ([k, rewrite(x)]))] }
            case 'field': { return ['field', rewrite(u[1]), u[2]] }
            case 'variant': { return ['variant', u[1], u[2], rewrite(u[3])] }
            case 'match': { return ['match', rewrite(u[1]), u[2].map(([vs, b, x]) => /** @type {const} */ ([vs, b, rewrite(x)]))] }
            case 'block': { return ['block', u[1], u[2], rewrite(u[3])] }
            case 'loop': { return ['loop', u[1], u[2].map(([k, type, x]) => /** @type {const} */ ([k, type, rewrite(x)])), rewrite(u[3])] }
            case 'br': { return ['br', u[1], rewrite(u[2])] }
            case 'constant': {
                const hit = u[1] === 'self' ? linked(u[2]) : null
                return hit !== null ? ['constant', hit[0], hit[1]] : u
            }
            default: { return u }
        }
    }
    /** @type {(name: string) => boolean} */
    const linkedName = name => linked(name) !== null || name.startsWith('heap.') || name.startsWith('bracket.')
    return {
        imports: [],
        constants: (m.constants ?? [])
            .filter(([k]) => !linkedName(k))
            .map(([k, c]) => /** @type {const} */ ([k, { type: c.type, value: rewrite(c.value) }])),
        functions: m.functions
            .filter(([k]) => !linkedName(k))
            .map(([k, f]) => {
                // An export whose body moved to bracket.body.f, the entry that brackets the Heap (L3), keeps the export
                // name; show that body.
                const body = m.functions.find(([j]) => j === `bracket.body.${k}`)
                const src = body !== undefined ? body[1] : f
                return /** @type {const} */ ([k, { ...src, body: rewrite(src.body) }])
            }),
        // Host heap brackets and host-object admission stay on the linked module; goldens omit them.
        exports: m.exports.filter(k => !k.startsWith('heap.') && !k.startsWith('any.')),
    }
}

/** The IR of a program's text over an L1 without `get`, where the program exports its own, printed without the interfaces that it imports. @type {(text: string) => string} */
export const ownGet = text => print(withoutLinkedAny(assertOk(over({}, text, { ...programRuntime, l1: { ...standIn, functions: standIn.functions.filter(([k]) => k !== 'get') } }))))

/** The IR of a program's text, which no table types, printed without the interfaces that it imports. @type {(text: string) => string} */
export const program = text => print(withoutLinkedAny(assertOk(over({}, text, programRuntime))))

/** A program's runtime with no D1: each literal is what the lowering's own rules make of it. @type {_LowerRuntime} */
const withoutD1 = { ...programRuntime, d1: false }

/** A program of the constant `c`, which may read the field of a literal, `t().x`, that `g`'s array makes an object. @type {(c: string) => string} */
const sharedField = c => `const t = () => ({ x: 1 })\nconst c = ${c}\nexport const f = () => c\nexport const g = () => [t()]`

/** `program` with no D1. @type {(text: string) => string} */
const programWithoutD1 = text => print(withoutLinkedAny(assertOk(over({}, text, withoutD1))))

/**
 * Why a program is refused: by the inline pass at the end of the lowering,
 * or by the lifetime pass, each of which types the plain stage as the
 * checker does. `lower` already reports under the export's name; lifetime
 * refusals must do the same where they are made.
 *
 * @type {(text: string) => string}
 */
export const refusedProgram = text => {
    const m = over({}, text, programRuntime)
    return m[0] === 'error' ? m[1] : assertError(lifetime(m[1]))
}

/**
 * A term of every kind, which calls, reads and names a function `name`
 * gives the name of: `add` as L1 has it, `l1.add` as a program links it.
 *
 * @type {(name: (k: string) => string) => Term}
 */
const everyKind = name => block('B', f64, let_('x', trunc_sat(u(8), lit(f64c, 1)), let_('y', add(get('x'), lit(f64c, 2)),
    let_('c', codeOf(name('add')), let_('r', call_ref(get('c'), [call('self', name('add'), [call('Any', 'from_f64', [get('y')])])]), let_('m', make([['k', get('r')]]),
        match(true_, [
            [['true'], null, br('B', field(get('m'), 'k'))],
            [null, null, repeat('L', [['i', f64, constant('Any', 'undefined')]], trap('t'))],
        ])))))))


/** A loop whose round sets its state to `next`, lowered and printed. @type {(next: string) => string} */
const loopOf = next => program(`export const f = (a, b) => {\n    let s = [a]\n    let i = 0\n    while (i < 2) {\n        s = ${next}\n        i = i + 1\n    }\n    return s\n}`)

/** A function whose local `q` is a record that no literal makes: the result of a loop. */
const looped = /** @type {const} */ ('export const f = a => {\n let r = { e: 1 }\n let i = 0\n while (i < a) { r = { e: r.e + 1 }\n i = i + 1 }\n const q = r\n')

/** Why a closure's frame refuses `looped`'s `q`, with no D1. */
const frame = /** @type {const} */ ('f: an item of an array is a value of any, and item 0 is { e: f64 }')

/** The count of the items of the frame of a group of `count` functions that capture nothing but each other. @type {(count: number) => string} */
const framed = count => {
    const members = generate(count, k => `const m${k} = k => k ? m${(k + 1) % count}(k - 1) : 0`)
    const text = program(`export const f = () => { ${members.join('; ')}; return m0; }`)
    // A frame of one to four items is made whole, by the row of its count.
    const [, whole] = text.split('array_of_')
    return whole === undefined ? text.split('array_begin(')[1].split(')')[0] : whole.split('(')[0]
}

/** A parameter of an integer of a range. */
const byte = /** @type {const} */ (['a', u(8)])

export const proof = {
    // The originals of slice 11a, which the host proof runs against what the lowering makes of them.
    // A call of a method that L1 has an operation for is that operation of
    // the receiver and the argument.
    methods: () => {
        assertEq(program('export const f = s => s.charCodeAt(0)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            0.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    l1.charCodeAt(p0, self.#n0)',
            '',
            'fn l1.charCodeAt(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        // A receiver that may be `undefined` is checked before an argument that does something.
        assertEq(program('export const f = (s, i) => s.charCodeAt(i >> 3)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            3.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any, p1: any) -> any =',
            '    let #0 = l1.requireObjectCoercible(p0)',
            '    let #1 =',
            '        match p1',
            '          number as #1 =>',
            '            let #2 = canon(from_bits(unseal(#1)))',
            '            let #i1.x =',
            '                let #numberShiftRight.args = { a: #2, b: 3.0 }',
            '                if if eq(float(trunc_sat(u(31), #numberShiftRight.args.a)), #numberShiftRight.args.a) then eq(float(trunc_sat(u(5), #numberShiftRight.args.b)), #numberShiftRight.args.b) else false then float(shr(trunc_sat(u(31), #numberShiftRight.args.a), trunc_sat(u(5), #numberShiftRight.args.b))) else Any.numberShiftRight(#numberShiftRight.args.a, #numberShiftRight.args.b)',
            '            seal(any.only(number), to_bits(canon(#i1.x)))',
            '          else =>',
            '            l1.shiftRight(p1, self.#n0)',
            '    l1.charCodeAt(#0, #1)',
            '',
            'fn l1.shiftRight(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.charCodeAt(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.requireObjectCoercible(v: any) -> any =',
            '    v',
            '',
            'export f',
            '',
        ].join('\n'))
        // Neither a binding, an arrow, nor a receiver that is never nullish is checked.
        for (const [text, name] of [['(s, i) => s.at(i)', 'at'], ['a => a.filter(x => x)', 'filter'], ['a => a.every(x => x)', 'every'], ["() => 'ab'.charCodeAt(1 + 1)", 'charCodeAt']]) {
            const t = program(`export const f = ${text}`)
            assertEq(t.includes(`l1.${name}(`), true, text)
            assertEq(t.includes('requireObjectCoercible'), false, text)
        }
        // An arrow callback of `every` or `filter` is inlined into the loop over an array, and L1 is called for the other kinds.
        assertEq(program('export const f = a => a.every((x, i) => i < 1)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    match p0',
            '      array as E0.array =>',
            '        let #i0.b =',
            '            let E0.n = Any.length(E0.array)',
            '            loop E0 (E0.i: f64 = 0.0)',
            '                if lt(E0.i, float(E0.n))',
            '                then',
            '                    let E0.k = trunc_sat(u(31), E0.i)',
            '                    if eq(float(E0.k), E0.i)',
            '                    then',
            '                        let E0.item = Any.item(E0.array, E0.k)',
            '                        if lt(E0.i, 1.0) then br E0 { E0.i: add(E0.i, 1.0) } else false',
            '                    else',
            "                        trap('inexact')",
            '                else',
            '                    true',
            '        if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '      else as E0.other =>',
            '        let #0 = Any.fixed_begin_2(code(#f1), 0, 2, Any.undefined)',
            '        l1.every(E0.other, #0)',
            '',
            'fn #f1(#self: any.only(function), #a0: any, #a1: any) -> any =',
            '    let #0 = #a0',
            '    let #1 = #a1',
            '    let #i1.b =',
            '        match #1',
            '          number as #2 =>',
            '            let #3 = canon(from_bits(unseal(#2)))',
            '            lt(#3, 1.0)',
            '          else =>',
            '            l1.lessThan(#1, self.#n0)',
            '    if #i1.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '',
            'fn l1.lessThan(a: any, b: any) -> bool =',
            '    false',
            '',
            'fn l1.every(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        const kept = program('export const f = (a, p) => a.filter((x, i, xs) => x < p)')
        assertEq(kept.includes('loop F0 (') && kept.includes('loop F0.kept (') && kept.includes('l1.filter(F0.other, '), true)
        // A receiver that holds an array alone has no other arm; a callback that is refused refuses the call.
        const only = program('export const f = () => [1, 2].every(x => x === 1)')
        assertEq(only.includes('loop E1 (') && !only.includes('l1.every('), true)
        assertEq(assertError(over({}, 'export const f = a => a.every(x => x ** 2)', programRuntime)).includes('**'), true)
        // A receiver that holds no array, or a callback of more than three parameters, calls L1 alone.
        assertEq(program("export const f = () => 'ab'.every(x => x)").includes('loop E'), false)
        assertEq(program('export const f = a => a.every((x, i, xs, y) => y)').includes('loop E'), false)
        assertEq(program('export const f = a => a.every((...xs) => xs)').includes('loop E'), false)
        assertEq(program('export const f = () => (1.5).every(x => x)').includes('loop E'), false)
        assertEq(program('export const f = a => a.at(x => x)').includes('loop E'), false)
        // A callback that answers a record literal: D1 makes it its object, a value of any, so L1's call stays for a
        // receiver that is no array.
        for (const m of ['every', 'filter']) {
            const text = program(`export const f = a => a.${m}((x, i) => ({ i }))`)
            assertEq(text.includes(`l1.${m}(`), true)
            // with no D1, the record is no condition, and L1's call is the only one
            const without = programWithoutD1(`export const f = a => a.${m}((x, i) => ({ i }))`)
            assertEq(without.includes('loop E') || without.includes('loop F'), false)
        }
        // A throw in `filter`'s callback would leave its mask's builder behind: a callback that may throw, itself or
        // through a helper that the program inlines, is L1's call.
        {
            const thrown = program('export const f = a => a.filter(x => { throw x })')
            assertEq(thrown.includes('loop F') || !thrown.includes('l1.filter('), false)
            const helped = program("const check = b => { if (!b) { throw 'failed' } return undefined }\nexport const f = a => a.filter(x => { check(x !== 1)\n return x === 2 })")
            assertEq(helped.includes('loop F') || !helped.includes('l1.filter('), false)
            // `every`'s callback opens no builder, so its throw stays inlined
            assertEq(program('export const f = a => a.every(x => { if (x === 1) { throw x }\n return x === 2 })').includes('loop E'), true)
        }
        // A receiver of no `any` is read and called as any callee is.
        assertOk(over({}, 'export const f = () => (1n + 2n).at(0)', programRuntime))
        assertEq(program('export const f = () => ({ at: 1 }).at(0)').includes('l1.call(self.#n0, Any.array_of_1('), true)
        // A float receiver is boxed, and is never nullish.
        assertEq(program('export const f = () => (1.5).at(0)').includes('l1.at(self.#n0, self.#n1)'), true)
        // A missing field of a record fails, as the receiver or as the argument.
        assertEq(assertError(over({}, 'export const f = () => ({ a: 1 }).b.at(0)', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = s => s.at(({ a: 1 }).b)', programRuntime)), 'f: { a: f64c } has no field b')
        assertOk(over({}, 'export const f = s => s.charCodeAt()', programRuntime))
        assertOk(over({}, 'export const f = s => s.at()', programRuntime))
        assertOk(over({}, 'export const f = (s, i) => s.at(i, i)', programRuntime))
        assertOk(over({}, 'export const f = s => s.at(...s)', programRuntime))
        assertOk(over({}, 'export const f = s => s.at(1n + 2n)', programRuntime))
        assertEq(assertError(over({}, 'export const f = s => s.at(2n ** 2n)', programRuntime)), 'f: ** is not in this slice')
        assertEq(assertError(over({}, 'export const f = () => (2n ** 2n).at(0)', programRuntime)), 'f: ** is not in this slice')
    },
    programOriginals: () => {
        assertEq(sum3P(1, 2, 3), 6)
        assertEq(sum3P('a', 1, 2), 'a12')
        assertEq(mixedP(5, 1), 3)
        assertEq(twiceP(3), 12)
        assertEq(notP(''), true)
        assertEq(oppositeP('2'), -2)
        assertEq(kindP(null), 'object')
        assertEq(differP(1, '1'), true)
        assertEq(orderP(1, 2), -1)
        assertEq(orderP(2, 1), 1)
        assertEq(orderP(1, 1), 0)
        assertEq(Number.isNaN(orderP(NaN, 1)), true)
        assertEq(signP(-3), -1)
        assertEq(signP(0), 0)
        assertEq(signP(3), 1)
        assertEq(eitherP(0, 'b'), 'b')
        assertEq(eitherP('a', 'b'), 'a')
        assertEq(bothP(0, 'b'), 0)
        assertEq(bothP('a', 'b'), 'b')
        assertEq(otherwiseP(null, 'b'), 'b')
        assertEq(otherwiseP(0, 'b'), 0)
        assertEq(sizeP('abc'), 'long')
        assertEq(sizeP([1]), 'short')
        assertEq(firstP(['x']), 'x')
        assertEq(nestedP({ a: { b: 7 } }), 7)
        assertEq(maybeP(undefined), undefined)
        assertEq(maybeP('ab'), 2)
        assertEq(applyP((/** @type {number} */ a, /** @type {number} */ b) => a * b, 3), 6)
        assertEq(methodP({ f: (/** @type {number} */ x) => x + 1 }), 2)
        assertStructurallySame(pairP(1), [1, 2])
        assertStructurallySame(recordP(1, 'b'), { a: 1, b: 'b' })
    },
    // A boolean is no function: JavaScript throws a TypeError, as L1's `call` does.
    calledOriginal: { throw: () => calledP(1, 2) },
    // `link` names what it links `l1.`, and keeps what the program reaches.
    // Slice 11b: a function that a program makes as a value is `make_function` of its lifted code, `(#self, #args) -> any`,
    // whose frame holds its captures that read values of the function around it, each boxed, and whose parameters are
    // the items of `#args`, `undefined` past its length. A capture of the module stands for what it does in the module.
    closures: () => {
        assertEq(program('export const f = a => b => a'), [
            'fn f(p0: any) -> any =',
            '    Any.function_push(Any.fixed_begin_1(code(#f1), 1, 1, Any.undefined), p0)',
            '',
            'fn #f1(#self: any.only(function), #a0: any) -> any =',
            '    let #0 = Any.frame(#self, 0)',
            '    let #1 = #a0',
            '    #0',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('const k = 3\nexport const f = a => () => () => [a, k]'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            3.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    Any.function_push(Any.fixed_begin_0(code(#f1), 1, 0, Any.undefined), p0)',
            '',
            'fn #f1(#self: any.only(function)) -> any =',
            '    let #0 = Any.frame(#self, 0)',
            '    Any.function_push(Any.fixed_begin_0(code(#f2), 1, 0, Any.undefined), #0)',
            '',
            'fn #f2(#self: any.only(function)) -> any =',
            '    let #0 = Any.frame(#self, 0)',
            '    Any.array_of_2(#0, self.#n0)',
            '',
            'export f',
            '',
        ].join('\n'))
        // A capture of a capture of the module's function stands for that function, so the frame holds nothing.
        assertEq(program('const double = x => x * 2\nexport const f = a => b => double(b)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            2.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    Any.fixed_begin_1(code(#f2), 0, 1, Any.undefined)',
            '',
            'fn #f2(#self: any.only(function), #a0: any) -> any =',
            '    let #0 = #a0',
            '    match #0',
            '      number as #1 =>',
            '        let #2 = canon(from_bits(unseal(#1)))',
            '        let #i1.x = mul(#2, 2.0)',
            '        seal(any.only(number), to_bits(canon(#i1.x)))',
            '      else =>',
            '        l1.multiply(#0, self.#n0)',
            '',
            'fn l1.multiply(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        // A function read as a value is one value at each read, as JavaScript's `===` tells: a function of the module that it
        // does not export is a constant that `init` makes, and one that a function defines is made where it is defined.
        assertEq(program('const g = () => 0\nexport const f = () => g === g'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            0.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'const #v0: any.only(function) =',
            '    let root.#v0 = Any.fixed_begin_0(code(#f0), 0, 0, Any.undefined)',
            '    let rooted.#v0 = Any.root_constant(root.#v0)',
            '    root.#v0',
            '',
            'fn f() -> any =',
            '    let #i0.b = l1.strictEquals(self.#v0, self.#v0)',
            '    if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '',
            'fn #f0(#self: any.only(function)) -> any =',
            '    self.#n0',
            '',
            'fn l1.strictEquals(a: any, b: any) -> bool =',
            '    false',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = a => {\n    const g = x => x + a\n    return [g, g]\n}'), [
            'fn f(p0: any) -> any =',
            '    let #0 = Any.function_push(Any.fixed_begin_1(code(#f1), 1, 1, Any.undefined), p0)',
            '    Any.array_of_2(#0, #0)',
            '',
            'fn #f1(#self: any.only(function), #a0: any) -> any =',
            '    let #0 = Any.frame(#self, 0)',
            '    let #1 = #a0',
            '    match #1',
            '      number as #2 =>',
            '        let #3 = canon(from_bits(unseal(#2)))',
            '        match #0',
            '          number as #4 =>',
            '            let #5 = canon(from_bits(unseal(#4)))',
            '            let #i2.x = add(#3, #5)',
            '            seal(any.only(number), to_bits(canon(#i2.x)))',
            '          else =>',
            '            l1.add(#1, #0)',
            '      else =>',
            '        l1.add(#1, #0)',
            '',
            'fn l1.add(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        // A capture of a constant of the module reads the constant, once `init` makes it.
        assertEq(program('const a = [1]\nexport const f = () => () => a'), [
            'const #c0: any.only(array) =',
            '    let root.#c0 =',
            '        Any.array_of_1(',
            '            let #i0.x =',
            '                block #i0.: f64',
            '                    1.0',
            '            seal(any.only(number), to_bits(canon(#i0.x)))',
            '        )',
            '    let rooted.#c0 = Any.root_constant(root.#c0)',
            '    root.#c0',
            '',
            'fn f() -> any =',
            '    Any.fixed_begin_0(code(#f1), 0, 0, Any.undefined)',
            '',
            'fn #f1(#self: any.only(function)) -> any =',
            '    self.#c0',
            '',
            'export f',
            '',
        ].join('\n'))
        // A program keeps a constant that no function reads where its value may throw, and is refused where the
        // lowering refuses it. A list of values throws nothing, so it is left out.
        assertEq(program('const u = [1]\nconst k = null.a\nexport const f = a => a'), [
            'const #c1: any =',
            '    l1.get(Any.null, "a")',
            '',
            'fn f(p0: any) -> any =',
            '    p0',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(assertError(over({}, 'const k = 2n ** 2n\nexport const f = a => a', programRuntime)), '#c0: ** is not in this slice')
        // A function that only a call reads stays inlined.
        assertEq(program('export const f = a => {\n    const g = x => x\n    return g(a)\n}'), 'fn f(p0: any) -> any =\n    p0\n\nexport f\n')
        // A function of the module that calls itself, not last, and that it does not export is a function of the IR, of
        // `any` alone, which the export calls and no export names.
        assertEq(program('const g = x => x ? [g(x.a)] : x\nexport const f = a => g(a)'), [
            'fn f(p0: any) -> any =',
            '    #h0(p0)',
            '',
            'fn #h0(p0: any) -> any =',
            '    if l1.toBoolean(p0)',
            '    then',
            '        let #0 = #h0(l1.get(p0, "a"))',
            '        Any.array_of_1(#0)',
            '    else',
            '        p0',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.strictEquals(a: any, b: any) -> bool =',
            '    false',
            '',
            'fn l1.toBoolean(v: any) -> bool =',
            '    l1.strictEquals(v, v)',
            '',
            'export f',
            '',
        ].join('\n'))
        // A function of the module that calls itself and that nothing calls is not lowered, so what it holds is not refused.
        assertEq(program('const dead = x => x ** x + dead(x)\nexport const f = x => x'), 'fn f(p0: any) -> any =\n    p0\n\nexport f\n')
        // One that something calls is lowered, and what it holds may be refused, by its name.
        assertEq(assertError(over({}, 'const g = x => x ** 1 + g(x)\nexport const f = x => g(x)', programRuntime)), '#h0: ** is not in this slice')
        // A recursive local can escape directly or through another closure.
        assertOk(over({}, 'export const f = a => {\n    const g = x => 1 + g(x)\n    return g\n}', programRuntime))
        assertOk(over({}, 'export const f = a => {\n    const g = x => 1 + g(x)\n    return () => g\n}', programRuntime))
        // A group that a function defines is made as values of its members, each of its own block (B2 of #4631).
        assertOk(over({}, 'export const f = n => { const a = x => x ? n : b; const b = x => x ? a : n; return a; }', programRuntime))
        // Two groups, each of its own frame and its own places.
        const two = program('export const f = n => { const a = k => k ? b(n) : 0; const b = k => a(k); const c = k => k ? d(n) : 1; const d = k => c(k); return [a, c]; }')
        assert(two.includes('make_member(code(#f2), #0, 1, 1)') && two.includes('make_member(code(#f4), #1, 1, 1)'))
        // The address of a member is the byte of its group's block at its place, and the block's first 8 bytes hold
        // no item: the frame of a group of up to 8 holds its captures alone, and one of 9 an `undefined` more.
        assertEq([2, 8, 9, 16, 17].map(framed).join(), '0,0,1,1,2')
        // A frame still needs boxable captures.
        assertEq(assertError(over(only([['a', u(32)]], any), 'export const f = a => () => a', programRuntime)),
            'f: an item of an array is a value of any, and item 0 is u(32)')
        assertEq(assertError(over({}, 'export const f = a => b => b ** a', programRuntime)), '#f1: ** is not in this slice')
        assertEq(assertError(over({}, 'export const f = a => {\n    const g = x => x\n    return g ** g\n}', programRuntime)), 'f: ** is not in this slice')
        assertEq(assertError(over({}, "import { x } from './y.f.js'\nexport const f = a => b => x", programRuntime)), 'f: an import of ./y.f.js is not in this slice')
        assertEq(assertError(over({}, "import { x } from './y.f.js'\nconst g = () => x\nexport const f = () => g", programRuntime)), '#f0: an import of ./y.f.js is not in this slice')
        // An export read as a value is the one constant of its lifted code, not its signature's.
        assert(program('export const g = a => a\nexport const f = a => g').includes('self.#v0'))
    },
    // Slice 11c: a spread in an array, an object or the arguments of a call is
    // what L1's `toIterable` or `objectSpread` makes of it: an array's items pushed by one
    // `push_all`, an object's properties pushed one by one;
    // a rest parameter is an array of the arguments past the others.
    spreads: () => {
        assertEq(program('export const f = a => [1, ...a]'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    let #0 = l1.toIterable(p0)',
            '    let S1.n.float = add(1.0, float(Any.length(#0)))',
            '    let S1.n = trunc_sat(u(31), S1.n.float)',
            '    if eq(float(S1.n), S1.n.float)',
            '    then',
            '        let S1.b0 = Any.array_push(Any.array_begin(S1.n), self.#n0)',
            '        let S1.b1 = Any.array_append(S1.b0, #0)',
            '        Any.array_seal(S1.b1)',
            '    else',
            "        trap('inexact')",
            '',
            'fn l1.toIterable(v: any) -> any.only(array) =',
            '    match v',
            '      array as v.array =>',
            '        v.array',
            '      else =>',
            "        trap('not array')",
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = (g, a) => g(...a, 2)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            2.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any, p1: any) -> any =',
            '    l1.call(',
            '        p0,',
            '        let #0 = l1.toIterable(p1)',
            '        let S1.n.float = add(1.0, float(Any.length(#0)))',
            '        let S1.n = trunc_sat(u(31), S1.n.float)',
            '        if eq(float(S1.n), S1.n.float)',
            '        then',
            '            let S1.b0 = Any.array_append(Any.array_begin(S1.n), #0)',
            '            let S1.b1 = Any.array_push(S1.b0, self.#n0)',
            '            Any.array_seal(S1.b1)',
            '        else',
            "            trap('inexact')",
            '    )',
            '',
            'fn l1.call(f: any, args: any) -> any =',
            '    f',
            '',
            'fn l1.toIterable(v: any) -> any.only(array) =',
            '    match v',
            '      array as v.array =>',
            '        v.array',
            '      else =>',
            "        trap('not array')",
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = o => ({ a: 1, ...o })'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    let #0 =',
            '        match l1.objectSpread(p0)',
            '          object as object =>',
            '            object',
            '          else =>',
            "            trap('not object')",
            '    let S1.n.float = add(1.0, float(Any.length(#0)))',
            '    let S1.n = trunc_sat(u(31), S1.n.float)',
            '    if eq(float(S1.n), S1.n.float)',
            '    then',
            '        let S1.b0 = Any.object_push(Any.object_begin(S1.n), "a", self.#n0)',
            '        let S1.b1 = Any.object_append(S1.b0, #0)',
            '        Any.object_seal(S1.b1)',
            '    else',
            "        trap('inexact')",
            '',
            'fn l1.objectSpread(v: any) -> any.only(array, object) =',
            '    match v',
            '      array | object as v.container =>',
            '        v.container',
            '      else =>',
            "        trap('not array or object')",
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = a => (x, ...r) => [x, r]'), [
            'fn f(p0: any) -> any =',
            '    Any.function_begin(code(#f1), 0, 1, Any.undefined)',
            '',
            'fn #f1(#self: any.only(function), #args: any.only(array)) -> any =',
            '    let #0 = if lt(0, Any.length(#args)) then Any.item(#args, 0) else Any.undefined',
            '    let #1 =',
            '        let R.n.float = if lt(1.0, float(Any.length(#args))) then sub(float(Any.length(#args)), 1.0) else 0.0',
            '        let R.n = trunc_sat(u(31), R.n.float)',
            '        if eq(float(R.n), R.n.float)',
            '        then',
            '            loop R (R.b: any.only(array) = Any.array_begin(R.n), R.i: f64 = 0.0)',
            '                if lt(R.i, float(R.n))',
            '                then',
            '                    let R.k.float = add(R.i, 1.0)',
            '                    let R.k = trunc_sat(u(31), R.k.float)',
            '                    if eq(float(R.k), R.k.float)',
            '                    then',
            '                        let R.pushed = Any.array_push(R.b, Any.item(#args, R.k))',
            '                        br R { R.b: R.pushed, R.i: add(R.i, 1.0) }',
            '                    else',
            "                        trap('inexact')",
            '                else',
            '                    Any.array_seal(R.b)',
            '        else',
            "            trap('inexact')",
            '    Any.array_of_2(#0, #1)',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('const g = (a, ...r) => [a, r]\nexport const h = x => g(x, 1, 2)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'const #n1: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            2.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn h(p0: any) -> any =',
            '    let #0 = Any.array_of_2(self.#n0, self.#n1)',
            '    Any.array_of_2(p0, #0)',
            '',
            'export h',
            '',
        ].join('\n'))
        // What a spread or a rest parameter of this slice refuses: a spread of what
        // is no value of any, a computed key, too few arguments for one with a rest parameter, and an export
        // with one that the table types, whose signature has no rest; one that it does not type is a value.
        assertEq(assertError(over({}, 'export const f = a => [...(2n ** 2n)]', programRuntime)), 'f: ** is not in this slice')
        // With no D1 a record stays a record, which is no value of any, so no body of L1 takes it.
        assertEq(assertError(over({}, 'export const f = a => [...({ a: 1n })]', withoutD1)), 'f: a spread of { a: int(1, 1) } is not in this slice')
        assertEq(assertError(over({}, 'export const f = a => typeof ({ a: 1n })', withoutD1)), 'f: typeof of { a: int(1, 1) } is not in this slice')
        assertEq(assertError(over({}, 'export const f = a => ({ a: 1n }) + a', withoutD1)), 'f: add of { a: int(1, 1) } and any is not in this slice')
        assertEq(assertError(over({}, `export const g = a => a\n${looped} return g(q) }`, withoutD1)), 'f: g\'s p0 is any, not { e: f64 }')
        // `Math.abs` and `Math.sqrt` under another name are the values that they name, which this L1 does not give.
        assertEq(assertError(over({}, 'const { abs } = Math\nexport const f = a => [abs]', programRuntime)), 'f: Math.abs is not in this slice')
        assertEq(assertError(over({}, 'const { sqrt } = Math\nexport const f = a => [sqrt]', programRuntime)), 'f: Math.sqrt is not in this slice')
        assertOk(over({}, 'export const f = a => [(1n + 2n), ...a]', programRuntime))
        assertOk(over({}, 'export const f = a => ({ ...a, b: (1n + 2n) })', programRuntime))
        // A computed key: L1's toPropertyKey of it, read before its value; one of a record is refused.
        assertEq(program('export const f = o => ({ [o]: 1, ...o })').includes('l1.toPropertyKey(p0)'), true)
        // D1 makes a record literal under a computed key its object, whose key L1 makes.
        assertOk(over({}, 'export const f = o => ({ [{ a: 1n }]: 1 })', programRuntime))
        assertEq(assertError(over({}, 'export const f = o => ({ [{ a: 1n }]: 1 })', withoutD1)), 'f: a computed key of { a: int(1, 1) } is not in this slice')
        assertOk(over({}, 'export const f = a => (1n + 2n)(...a)', programRuntime))
        // A spread into a function that a call would inline calls the function as its value.
        assertEq(program('const g = x => x\nexport const f = a => g(...a)').includes('Any.call(\n        self.#v0,\n        let #0 = l1.toIterable(p0)'), true)
        assertOk(over({}, 'const g = (x, ...r) => r\nexport const f = () => g()', programRuntime))
        assertOk(over({}, 'const g = (...r) => r\nexport const f = () => g(1n + 2n)', programRuntime))
        assertEq(assertError(over({ f: signature([], any) }, 'export const f = (...r) => r', programRuntime)), 'f: a rest parameter is not in this slice')
        assertEq(program('export const f = (...r) => r').endsWith('\nexport value.f\n'), true)
        // A pure term that does not type-check, as a spread, an item beside one, a rest item and a callee, and a callee that
        // does not lower; and a program whose L1 has no toIterable.
        assertEq(assertError(over({}, 'export const f = a => [...({ a: 1 }).b]', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = a => [({ a: 1 }).b, ...a]', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'const g = (...r) => r\nexport const f = () => g(({ a: 1 }).b)', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = a => (({ a: 1 }).b)(...a)', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = a => (2n ** 2n).f(...a)', programRuntime)), 'f: ** is not in this slice')
        const noIterable = { ...programRuntime, l1: { ...standIn, functions: standIn.functions.filter(([k]) => k !== 'toIterable') } }
        assertEq(assertError(over({}, 'export const f = a => [...a]', noIterable)), "f: a spread uses L1's toIterable, which the program does not link")
        const noKey = { ...programRuntime, l1: { ...standIn, functions: standIn.functions.filter(([k]) => k !== 'toPropertyKey') } }
        assertEq(assertError(over({}, 'export const f = a => ({ [a]: 1 })', noKey)), "f: a computed key uses L1's toPropertyKey, which the program does not link")
    },
    // A parameter with a default is a parameter past the function's `length`:
    // an inlined call that gives no argument for it reads `undefined`, so its
    // default is taken, and one that gives more arguments than the function
    // has parameters lowers them where they stand.
    defaults: () => {
        assertEq(program('const g = (a, b = 1) => b\nexport const f = a => g(a)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    self.#n0',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('const g = (a, b = 1) => b\nexport const f = a => g(a, a)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    if',
            '        match p0',
            '          undefined =>',
            '            true',
            '          else =>',
            '            false',
            '    then',
            '        self.#n0',
            '    else',
            '        p0',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('const g = (a, b = 1, c) => [b, c]\nexport const f = a => g(a)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    Any.array_of_2(self.#n0, Any.undefined)',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('const g = (a, b = a) => b\nexport const f = a => g(a, 2, a.x)'), [
            'fn f(p0: any) -> any =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            let #0 = l1.get(p0, "x")',
            '            2.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        // An argument past the parameters is lowered where it stands and stands
        // for none of them, whatever the function: one whose parameter with a
        // default of `undefined` nothing reads is the function without it.
        assertEq(program('const g = (a, b = undefined) => a\nexport const f = a => g(a, a)'), [
            'fn f(p0: any) -> any =',
            '    p0',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('const g = a => a\nexport const f = a => g(a, a.x, a)'), [
            'fn f(p0: any) -> any =',
            '    let #0 = l1.get(p0, "x")',
            '    p0',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        // Fewer arguments than the `length`: a parameter that the call gives no argument for is `undefined`, as in JavaScript.
        assertOk(over({}, 'const g = (a, b = 1) => b\nexport const f = () => g()', programRuntime))
        assertOk(over({}, 'const g = (a, b) => b\nexport const f = a => g(a)', programRuntime))
    },
    // The originals of slice 11b, which the host proof runs against what the lowering makes of them.
    closureOriginals: () => {
        assertEq(adderC(1)(2), 3)
        assertEq(appliedC(1), 2)
        assertEq(callTwiceC(/** @type {(x: any) => any} */ (x => x + 1)), 3)
        assertEq(viaCallbackC(2), 5)
        assertStructurallySame(givenC(/** @type {(g: any, x: any) => any} */ ((g, x) => g(x))), [1, 3])
        assertEq(constantC()(), 42)
        const [a, b] = pairC(1, 2)
        assertEq(a() + b(), 3)
        const o = methodsC(1)
        assertEq(o.get() + o.add(2), 4)
        assertEq(nestedC(1)(2)(3), 6)
        assertEq(usesModuleC(1)(2), 15)
        assertEq(localC(1)(1), 3)
        assertEq(returnedC(1)(1), 2)
        assertEq(composeC(/** @type {(x: any) => any} */ (x => x * 3))(1), 9)
        assertEq(doublerC()(4), 8)
        assertEq(sameModuleC(), true)
        assertEq(sameRecursiveC(), true)
        assertStructurallySame(recursiveLocalC(), [7, 13, true, false])
        const recursive = program('const g = x => x ? g : false\nconst alias = g\nexport const f = x => [g(x), alias(x), g]')
        assertEq(recursive.includes('self.#v0'), true)
        assertEq(recursive.includes('#h0(p0)'), true)
        assertEq(recursive.includes('then\n        #self'), true)
        assertStructurallySame(sameLocalC(1), [true, 2])
        assertStructurallySame(listedC()(), [1, 2])
    },
    // The helpers `entry` and `hasEntry`, which a program binds to L1's bodies, as JavaScript answers them; the host
    // proof runs the same programs as WASM. An L1 without the bodies refuses the helper.
    entries: () => {
        assertEq(readE([5], 0), 5)
        assertEq(hasE([5], 1), false)
        assertStructurallySame(heldE(), [undefined, true, undefined, false, 7, 'x', false, undefined])
        assertStructurallySame(asValueE({ a: 2 }), [true, true, false, 2, 2, 2, true, undefined])
        assertStructurallySame(passedE({ a: undefined }), [undefined, true])
        const text = /** @type {const} */ ('const entry = (a, b) => {\n    const x = Object.getOwnPropertyDescriptor(a, b);\n    return x?.enumerable ? x.value : undefined;\n};\nexport const f = (o, k) => entry(o, k)\n')
        assertEq(assertError(over({}, text, programRuntime)), 'f: #c0: entry is not in this slice')
        // Over an L1 with both bodies, each helper read is the module's one value of its lifted code, which calls the body
        // and boxes `hasEntry`'s boolean; a helper that no term reads leaves neither its value nor its code.
        const two = /** @type {const} */ ([['o', any], ['k', any]])
        const withHelpers = /** @type {const} */ ({ ...programRuntime, l1: { ...standIn, functions: [...standIn.functions, /** @type {const} */ (['entry', fn(two, any, get('o'))]), /** @type {const} */ (['hasEntry', fn(two, bool, false_)])] } })
        const both = print(withoutLinkedAny(assertOk(over({}, text.replace('entry(o, k)', '[entry(o, k), hasEntry]').replace('const entry', 'const hasEntry = (a, b) => {\n    const x = Object.getOwnPropertyDescriptor(a, b);\n    return x?.enumerable === true;\n};\nconst entry'), withHelpers))))
        assertEq(both.includes('self.#helper.hasEntry.value'), true)
        assertEq(both.includes('fn #helper.hasEntry('), true)
        assertEq(both.includes('fn #helper.entry('), true)
        assertEq(print(withoutLinkedAny(assertOk(over({}, text, withHelpers)))).includes('#helper.hasEntry'), false)
    },
    // The helper `refMap`, which a program binds to a function value whose frame holds the map's trie and whose code
    // reads and sets it through L1's bodies, as JavaScript answers it; the host proof runs the same programs as WASM.
    // An L1 without both bodies refuses the helper.
    refMaps: () => {
        assertEq(readEmpty([1]), undefined)
        assertEq(setRead({}, 2), 2)
        assertEq(setRead([], undefined), undefined)
        const all = many()
        assertStructurallySame(all.slice(0, 4), [7, 'seven', 7, undefined])
        for (let i = 0; i < 40; i = i + 1) { assertEq(all[Number(i + 4)], i) }
        assertStructurallySame(asValueR(), [true, false, true, false, 2, 2])
        const text = 'const empty = (key, value) => {\n    const ids = new WeakMap()\n    let next = 1n\n    const get = (node, i) => {\n        while (true) {\n            if (node === undefined) { return undefined }\n            if (i === 1n) { return node.value }\n            node = i & 1n ? node.one : node.zero\n            i >>= 1n\n        }\n    }\n    const set = (node, i, newValue) => {\n        const { value, zero, one } = node ?? {}\n        return i === 1n ? { value: newValue, zero, one } :\n            i & 1n ? { value, zero, one: set(one, i >> 1n, newValue) } :\n            { value, zero: set(zero, i >> 1n, newValue), one }\n    }\n    const make = root => {\n        const self = (key, value) => {\n            const existing = ids.get(key)\n            const old = existing === undefined ? undefined : get(root, existing)\n            if (value === undefined) { return [old, self] }\n            const i = existing ?? next\n            if (existing === undefined) { next += 1n }\n            ids.set(key, i)\n            return [old, make(set(root, i, value))]\n        }\n        return self\n    }\n    return value === undefined ? [undefined, empty] : make(undefined)(key, value)\n}\nexport const f = k => empty(k)\n'
        assertEq(assertError(over({}, text, programRuntime)), 'f: #c0: refMap is not in this slice')
        // Over an L1 with both bodies, the helper is the module's one value of its lifted code, whose frame holds the
        // empty trie; a program that reads no map leaves neither.
        const two = /** @type {const} */ ([['root', any], ['key', any]])
        const three = /** @type {const} */ ([['root', any], ['key', any], ['value', any]])
        const withBodies = /** @type {const} */ ({ ...programRuntime, l1: { ...standIn, functions: [...standIn.functions, /** @type {const} */ (['refMapRead', fn(two, any, get('root'))]), /** @type {const} */ (['refMapWrite', fn(three, any, get('root'))])] } })
        const lowered = print(withoutLinkedAny(assertOk(over({}, text, withBodies))))
        assertEq(lowered.includes('self.#helper.refMap.value'), true)
        assertEq(lowered.includes('fn #helper.refMap('), true)
        assertEq(lowered.includes('l1.refMapWrite'), true)
        const readOnly = /** @type {const} */ ({ ...programRuntime, l1: { ...standIn, functions: [...standIn.functions, /** @type {const} */ (['refMapRead', fn(two, any, get('root'))])] } })
        assertEq(assertError(over({}, text, readOnly)), 'f: #c0: refMap is not in this slice')
        assertEq(print(withoutLinkedAny(assertOk(over({}, 'export const f = k => k\n', withBodies)))).includes('#helper.refMap'), false)
    },
    widenedJoin: () => {
        // A parameter narrowed to its first value, `null`, that a `continue` in an arm of a joined `if` gives an
        // array: the narrowed body fails to lower, so the loop is lowered widened.
        const text = ['export const f = a => {', '    let t = null', '    let n = 0', '    while (true) {',
            '        if (n > 5) { n = n + 1 } else { if (a > 1) { t = [n]', '            n = n + 1', '            continue } }',
            '        if (n > a) { break }', '    }', '    return t', '}'].join('\n')
        assertEq(program(text).includes('loop L0'), true)
    },
    // A record that a loop makes, and that reaches where a program needs a value of `any`: D1 makes its literal its
    // object, so each such place takes it.
    unboxedRecord: () => {
        /** @type {(tail: string, head?: string) => void} */
        const taken = (tail, head = '') => { assertOk(over({}, `${head}export const f = a => { let r = { b: 1 }\n let i = 0\n while (i < 3) { r = { b: r.b + 1 }\n i = i + 1 }\n ${tail} }`, programRuntime)) }
        taken('return g(1, r)', 'const g = (...xs) => xs\n')
        taken('return [...a, r]')
        taken('return { ...a, x: r }')
        taken('return a(...a, r)')
        taken('return r(...a)')
        taken('return a.at(r)')
        taken('return r?.b')
        // With no D1, the record stays one, which each such place refuses.
        /** @type {(tail: string, head?: string) => string} */
        const refused = (tail, head = '') => assertError(over({}, `${head}export const f = a => { let r = { b: 1 }\n let i = 0\n while (i < 3) { r = { b: r.b + 1 }\n i = i + 1 }\n ${tail} }`, withoutD1))
        assertEq(refused('return g(1, r)', 'const g = (...xs) => xs\n'), 'f: an item of a rest parameter is a value of any, and item 1 is { b: f64 }')
        assertEq(refused('return [...a, r]'), 'f: an item of an array is a value of any, and part 1 is { b: f64 }')
        assertEq(refused('return { ...a, x: r }'), 'f: a value of an object is a value of any, and part 1 is { b: f64 }')
        assertEq(refused('return a(...a, r)'), 'f: an argument of a call is a value of any, and part 1 is { b: f64 }')
        assertEq(refused('return r(...a)'), 'f: a call of { b: f64 } in a program is not in this slice: only one of any, a float or a boolean is')
        assertEq(refused('return a.at(r)'), 'f: the argument of the method at is { b: f64 }')
        assertEq(refused('return r?.b'), 'f: ?. of { b: f64 } is not in this slice')
    },
    // A group of functions that call each other: of the module, each member is its one constant, which its peers and
    // the program read, and call where its code is not fixed; of local functions, each member a value of its own over one shared group array.
    groupsOfModule: () => {
        const group = /** @type {const} */ ('const even = n => n === 0 ? true : odd(n - 1)\nconst odd = n => n === 0 ? false : even(n - 1)\n')
        assertEq(program(`${group}export const f = n => [even(n), odd]`).includes('const #v'), true)
        // A call of a member of fixed code calls the code on the member's one value, a missing argument `undefined`
        // (direct calls, A); one of more arguments than the code takes, or of a member of generic code, calls the value.
        const pair = /** @type {const} */ ('const even = (n, m) => n === 0 ? m : odd(n - 1)\nconst odd = n => n === 0 ? false : even(n - 1, n, 5)\n')
        const direct = program(`${pair}export const f = n => [even(n), odd(n, 1)]`)
        assertEq(direct.includes('#f0(self.#v0, p0, Any.undefined)'), true)
        assertEq(direct.includes('Any.call_2(self.#v1, p0, '), true)
        assertEq(direct.includes('Any.call_3(self.#v0, '), true)
        const rest = /** @type {const} */ ('const ev = (n, ...r) => n === 0 ? r : od(n - 1)\nconst od = n => n === 0 ? [] : ev(n - 1, 2)\n')
        assertEq(program(`${rest}export const f = n => ev(n)`).includes('Any.call_1(self.#v0, p0)'), true)
        const local = /** @type {const} */ ('export const f = a => {\n const ev = n => n === 0 ? true : od(n - 1)\n const od = n => n === 0 ? false : ev(n - 1)\n')
        assertOk(over({}, `${local} return [ev] }`, programRuntime))
        assertOk(over({}, `${local} return ev(a) }`, programRuntime))
        // The group's frame is an array of `any`, and what follows the group is lowered after it: each refuses as such.
        assertEq(assertError(over(only([['a', u(32)]], any), 'export const f = a => {\n const ev = n => n === 0 ? a : od(n - 1)\n const od = n => n === 0 ? a : ev(n - 1)\n return ev }', programRuntime)),
            'f: an item of an array is a value of any, and item 0 is u(32)')
        assertEq(assertError(over({}, `${local} return ev(a) ** a }`, programRuntime)), 'f: ** is not in this slice')
        // A local function whose value a program cannot make where it is defined is lifted where it is read, and refused
        // there as such.
        assertEq(assertError(over(only([['a', u(32)]], any), 'export const f = a => {\n const g = () => a\n return [g, g] }', programRuntime)),
            'f: an item of an array is a value of any, and item 0 is u(32)')
    },
    // A function literal called where it is made builds no closure: a callback that an inlined function calls once, and
    // the answer of one called at once, bound or not. One read as a value is built.
    immediate: () => {
        /** Whether the program builds a closure, whose lifted code is a function of it. @type {(text: string, r?: _LowerRuntime) => boolean} */
        const builds = (text, r = programRuntime) => {
            /** @type {Module} */
            const m = assertOk(over({}, text, r))
            return m.functions.some(([k]) => k.startsWith('#f'))
        }
        const then = /** @type {const} */ ('const then = (r, k) => r === null ? 0 : k(r)\n')
        assertEq(builds(`${then}export const f = (a, b) => then(a, x => then(b, y => [x, y]))`), false)
        assertEq(builds('const both = k => [k(1), k(2)]\nexport const f = a => both(x => [x, a])'), true)
        assertEq(builds('const all = (k, ...r) => k(r)\nexport const f = a => all(x => x, a, a)'), false)
        const pair = /** @type {const} */ ('const pair = a => {\n const x = a.length\n return b => [x, b] }\n')
        assertEq(builds(`${pair}export const f = (a, b) => pair(a)(b)`), false)
        assertEq(builds(`${pair}export const f = (a, b) => pair(a)(b.length)`), false)
        assertEq(builds(`${pair}export const f = (a, b) => {\n const g = pair(a)\n return [g(b), g(a)] }`), false)
        assertEq(builds('const pair = (a, c) => b => [a, b, c]\nexport const f = (a, b) => pair(a)(b)'), false)
        assertEq(builds(`${pair}export const f = a => [pair(a)]`), true)
        assertEq(builds(`${pair}export const f = (a, b) => {\n const g = pair(a)\n return [g(b), g] }`), true)
        assertEq(builds(`${pair}export const f = (a, b) => pair(a)(...b)`), true)
        assertEq(builds('export const f = (a, b) => {\n const pair = x => y => [x, y, b]\n return [pair(a)(b), pair(b)(a.length)] }'), false)
        // A function with a rest parameter, or one that comes to be called inside its own body, is called as before.
        assertEq(builds('const pair = (...a) => b => [a, b]\nexport const f = (a, b) => pair(a)(b)'), true)
        assertEq(builds('const use = g => g(g)(1)\nexport const f = a => use(x => y => [x, y, a])'), true)
        // Past the program's bound on inlining the closure is built and called.
        assertEq(builds(`${pair}export const f = (a, b) => pair(a)(b)`, { ...programRuntime, inlineLimit: 0 }), true)
        assertEq(builds(`${pair}export const f = (a, b) => pair(a)(b.length)`, { ...programRuntime, inlineLimit: 0 }), true)
        assertEq(assertError(over(only([['a', u(32)]], any), 'const pair = a => b => [a, b]\nexport const f = a => pair(a)([a].length)', programRuntime)),
            'f: an item of an array is a value of any, and item 0 is u(32)')
    },
    // A loop parameter whose type no bound loosens is a value of `any` in a program, its first value boxed, and each
    // `continue` boxes what it gives; D1 makes a record literal that reaches it its object.
    boxedParameters: () => {
        assertEq(program('export const f = a => {\n let i = 0n\n while (a > i) { i = 2n }\n return i }').includes('loop L0'), true)
        const r = /** @type {const} */ ('export const f = a => {\n const r = { c: 1n, d: a + 1 }\n')
        // A record local of pure fields is built as its object, so a loop parameter of any takes it.
        assertOk(over({}, `${r} let s = r\n let i = 0\n while (i < a) { s = r\n i = i + 1 }\n return s.d }`, programRuntime))
        assertOk(over({}, `${r} let s = 0n\n let i = 0\n while (i < a) { s = r\n i = i + 1 }\n return s }`, programRuntime))
        // A record that a term chooses, each arm a literal, is its object in that arm, so a `continue` may give it.
        const chosen = /** @type {const} */ ('export const f = a => {\n const r = a > 0 ? { c: 1n } : { c: 2n }\n let s = a\n let i = 0\n while (i < a) { s = ')
        assertOk(over({}, `${chosen}r\n i = i + 1 }\n return s }`, programRuntime))
        assertEq(assertError(over({}, `${chosen}(2n ** 2n).x\n i = i + 1 }\n return s }`, programRuntime)), 'f: ** is not in this slice')
        // A loop's result that a `continue` gives: D1 makes the loop's literal its object.
        assertOk(over({}, `${looped} let s = a\n let j = 0\n while (j < a) { s = q\n j = j + 1 }\n return s }`, programRuntime))
        assertEq(assertError(over({}, `${looped} let s = a\n let j = 0\n while (j < a) { s = q\n j = j + 1 }\n return s }`, withoutD1)), 'f: a loop parameter of any is given { e: f64 }')
        assertEq(assertError(over({}, 'export const f = a => {\n let i = 0n\n while (a > i) { i = 2n ** i }\n return i }', programRuntime)), 'f: ** is not in this slice')
        // An array whose first item is the string 'continue' is a value, not a `continue`.
        assertOk(over({}, "export const f = a => {\n let s = a\n let i = 0\n while (i < 2) { s = ['continue', null]\n i = i + s.length }\n return s }", programRuntime))
    },
    // A function that a function defines and whose value is not made: one that calls itself is refused why, any
    // other is inlined where it is called and refused where it is read as a value.
    unmade: () => {
        assertEq(assertError(over({}, 'export const f = a => {\n const g = k => k === 0 ? (2n ** 2n).x : g(k - 1)\n return g(a) }', programRuntime)), 'f: ** is not in this slice')
        assertEq(assertError(over({}, 'export const f = a => {\n const g = k => (2n ** 2n).x\n return [g] }', programRuntime)), '#f1: ** is not in this slice')
        // A loop's result that a closure's frame holds: D1 makes the loop's literal its object.
        assertOk(over({}, `${looped} const g = k => k === 0 ? q.e : g(k - 1)\n return [g] }`, programRuntime))
        assertOk(over({}, `${looped} const g = k => q.e\n return [g] }`, programRuntime))
        // with no D1, such a function is refused as a value, and inlined where it is called
        assertEq(assertError(over({}, `${looped} const g = k => k === 0 ? q.e : g(k - 1)\n return [g] }`, withoutD1)), frame)
        assertEq(assertError(over({}, `${looped} const g = k => q.e\n return [g] }`, withoutD1)), frame)
        assertOk(over({}, `${looped} const g = k => q.e\n return g(1) }`, programRuntime))
    },
    // An integer of a range that a signature gives is the IR's in a program too, with a literal or another of one.
    typedIntegers: () => {
        assertEq(print(withoutLinkedAny(assertOk(over({ f: signature([byte], u(9)) }, 'export const f = a => a + 1n', programRuntime)))).includes('add(a, 1)'), true)
        assertOk(over({ f: signature([byte], int(-255n, 1n)) }, 'export const f = a => 1n - a', programRuntime))
        assertOk(over({ f: signature([byte], u(16)) }, 'export const f = a => a * a', programRuntime))
        assertOk(over({ f: signature([byte], u(8)) }, 'export const f = a => a / 2n', programRuntime))
        assertOk(over({ f: signature([byte], int(-255n, 0n)) }, 'export const f = a => -a', programRuntime))
    },
    // A method of a table, whose frame holds the function of the module that it calls, calls it as a value: a record
    // that two calls take is an object, once, where it stands.
    tableRecords: () => {
        const p = program('const g = (o, a) => [o.x, a]\nexport const t = { m: a => {\n const o = { x: 1 }\n return [g(o, 1), g(o, a)]\n} }')
        assertEq(p.split('Any.object_of_1("x"').length, 2)
        assertOk(over({}, 'const g = (o, a) => [o.x, a]\nexport const t = [a => () => {\n const o = { x: 1 }\n return [g(o, 1), g(o, a)]\n}]', programRuntime))
    },
    // A record that a closure's frame holds is built as its object where it is defined, where its fields do nothing;
    // else it stays a record, which the frame then refuses.
    framedRecords: () => {
        assertOk(over({}, 'export const f = a => {\n const r = { c: 1n, d: a.x === 1 }\n return () => r.c }', programRuntime))
        assertOk(over({}, 'export const f = a => {\n const r = { c: { e: a.x === 1 } }\n return () => r.c }', programRuntime))
        assertEq(assertError(over({}, 'export const f = a => {\n const r = { c: (2n ** 2n).x }\n return () => r.c }', programRuntime)), 'f: ** is not in this slice')
        assertOk(over({}, 'export const f = a => {\n const r = a > 0 ? { c: 1n } : { c: 2n }\n return () => r.c }', programRuntime))
        // with no D1, the frame's own rule builds each of them as its object
        assertOk(over({}, 'export const f = a => {\n const r = { c: 1n, d: a.x === 1 }\n return () => r.c }', withoutD1))
        assertOk(over({}, 'export const f = a => {\n const r = { c: { e: a.x === 1 } }\n return () => r.c }', withoutD1))
        assertOk(over({}, 'export const f = a => {\n const r = a > 0 ? { c: 1n } : { c: 2n }\n return () => r.c }', withoutD1))
        assertOk(over({}, 'export const f = a => {\n const r = { c: a(1) === 2, d: 1n }\n return () => r.c }', withoutD1))
        const qb = /** @type {const} */ ('export const f = a => {\n const q = a > 0 ? { e: true } : { e: false }\n')
        // D1 makes each literal that a field holds its object too: a record that a term chooses, one of a loop, one
        // that two fields share.
        assertOk(over({}, `${qb} return [{ c: q }, q.e] }`, programRuntime))
        assertOk(over({}, `${qb} const r = { c: q }\n return () => r.c }`, programRuntime))
        assertOk(over({}, `${looped} const g = k => k === 0 ? q.e : -g(k - 1)\n return g(a) }`, programRuntime))
        assertOk(over({}, 'export const f = a => {\n const q = { e: 1n }\n const r = { c: q, d: q }\n return () => r.c }', programRuntime))
        // with no D1, a field that is a record that a term chooses is none of an object, nor is the record around it,
        // and one that calls itself, not last, is refused why its value is not made
        assertEq(assertError(over({}, `${qb} return [{ c: q }, q.e] }`, withoutD1)), 'f: an item of an array is a value of any, and item 0 is { c: { e: bool } }')
        assertEq(assertError(over({}, `${qb} const r = { c: q }\n return () => r.c }`, withoutD1)), 'f: an item of an array is a value of any, and item 0 is { c: { e: bool } }')
        assertEq(assertError(over({}, `${looped} const g = k => k === 0 ? q.e : -g(k - 1)\n return g(a) }`, withoutD1)), frame)
        assertEq(assertError(over({}, 'export const f = a => {\n const q = { e: 1n }\n const r = { c: q, d: q }\n return () => r.c }', withoutD1)), 'f: an item of an array is a value of any, and item 0 is { c: { e: int(1, 1) }, d: { e: int(1, 1) } }')
    },
    recordSpreads: () => {
        // A spread whose fields are known where it is lowered is its fields: an object literal's own, or each field
        // of a binding that holds a record. A key keeps its first place and its last value; a replaced value is
        // left out where it does nothing a program sees: a literal, a binding, a literal of them, or a pure read.
        const own = program('export const f = o => ({ ...{ a: [], b: o === 1, c: { d: [1] } }, a: [o], c: 2 })')
        assertEq(own.includes('objectSpread'), false)
        assertEq(own.includes('"c"'), true)
        // D1 makes a record that a spread reads its object (a spread is where D1 loses its fields), so the spread is L1's.
        assertEq(program('export const f = o => {\n    const r = { a: o === 1, b: o === 2 }\n    return [{ ...r, a: 1 }, { ...r, b: [o] }]\n}').includes('objectSpread'), true)
        assertEq(programWithoutD1('export const f = o => {\n    const r = { a: o === 1, b: o === 2 }\n    return [{ ...r, a: 1 }, { ...r, b: [o] }]\n}').includes('objectSpread'), false)
        // Any other spread is L1's: of a value of `any`, of a call, or where a replaced value may do something.
        assertEq(program('export const f = o => ({ ...o, a: 1 })').includes('objectSpread'), true)
        assertEq(program('export const f = o => ({ ...[o], a: 1 })').includes('objectSpread'), true)
        assertEq(program('export const f = o => ({ ...{ a: o.b }, a: 1 })').includes('objectSpread'), true)
        assertEq(program('export const f = o => ({ ...{ a: [...o] }, a: 1 })').includes('objectSpread'), true)
        assertEq(program('export const f = o => ({ ...{ a: { [o]: 1 } }, a: 1 })').includes('l1.toPropertyKey(p0)'), true)
        assertEq(program('export const f = o => ({ ...{ a: o(1) }, a: 1 })').includes('objectSpread'), true)
        // A value that does something keeps its order: one that would move ahead of another such is L1's spread.
        assertEq(program('export const f = o => ({ ...{ a: 1, b: o(2) }, a: o(3) })').includes('objectSpread'), true)
        assertEq(program('export const f = o => ({ ...{ a: 1, b: o.y }, a: o.x })').includes('objectSpread'), true)
        assertEq(program('export const f = o => ({ ...{ a: 1, b: 2 }, a: o(3) })').includes('objectSpread'), false)
        assertEq(program('export const f = o => ({ ...{ a: o(1), b: 2 }, b: o(3) })').includes('objectSpread'), false)
        assertEq(program('export const f = o => ({ ...{ a: 1 }, [o]: 1 })').includes('l1.toPropertyKey(p0)'), true)
        assertEq(assertError(over({}, 'export const f = o => ({ ...{ a: (2n ** 2n).x }, a: 1 })', programRuntime)), 'f: ** is not in this slice')
    },
    continuedRecords: () => {
        // A stack of frames of three shapes in a loop's parameter of `any`: a record literal that an `if` makes, and
        // that a `continue` gives to the parameter, is its object where it is made, once, and so is one that a choice
        // makes beside a value of `any`.
        const framesText = 'export const f = (a, b) => {\n    let pending = { tag: \'value\', a, b, n: undefined }\n    while (pending !== undefined) {\n        const frame = pending\n        pending = frame.n\n        if (frame.tag !== \'value\') {\n            const i = frame.i\n            if (i === frame.a.length) { continue }\n            const next = i + 1 === frame.a.length ? pending : { ...frame, i: i + 1 }\n            if (frame.tag === \'array\') {\n                pending = { tag: \'value\', a: frame.a[Number(i)], b: frame.b[Number(i)], n: next }\n            } else {\n                const left = frame.a[Number(i)]\n                const right = frame.b[Number(i)]\n                if (left[0] !== right[0]) { return false }\n                pending = { tag: \'value\', a: left[1], b: right[1], n: next }\n            }\n            continue\n        }\n        const x = frame.a\n        const y = frame.b\n        if (x === y) { continue }\n        if (x === null || typeof x !== \'object\' || y === null || typeof y !== \'object\') { return false }\n        if (x instanceof Array) {\n            if (!(y instanceof Array) || x.length !== y.length) { return false }\n            pending = { tag: \'array\', a: x, b: y, i: 0, n: pending }\n        } else {\n            if (y instanceof Array) { return false }\n            const left = [x]\n            const right = [y]\n            if (left.length !== right.length) { return false }\n            pending = { tag: \'object\', a: left, b: right, i: 0, n: pending }\n        }\n    }\n    return true\n}'
        const frames = program(framesText)
        assertEq(programWithoutD1(framesText).includes('Any.object_begin(5)'), true)
        assertEq(frames.includes('Any.object_begin(5)'), true)
        // In a loop inside another, a literal that the inner `continue` gives is its object too.
        assertEq(program('export const f = a => {\n let p = { n: undefined, v: a }\n let i = 0\n while (i < 3) {\n let j = 0\n while (j < 2) {\n const k = j + i\n const s = { n: p, v: k, u: k }\n p = s\n j = j + 1 }\n i = i + 1 }\n return p }').includes('Any.object_of_3('), true)
        // One with a field that a loop makes: D1 makes both literals objects.
        assertOk(over({}, `${looped} let s = a\n let j = 0\n while (j < a) { const t = { c: q }\n s = t\n j = j + 1 }\n return s }`, programRuntime))
        assertEq(assertError(over({}, `${looped} let s = a\n let j = 0\n while (j < a) { const t = { c: q }\n s = t\n j = j + 1 }\n return s }`, withoutD1)), 'f: a loop parameter of any is given { c: { e: f64 } }')
        assertEq(program('export const f = (a, b) => {\n    let pending = { tag: \'value\', a, b, n: undefined }\n    while (pending !== undefined) {\n        const frame = pending\n        pending = frame.n\n        if (frame.tag !== \'value\') {\n            const i = frame.i\n            if (i === frame.a.length) { continue }\n            const next = i + 1 === frame.a.length ? pending : { ...frame, i: i + 1 }\n            if (frame.tag === \'array\') {\n                pending = { tag: \'value\', a: frame.a[Number(i)], b: frame.b[Number(i)], n: next }\n            } else {\n                const left = frame.a[Number(i)]\n                const right = frame.b[Number(i)]\n                if (left[0] !== right[0]) { return false }\n                pending = { tag: \'value\', a: left[1], b: right[1], n: next }\n            }\n            continue\n        }\n        const x = frame.a\n        const y = frame.b\n        if (x === y) { continue }\n        if (x instanceof Array) {\n            pending = { tag: \'array\', a: x, b: y, i: 0, n: pending }\n        } else {\n            const left = [x]\n            const right = [y]\n            pending = { tag: \'object\', a: left, b: right, i: 0, n: pending }\n        }\n    }\n    return true\n}').includes('Any.object_begin(5)'), true)
    },
    // D1 decides, before any function is lowered, which literals of a program are objects; what it counted comes with
    // the lowering. A budget that runs out makes every literal an object; a module that is no program asks no D1.
    d1: () => {
        const { fast, imports } = assertOk(sourceOf('export const f = a => {\n const o = { x: a === 1 }\n return o.x\n}'))
        /** @type {(r: _LowerRuntime) => readonly [boolean, unknown]} */
        const made = r => {
            const m = assertOk(lowerMade({}, r)(fast, imports))
            return [print(m.module).includes('any.object_of_1('), m.d1]
        }
        const [kept, counted] = made(programRuntime)
        assertEq(kept, false)
        assertStructurallySame(counted, { sites: 1, literals: 1, objects: 0, products: 1, relaxedObjects: 0, exhausted: false, steps: 2 })
        const [made0, short] = made({ ...programRuntime, d1: { budget: 0 } })
        assertEq(made0, true)
        assertStructurallySame(short, { sites: 1, literals: 1, objects: 1, products: 0, relaxedObjects: 1, exhausted: true, steps: 1 })
        assertEq(assertOk(lowerMade({}, runtime)(fast, imports)).d1, undefined)
        assertEq(made(withoutD1)[1], undefined)
        // A loop's state of an operator's result stays a product (D1's relaxed decisions); a join that the lowering's types
        // do not hold so takes the strict ones, which make it an object, where the rules alone refuse it.
        assertEq(program('export const f = a => {\n let o = { x: 1 }\n let i = 0\n while (i < a) { o = { x: o.x + 1 }\n i = i + 1 }\n return o.x\n}').includes('object_begin'), false)
        const joined = 'export const f = (a, b) => (a === b ? { x: 1, y: true } : { x: a, y: false }).x'
        assertEq(program(joined).includes('Any.object_of_2('), true)
        assertEq(assertError(over({}, joined, withoutD1)), 'f: match: its arms are { x: f64c, y: bool }, { x: any, y: bool }, which no one type holds')
        // Tracked (#4699): with an explicit `f64` result, a record that a closure's frame holds is built as its object by
        // the frame's own rule, so its field reads `any` and the body is refused. D1 only adds object requirements, so
        // it does not lift that rule: the same refusal with D1 and without.
        const typed = /** @type {const} */ ({ f: signature([['a', any]], f64) })
        const framed = 'export const f = a => { const r = { x: 1 }; const g = () => r.x; return g() }'
        assertEq(assertError(over(typed, framed, programRuntime)), 'f: the body is any, not f64')
        assertEq(assertError(over(typed, framed, withoutD1)), 'f: the body is any, not f64')
        // A literal that another unit's context makes an object (`g`'s array) keeps its product in a unit that the
        // decisions refuse (`f`'s typed field read): that unit falls back to the rules without D1, as with no D1.
        {
            const shared = 'const t = () => ({ x: 1 })\nexport const f = () => t().x\nexport const g = () => [t()]'
            const both = /** @type {const} */ ({ f: signature([], f64) })
            assertOk(over(both, shared, programRuntime))
            assertOk(over(both, shared, withoutD1))
        }
        // the same in a lifted closure, whose square root needs the field's f64
        {
            const lifted = 'const t = () => ({ x: 1 })\nexport const f = () => () => Math.sqrt(t().x)\nexport const g = () => [t()]'
            assertOk(over({}, lifted, programRuntime))
            assertOk(over({}, lifted, withoutD1))
        }
        // the same in a constant of the module; a refusal that D1's decisions and the rules without D1 give each its
        // own way names both
        {
            assertOk(over({}, sharedField('Math.sqrt(t().x)'), programRuntime))
            assertOk(over({}, sharedField('Math.sqrt(t().x)'), withoutD1))
            assertEq(assertError(over({}, sharedField('[Math.sqrt(t().x), { [{ a: 1n }]: 1 }]'), programRuntime)),
                'f: #c0: sqrt of any: an operator takes integers or floats; without D1: #c0: a computed key of { a: int(1, 1) } is not in this slice')
        }
        // The field itself is a constant, which D1's decisions make `any`: where a function needs its f64, the module
        // is lowered with the constants by the rules without D1 first, and one that those refuse, `d`, still takes
        // D1's. A module refused so too keeps its first refusal.
        {
            const reads = /** @type {const} */ ("const t = () => ({ x: 1 })\nconst c = t().x\nconst made = e => { const r = { k: 'a', n: 0 }\n return { r, l: [r, e] } }\nconst d = made(1)\nexport const f = () => Math.sqrt(c)\nexport const g = () => [t(), d]")
            assertOk(over({}, reads, programRuntime))
            assertEq(assertError(over({}, reads, withoutD1)),
                'g: #c1: an item of an array is a value of any, and item 0 is { k: any.only(string), n: f64c }')
            assertEq(assertError(over({}, `${reads}\nexport const h = () => Math.sqrt(t())`, programRuntime)), 'f: sqrt of any: an operator takes integers or floats')
        }
        // A unit that D1's decisions refuse (`f`'s typed field read, as above) and the rules without D1 refuse too
        // (its computed key): the refusal names D1's first, and the one without D1 after it. `framed` above, the
        // same refusal both ways, names it once.
        {
            const keyed = /** @type {string} */ ('const t = () => ({ x: 1 })\nexport const f = () => { const k = ({ [{ a: 1n }]: 1 })\n return t().x }\nexport const g = () => [t()]')
            const both = /** @type {const} */ ({ f: signature([], f64) })
            assertEq(assertError(over(both, keyed, programRuntime)), 'f: the body is any, not f64; without D1: f: a computed key of { a: int(1, 1) } is not in this slice')
        }
    },
    // A record that a program boxes is the object that its literal is: a constant's, nested records too, built once
    // where an inlined function boxes its argument twice; a record of a field that is no pure value is refused.
    heapRecords: () => {
        const constant = program('const k = { a: 1, b: { c: 2 } }\nexport const f = () => k')
        assertEq(constant.includes('const #c0: any.only(object) ='), true)
        assertEq(constant.split('Any.object_of_').length - 1, 2)
        // A literal that makes a value of `any`, such as an array, is an object, since a record owns no such value.
        assertEq(program('const k = { a: 1, g: [1] }\nexport const f = () => k').includes('const #c0: any.only(object) ='), true)
        assertEq(program('const g = o => [o, o]\nexport const f = () => g({ a: 1 })').includes('Any.array_of_2(#0, #0)'), true)
        // A field of a local, boxed as `any`, and another argument beside the record, passed as it is.
        assertEq(program('const g = (o, p) => [o, o, p]\nexport const f = a => g({ a }, a)').includes('Any.array_of_3(#0, #0, p0)'), true)
        assertEq(program('const g = (o, p, q) => [o, o, p, p, q]\nexport const f = a => g({ a }, { b: a }, a)').includes('    let #1 = Any.object_of_1('), true)
        // A record that an inlined function returns, holding the argument twice, then boxed: the argument's object is
        // built once; one whose fields the function only reads is not built.
        assertEq(program('const g = o => ({ l: o, r: o })\nexport const f = () => [g({ a: 1 })]').split('Any.object_of_1(').length - 1, 1)
        // with no D1, the inlined call's own rule builds each such argument once
        assertEq(programWithoutD1('const g = (o, p, q) => [o, o, p, p, q]\nexport const f = a => g({ a }, { b: a }, a)').includes('    let #1 = Any.object_of_1('), true)
        assertEq(programWithoutD1('const g = o => ({ l: o, r: o })\nexport const f = () => [g({ a: 1 })]').split('Any.object_of_1(').length - 1, 1)
        assertEq(program('const g = o => o.a + o.a\nexport const f = () => g({ a: 1 })').includes('object_begin'), false)
    },
    // The statics, which a program binds to L1's bodies, as JavaScript answers them; the host proof runs the same
    // programs as WASM. A call that gives a static's body its arguments calls the body; a read of one, or a call of
    // a variadic one, is its value or an array; an L1 without the body refuses the static.
    statics: () => {
        assertStructurallySame(properties({ a: 1 }), [['a'], [1], [['a', 1]]])
        assertStructurallySame(fromEntriesS([['a', 1]]), { a: 1 })
        assertStructurallySame(tests(-0, 0), [false, true, false, true, true])
        assertStructurallySame(maths(-1.5, 2), [1.5, -1, -2, -1, 2, -1.5, -Infinity, -1.5, NaN, 0, -2, NaN, -1, -1.5])
        assertEq(units(0x61, 0x62), 'abA')
        const values = asValuesS({ b: 2 })
        assertStructurallySame([...values.slice(0, 6), values[7]], [true, 1, 2, 2, 1, false, ['b']])
        assertEq(Number.isNaN(values[6]), true)
        const text = /** @type {const} */ ('export const f = o => Object.values(o)\n')
        assertEq(assertError(over({}, text, programRuntime)), 'f: Object.values is not in this slice')
        const one = /** @type {const} */ ([['o', any]])
        const withBodies = /** @type {const} */ ({ ...programRuntime, l1: { ...standIn, functions: [...standIn.functions, /** @type {const} */ (['objectValues', fn(one, any, get('o'))]), /** @type {const} */ (['mathMax', fn([['args', any]], f64, lit(f64c, 0))])] } })
        const called = print(withoutLinkedAny(assertOk(over({}, text, withBodies))))
        assertEq(called.includes('l1.objectValues('), true)
        assertEq(called.includes('fn #helper.Object.values('), false)
        const read = print(withoutLinkedAny(assertOk(over({}, 'export const f = o => [Object.values, Math.max(o, 1)]\n', withBodies))))
        assertEq(read.includes('self.#helper.Object.values.value'), true)
        assertEq(read.includes('l1.mathMax('), true)
        // An argument that the lowering refuses refuses the call of a body, variadic or not.
        assertEq(assertError(over({}, 'export const f = o => Math.max(o, encodeURIComponent)\n', withBodies)), 'f: encodeURIComponent is not in this slice')
        assertEq(assertError(over({}, 'export const f = o => Object.values(Math.log2)\n', withBodies)), 'f: Math.log2 is not in this slice')
        // A binding of a static whose body takes other arguments is the static's value, which the call calls.
        assertEq(print(withoutLinkedAny(assertOk(over({}, 'const values = Object.values\nexport const f = o => values(o, o)\n', withBodies)))).includes('Any.call_2(self.#helper.Object.values.value, '), true)
        // `Math.abs` of a value that is not a float calls its body where L1 has one, and is the operator where it has none.
        const abs = /** @type {const} */ ({ ...programRuntime, l1: { ...standIn, functions: [...standIn.functions, /** @type {const} */ (['mathAbs', fn(one, any, get('o'))])] } })
        assertEq(print(withoutLinkedAny(assertOk(over({}, 'export const f = o => Math.abs(o)\n', abs)))).includes('    l1.mathAbs(p0)'), true)
        assertEq(assertError(over({}, 'export const f = o => Math.abs(o)\n', programRuntime)), 'f: abs of any: an operator takes integers or floats')
        assertEq(assertError(over({}, 'export const f = o => Math.sqrt(o)\n', abs)), 'f: sqrt of any: an operator takes integers or floats')
    },
    // The common runtime's fold, which a program binds to L1's body, as JavaScript answers it; the host proof runs
    // the same programs as WASM. An L1 without the body refuses the fold.
    folds: () => {
        assertStructurallySame(sumF([1, 2]), ['done', 3])
        assertStructurallySame(sumF('a\u{1F600}'), ['done', 2])
        assertStructurallySame(firstPast([1, 5, 7], 2), ['found', 5, 1])
        assertStructurallySame(firstPast([1], 2), ['done', 1])
        const text = /** @type {const} */ ('export const f = s => ((step,complete,source,initial)=>{let state=initial;for(const item of (source instanceof Array?source:[...source])){const iteration=step(item,state);if(iteration[0]){return iteration[1];}state=iteration[1];}return complete(state);})((x, t) => [false, t], t => t, s, 0)\n')
        assertEq(assertError(over({}, text, programRuntime)), 'f: tryFold is not in this slice')
        const four = /** @type {const} */ ([['step', any], ['complete', any], ['source', any], ['initial', any]])
        const withBody = /** @type {const} */ ({ ...programRuntime, l1: { ...standIn, functions: [...standIn.functions, /** @type {const} */ (['tryFold', fn(four, any, get('initial'))])] } })
        assertEq(print(withoutLinkedAny(assertOk(over({}, text, withBody)))).includes('l1.tryFold('), true)
        // An operand that the lowering refuses refuses the fold.
        assertEq(assertError(over({}, text.replace(', s, 0)', ', s, Math.log2)'), withBody)), 'f: Math.log2 is not in this slice')
    },
    // A source `for…of` whose fold the lowering recovers is a loop over the items by index: it lowers with no L1
    // `tryFold`, so the stand-in, which has none, takes it, also where a variable starts at a value that does
    // something, or where a `return` or a `break` ends the loop early.
    forOfLoops: () => {
        for (const loop of [
            'export const f = a => { let t = 0; for (const x of a) { t = t + x } return t }\n',
            'export const f = (a, s) => { let t = s.i; for (const x of a) { t = t + x } return t }\n',
            'export const f = a => { let t = 0; for (const x of a) { if (x > 2) { return x } t = t + x } return t }\n',
            'export const f = a => { let t = 0; for (const x of a) { if (x > 2) { break } t = t + x } return t }\n',
            'export const f = (a, b) => { let t = 0; for (const x of a) { let i = 0; while (i < x) { if (i > 5) { break } i = i + 1 } if (i > b) { return i } t = t + i } return t }\n',
            'export const f = a => { let t = 0; for (const x of a) { for (const y of x) { if (y) { return t } t = t + 1 } } return t }\n',
        ]) { assertEq(print(withoutLinkedAny(assertOk(over({}, loop, programRuntime)))).includes('tryFold'), false) }
        // A fold that is not the first work of its statement is named before it, after what the statement makes
        // first, unless a step between those operands can fail: a spread into an array, a method's member read,
        // or a computed key. Then it stays a fold, and the lowering refuses it.
        const sum = /** @type {string} */ ('(() => { let t = 0; for (const x of a) { t = t + x } return t })()')
        for (const text of [
            'export const f = (a, o) => { let t = o; for (const x of a) { t = { ...t, [x]: 1 } } return { ...t, z: 1 } }\n',
            `export const f = (a, g) => g(1, ${sum})\n`,
            `export const f = (a, o) => ({ k: o.k, v: ${sum} })\n`,
        ]) { assertEq(print(withoutLinkedAny(assertOk(over({}, text, programRuntime)))).includes('tryFold'), false) }
        for (const text of [
            `export const f = (a, b) => [...b, ${sum}]\n`,
            `export const f = (a, o) => o.m(1, ${sum})\n`,
            `export const f = (a, o) => ({ [o]: 1, v: ${sum} })\n`,
        ]) { assertEq(assertError(over({}, text, programRuntime)), 'f: tryFold is not in this slice') }
    },
    // `**` is L1's body, but of two floats the host's `pow` itself.
    power: () => {
        const l1 = /** @type {const} */ ({ ...standIn, functions: [...standIn.functions, /** @type {const} */ (['exponentiate', fn([['a', any], ['b', any]], any, get('a'))])] })
        /** @type {(text: string) => string} */
        const printed = text => print(withoutLinkedAny(assertOk(over({}, text, { ...programRuntime, l1 }))))
        assertEq(printed('export const f = a => a ** 2').includes('l1.exponentiate('), true)
        const known = printed('export const f = a => { const n = Number(a)\nreturn n ** 3 }')
        assertEq(known.includes('Native.pow('), true, known)
        assertEq(known.includes('l1.exponentiate('), false)
    },
    // `in`, which a program binds to L1's body, and refuses without it.
    inOperator: () => {
        const text = /** @type {const} */ ('export const f = o => "a" in o')
        assertEq(assertError(over({}, text, programRuntime)), 'f: in is not in this slice')
        const two = /** @type {const} */ ([['k', any], ['o', any]])
        const withBody = /** @type {const} */ ({ ...programRuntime, l1: { ...standIn, functions: [...standIn.functions, /** @type {const} */ (['inOperator', fn(two, any, get('o'))])] } })
        assertEq(print(withoutLinkedAny(assertOk(over({}, text, withBody)))).includes('l1.inOperator('), true)
    },
    // `BigInt(x)`, always L1's body, which no operator of the IR answers, and refused without it.
    bigInts: () => {
        const text = /** @type {const} */ ('export const f = a => BigInt(a)')
        assertEq(assertError(over({}, text, programRuntime)), 'f: BigInt is not in this slice')
        const withBody = /** @type {const} */ ({ ...programRuntime, l1: { ...standIn, functions: [...standIn.functions, /** @type {const} */ (['bigInt', fn([['v', any]], any, get('v'))])] } })
        assertEq(print(withoutLinkedAny(assertOk(over({}, text, withBody)))).includes('l1.bigInt('), true)
    },
    // A loop's parameter keeps the narrowed sealed type of its first value where every round gives one of it, and is
    // of the whole sealed type where a round gives a wider value; the host proof runs lastOf and grown as WASM.
    loopNarrowing: () => {
        assertEq(loopOf('i === 0 ? a : b').includes('loop L0 (#2: any = #1,'), true)
        assertEq(loopOf('[b, i]').includes('loop L0 (#2: any.only(array) = #1,'), true)
        // A state of plain `any` is not narrowed: it is lowered once, as it is.
        assertEq(program('export const f = (a, b) => {\n    let s = a\n    let i = 0\n    while (i < 2) {\n        s = b\n        i = i + 1\n    }\n    return s\n}').includes('loop L0 (#1: any = p0, #2: f64 = 0.0)'), true)
        // Only the float parameter that a `continue` gives a value of any is boxed: the counter stays a float.
        assertEq(program('export const f = a => {\n    let s = 0\n    let i = 0\n    while (i < 3) {\n        s = s + a\n        i = i + 1\n    }\n    return [s, i]\n}').includes('loop L0 (#1: any = self.#n0, #2: f64 = 0.0)'), true)
        // So it is where the `continue` stands in an arm of an `if` too.
        assertEq(program('export const f = a => {\n    let s = 0\n    let i = 0\n    while (i < 3) {\n        i = i + 1\n        if (a === i) { continue }\n        s = s + a\n    }\n    return [s, i]\n}').includes('loop L0 (#1: any = self.#n0, #2: f64 = 0.0)'), true)
        // One that names a parameter only once another is boxed is boxed after it.
        assertEq(program('export const f = a => {\n    let s = 0\n    let t = 0\n    let i = 0\n    while (i < 3) {\n        t = s\n        s = a\n        i = i + 1\n    }\n    return [s, t, i]\n}').includes('loop L0 (#1: any = self.#n0, #2: any = self.#n0, #3: f64 = 0.0)'), true)
    },
    // The originals of slice 11c, which the host proof runs against what the lowering makes of them.
    // The records pass: a loop's state that is only read back by its keys is
    // a local for each key, and an object that leaves, or is read by a key
    // that it has not, stays one.
    records: () => {
        assertEq(program([
            'export const f = (a, b) => {',
            '    let s = { i: a, acc: b }',
            '    while (s.i < 3) {',
            '        s = { i: s.i + 1, acc: s.acc + s.i }',
            '    }',
            '    return s.acc',
            '}',
        ].join('\n')), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            3.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'const #n1: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any, p1: any) -> any =',
            '    let #1.i = p0',
            '    let #1.acc = p1',
            '    loop L0 (#2.i: any = #1.i, #2.acc: any = #1.acc)',
            '        if',
            '            match #2.i',
            '              number as #4 =>',
            '                let #5 = canon(from_bits(unseal(#4)))',
            '                lt(#5, 3.0)',
            '              else =>',
            '                l1.lessThan(#2.i, self.#n0)',
            '        then',
            '            let #2/#3 =',
            '                match #2.i',
            '                  number as #4 =>',
            '                    let #5 = canon(from_bits(unseal(#4)))',
            '                    let #i2.x = add(#5, 1.0)',
            '                    seal(any.only(number), to_bits(canon(#i2.x)))',
            '                  else =>',
            '                    l1.add(#2.i, self.#n1)',
            '            let #2/#4 =',
            '                match #2.acc',
            '                  number as #6 =>',
            '                    let #7 = canon(from_bits(unseal(#6)))',
            '                    match #2.i',
            '                      number as #8 =>',
            '                        let #9 = canon(from_bits(unseal(#8)))',
            '                        let #i5.x = add(#7, #9)',
            '                        seal(any.only(number), to_bits(canon(#i5.x)))',
            '                      else =>',
            '                        l1.add(#2.acc, #2.i)',
            '                  else =>',
            '                    l1.add(#2.acc, #2.i)',
            '            br L0 { #2.i: #2/#3, #2.acc: #2/#4 }',
            '        else',
            '            #2.acc',
            '',
            'fn l1.add(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.lessThan(a: any, b: any) -> bool =',
            '    false',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program([
            'export const f = (a, b) => {',
            '    const r = { x: a, y: b }',
            '    return r.x === r.y ? r : r.z',
            '}',
        ].join('\n')), [
            'fn f(p0: any, p1: any) -> any =',
            '    let #0 = Any.object_of_2("x", p0, "y", p1)',
            '    if l1.strictEquals(l1.get(#0, "x"), l1.get(#0, "y")) then #0 else l1.get(#0, "z")',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.strictEquals(a: any, b: any) -> bool =',
            '    false',
            '',
            'export f',
            '',
        ].join('\n'))
    },
    recordOriginals: () => {
        assertEq(pairR(1, 2), 2)
        assertEq(countedR(10), 6)
        assertEq(countedR(2), 1)
        assertEq(bothR(0, 'x'), 2)
        assertEq(bothR(5, 'x'), 'x')
        assertEq(nestedR(1, 2), 1)
        assertStructurallySame(wholeR(1, 2), { x: 1, y: 2 })
        assertEq(missingR(1), undefined)
        const [r, q] = twiceR(1, 2)
        assertEq(r, q)
        assertEq(givenR(/** @type {(o: any) => any} */ (o => o.x), 3), 3)
        assertEq(chosenR(true, 1, 2), 1)
        assertEq(chosenR(0, 1, 2), 2)
        assertEq(reorderedR(10), 6)
        assertEq(keptR(10), 3)
    },
    spreadOriginals: () => {
        /** @type {(...xs: readonly any[]) => any} */
        const list = (...xs) => xs
        assertStructurallySame(prependS([1, 2]), [0, 1, 2])
        assertStructurallySame(aroundS([0], 'ab'), [0, 1, 'a', 'b'])
        assertStructurallySame(charsS('a\ud83d\ude00'), ['a', '\ud83d\ude00'])
        assertStructurallySame(spreadCallS(list, [1, 2]), [1, 2])
        assertStructurallySame(spreadMixedS(list, 'x'), [1, 'x', 2])
        assertStructurallySame(mergedS({ a: 1, k: 0 }, { k: 2 }), { a: 1, k: 2 })
        assertStructurallySame(copiedS('ab'), { 0: 'a', 1: 'b' })
        assertStructurallySame(nestedSpreadS([1]), [1, 1])
        assertStructurallySame(restLiftedS()(1, 2, 3), [1, [2, 3]])
        assertEq(restLiftedS().length, 1)
        assertStructurallySame(restInlinedS(1), [1, [1, 3]])
        assertStructurallySame(restEmptyS(), [])
        assertStructurallySame(restModuleS(0), [1, 2])
        assertStructurallySame(forwardedS(list)(1, 2), [1, 2])
        assertStructurallySame(restCapturedS(1), [1, 1, 2])
        assertStructurallySame(swappedS([1, 2, 3]), [2, 1])
        assertStructurallySame(swappedS('ab'), ['b', 'a'])
        assertEq(secondS([1, 2]), 2)
        assertEq(secondS('a'), undefined)
    },
    link: () => {
        assertEq(assertError(link(standIn)({ imports: [], functions: [], exports: [] })), 'L1 imports Any String BigInt Containers Functions Native, and the program ')
        /** @type {Module} */
        const l1 = { imports: [], functions: [['all', fn([], f64, everyKind(k => k))], ['add', fn([], f64, lit(f64c, 0))], ['other', fn([], f64, lit(f64c, 1))]], exports: [] }
        /** @type {Module['constants']} */
        const own = [['#c0', { type: f64, value: call('self', 'l1.other', []) }]]
        const fns = /** @type {const} */ ([['f', fn([], f64, call('self', 'l1.all', []))], ['g', fn([], f64, call('self', 'f', []))]])
        // L1 without constants, and a program without them, link as with none.
        assertStructurallySame(assertOk(link(l1)({ imports: [], functions: fns, exports: ['f', 'g'] })), {
            imports: [],
            constants: [],
            functions: [...fns, ['l1.all', fn([], f64, everyKind(k => `l1.${k}`))], ['l1.add', fn([], f64, lit(f64c, 0))]],
            exports: ['f', 'g'],
        })
        // What a constant of the program calls links too, and a constant of L1 that nothing reads stays out.
        assertStructurallySame(assertOk(link({ ...l1, constants: [['#c0', { type: f64, value: lit(f64c, 2) }]] })({ imports: [], constants: own, functions: fns, exports: ['f'] })), {
            imports: [],
            constants: own,
            functions: [...fns, ['l1.all', fn([], f64, everyKind(k => `l1.${k}`))], ['l1.add', fn([], f64, lit(f64c, 0))], ['l1.other', fn([], f64, lit(f64c, 1))]],
            exports: ['f'],
        })
    },
    // A program reads a reference's kind from its bits; `checkedKind` / `debug`
    // link checkedWithHeap (kind_ref for NaNVM refs, type_of for IR-heap refs)
    // and the debug heap: checkedPaged, or the counted arena under `paged: false`.
    checkedKind: () => {
        /** @type {(r: Parameters<typeof lower>[1]) => string} */
        const kindOf = r => {
            const m = assertOk(over({}, 'export const f = v => typeof v', r))
            const found = m.functions.find(([k]) => k === 'any.kind')
            assert(found !== undefined)
            return print({ imports: [], functions: [found], exports: [] })
        }
        assert(!kindOf(programRuntime).includes('Ref.kind_ref('))
        assert(kindOf({ ...programRuntime, checkedKind: true }).includes('Ref.kind_ref('))
        assert(kindOf({ ...programRuntime, debug: true }).includes('Ref.kind_ref('))
        assert(!kindOf({ ...programRuntime, checkedKind: false }).includes('Ref.kind_ref('))
        // debug heap (type_of); release has no type_of.
        assert(assertOk(over({}, 'export const f = v => typeof v', { ...programRuntime, checkedKind: true }))
            .functions.find(([k]) => k === 'heap.type_of') !== undefined)
        assert(assertOk(over({}, 'export const f = v => typeof v', { ...programRuntime, debug: true }))
            .functions.find(([k]) => k === 'heap.type_of') !== undefined)
        assert(assertOk(over({}, 'export const f = v => typeof v', programRuntime))
            .functions.find(([k]) => k === 'heap.type_of') === undefined)
    },
    // The paged heap, whose `recover` recounts, is the default, and its tagged debug variant under `checkedKind`,
    // which answers `type_of` and `live`; `paged: false` links the arenas, which do not recount.
    paged: () => {
        /** @type {(r: Parameters<typeof lower>[1]) => string} */
        const heapOf = r => assertOk(over({}, 'export const f = v => typeof v', r)).functions
            .map(([k]) => k).filter(k => ['heap.recount', 'heap.type_of', 'heap.live'].includes(k)).join()
        assertEq(heapOf(programRuntime), 'heap.recount')
        assertEq(heapOf({ ...programRuntime, paged: true }), 'heap.recount')
        assertEq(heapOf({ ...programRuntime, debug: true }), 'heap.recount,heap.type_of')
        assertEq(heapOf({ ...programRuntime, paged: false }), '')
        assertEq(heapOf({ ...programRuntime, paged: false, debug: true }), 'heap.type_of')
        assertEq(heapOf({ ...programRuntime, paged: true, debug: true }), 'heap.recount,heap.type_of')
    },
    // A call of a function of the module that calls itself, not last, with fewer arguments than its parameters: each
    // missing one is `undefined`.
    fewerSelf: () => {
        const text = program("const depth = (n, acc) => typeof n === 'number' && n > 0 ? [depth(n - 1)] : acc\nexport const f = a => [depth(a), depth(2, a)]\n")
        assert(text.includes('#h0(p0, Any.undefined)') && text.includes('fn #h0(p0: any, p1: any)'))
    },
    // A number as a key names its property as JavaScript writes the number.
    numberKeys: () => {
        const text = program("export const f = a => ({ 0: 'zero', 1: a, 1.5: [a], n: [a] })")
        assert(text.includes('"0"') && text.includes('"1"') && text.includes('"1.5"'))
        const record = over({}, "export const f = a => { const o = { 0: a + 1, x: 2 }\n return o.x }", programRuntime)
        assert(record[0] === 'ok')
    },
    // A boolean loop parameter that a round gives a value of `any` is boxed, as a float one is.
    boolLoops: () => {
        const text = program('export const f = a => {\n    let h = false\n    for (let i = 0; i < 3; i += 1) { if (i === 1) { h = a.b } else { h = i > 1 } }\n    return h\n}')
        assert(text.includes('#1: any =') && text.includes('seal(any.only(boolean)'))
    },
    // An object literal that makes an array next to a record literal of a comparison is an object, the record an
    // object too, and the comparison bound in its order: a record that held the array would own it. The records pass
    // then splits both, so no object is built.
    ownedFields: () => {
        const text = program('export const f = (a, b) => {\n    const o = { s: [a], r: { e: a === b } }\n    return o.r.e ? o.s : 0\n}')
        assert(text.includes('let #0/#1 = l1.strictEquals(p0, p1)') && text.includes('let #0.r.e =') && !text.includes('{ s: '))
    },
}
