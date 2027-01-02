/**
 * @import { Interface, Module } from '../../types.ts'
 * @import { Known, Typing } from './types.ts'
 */

import { assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { add, call, codeOf, constant, f64, fn, get, hint, lit, u } from '../../module.f.js'
import { checkKnown, checkPlain, guardKnown } from '../module.f.js'
import { after, standing, untyped } from './module.f.js'

const x = get('x')
const u8 = u(8)

/** @type {Interface} */
const host = { abi: 'test:host', types: [], constants: [['k', f64]], functions: [['g', { params: [['a', f64]], result: f64 }], ['h', { params: [], result: f64 }]] }

const f = fn([['a', f64]], f64, a => add(a, a))
const other = fn([['x', f64]], f64, () => x)
const caller = fn([['x', f64]], f64, () => call('self', 'f', [x]))
const outside = fn([['x', f64]], f64, () => call('Host', 'g', [add(x, constant('Host', 'k'))]))
const reader = fn([], f64, () => constant('self', 'c'))
const coded = fn([['x', f64]], f64, () => ['call_ref', codeOf('f'), [x]])

/** @type {Module} */
const m = {
    imports: [['Host', host]],
    constants: [['c', { type: f64, value: lit(f64, 1) }], ['d', { type: f64, value: call('self', 'f', [lit(f64, 2)]) }]],
    functions: [['f', f], ['other', other], ['caller', caller], ['outside', outside], ['reader', reader], ['coded', coded]],
    exports: ['caller'],
}

/** @type {(m: Module) => Typing} */
const typingFor = module => assertOk(checkKnown(untyped(module)))[1]

const typing = typingFor(m)

/** `m` with the function `name` as `f`. @type {(name: string, f: Module['functions'][number][1]) => Module} */
const withFunction = (name, f) => ({ ...m, functions: m.functions.map(([k, g]) => [k, k === name ? f : g]) })

/** The functions, then the constants, of `now` that `m`'s typing stands for. @type {(now: Module) => string} */
const stands = now => {
    const { functions, constants } = standing(typing, now)
    return [
        ...now.functions.flatMap(([k], j) => functions[Number(j)] === null ? [] : [k]),
        ...(now.constants ?? []).flatMap(([k], j) => constants[Number(j)] === null ? [] : [k]),
    ].join()
}

/** `m` with no constants. @type {Module} */
const constantless = { imports: m.imports, functions: m.functions, exports: m.exports }

const all = /** @type {const} */ ('f,other,caller,outside,reader,coded,c,d')

export const proof = /** @type {const} */ ({
    // The module itself stands whole, and with no typing, nothing does.
    same: () => {
        assertEq(stands(m), all)
        const { functions, constants } = standing(null, m)
        assertEq([...functions, ...constants].every(x => x === null), true)
        assertStructurallySame(standing(null, constantless).constants, [])
        assertStructurallySame(typingFor({ ...constantless, functions: [['f', f]], exports: ['f'] }).constants, [])
    },
    // A body that is another term is typed, though it is alike, and those that call it stand: its signature is what it was.
    body: () => assertEq(stands(withFunction('f', { ...f, body: add(get('a'), get('a')) })), 'other,caller,outside,reader,coded,c,d'),
    // A function of another signature is typed, and so is each term that calls it or takes its code.
    signature: () => {
        const rest = /** @type {const} */ ('other,outside,reader,c')
        assertEq(stands(withFunction('f', { ...f, params: [['a', u8]] })), rest)
        assertEq(stands(withFunction('f', { ...f, result: u8 })), rest)
        assertEq(stands(withFunction('f', hint({ inline: 'never' }, f))), rest)
        assertEq(stands({ ...m, functions: m.functions.filter(([k]) => k !== 'f') }), rest)
    },
    // An interface's function counts by its signature, not by the interface around it; its types, its constants and who binds it are every term's.
    interfaces: () => {
        /** @type {(i: Partial<Interface>, name?: string) => Module} */
        const over = (i, name = 'Host') => ({ ...m, imports: [[name, { ...host, ...i }]] })
        const [g, h] = host.functions
        assertEq(stands(over({ abi: 'test:other' })), all)
        assertEq(stands(over({ functions: [g] })), all)
        assertEq(stands(over({ functions: [h] })), 'f,other,caller,reader,coded,c,d')
        assertEq(stands(over({ functions: [['g', { params: [['a', f64]], result: u8 }], h] })), 'f,other,caller,reader,coded,c,d')
        assertEq(stands(over({ types: [['t', { variants: ['v'], carrier: 'i32' }]] })), '')
        assertEq(stands(over({ constants: [['k', u8]] })), '')
        assertEq(stands(over({ instructions: true })), '')
        assertEq(stands(over({}, 'Other')), '')
        assertEq(stands({ ...m, imports: [] }), '')
        assertEq(stands({ ...m, defines: { name: 'Own', types: [] } }), '')
    },
    // A constant of another type, or gone, takes with it what reads it.
    constants: () => {
        const [c, d] = m.constants ?? []
        assertEq(stands({ ...m, constants: [['c', { type: u8, value: c[1].value }], d] }), 'f,other,caller,outside,coded,d')
        assertEq(stands(constantless), 'f,other,caller,outside,coded')
        assertEq(stands({ ...m, constants: [['c', { type: f64, value: lit(f64, 3) }], d] }), 'f,other,caller,outside,reader,coded,d')
    },
    // What a check with a typing answers is what it answers with none: the types, the effects, and the reasons to refuse.
    checked: () => {
        assertStructurallySame(assertOk(checkKnown({ module: m, typing }))[0], assertOk(checkPlain(m)))
        const guarded = assertOk(guardKnown(m))
        assertStructurallySame(assertOk(checkKnown(guarded))[0], assertOk(checkPlain(guarded.module)))
        // A constant read before `init` sets it is guarded, and its value stands with the guard.
        /** @type {Module} */
        const early = { ...m, constants: [['e', { type: f64, value: call('self', 'reader', []) }], ...m.constants ?? []] }
        const late = assertOk(guardKnown(early))
        assertStructurallySame(assertOk(checkKnown(late))[0], assertOk(checkPlain(late.module)))
        assertEq(late.module.constants?.find(([k]) => k === 'c')?.[1].guarded, true)
        const narrow = withFunction('f', fn([['a', u8]], f64, () => lit(f64, 1)))
        assertEq(assertError(checkKnown({ module: narrow, typing })), assertError(checkPlain(narrow)))
    },
    // After a pass, a typing holds only the terms that the module still has, and what it says of the signatures stays.
    after: () => {
        const now = withFunction('other', { ...other, body: get('x') })
        /** @type {(k: Known) => string} */
        const names = ({ typing }) => [...typing?.functions ?? [], ...typing?.constants ?? []].map(([k]) => k).join()
        const known = after(typing, now)
        assertEq(known.module, now)
        assertEq(names(known), 'f,caller,outside,reader,coded,c,d')
        assertEq(known.typing?.signatures.length, 6)
        assertEq(names(after(typing, constantless)), 'f,other,caller,outside,reader,coded')
        assertStructurallySame(assertOk(checkKnown(known))[0], assertOk(checkPlain(now)))
    },
})
