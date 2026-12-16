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
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { any, array, container, l0 } from '../l0/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import {
    add, block, bool, br, call, call_ref, cast, codeOf, constant, definedBy, f64, f64c, false_, field, fn, get, let_, lit, loop as repeat, make, match,
    signature, trap, true_, trunc_sat, u,
} from '../module.f.js'
import { native } from '../native/module.f.js'
import { print } from '../print/module.f.js'
import { link } from './link/module.f.js'
import { lower } from './module.f.js'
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
const only = (params, result) => ({ f: signature(params, result) })

/** What the lowering makes of a module's text, with its imports, over the runtime `r`. @type {(signatures: Readonly<Record<string, Signature>>, text: string, r?: Parameters<typeof lower>[1]) => ReturnType<ReturnType<typeof lower>>} */
const over = (signatures, text, r = runtime) => {
    const { fast, imports } = assertOk(sourceOf(text))
    return lower(signatures, r)(fast, imports)
}

// programs

const anyOne = /** @type {const} */ ([['v', any]])
const anyTwo = /** @type {const} */ ([['a', any], ['b', any]])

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
const withoutLinkedAny = m => {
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
const ownGet = text => print(withoutLinkedAny(assertOk(over({}, text, { ...programRuntime, l1: { ...standIn, functions: standIn.functions.filter(([k]) => k !== 'get') } }))))

/** The IR of a program's text, which no table types, printed without the interfaces that it imports. @type {(text: string) => string} */
const program = text => print(withoutLinkedAny(assertOk(over({}, text, programRuntime))))

/**
 * Why a program is refused: by the inline pass at the end of the lowering,
 * or by the lifetime pass, each of which types the plain stage as the
 * checker does. `lower` already reports under the export's name; lifetime
 * refusals must do the same where they are made.
 *
 * @type {(text: string) => string}
 */
const refusedProgram = text => {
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

/** Why a closure's frame refuses `looped`'s `q`. */
const frame = /** @type {const} */ ('f: an item of an array is a value of any, and item 0 is { e: f64 }')

export const proof = {
    // Slice 11a: an untyped program, each export of `any` alone, whose
    // operators of `any` call L1, which links into the same module.
    programs: () => {
        // linkAny defines Any (withHeap), drops its import, keeps Ref, and adds Heap;
        // linkString keeps String and adds string.length/unit/concat/substring when reached;
        // linkHeap drops Heap and merges the arena, and adds its Memory.
        {
            const m = assertOk(over({}, 'export const f = (a, b) => a + b * 2', programRuntime))
            assertEq(m.imports.map(([k]) => k).join(' '), 'Ref Memory String BigInt Containers Functions Native')
            assert(definedBy(m) === 'Any')
            assert(m.functions.find(([k]) => k === 'any.dup') !== undefined)
            assert(m.functions.find(([k]) => k === 'heap.dup') !== undefined)
            assert(m.imports.find(([k]) => k === 'Heap') === undefined)
            // Any's isRef and its scalar functions are hinted always, so the inline pass writes them where they are called and leaves them out.
            for (const k of ['isRef', 'to_f64', 'from_f64', 'to_bool', 'from_bool', 'same']) { assert(m.functions.find(([j]) => j === `any.${k}`) === undefined) }
            const withLen = assertOk(over({}, 'export const f = a => a.length', programRuntime))
            assert(withLen.functions.find(([k]) => k === 'string.length') !== undefined)
        }
        assertEq(program('export const f = (a, b) => a + b * 2'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            2.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any, p1: any) -> any =',
            '    let #2 =',
            '        match p1',
            '          number as #0 =>',
            '            let #1 = canon(from_bits(unseal(#0)))',
            '            let #i1.x = mul(#1, 2.0)',
            '            seal(any.only(number), to_bits(canon(#i1.x)))',
            '          else =>',
            '            l1.multiply(p1, self.#n0)',
            '    match p0',
            '      number as #3 =>',
            '        let #4 = canon(from_bits(unseal(#3)))',
            '        match #2',
            '          number as #5 =>',
            '            let #6 = canon(from_bits(unseal(#5)))',
            '            let #i4.x = add(#4, #6)',
            '            seal(any.only(number), to_bits(canon(#i4.x)))',
            '          else =>',
            '            l1.add(p0, #2)',
            '      else =>',
            '        l1.add(p0, #2)',
            '',
            'fn l1.add(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.multiply(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        // `Number` and `String` of `any` call L1's `number` and `toString`; of a float and of a string, they are it.
        assertEq(program('export const f = () => Number(2n)'), [
            'fn f() -> any =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            float(2)',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'export f',
            '',
        ].join('\n'))
        // `String` and a template literal of a bigint literal are L1's `toString` of its value.
        assertEq(program('export const f = () => String(1n)'), 'fn f() -> any =\n    l1.toString(Any.stringToBigInt("1"))\n\nfn l1.toString(v: any) -> any =\n    v\n\nexport f\n')
        // A bigint wider than ±2^53 is L1's to convert, which rounds it.
        assertEq(program('export const f = () => Number(9007199254740993n)'), [
            'fn f() -> any =',
            '    let #i0.x = l1.number(Any.stringToBigInt("9007199254740993"))',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn l1.number(v: any) -> f64 =',
            '    0.0',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = (a, b) => [Number(a), Number(1), `x${b}`, String("y")]'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any, p1: any) -> any =',
            '    let #0 = l1.number(p0)',
            '    let #1 = l1.add("x", l1.toString(p1))',
            '    Any.array_seal(Any.array_push(Any.array_push(Any.array_push(Any.array_push(Any.array_begin(4), seal(any.only(number), to_bits(canon(#0)))), self.#n0), #1), "y"))',
            '',
            'fn l1.add(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.number(v: any) -> f64 =',
            '    0.0',
            '',
            'fn l1.toString(v: any) -> any =',
            '    v',
            '',
            'export f',
            '',
        ].join('\n'))
        // The text of a function that the program makes is refused, since it has none yet, in a template literal and in `String`.
        assertEq(assertError(over({}, 'export const f = () => `${() => 1}`', programRuntime)), 'f: the text of a function that a program makes is not in this slice')
        assertEq(assertError(over({}, 'export const f = () => String(() => 1)', programRuntime)), 'f: the text of a function that a program makes is not in this slice')
        // `a[Number(i)]` of `any` reads an array's item in place, and calls L1's `get` for the other kinds.
        assertEq(program('export const f = (a, i) => a[Number(i)]'), [
            'fn f(p0: any, p1: any) -> any =',
            '    let #0 = l1.number(p1)',
            '    match p0',
            '      array as p0.array =>',
            '        let p0.index = trunc_sat(u(31), #0)',
            '        if eq(float(p0.index), #0)',
            '        then',
            '            if lt(p0.index, Any.length(p0.array)) then Any.item(p0.array, p0.index) else Any.undefined',
            '        else',
            '            Any.undefined',
            '      else as p0.other =>',
            '        l1.get(p0.other, seal(any.only(number), to_bits(canon(#0))))',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.number(v: any) -> f64 =',
            '    0.0',
            '',
            'export f',
            '',
        ].join('\n'))
        // `.length` of `any` reads an array's or a string's length in place, and calls L1's `get` for the other kinds.
        assertEq(program('export const f = a => a.length'), [
            'fn f(p0: any) -> any =',
            '    match p0',
            '      array as p0.array =>',
            '        let #i0.x =',
            '            block #i0.: f64',
            '                float(Any.length(p0.array))',
            '        seal(any.only(number), to_bits(canon(#i0.x)))',
            '      string as p0.string =>',
            '        let #i1.x =',
            '            block #i1.: f64',
            '                float(String.length(p0.string))',
            '        seal(any.only(number), to_bits(canon(#i1.x)))',
            '      else as p0.other =>',
            '        l1.get(p0.other, "length")',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        // Where `get` is the program's own, not L1's, `.length` and a number-key read are its call for every kind.
        assertEq(ownGet('export const get = (a, k) => a\nexport const f = a => a[0]'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            0.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    get(p0, self.#n0)',
            '',
            'fn get(p0: any, p1: any) -> any =',
            '    p0',
            '',
            'export f, get',
            '',
        ].join('\n'))
        assertEq(ownGet('export const get = (a, k) => a\nexport const f = a => a.length'), [
            'fn f(p0: any) -> any =',
            '    get(p0, "length")',
            '',
            'fn get(p0: any, p1: any) -> any =',
            '    p0',
            '',
            'export f, get',
            '',
        ].join('\n'))
        // `===` and `!==` of `any` and a float take the number path, `eq` or `ne`; of two values of `any` they call L1 alone.
        assertEq(program('export const f = (a, b) => [a === 1, 2 !== a, a === b]'), [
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
            'fn f(p0: any, p1: any) -> any =',
            '    let #0 =',
            '        match p0',
            '          number as #0 =>',
            '            let #1 = canon(from_bits(unseal(#0)))',
            '            eq(#1, 1.0)',
            '          else =>',
            '            l1.strictEquals(p0, self.#n0)',
            '    let #1 =',
            '        match p0',
            '          number as #1 =>',
            '            let #2 = canon(from_bits(unseal(#1)))',
            '            if eq(2.0, #2) then false else true',
            '          else =>',
            '            if l1.strictEquals(self.#n1, p0) then false else true',
            '    let #2 = l1.strictEquals(p0, p1)',
            '    Any.array_seal(Any.array_push(Any.array_push(Any.array_push(Any.array_begin(3), if #0 then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)), if #1 then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)), if #2 then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)))',
            '',
            'fn l1.strictEquals(a: any, b: any) -> bool =',
            '    false',
            '',
            'export f',
            '',
        ].join('\n'))
        // `%`, `>>` and `&` of `any` match each `any` once against `number`, for their numeric paths, and call L1 otherwise.
        assertEq(program('export const f = (a, b) => [a % b, (a >> 1) & b, 7 % 2]'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any, p1: any) -> any =',
            '    let #0 =',
            '        match p0',
            '          number as #0 =>',
            '            let #1 = canon(from_bits(unseal(#0)))',
            '            match p1',
            '              number as #2 =>',
            '                let #3 = canon(from_bits(unseal(#2)))',
            '                let #i2.x =',
            '                    let #remainder.args = { a: #1, b: #3 }',
            '                    if if eq(float(trunc_sat(int(1, 4294967295), #remainder.args.a)), #remainder.args.a) then eq(float(trunc_sat(int(1, 4294967295), #remainder.args.b)), #remainder.args.b) else false then sub(#remainder.args.a, mul(float(trunc_sat(u(32), div(#remainder.args.a, #remainder.args.b))), #remainder.args.b)) else Any.numberRemainder(#remainder.args.a, #remainder.args.b)',
            '                seal(any.only(number), to_bits(canon(#i2.x)))',
            '              else =>',
            '                l1.remainder(p0, p1)',
            '          else =>',
            '            l1.remainder(p0, p1)',
            '    let #1 =',
            '        let #3 =',
            '            match p0',
            '              number as #1 =>',
            '                let #2 = canon(from_bits(unseal(#1)))',
            '                let #i4.x =',
            '                    let #numberShiftRight.args = { a: #2, b: 1.0 }',
            '                    if if eq(float(trunc_sat(u(31), #numberShiftRight.args.a)), #numberShiftRight.args.a) then eq(float(trunc_sat(u(5), #numberShiftRight.args.b)), #numberShiftRight.args.b) else false then float(shr(trunc_sat(u(31), #numberShiftRight.args.a), trunc_sat(u(5), #numberShiftRight.args.b))) else Any.numberShiftRight(#numberShiftRight.args.a, #numberShiftRight.args.b)',
            '                seal(any.only(number), to_bits(canon(#i4.x)))',
            '              else =>',
            '                l1.shiftRight(p0, self.#n0)',
            '        match #3',
            '          number as #4 =>',
            '            let #5 = canon(from_bits(unseal(#4)))',
            '            match p1',
            '              number as #6 =>',
            '                let #7 = canon(from_bits(unseal(#6)))',
            '                let #i7.x =',
            '                    let #numberAnd.args = { a: #5, b: #7 }',
            '                    if if eq(float(trunc_sat(u(31), #numberAnd.args.a)), #numberAnd.args.a) then eq(float(trunc_sat(u(31), #numberAnd.args.b)), #numberAnd.args.b) else false then float(and(trunc_sat(u(31), #numberAnd.args.a), trunc_sat(u(31), #numberAnd.args.b))) else Any.numberAnd(#numberAnd.args.a, #numberAnd.args.b)',
            '                seal(any.only(number), to_bits(canon(#i7.x)))',
            '              else =>',
            '                l1.bitwiseAnd(#3, p1)',
            '          else =>',
            '            l1.bitwiseAnd(#3, p1)',
            '    let #2 =',
            '        let #remainder.args = { a: 7.0, b: 2.0 }',
            '        if if eq(float(trunc_sat(int(1, 4294967295), #remainder.args.a)), #remainder.args.a) then eq(float(trunc_sat(int(1, 4294967295), #remainder.args.b)), #remainder.args.b) else false then sub(#remainder.args.a, mul(float(trunc_sat(u(32), div(#remainder.args.a, #remainder.args.b))), #remainder.args.b)) else Any.numberRemainder(#remainder.args.a, #remainder.args.b)',
            '    Any.array_seal(Any.array_push(Any.array_push(Any.array_push(Any.array_begin(3), #0), #1), seal(any.only(number), to_bits(canon(#2)))))',
            '',
            'fn l1.remainder(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.shiftRight(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.bitwiseAnd(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        // An operand that binds locals of its own, here in a loop and an arm, is bound after them, as `#1` after `#0`.
        assertEq(program('export const g = x => x\nexport const f = (a, b) => a + g([...b])'), [
            'fn f(p0: any, p1: any) -> any =',
            '    let #1 =',
            '        g(',
            '            let #0 = l1.toIterable(p1)',
            '            let S1.n.float = add(0.0, float(Any.length(#0)))',
            '            let S1.n = trunc_sat(u(31), S1.n.float)',
            '            if eq(float(S1.n), S1.n.float)',
            '            then',
            '                let S1.b0 = Any.array_append(Any.array_begin(S1.n), #0)',
            '                Any.array_seal(S1.b0)',
            '            else',
            "                trap('inexact')",
            '        )',
            '    match p0',
            '      number as #2 =>',
            '        let #3 = canon(from_bits(unseal(#2)))',
            '        match #1',
            '          number as #4 =>',
            '            let #5 = canon(from_bits(unseal(#4)))',
            '            let #i2.x = add(#3, #5)',
            '            seal(any.only(number), to_bits(canon(#i2.x)))',
            '          else =>',
            '            l1.add(p0, #1)',
            '      else =>',
            '        l1.add(p0, #1)',
            '',
            'fn g(p0: any) -> any =',
            '    p0',
            '',
            'fn l1.add(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.toIterable(v: any) -> any.only(array) =',
            '    match v',
            '      array as v.array =>',
            '        v.array',
            '      else =>',
            "        trap('not array')",
            '',
            'export f, g',
            '',
        ].join('\n'))
        assertEq(program('export const g = a => -a\nexport const f = (a, b) => g(a) / (b - 1) + g(2)'), [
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
            'fn f(p0: any, p1: any) -> any =',
            '    let #8 =',
            '        let #2 = g(p0)',
            '        let #3 =',
            '            match p1',
            '              number as #0 =>',
            '                let #1 = canon(from_bits(unseal(#0)))',
            '                let #i1.x = sub(#1, 1.0)',
            '                seal(any.only(number), to_bits(canon(#i1.x)))',
            '              else =>',
            '                l1.subtract(p1, self.#n0)',
            '        match #2',
            '          number as #4 =>',
            '            let #5 = canon(from_bits(unseal(#4)))',
            '            match #3',
            '              number as #6 =>',
            '                let #7 = canon(from_bits(unseal(#6)))',
            '                let #i4.x = div(#5, #7)',
            '                seal(any.only(number), to_bits(canon(#i4.x)))',
            '              else =>',
            '                l1.divide(#2, #3)',
            '          else =>',
            '            l1.divide(#2, #3)',
            '    let #9 = g(self.#n1)',
            '    match #8',
            '      number as #10 =>',
            '        let #11 = canon(from_bits(unseal(#10)))',
            '        match #9',
            '          number as #12 =>',
            '            let #13 = canon(from_bits(unseal(#12)))',
            '            let #i7.x = add(#11, #13)',
            '            seal(any.only(number), to_bits(canon(#i7.x)))',
            '          else =>',
            '            l1.add(#8, #9)',
            '      else =>',
            '        l1.add(#8, #9)',
            '',
            'fn g(p0: any) -> any =',
            '    match p0',
            '      number as #0 =>',
            '        let #1 = canon(from_bits(unseal(#0)))',
            '        let #i1.x = neg(#1)',
            '        seal(any.only(number), to_bits(canon(#i1.x)))',
            '      else =>',
            '        l1.negate(p0)',
            '',
            'fn l1.add(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.subtract(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.divide(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.negate(v: any) -> any =',
            '    v',
            '',
            'export f, g',
            '',
        ].join('\n'))
        assertEq(program('export const f = (a, b) => a < b ? a <= b : a > b === a >= b'), [
            'fn f(p0: any, p1: any) -> any =',
            '    let #i10.b =',
            '        if',
            '            match p0',
            '              number as #0 =>',
            '                let #1 = canon(from_bits(unseal(#0)))',
            '                match p1',
            '                  number as #2 =>',
            '                    let #3 = canon(from_bits(unseal(#2)))',
            '                    lt(#1, #3)',
            '                  else =>',
            '                    l1.lessThan(p0, p1)',
            '              else =>',
            '                l1.lessThan(p0, p1)',
            '        then',
            '            match p0',
            '              number as #0 =>',
            '                let #1 = canon(from_bits(unseal(#0)))',
            '                match p1',
            '                  number as #2 =>',
            '                    let #3 = canon(from_bits(unseal(#2)))',
            '                    le(#1, #3)',
            '                  else =>',
            '                    l1.lessThanOrEqual(p0, p1)',
            '              else =>',
            '                l1.lessThanOrEqual(p0, p1)',
            '        else',
            '            if',
            '                match p0',
            '                  number as #0 =>',
            '                    let #1 = canon(from_bits(unseal(#0)))',
            '                    match p1',
            '                      number as #2 =>',
            '                        let #3 = canon(from_bits(unseal(#2)))',
            '                        lt(#3, #1)',
            '                      else =>',
            '                        l1.greaterThan(p0, p1)',
            '                  else =>',
            '                    l1.greaterThan(p0, p1)',
            '            then',
            '                match p0',
            '                  number as #0 =>',
            '                    let #1 = canon(from_bits(unseal(#0)))',
            '                    match p1',
            '                      number as #2 =>',
            '                        let #3 = canon(from_bits(unseal(#2)))',
            '                        le(#3, #1)',
            '                      else =>',
            '                        l1.greaterThanOrEqual(p0, p1)',
            '                  else =>',
            '                    l1.greaterThanOrEqual(p0, p1)',
            '            else',
            '                if',
            '                    match p0',
            '                      number as #0 =>',
            '                        let #1 = canon(from_bits(unseal(#0)))',
            '                        match p1',
            '                          number as #2 =>',
            '                            let #3 = canon(from_bits(unseal(#2)))',
            '                            le(#3, #1)',
            '                          else =>',
            '                            l1.greaterThanOrEqual(p0, p1)',
            '                      else =>',
            '                        l1.greaterThanOrEqual(p0, p1)',
            '                then',
            '                    false',
            '                else',
            '                    true',
            '    if #i10.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '',
            'fn l1.lessThan(a: any, b: any) -> bool =',
            '    false',
            '',
            'fn l1.lessThanOrEqual(a: any, b: any) -> bool =',
            '    false',
            '',
            'fn l1.greaterThan(a: any, b: any) -> bool =',
            '    false',
            '',
            'fn l1.greaterThanOrEqual(a: any, b: any) -> bool =',
            '    false',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = (a, b) => a !== b || !a'), [
            'fn f(p0: any, p1: any) -> any =',
            '    let #i0.b =',
            '        let #0 = if l1.strictEquals(p0, p1) then false else true',
            '        if #0 then #0 else if l1.toBoolean(p0) then false else true',
            '    if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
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
        assertEq(program('export const f = a => typeof a === typeof true'), [
            'const l1.#c0: any =',
            '    Any.undefined',
            '',
            'fn f(p0: any) -> any =',
            '    let #i1.b =',
            '        l1.strictEquals(',
            '            l1.typeOf(p0),',
            '            l1.typeOf(',
            '                let #i0.b = true',
            '                if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '            )',
            '        )',
            '    if #i1.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '',
            'fn l1.typeOf(v: any) -> any =',
            '    self.l1.#c0',
            '',
            'fn l1.strictEquals(a: any, b: any) -> bool =',
            '    false',
            '',
            'export f',
            '',
        ].join('\n'))
        // `x instanceof Array` of a value that may be an array or another kind is a match of its kind.
        assertEq(program('export const f = a => a instanceof Array'), [
            'fn f(p0: any) -> any =',
            '    let #i0.b =',
            '        match p0',
            '          array =>',
            '            true',
            '          else =>',
            '            false',
            '    if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '',
            'export f',
            '',
        ].join('\n'))
        // Its operand is done first where the answer does not read it: `a < 1` may throw.
        assertEq(program('export const f = a => (a < 1) instanceof Array'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    let #i1.b =',
            '        let #0 =',
            '            match p0',
            '              number as #0 =>',
            '                let #1 = canon(from_bits(unseal(#0)))',
            '                lt(#1, 1.0)',
            '              else =>',
            '                l1.lessThan(p0, self.#n0)',
            '        false',
            '    if #i1.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '',
            'fn l1.lessThan(a: any, b: any) -> bool =',
            '    false',
            '',
            'export f',
            '',
        ].join('\n'))
        // An array pattern reads its source by it: an array as it is, and anything else by its items, which L1's `toIterable` reads.
        assertEq(program('export const f = ([a]) => a'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            0.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    let #0 =',
            '        if',
            '            match p0',
            '              array =>',
            '                true',
            '              else =>',
            '                false',
            '        then',
            '            p0',
            '        else',
            '            let #0 = l1.toIterable(p0)',
            '            let S1.n.float = add(0.0, float(Any.length(#0)))',
            '            let S1.n = trunc_sat(u(31), S1.n.float)',
            '            if eq(float(S1.n), S1.n.float)',
            '            then',
            '                let S1.b0 = Any.array_append(Any.array_begin(S1.n), #0)',
            '                Any.array_seal(S1.b0)',
            '            else',
            "                trap('inexact')",
            '    match #0',
            '      array as #0.array =>',
            '        let #0.index = trunc_sat(u(31), 0.0)',
            '        if eq(float(#0.index), 0.0)',
            '        then',
            '            if lt(#0.index, Any.length(#0.array)) then Any.item(#0.array, #0.index) else Any.undefined',
            '        else',
            '            Any.undefined',
            '      else as #0.other =>',
            '        l1.get(#0.other, self.#n0)',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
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
        // A source that is an array alone answers `true`, so what the pattern reads is an array, and no read of it calls L1's `get`.
        assertEq(program('export const f = a => {\n    const [, b] = [a, 1]\n    return b\n}'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    let #0 =',
            '        let #0 = Any.array_seal(Any.array_push(Any.array_push(Any.array_begin(2), p0), self.#n0))',
            '        if true',
            '        then',
            '            #0',
            '        else',
            '            let #1 = l1.toIterable(#0)',
            '            let S2.n.float = add(0.0, float(Any.length(#1)))',
            '            let S2.n = trunc_sat(u(31), S2.n.float)',
            '            if eq(float(S2.n), S2.n.float)',
            '            then',
            '                let S2.b0 = Any.array_append(Any.array_begin(S2.n), #1)',
            '                Any.array_seal(S2.b0)',
            '            else',
            "                trap('inexact')",
            '    let #0.index = trunc_sat(u(31), 1.0)',
            '    if eq(float(#0.index), 1.0)',
            '    then',
            '        if lt(#0.index, Any.length(#0)) then Any.item(#0, #0.index) else Any.undefined',
            '    else',
            '        Any.undefined',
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
        assertEq(program('export const f = a => {\n    if (a) { return 1 }\n    return true\n}'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    if l1.toBoolean(p0)',
            '    then',
            '        self.#n0',
            '    else',
            '        let #i0.b = true',
            '        if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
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
        assertEq(program('export const f = o => o?.a.b'), [
            'fn f(p0: any) -> any =',
            '    match p0',
            '      undefined | null =>',
            '        Any.undefined',
            '      boolean | number | string | bigint | array | object | function as p0.value =>',
            '        l1.get(l1.get(p0.value, "a"), "b")',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = o => o?.[0]'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            0.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    match p0',
            '      undefined | null =>',
            '        Any.undefined',
            '      boolean | number | string | bigint | array | object | function as p0.value =>',
            '        match p0.value',
            '          array as p0.value.array =>',
            '            let p0.value.index = trunc_sat(u(31), 0.0)',
            '            if eq(float(p0.value.index), 0.0)',
            '            then',
            '                if lt(p0.value.index, Any.length(p0.value.array)) then Any.item(p0.value.array, p0.value.index) else Any.undefined',
            '            else',
            '                Any.undefined',
            '          else as p0.value.other =>',
            '            l1.get(p0.value.other, self.#n0)',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = o => \'x\'?.length'), [
            'fn f(p0: any) -> any =',
            '    match "x"',
            '      string as length.string =>',
            '        let #i0.x =',
            '            block #i0.: f64',
            '                float(String.length(length.string))',
            '        seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = o => undefined?.length'), [
            'fn f(p0: any) -> any =',
            '    Any.undefined',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = o => o.f(1).g'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    l1.get(',
            '        let #0 = l1.get(p0, "f")',
            '        l1.call(#0, Any.array_seal(Any.array_push(Any.array_begin(1), self.#n0))),',
            '        "g"',
            '    )',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.call(f: any, args: any) -> any =',
            '    f',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = (o, x) => o(x)'), [
            'fn f(p0: any, p1: any) -> any =',
            '    l1.call(p0, Any.array_seal(Any.array_push(Any.array_begin(1), p1)))',
            '',
            'fn l1.call(f: any, args: any) -> any =',
            '    f',
            '',
            'export f',
            '',
        ].join('\n'))
        // A callee that holds no function, a boolean or a float, is boxed and called through L1, which throws JavaScript's TypeError.
        assertEq(program('export const f = (a, b) => (a < b)()'), [
            'fn f(p0: any, p1: any) -> any =',
            '    let #0 =',
            '        match p0',
            '          number as #0 =>',
            '            let #1 = canon(from_bits(unseal(#0)))',
            '            match p1',
            '              number as #2 =>',
            '                let #3 = canon(from_bits(unseal(#2)))',
            '                lt(#1, #3)',
            '              else =>',
            '                l1.lessThan(p0, p1)',
            '          else =>',
            '            l1.lessThan(p0, p1)',
            '    l1.call(if #0 then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328), Any.array_seal(Any.array_begin(0)))',
            '',
            'fn l1.lessThan(a: any, b: any) -> bool =',
            '    false',
            '',
            'fn l1.call(f: any, args: any) -> any =',
            '    f',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = () => 1()'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f() -> any =',
            '    l1.call(self.#n0, Any.array_seal(Any.array_begin(0)))',
            '',
            'fn l1.call(f: any, args: any) -> any =',
            '    f',
            '',
            'export f',
            '',
        ].join('\n'))
        assertOk(over({}, 'export const f = a => (1n + 2n)(a)', programRuntime))
        assertEq(program('import { asFunction } from \'../l0/module.f.js\'\nexport const f = g => asFunction(g)(1)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    match p0',
            '      function as p0.function =>',
            '        Any.call(p0.function, Any.array_seal(Any.array_push(Any.array_begin(1), self.#n0)))',
            '      else =>',
            "        trap('not function')",
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = () => 1 < 2'), [
            'fn f() -> any =',
            '    let #i0.b = lt(1.0, 2.0)',
            '    if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '',
            'export f',
            '',
        ].join('\n'))
        // A bigint literal in a program is a value of `any` that L1's native row makes of its decimal text, a wide one and a negative one too.
        assertEq(program('export const f = () => 1n'), [
            'fn f() -> any =',
            '    Any.stringToBigInt("1")',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = () => [-18446744073709551616n, -1n]'), [
            'fn f() -> any =',
            '    let #0 = Any.stringToBigInt("-18446744073709551616")',
            '    Any.array_seal(Any.array_push(Any.array_push(Any.array_begin(2), #0), Any.stringToBigInt("-1")))',
            '',
            'export f',
            '',
        ].join('\n'))
        // linkBrackets moves the export body to bracket.body.f; refusals still name the export.
        assertEq(refusedProgram('export const f = () => (1n + 2n)'), 'f: the body is int(3, 3), not any')
        // a constant's read stays where it is boxed, so the constant and its `init`, which may throw, are kept
        assertEq(program('const k = null.length ? 3n : 3n\nexport const f = a => [k, ...a]').includes('if eq(self.#c0, 3) then Any.stringToBigInt("3") else Any.stringToBigInt("3")'), true)
        // Two equal bigint arms merge as one integer type, and each arm is boxed where it answers.
        assertEq(program('export const f = a => a ? 1n : 1n').split('Any.stringToBigInt("1")').length, 3)
        // A constant that `init` computes is read as itself, so a throw in it is kept.
        assertEq(program('export const g = () => { throw "x" }\nconst k = g()\nexport const f = () => [k]').includes('self.#c0'), true)
        // A constant of a bigint literal is read as the literal, which is boxed, and the negation of a sum stays a subtraction.
        assertEq(program('const k = 1n\nexport const f = () => [k]'), [
            'fn f() -> any =',
            '    Any.array_seal(Any.array_push(Any.array_begin(1), Any.stringToBigInt("1")))',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = () => -(1n + 2n) === -3n'), [
            'fn f() -> any =',
            '    let #i0.b = eq(sub(0, add(1, 2)), -3)',
            '    if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '',
            'export f',
            '',
        ].join('\n'))
        // The lowering ends with the inline pass, which types the plain stage, so a program that the checker refuses is refused there.
        assertEq(refusedProgram('export const f = () => -(1n + 2n)'), 'f: the body is int(-3, -3), not any')
        assertEq(refusedProgram('export const f = a => ({ a: 1 }).b'), 'f: { a: f64c } has no field b')
        assertEq(refusedProgram('export const f = a => ({ a: 1 }).b ? a : 1'), 'f: { a: f64c } has no field b')
        assertEq(refusedProgram('export const g = a => a\nexport const f = a => g(({ a: 1 }).b)'), 'f: { a: f64c } has no field b')
        assertEq(program('export const g = a => a\nexport const f = a => g(1n)'), [
            'fn f(p0: any) -> any =',
            '    g(Any.stringToBigInt("1"))',
            '',
            'fn g(p0: any) -> any =',
            '    p0',
            '',
            'export f, g',
            '',
        ].join('\n'))
        assertEq(refusedProgram('export const g = a => a\nexport const f = a => g(1n + 2n)'), 'f: g\'s p0 is any, not int(3, 3)')
        assertEq(refusedProgram('export const g = a => a\nexport const f = a => g(a, 1)'), 'f: g takes one argument, not 2')
        assertEq(assertError(over({}, 'export const f = a => typeof (1n + 2n)', programRuntime)), 'f: typeof of int(3, 3) is not in this slice')
        assertEq(assertError(over({}, 'export const f = a => (1n + 2n) + a', programRuntime)), 'f: add of int(3, 3) and any is not in this slice')
        // `instanceof` refuses what its operand refuses, and an operand of no type.
        assertEq(assertError(over({}, 'export const f = a => (2n ** 2n) instanceof Array', programRuntime)), 'f: ** is not in this slice')
        assertEq(assertError(over({}, 'export const f = a => ({ a: 1 }).b instanceof Array', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = a => ({ a: 1 }).b + a', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = a => ((1n + 2n) + a) - a', programRuntime)), 'f: add of int(3, 3) and any is not in this slice')
        assertOk(over({}, 'export const f = o => (1n + 2n)?.length', programRuntime))
        assertOk(over({}, 'export const f = o => (1n + 2n)?.(1)', programRuntime))
        assertOk(over({}, 'export const f = o => o?.f(1n + 2n)', programRuntime))
        assertEq(assertError(over({}, 'export const f = o => ({ a: 1 }).b?.c', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = o => ((1n + 2n) + o)?.c', programRuntime)), 'f: add of int(3, 3) and any is not in this slice')
        assertEq(assertError(over({}, 'export const f = o => ((1n + 2n) + o)(1)', programRuntime)), 'f: add of int(3, 3) and any is not in this slice')
        assertEq(assertError(over({}, 'export const f = o => o?.f(...(1n + 2n))', programRuntime)), 'f: a spread of int(3, 3) is not in this slice')
        assertOk(over({}, 'export const f = o => o.f?.(1n + 2n)', programRuntime))
        // A method's guarded call is L1's body of the method where the receiver is an array or a string, else the
        // guarded call of its member; the steps after it go on from either, and a receiver it refuses refuses it.
        const at = program('export const f = o => o.at?.(0)')
        assertEq(at.includes('l1.at('), true)
        assertEq(at.includes('l1.get('), true)
        // `charCodeAt` is a string's method alone, `every` and `filter` an array's alone.
        assertEq(program('export const f = o => o.charCodeAt?.(0)').includes('l1.charCodeAt('), true)
        assertEq(program('export const f = o => o.every?.(0)').includes('l1.every('), true)
        assertEq(program('export const f = o => o.at?.(0).x').includes('"x"'), true)
        assertEq(assertError(over({}, 'export const f = o => ((1n + 2n) + o).at?.(0)', programRuntime)), 'f: add of int(3, 3) and any is not in this slice')
        // A call after a guarded chain in parentheses escapes the chain's short circuit, which this slice does not lower.
        assertEq(assertError(over({}, 'export const f = o => (o?.f)(1)', programRuntime)), 'f: a guarded or asserted step after ?. is not in this slice')
        assertEq(assertError(over({}, 'export const k = 1', programRuntime)), 'k: an export that is not a function is not in this slice')
        assertEq(program('export const f = o => o?.a.b(1)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    match p0',
            '      undefined | null =>',
            '        Any.undefined',
            '      boolean | number | string | bigint | array | object | function as p0.value =>',
            '        let #0 = l1.get(l1.get(p0.value, "a"), "b")',
            '        l1.call(#0, Any.array_seal(Any.array_push(Any.array_begin(1), self.#n0)))',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.call(f: any, args: any) -> any =',
            '    f',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(assertError(over({}, 'export const f = o => (1n + 2n).f(1)', programRuntime)), 'f: .f of int(3, 3) is not in this slice')
        assertEq(program('export const f = o => (1)?.length'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    l1.get(self.#n0, "length")',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = a => (true).length + (1)[0]'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            1.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'const #n1: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            0.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    let #0 =',
            '        l1.get(',
            '            let #i0.b = true',
            '            if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328),',
            '            "length"',
            '        )',
            '    let #1 = l1.get(self.#n0, self.#n1)',
            '    match #0',
            '      number as #2 =>',
            '        let #3 = canon(from_bits(unseal(#2)))',
            '        match #1',
            '          number as #4 =>',
            '            let #5 = canon(from_bits(unseal(#4)))',
            '            let #i3.x = add(#3, #5)',
            '            seal(any.only(number), to_bits(canon(#i3.x)))',
            '          else =>',
            '            l1.add(#0, #1)',
            '      else =>',
            '        l1.add(#0, #1)',
            '',
            'fn l1.add(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = a => true + 1 > !2 ? -true : 1 === true'), [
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
            'fn f(p0: any) -> any =',
            '    if',
            '        l1.greaterThan(',
            '            l1.add(',
            '                let #i0.b = true',
            '                if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328),',
            '                self.#n0',
            '            ),',
            '            let #i1.b = if l1.toBoolean(self.#n1) then false else true',
            '            if #i1.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '        )',
            '    then',
            '        l1.negate(',
            '            let #i2.b = true',
            '            if #i2.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '        )',
            '    else',
            '        let #i4.b =',
            '            l1.strictEquals(',
            '                self.#n0,',
            '                let #i3.b = true',
            '                if #i3.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '            )',
            '        if #i4.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '',
            'fn l1.add(a: any, b: any) -> any =',
            '    a',
            '',
            'fn l1.negate(v: any) -> any =',
            '    v',
            '',
            'fn l1.greaterThan(a: any, b: any) -> bool =',
            '    false',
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
        assertEq(program('export const f = a => 1 ? a : 2'), [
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
            'fn f(p0: any) -> any =',
            '    if l1.toBoolean(self.#n0) then p0 else self.#n1',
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
        assertEq(assertError(over({}, 'export const f = o => !(1n + 2n)', programRuntime)), 'f: toBoolean of int(3, 3) is not in this slice')
        assertOk(over({}, 'export const f = o => (1n + 2n)[0]', programRuntime))
        assertEq(assertError(over({}, 'export const f = o => (1n + 2n).k', programRuntime)), 'f: .k of int(3, 3) is not in this slice')
        assertEq(program('export const f = o => (true)?.k'), [
            'fn f(p0: any) -> any =',
            '    l1.get(',
            '        let #i0.b = true',
            '        if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328),',
            '        "k"',
            '    )',
            '',
            'fn l1.get(a: any, b: any) -> any =',
            '    a',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('export const f = (a, b) => (a ? 1 : 2) > (b ? 3 : 4)'), [
            'fn f(p0: any, p1: any) -> any =',
            '    let #i0.b =',
            '        let #0 = if l1.toBoolean(p0) then 1.0 else 2.0',
            '        lt(if l1.toBoolean(p1) then 3.0 else 4.0, #0)',
            '    if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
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
        assertEq(program('export const f = a => 1 >= (a ? 3 : 4)'), [
            'fn f(p0: any) -> any =',
            '    let #i0.b = le(if l1.toBoolean(p0) then 3.0 else 4.0, 1.0)',
            '    if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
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
        assertEq(program('export const f = (a, b) => -(a ? 1 : 2) === 4 && !(1 < 2) !== true'), [
            'fn f(p0: any, p1: any) -> any =',
            '    let #i0.b =',
            '        let #0 = eq(neg(if l1.toBoolean(p0) then 1.0 else 2.0), 4.0)',
            '        if #0',
            '        then',
            '            if if lt(1.0, 2.0) then false else true',
            '            then',
            '                if true then false else true',
            '            else',
            '                true',
            '        else',
            '            #0',
            '    if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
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
        // Outside a program, a float is no receiver of L1's `get`, which L1 itself exports.
        const getAndF = { get: signature(anyTwo, any), f: signature([['a', f64]], any) }
        assertEq(assertError(over(getAndF, 'export const get = (a, b) => a\nexport const f = a => a.k')), 'f: .k of f64 is not in this slice')
        assertEq(assertError(over(getAndF, 'export const get = (a, b) => a\nexport const f = a => a[0]')), "f: a read of f64 at a number is not in this slice: only an array's is")
        // Without L1, `typeof` and `?.` have nothing to call.
        assertEq(assertError(over(only([['v', any]], any), 'export const f = v => typeof v')), 'f: typeof is not in this slice')
        assertEq(assertError(over(only([['v', any]], any), 'export const f = v => v?.a')), 'f: ?. is not in this slice')
    },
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
            '        let #0 = Any.make_function(code(#f1), Any.array_seal(Any.array_begin(0)), 2, Any.undefined)',
            '        l1.every(E0.other, #0)',
            '',
            'fn #f1(#self: any.only(function), #args: any.only(array)) -> any =',
            '    let #0 = if lt(0, Any.length(#args)) then Any.item(#args, 0) else Any.undefined',
            '    let #1 = if lt(1, Any.length(#args)) then Any.item(#args, 1) else Any.undefined',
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
        // A callback that answers a record, which no condition reads, is L1's call.
        for (const m of ['every', 'filter']) {
            const text = program(`export const f = a => a.${m}((x, i) => ({ i }))`)
            assertEq(text.includes('loop E') || text.includes('loop F'), false)
            assertEq(text.includes(`l1.${m}(`), true)
        }
        // A throw in `filter`'s callback would leave its mask's builder behind.
        assertEq(assertError(over({}, 'export const f = a => a.filter(x => { throw x })', programRuntime)), "f: a throw inside a callback of buildArray or buildObject is not in this slice: it would leave the builder of F0, which is linear, behind")
        // A receiver of no `any` is read and called as any callee is.
        assertOk(over({}, 'export const f = () => (1n + 2n).at(0)', programRuntime))
        assertEq(program('export const f = () => ({ at: 1 }).at(0)').includes('l1.call(self.#n0, Any.array_seal('), true)
        // A float receiver is boxed, and is never nullish.
        assertEq(program('export const f = () => (1.5).at(0)').includes('l1.at(self.#n0, self.#n1)'), true)
        // A missing field of a record fails, as the receiver or as the argument.
        assertEq(assertError(over({}, 'export const f = () => ({ a: 1 }).b.at(0)', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = s => s.at(({ a: 1 }).b)', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = s => s.charCodeAt()', programRuntime)), 'f: a call of the method charCodeAt with other than one argument is not in this slice')
        assertEq(assertError(over({}, 'export const f = s => s.at(...s)', programRuntime)), 'f: a call of the method at with other than one argument is not in this slice')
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
            '    Any.make_function(code(#f1), Any.array_seal(Any.array_push(Any.array_begin(1), p0)), 1, Any.undefined)',
            '',
            'fn #f1(#self: any.only(function), #args: any.only(array)) -> any =',
            '    let #0 = Any.frame(#self, 0)',
            '    let #1 = if lt(0, Any.length(#args)) then Any.item(#args, 0) else Any.undefined',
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
            '    Any.make_function(code(#f1), Any.array_seal(Any.array_push(Any.array_begin(1), p0)), 0, Any.undefined)',
            '',
            'fn #f1(#self: any.only(function), #args: any.only(array)) -> any =',
            '    let #0 = Any.frame(#self, 0)',
            '    Any.make_function(code(#f2), Any.array_seal(Any.array_push(Any.array_begin(1), #0)), 0, Any.undefined)',
            '',
            'fn #f2(#self: any.only(function), #args: any.only(array)) -> any =',
            '    let #0 = Any.frame(#self, 0)',
            '    Any.array_seal(Any.array_push(Any.array_push(Any.array_begin(2), #0), self.#n0))',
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
            '    Any.make_function(code(#f2), Any.array_seal(Any.array_begin(0)), 1, Any.undefined)',
            '',
            'fn #f2(#self: any.only(function), #args: any.only(array)) -> any =',
            '    let #0 = if lt(0, Any.length(#args)) then Any.item(#args, 0) else Any.undefined',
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
            '    let root.#v0 = Any.make_function(code(#f0), Any.array_seal(Any.array_begin(0)), 0, Any.undefined)',
            '    let rooted.#v0 = Any.root_constant(root.#v0)',
            '    root.#v0',
            '',
            'fn f() -> any =',
            '    let #i0.b = l1.strictEquals(self.#v0, self.#v0)',
            '    if #i0.b then seal(any.only(boolean), 18442240474082181136) else seal(any.only(boolean), 9218868437227405328)',
            '',
            'fn #f0(#self: any.only(function), #args: any.only(array)) -> any =',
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
            '    let #0 = Any.make_function(code(#f1), Any.array_seal(Any.array_push(Any.array_begin(1), p0)), 1, Any.undefined)',
            '    Any.array_seal(Any.array_push(Any.array_push(Any.array_begin(2), #0), #0))',
            '',
            'fn #f1(#self: any.only(function), #args: any.only(array)) -> any =',
            '    let #0 = Any.frame(#self, 0)',
            '    let #1 = if lt(0, Any.length(#args)) then Any.item(#args, 0) else Any.undefined',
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
            '        Any.array_seal(',
            '            Any.array_push(',
            '                Any.array_begin(1),',
            '                let #i0.x =',
            '                    block #i0.: f64',
            '                        1.0',
            '                seal(any.only(number), to_bits(canon(#i0.x)))',
            '            )',
            '        )',
            '    let rooted.#c0 = Any.root_constant(root.#c0)',
            '    root.#c0',
            '',
            'fn f() -> any =',
            '    Any.make_function(code(#f1), Any.array_seal(Any.array_begin(0)), 0, Any.undefined)',
            '',
            'fn #f1(#self: any.only(function), #args: any.only(array)) -> any =',
            '    self.#c0',
            '',
            'export f',
            '',
        ].join('\n'))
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
            '        Any.array_seal(Any.array_push(Any.array_begin(1), #0))',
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
        // A member's place is in the low 3 bits of its group's 8-aligned address, so a group holds at most 8.
        assertEq(assertError(over({}, 'export const f = n => { const a = k => k ? b(k - 1) : n; const b = k => k ? c(k - 1) : n; const c = k => k ? d(k - 1) : n; const d = k => k ? e(k - 1) : n; const e = k => k ? f(k - 1) : n; const f = k => k ? g(k - 1) : n; const g = k => k ? h(k - 1) : n; const h = k => k ? i(k - 1) : n; const i = k => k ? a(k - 1) : n; return a; }', programRuntime)),
            'f: a group of 9 functions is not in this slice: a group holds at most 8')
        // A frame still needs boxable captures.
        assertEq(assertError(over(only([['a', u(32)]], any), 'export const f = a => () => a', programRuntime)),
            'f: an item of an array is a value of any, and item 0 is u(32)')
        assertEq(assertError(over({}, 'export const f = a => b => b ** a', programRuntime)), '#f1: ** is not in this slice')
        assertEq(assertError(over({}, 'export const f = a => {\n    const g = x => x\n    return g ** g\n}', programRuntime)), 'f: ** is not in this slice')
        assertEq(assertError(over({}, "import { x } from './y.f.js'\nexport const f = a => b => x", programRuntime)), 'f: an import of ./y.f.js is not in this slice')
        assertEq(assertError(over({}, "import { x } from './y.f.js'\nconst g = () => x\nexport const f = () => g", programRuntime)), '#f0: an import of ./y.f.js is not in this slice')
        // An export as a value is refused: its signature is not the code of a function value.
        assertEq(assertError(over({}, 'export const g = a => a\nexport const f = a => g', programRuntime)), 'f: a function as a value is not in this slice')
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
            '        let S1.b1 =',
            '            loop S1.1 (S1.1.b: any.only(object) = S1.b0, S1.1.i: f64 = 0.0)',
            '                if lt(S1.1.i, float(Any.length(#0)))',
            '                then',
            '                    let S1.1.k = trunc_sat(u(31), S1.1.i)',
            '                    if eq(float(S1.1.k), S1.1.i)',
            '                    then',
            '                        let S1.1.pushed = Any.object_push(S1.1.b, Any.key(#0, S1.1.k), Any.item(#0, S1.1.k))',
            '                        br S1.1 { S1.1.b: S1.1.pushed, S1.1.i: add(S1.1.i, 1.0) }',
            '                    else',
            "                        trap('inexact')",
            '                else',
            '                    S1.1.b',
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
            '    Any.make_function(code(#f1), Any.array_seal(Any.array_begin(0)), 1, Any.undefined)',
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
            '    Any.array_seal(Any.array_push(Any.array_push(Any.array_begin(2), #0), #1))',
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
            '    let #0 = Any.array_seal(Any.array_push(Any.array_push(Any.array_begin(2), self.#n0), self.#n1))',
            '    Any.array_seal(Any.array_push(Any.array_push(Any.array_begin(2), p0), #0))',
            '',
            'export h',
            '',
        ].join('\n'))
        // What a spread or a rest parameter of this slice refuses: a spread of what
        // is no value of any, a computed key, a spread into a function that is
        // inlined, too few arguments for one with a rest parameter, and an export
        // with one, whose signature has no rest.
        assertEq(assertError(over({}, 'export const f = a => [...(1n + 2n)]', programRuntime)), 'f: a spread of int(3, 3) is not in this slice')
        assertOk(over({}, 'export const f = a => [(1n + 2n), ...a]', programRuntime))
        assertOk(over({}, 'export const f = a => ({ ...a, b: (1n + 2n) })', programRuntime))
        assertEq(assertError(over({}, 'export const f = o => ({ [o]: 1, ...o })', programRuntime)), 'f: an entry of an object that is not a name and its value is not in this slice')
        assertOk(over({}, 'export const f = a => (1n + 2n)(...a)', programRuntime))
        assertEq(assertError(over({}, 'const g = x => x\nexport const f = a => g(...a)', programRuntime)), 'f: a spread argument is not in this slice')
        assertOk(over({}, 'const g = (x, ...r) => r\nexport const f = () => g()', programRuntime))
        assertOk(over({}, 'const g = (...r) => r\nexport const f = () => g(1n + 2n)', programRuntime))
        assertEq(assertError(over({}, 'export const f = (...r) => r', programRuntime)), 'f: a rest parameter is not in this slice')
        // A pure term that does not type-check, as a spread, an item beside one, a rest item and a callee, and a callee that
        // does not lower; and a program whose L1 has no toIterable.
        assertEq(assertError(over({}, 'export const f = a => [...({ a: 1 }).b]', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = a => [({ a: 1 }).b, ...a]', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'const g = (...r) => r\nexport const f = () => g(({ a: 1 }).b)', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = a => (({ a: 1 }).b)(...a)', programRuntime)), 'f: { a: f64c } has no field b')
        assertEq(assertError(over({}, 'export const f = a => (1n + 2n).f(...a)', programRuntime)), 'f: .f of int(3, 3) is not in this slice')
        const noIterable = { ...programRuntime, l1: { ...standIn, functions: standIn.functions.filter(([k]) => k !== 'toIterable') } }
        assertEq(assertError(over({}, 'export const f = a => [...a]', noIterable)), "f: a spread uses L1's toIterable, which the program does not link")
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
            '    if l1.strictEquals(Any.undefined, Any.undefined) then self.#n0 else Any.undefined',
            '',
            'fn l1.strictEquals(a: any, b: any) -> bool =',
            '    false',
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
            '    if l1.strictEquals(p0, Any.undefined) then self.#n0 else p0',
            '',
            'fn l1.strictEquals(a: any, b: any) -> bool =',
            '    false',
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
            '    let #0 = if l1.strictEquals(Any.undefined, Any.undefined) then self.#n0 else Any.undefined',
            '    Any.array_seal(Any.array_push(Any.array_push(Any.array_begin(2), #0), Any.undefined))',
            '',
            'fn l1.strictEquals(a: any, b: any) -> bool =',
            '    false',
            '',
            'export f',
            '',
        ].join('\n'))
        assertEq(program('const g = (a, b = a) => b\nexport const f = a => g(a, 2, a.x)'), [
            'const #n0: any.only(number) =',
            '    let #i0.x =',
            '        block #i0.: f64',
            '            2.0',
            '    seal(any.only(number), to_bits(canon(#i0.x)))',
            '',
            'fn f(p0: any) -> any =',
            '    let #0 = l1.get(p0, "x")',
            '    if l1.strictEquals(self.#n0, Any.undefined) then p0 else self.#n0',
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
    // A record that a term reads, a loop's result here, is no value of `any`, wherever a program needs one.
    unboxedRecord: () => {
        /** @type {(tail: string, head?: string) => string} */
        const refused = (tail, head = '') => assertError(over({}, `${head}export const f = a => { let r = { b: 1 }\n let i = 0\n while (i < 3) { r = { b: r.b + 1 }\n i = i + 1 }\n ${tail} }`, programRuntime))
        assertEq(refused('return g(1, r)', 'const g = (...xs) => xs\n'), 'f: an item of a rest parameter is a value of any, and item 1 is { b: f64 }')
        assertEq(refused('return [...a, r]'), 'f: an item of an array is a value of any, and part 1 is { b: f64 }')
        assertEq(refused('return { ...a, x: r }'), 'f: a value of an object is a value of any, and part 1 is { b: f64 }')
        assertEq(refused('return a(...a, r)'), 'f: an argument of a call is a value of any, and part 1 is { b: f64 }')
        assertEq(refused('return r(...a)'), 'f: a call of { b: f64 } in a program is not in this slice: only one of any, a float or a boolean is')
        assertEq(refused('return a.at(r)'), 'f: the argument of the method at is { b: f64 }')
        assertEq(refused('return r?.b'), 'f: ?. of { b: f64 } is not in this slice')
    },
    // A group of functions that call each other: of the module, each member is its one constant, which its peers and
    // the program call and read; of local functions, each member a value of its own over one shared group array.
    groupsOfModule: () => {
        const group = /** @type {const} */ ('const even = n => n === 0 ? true : odd(n - 1)\nconst odd = n => n === 0 ? false : even(n - 1)\n')
        assertEq(program(`${group}export const f = n => [even(n), odd]`).includes('const #v'), true)
        const local = /** @type {const} */ ('export const f = a => {\n const ev = n => n === 0 ? true : od(n - 1)\n const od = n => n === 0 ? false : ev(n - 1)\n')
        assertOk(over({}, `${local} return [ev] }`, programRuntime))
        assertOk(over({}, `${local} return ev(a) }`, programRuntime))
    },
    // A loop parameter whose type no bound loosens is a value of `any` in a program, its first value boxed, and each
    // `continue` boxes what it gives; a record that a term reads is no value of `any`, first or given.
    boxedParameters: () => {
        assertEq(program('export const f = a => {\n let i = 0n\n while (a > i) { i = 2n }\n return i }').includes('loop L0'), true)
        const r = /** @type {const} */ ('export const f = a => {\n const r = { c: 1n, d: a + 1 }\n')
        // A record local of pure fields is built as its object, so a loop parameter of any takes it.
        assertOk(over({}, `${r} let s = r\n let i = 0\n while (i < a) { s = r\n i = i + 1 }\n return s.d }`, programRuntime))
        assertOk(over({}, `${r} let s = 0n\n let i = 0\n while (i < a) { s = r\n i = i + 1 }\n return s }`, programRuntime))
        // A record that a term chooses, each arm a literal, is its object in that arm, so a `continue` may give it.
        const chosen = /** @type {const} */ ('export const f = a => {\n const r = a > 0 ? { c: 1n } : { c: 2n }\n let s = a\n let i = 0\n while (i < a) { s = ')
        assertOk(over({}, `${chosen}r\n i = i + 1 }\n return s }`, programRuntime))
        assertEq(assertError(over({}, `${chosen}(1n + 2n).x\n i = i + 1 }\n return s }`, programRuntime)), 'f: .x of int(3, 3) is not in this slice')
        // A record that no literal makes, a loop's result here, is no value of `any`: a `continue` that gives it is refused.
        assertEq(assertError(over({}, `${looped} let s = a\n let j = 0\n while (j < a) { s = q\n j = j + 1 }\n return s }`, programRuntime)), 'f: a loop parameter of any is given { e: f64 }')
        assertEq(assertError(over({}, 'export const f = a => {\n let i = 0n\n while (a > i) { i = 2n ** i }\n return i }', programRuntime)), 'f: ** is not in this slice')
    },
    // A function that a function defines and whose value is not made: one that calls itself is refused why, any
    // other is inlined where it is called and refused where it is read as a value.
    unmade: () => {
        assertEq(assertError(over({}, 'export const f = a => {\n const g = k => k === 0 ? (1n + 2n).x : g(k - 1)\n return g(a) }', programRuntime)), 'f: .x of int(3, 3) is not in this slice')
        assertEq(assertError(over({}, 'export const f = a => {\n const g = k => (1n + 2n).x\n return [g] }', programRuntime)), '#f1: .x of int(3, 3) is not in this slice')
        // A record that no literal makes, a loop's result, is none of a closure's frame: a function that reads it is
        // refused as a value, and inlined where it is called.
        assertEq(assertError(over({}, `${looped} const g = k => k === 0 ? q.e : g(k - 1)\n return [g] }`, programRuntime)), frame)
        assertEq(assertError(over({}, `${looped} const g = k => q.e\n return [g] }`, programRuntime)), frame)
        assertOk(over({}, `${looped} const g = k => q.e\n return g(1) }`, programRuntime))
    },
    // A record that a closure's frame holds is built as its object where it is defined, where its fields do nothing;
    // else it stays a record, which the frame then refuses.
    framedRecords: () => {
        assertOk(over({}, 'export const f = a => {\n const r = { c: 1n, d: a.x === 1 }\n return () => r.c }', programRuntime))
        assertOk(over({}, 'export const f = a => {\n const r = { c: { e: a.x === 1 } }\n return () => r.c }', programRuntime))
        assertEq(assertError(over({}, 'export const f = a => {\n const r = { c: (1n + 2n).x }\n return () => r.c }', programRuntime)), 'f: .x of int(3, 3) is not in this slice')
        assertOk(over({}, 'export const f = a => {\n const r = a > 0 ? { c: 1n } : { c: 2n }\n return () => r.c }', programRuntime))
        const qb = /** @type {const} */ ('export const f = a => {\n const q = a > 0 ? { e: true } : { e: false }\n')
        // a field that is a record that a term chooses is none of an object, nor is the record around it
        assertEq(assertError(over({}, `${qb} return [{ c: q }, q.e] }`, programRuntime)), 'f: an item of an array is a value of any, and item 0 is { c: { e: bool } }')
        assertEq(assertError(over({}, `${qb} const r = { c: q }\n return () => r.c }`, programRuntime)), 'f: an item of an array is a value of any, and item 0 is { c: { e: bool } }')
        // one that calls itself, not last, is refused why its value is not made
        assertEq(assertError(over({}, `${looped} const g = k => k === 0 ? q.e : -g(k - 1)\n return g(a) }`, programRuntime)), frame)
        assertEq(assertError(over({}, 'export const f = a => {\n const q = { e: 1n }\n const r = { c: q, d: q }\n return () => r.c }', programRuntime)), 'f: an item of an array is a value of any, and item 0 is { c: { e: int(1, 1) }, d: { e: int(1, 1) } }')
    },
    recordSpreads: () => {
        // A spread whose fields are known where it is lowered is its fields: an object literal's own, or each field
        // of a binding that holds a record. A key keeps its first place and its last value; a replaced value is
        // left out where it does nothing a program sees: a literal, a binding, a literal of them, or a pure read.
        const own = program('export const f = o => ({ ...{ a: [], b: o === 1, c: { d: [1] } }, a: [o], c: 2 })')
        assertEq(own.includes('objectSpread'), false)
        assertEq(own.includes('"c"'), true)
        assertEq(program('export const f = o => {\n    const r = { a: o === 1, b: o === 2 }\n    return [{ ...r, a: 1 }, { ...r, b: [o] }]\n}').includes('objectSpread'), false)
        // Any other spread is L1's: of a value of `any`, of a call, or where a replaced value may do something.
        assertEq(program('export const f = o => ({ ...o, a: 1 })').includes('objectSpread'), true)
        assertEq(program('export const f = o => ({ ...[o], a: 1 })').includes('objectSpread'), true)
        assertEq(program('export const f = o => ({ ...{ a: o.b }, a: 1 })').includes('objectSpread'), true)
        assertEq(program('export const f = o => ({ ...{ a: [...o] }, a: 1 })').includes('objectSpread'), true)
        assertEq(assertError(over({}, 'export const f = o => ({ ...{ a: { [o]: 1 } }, a: 1 })', programRuntime)), 'f: an entry of an object that is not a name and its value is not in this slice')
        assertEq(program('export const f = o => ({ ...{ a: o(1) }, a: 1 })').includes('objectSpread'), true)
        assertEq(assertError(over({}, 'export const f = o => ({ ...{ a: 1 }, [o]: 1 })', programRuntime)), 'f: an entry of an object that is not a name and its value is not in this slice')
        assertEq(assertError(over({}, 'export const f = o => ({ ...{ a: (1n + 2n).x }, a: 1 })', programRuntime)), 'f: .x of int(3, 3) is not in this slice')
    },
    continuedRecords: () => {
        // A stack of frames of three shapes in a loop's parameter of `any`: a record literal that an `if` makes, and
        // that a `continue` gives to the parameter, is its object where it is made, once, and so is one that a choice
        // makes beside a value of `any`.
        const frames = program('export const f = (a, b) => {\n    let pending = { tag: \'value\', a, b, n: undefined }\n    while (pending !== undefined) {\n        const frame = pending\n        pending = frame.n\n        if (frame.tag !== \'value\') {\n            const i = frame.i\n            if (i === frame.a.length) { continue }\n            const next = i + 1 === frame.a.length ? pending : { ...frame, i: i + 1 }\n            if (frame.tag === \'array\') {\n                pending = { tag: \'value\', a: frame.a[Number(i)], b: frame.b[Number(i)], n: next }\n            } else {\n                const left = frame.a[Number(i)]\n                const right = frame.b[Number(i)]\n                if (left[0] !== right[0]) { return false }\n                pending = { tag: \'value\', a: left[1], b: right[1], n: next }\n            }\n            continue\n        }\n        const x = frame.a\n        const y = frame.b\n        if (x === y) { continue }\n        if (x === null || typeof x !== \'object\' || y === null || typeof y !== \'object\') { return false }\n        if (x instanceof Array) {\n            if (!(y instanceof Array) || x.length !== y.length) { return false }\n            pending = { tag: \'array\', a: x, b: y, i: 0, n: pending }\n        } else {\n            if (y instanceof Array) { return false }\n            const left = [x]\n            const right = [y]\n            if (left.length !== right.length) { return false }\n            pending = { tag: \'object\', a: left, b: right, i: 0, n: pending }\n        }\n    }\n    return true\n}')
        assertEq(frames.includes('Any.object_begin(5)'), true)
        // In a loop inside another, a literal that the inner `continue` gives is its object too.
        assertEq(program('export const f = a => {\n let p = { n: undefined, v: a }\n let i = 0\n while (i < 3) {\n let j = 0\n while (j < 2) {\n const k = j + i\n const s = { n: p, v: k, u: k }\n p = s\n j = j + 1 }\n i = i + 1 }\n return p }').includes('Any.object_begin(3)'), true)
        // One with a field that is a record that no literal makes stays a record, which the parameter then refuses.
        assertEq(assertError(over({}, `${looped} let s = a\n let j = 0\n while (j < a) { const t = { c: q }\n s = t\n j = j + 1 }\n return s }`, programRuntime)), 'f: a loop parameter of any is given { c: { e: f64 } }')
        assertEq(program('export const f = (a, b) => {\n    let pending = { tag: \'value\', a, b, n: undefined }\n    while (pending !== undefined) {\n        const frame = pending\n        pending = frame.n\n        if (frame.tag !== \'value\') {\n            const i = frame.i\n            if (i === frame.a.length) { continue }\n            const next = i + 1 === frame.a.length ? pending : { ...frame, i: i + 1 }\n            if (frame.tag === \'array\') {\n                pending = { tag: \'value\', a: frame.a[Number(i)], b: frame.b[Number(i)], n: next }\n            } else {\n                const left = frame.a[Number(i)]\n                const right = frame.b[Number(i)]\n                if (left[0] !== right[0]) { return false }\n                pending = { tag: \'value\', a: left[1], b: right[1], n: next }\n            }\n            continue\n        }\n        const x = frame.a\n        const y = frame.b\n        if (x === y) { continue }\n        if (x instanceof Array) {\n            pending = { tag: \'array\', a: x, b: y, i: 0, n: pending }\n        } else {\n            const left = [x]\n            const right = [y]\n            pending = { tag: \'object\', a: left, b: right, i: 0, n: pending }\n        }\n    }\n    return true\n}').includes('Any.object_begin(5)'), true)
    },
    // A record that a program boxes is the object that its literal is: a constant's, nested records too, built once
    // where an inlined function boxes its argument twice; a record of a field that is no pure value is refused.
    heapRecords: () => {
        const constant = program('const k = { a: 1, b: { c: 2 } }\nexport const f = () => k')
        assertEq(constant.includes('const #c0: any.only(object) ='), true)
        assertEq(constant.split('Any.object_begin(').length - 1, 2)
        // A literal that makes a value of `any`, such as an array, is an object, since a record owns no such value.
        assertEq(program('const k = { a: 1, g: [1] }\nexport const f = () => k').includes('const #c0: any.only(object) ='), true)
        assertEq(program('const g = o => [o, o]\nexport const f = () => g({ a: 1 })').includes('Any.array_push(Any.array_push(Any.array_begin(2), #0), #0)'), true)
        // A field of a local, boxed as `any`, and another argument beside the record, passed as it is.
        assertEq(program('const g = (o, p) => [o, o, p]\nexport const f = a => g({ a }, a)').includes('Any.array_push(Any.array_push(Any.array_push(Any.array_begin(3), #0), #0), p0)'), true)
        assertEq(program('const g = (o, p, q) => [o, o, p, p, q]\nexport const f = a => g({ a }, { b: a }, a)').includes('    let #1 = Any.object_seal('), true)
        // A record that an inlined function returns, holding the argument twice, then boxed: the argument's object is
        // built once; one whose fields the function only reads is not built.
        assertEq(program('const g = o => ({ l: o, r: o })\nexport const f = () => [g({ a: 1 })]').split('Any.object_begin(1)').length - 1, 1)
        assertEq(program('const g = o => o.a + o.a\nexport const f = () => g({ a: 1 })').includes('object_begin'), false)
    },
    // The statics, which a program binds to L1's bodies, as JavaScript answers them; the host proof runs the same
    // programs as WASM. A call that gives a static's body its arguments calls the body; a read of one, or a call of
    // a variadic one, is its value or an array; an L1 without the body refuses the static.
    statics: () => {
        assertStructurallySame(properties({ a: 1 }), [['a'], [1], [['a', 1]]])
        assertStructurallySame(fromEntriesS([['a', 1]]), { a: 1 })
        assertStructurallySame(tests(-0, 0), [false, true, false, true, true])
        assertStructurallySame(maths(-1.5, 2), [1.5, -1, -2, -1, 2, -1.5, -Infinity, -1.5, NaN, 0, -2])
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
        assertEq(assertError(over({}, 'export const f = o => Math.max(o, Math.log2)\n', withBodies)), 'f: Math.log2 is not in this slice')
        assertEq(assertError(over({}, 'export const f = o => Object.values(Math.log2)\n', withBodies)), 'f: Math.log2 is not in this slice')
        // A binding of a static whose body takes other arguments is the static's value, which the call calls.
        assertEq(print(withoutLinkedAny(assertOk(over({}, 'const values = Object.values\nexport const f = o => values(o, o)\n', withBodies)))).includes('Any.call(self.#helper.Object.values.value, '), true)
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
    // `in`, which a program binds to L1's body, and refuses without it.
    inOperator: () => {
        const text = /** @type {const} */ ('export const f = o => "a" in o')
        assertEq(assertError(over({}, text, programRuntime)), 'f: in is not in this slice')
        const two = /** @type {const} */ ([['k', any], ['o', any]])
        const withBody = /** @type {const} */ ({ ...programRuntime, l1: { ...standIn, functions: [...standIn.functions, /** @type {const} */ (['inOperator', fn(two, any, get('o'))])] } })
        assertEq(print(withoutLinkedAny(assertOk(over({}, text, withBody)))).includes('l1.inOperator('), true)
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
            '    let #0 = Any.object_seal(Any.object_push(Any.object_push(Any.object_begin(2), "x", p0), "y", p1))',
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
}
