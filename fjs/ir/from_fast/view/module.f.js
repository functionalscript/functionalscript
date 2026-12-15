/**
 * The L0 view of terms in [the lowering](../module.f.js)
 * ([L0 design](../../../../doc/sasha-gil/wasm/l0-design.md)): the tags of
 * the kinds of `any`, the view's functions that the lowering reads and how
 * many arguments each takes, the parameters of an L0 function, and the terms
 * of `kind`, the casts, `length`, `unit`, `text`, `substring`, `item`,
 * `find` and `fromUnit`.
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Param, Term } from '../../types.ts'
 * @import { Depth } from '../scope/module.f.js'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { ok, okList } from '../../../types/result/module.f.js'
import { ARRAY, BIGINT, BOOLEAN, FUNCTION, NULL, NUMBER, OBJECT, STRING, UNDEFINED } from '../../../wasm/runtime/l0/module.f.js'
import { typeOf } from '../../check/module.f.js'
import { any, kinds, l0, lengths } from '../../l0/module.f.js'
import { call, cast, exact, float, get, match, only, trap, u } from '../../module.f.js'
import { show } from '../../print/module.f.js'
import { isFloat } from '../numbers/module.f.js'
import { casts, refuse } from '../scope/module.f.js'

/** A term's local name, or `fallback` where it is no `get`. @type {(t: Term, fallback: string) => string} */
export const localOf = (t, fallback) => t[0] === 'get' ? t[1] : fallback

/** The L0 view's tags of the kinds of `any`, which JavaScript reads as numbers. @type {readonly (readonly [string, number])[]} */
export const tags = [
    ['UNDEFINED', UNDEFINED], ['NULL', NULL], ['BOOLEAN', BOOLEAN], ['NUMBER', NUMBER], ['STRING', STRING],
    ['BIGINT', BIGINT], ['ARRAY', ARRAY], ['OBJECT', OBJECT], ['FUNCTION', FUNCTION],
]

/**
 * `length(x)`: an arm for each module of L0 whose `length` takes some of
 * `x`'s kinds, naming `x` at those kinds, and a trap for the kinds that no
 * `length` takes, or a call of the one module that takes them all.
 * JavaScript reads a length as a number.
 *
 * @type {(x: Term, held: readonly string[], base: string) => Term}
 */
const lengthOf = (x, held, base) => {
    const named = lengths.flatMap(([, , ks]) => ks)
    const parts = lengths.map(([module, , ks]) => /** @type {const} */ ([module, ks.filter(k => held.includes(k))])).filter(([, ks]) => ks.length > 0)
    const others = held.filter(k => !named.includes(k))
    if (parts.length === 1 && others.length === 0) { return float(call(parts[0][0], 'length', [x])) }
    /** @type {readonly (readonly [readonly string[], string | null, Term])[]} */
    const arms = [
        ...parts.map(([module, ks]) => {
            const binder = `${base}.${module.toLowerCase()}`
            return /** @type {const} */ ([ks, binder, call(module, 'length', [get(binder)])])
        }),
        [others, null, trap('no length')],
    ]
    return float(match(x, arms.filter(([vs]) => vs.length > 0)))
}

/** The functions of the L0 view that the lowering reads, beside its tags, each with how many arguments it takes. @type {readonly (readonly [string, number])[]} */
export const viewFunctions = [
    ['kind', 1], ['asBoolean', 1], ['asNumber', 1], ['asString', 1], ['asArray', 1], ['asObject', 1], ['asFunction', 1],
    ['length', 1], ['unit', 2], ['same', 2], ['address', 1], ['text', 1],
    ['fromUnit', 1], ['concat', 2], ['substring', 3], ['item', 2], ['key', 2], ['find', 2], ['join', 2],
    ['buildArray', 4], ['buildObject', 5],
]

/** The parameters of a function of an interface of L0. @type {(module: string, name: string) => readonly Param[]} */
export const paramsOf = (module, name) => {
    const [, i] = assertNotNullish(l0.find(([k]) => k === module))
    return assertNotNullish(i.functions.find(([k]) => k === name))[1].params
}

/**
 * `fromUnit(c)`: the string of the UTF-16 unit that the float `c` holds
 * exactly, which traps (`'inexact'`) where it holds none. JavaScript reads
 * a unit as a number.
 *
 * @type {(scope: Depth, c: Term) => Result<Term, string>}
 */
export const fromUnitTerm = (scope, c) => {
    const t = typeOf(scope.ir)(c)
    if (t[0] === 'error') { return t }
    return !isFloat(t[1]) ? refuse(scope)(`fromUnit of ${show(t[1])} is not in this slice`)
        : ok(exact(u(16), c, `${localOf(c, 'fromUnit')}.unit`, k => call('String', 'from_unit', [k])))
}

/**
 * A function of the L0 view of terms, the first a value of `any`: `kind`, a
 * cast, `length`, `unit`, `substring`, `item` or `key`. A cast of a value that
 * holds no other kind is the value, and one of a value that never holds the
 * kind is refused, since it would always trap. A name for the operand of an
 * arm that the call makes is the operand's, or the function's, and the
 * kinds there: `v.number`. An index is a float that must hold an integer
 * exactly, named for the operand and its role: `s.index`, `s.start`.
 *
 * @type {(scope: Depth, name: string, args: readonly Term[]) => Result<Term, string>}
 */
export const viewTerm = (scope, name, args) => {
    const no = refuse(scope)
    const types = okList(args.map(x => typeOf(scope.ir)(x)))
    if (types[0] === 'error') { return types }
    const [x, i, j] = args
    const [type, at, to] = types[1]
    if (type[0] !== 'sealed') { return no(`${name} of ${show(type)} is not in this slice`) }
    const held = type[3] ?? kinds
    const takes = name === 'unit' || name === 'substring' ? 'string' : casts.find(([k]) => k === name)?.[1]
    if (takes !== undefined && !held.includes(takes)) { return no(`${name} of ${show(type)}: ${name} takes ${takes === 'array' ? 'an' : 'a'} ${takes}`) }
    const base = x[0] === 'get' ? x[1] : name
    /** `x` at `kind` in `body`: itself where it holds no other kind, else a cast. @type {(kind: string, body: (y: Term) => Term) => Term} */
    const as = (kind, body) => held.every(k => k === kind) ? body(x) : cast(only(any, kind), x, `${base}.${kind}`, body)
    switch (name) {
        case 'kind': { return ok(float(call('Any', 'kind', [x]))) }
        case 'asBoolean': { return ok(as('boolean', y => call('Any', 'to_bool', [y]))) }
        case 'asNumber': { return ok(as('number', y => call('Any', 'to_f64', [y]))) }
        case 'asString': { return ok(as('string', y => y)) }
        case 'asArray': { return ok(as('array', y => y)) }
        case 'asObject': { return ok(as('object', y => y)) }
        case 'asFunction': { return ok(as('function', y => y)) }
        case 'length': {
            return lengths.some(([, , ks]) => ks.some(k => held.includes(k))) ? ok(lengthOf(x, held, base))
                : no(`length of ${show(type)}: none of its kinds has a length`)
        }
        case 'text': { return ok(as('function', y => call('Functions', 'text', [y]))) }
        case 'substring': {
            if (!isFloat(at) || !isFloat(to)) { return no(`substring from ${show(at)} to ${show(to)} is not in this slice`) }
            // JavaScript reads the string, then the end, then the start
            return ok(as('string', y => exact(u(31), j, `${base}.end`, e => exact(u(31), i, `${base}.start`, b => call('String', 'substring', [y, b, e])))))
        }
        case 'item': {
            const ks = held.filter(k => k === 'array' || k === 'object')
            if (ks.length === 0) { return no(`item of ${show(type)}: item takes an array or an object`) }
            if (!isFloat(at)) { return no(`item at ${show(at)} is not in this slice`) }
            /** @type {(y: Term) => Term} */
            const read = y => exact(u(31), i, `${base}.index`, k => call('Containers', 'item', [y, k]))
            return ok(ks.length === held.length ? read(x) : cast(only(any, ...ks), x, `${base}.${ks.length === 1 ? ks[0] : 'item'}`, read))
        }
        case 'key': {
            if (!held.includes('object')) { return no(`key of ${show(type)}: key takes an object`) }
            if (!isFloat(at)) { return no(`key at ${show(at)} is not in this slice`) }
            /** @type {(y: Term) => Term} */
            const read = y => exact(u(31), i, `${base}.index`, k => call('Containers', 'key', [y, k]))
            return ok(as('object', read))
        }
        case 'find': {
            if (!held.includes('object')) { return no(`find of ${show(type)}: find takes an object`) }
            if (at[0] !== 'sealed' || !(at[3] ?? kinds).includes('string')) { return no(`find of a key of ${show(at)}: find takes a string`) }
            // JavaScript reads the index as a number.
            return ok(float(as('object', y => {
                const keyName = `${localOf(i, 'find')}.string`
                const key = (at[3] ?? kinds).every(k => k === 'string') ? i
                    : cast(only(any, 'string'), i, keyName, get(keyName))
                return call('Containers', 'find', [y, key])
            })))
        }
        default: {
            // JavaScript reads an index and a unit as numbers: the index must hold an integer exactly.
            if (!isFloat(at)) { return no(`unit at ${show(at)} is not in this slice`) }
            const index = `${i[0] === 'get' ? i[1] : 'unit'}.index`
            return ok(float(as('string', y => exact(u(31), i, index, k => call('String', 'unit', [y, k])))))
        }
    }
}
