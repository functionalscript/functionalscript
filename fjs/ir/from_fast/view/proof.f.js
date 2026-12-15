/**
 * Proofs of [the L0 view of terms](./module.f.js): a local's name, the
 * parameters of an L0 function, `fromUnit`, and each function of the view
 * with the refusals it makes.
 *
 * @import { Param, Term } from '../../types.ts'
 * @import { Depth } from '../scope/module.f.js'
 */

import { assertEq, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { error } from '../../../types/result/module.f.js'
import { any, l0, string } from '../../l0/module.f.js'
import { call, f64, float, get, n, only, u } from '../../module.f.js'
import { fromUnitTerm, localOf, paramsOf, tags, viewFunctions, viewTerm } from './module.f.js'

/** A scope of the lowering of `f`, with these locals. @type {(locals: readonly Param[]) => Depth} */
const scopeOf = locals => ({ ir: { name: 'f', locals, functions: [], imports: l0 }, depth: 0 })

const scope = scopeOf([
    ['v', any],
    ['s', only(any, 'string')],
    ['a', only(any, 'array')],
    ['o', only(any, 'object')],
    ['f', only(any, 'function')],
    ['so', only(any, 'string', 'object')],
    ['sb', only(any, 'string', 'bigint')],
    ['ao', only(any, 'array', 'object')],
    ['sa', only(any, 'string', 'array')],
    ['nu', only(any, 'number', 'undefined')],
    ['num', only(any, 'number')],
    ['sn', only(any, 'string', 'number')],
    ['x', f64],
    ['y', f64],
    ['k', u(8)],
])

/** The strings that a term holds, in order. @type {(t: unknown) => readonly string[]} */
const words = t => t instanceof Array ? t.flatMap(words) : typeof t === 'string' ? [t] : []

/** A term as the text of its strings. @type {(t: Term) => string} */
const text = t => words(t).join(' ')

/** The text of the term of a view function, or its refusal. @type {(name: string, args: readonly Term[]) => string} */
const shown = (name, args) => {
    const r = viewTerm(scope, name, args)
    return r[0] === 'ok' ? text(r[1]) : `error: ${r[1]}`
}

export const proof = {
    localOf: () => {
        assertEq(localOf(get('s'), 'unit'), 's')
        assertEq(localOf(n(0n), 'unit'), 'unit')
    },
    tables: () => {
        assertEq(tags.length, 9)
        assertEq(viewFunctions.find(([k]) => k === 'buildObject')?.[1], 5)
        assertStructurallySame(paramsOf('String', 'concat'), [['a', string], ['b', string]])
    },
    // A float that holds a unit, a term that is no float, and a term of no type.
    fromUnit: () => {
        assertEq(text(assertOk(fromUnitTerm(scope, get('x')))).includes('from_unit'), true)
        assertStructurallySame(fromUnitTerm(scope, get('k')), error('f: fromUnit of u(8) is not in this slice'))
        assertEq(fromUnitTerm(scope, get('missing'))[0], 'error')
    },
    // A term of no type, and a value that is no `any`.
    refused: () => {
        assertEq(viewTerm(scope, 'kind', [get('missing')])[0], 'error')
        assertEq(shown('kind', [get('x')]), 'error: f: kind of f64 is not in this slice')
    },
    // `kind`, and each cast: a value of one kind is itself, one of more kinds is cast, and one that never holds the kind is refused.
    casts: () => {
        assertStructurallySame(assertOk(viewTerm(scope, 'kind', [get('v')])), float(call('Any', 'kind', [get('v')])))
        assertStructurallySame(assertOk(viewTerm(scope, 'asString', [get('s')])), get('s'))
        assertEq(shown('asString', [get('so')]).includes('so.string'), true)
        assertEq(shown('asBoolean', [get('v')]).includes('to_bool'), true)
        assertEq(shown('asNumber', [get('nu')]).includes('to_f64'), true)
        assertStructurallySame(assertOk(viewTerm(scope, 'asArray', [get('a')])), get('a'))
        assertStructurallySame(assertOk(viewTerm(scope, 'asObject', [get('o')])), get('o'))
        assertStructurallySame(assertOk(viewTerm(scope, 'asFunction', [get('f')])), get('f'))
        assertEq(shown('asArray', [get('s')]), 'error: f: asArray of any.only(string): asArray takes an array')
        assertEq(shown('asObject', [get('s')]), 'error: f: asObject of any.only(string): asObject takes a object')
        // A term that is no local names its arm for the function.
        assertEq(shown('asString', [call('Any', 'dup', [get('v')])]).includes('asString.string'), true)
    },
    // One module's length, an arm for each module and a trap for the rest, arms of modules alone, and kinds with no length.
    length: () => {
        assertStructurallySame(assertOk(viewTerm(scope, 'length', [get('s')])), float(call('String', 'length', [get('s')])))
        assertEq(shown('length', [get('v')]).includes('no length'), true)
        const two = shown('length', [get('sb')])
        assertEq(two.includes('String') && two.includes('BigInt') && !two.includes('no length'), true)
        // One module's length and a trap for the kinds that have none.
        const one = shown('length', [get('sn')])
        assertEq(one.includes('String') && one.includes('no length'), true)
        assertEq(shown('length', [get('nu')]), 'error: f: length of any.only(number, undefined): none of its kinds has a length')
    },
    text: () => {
        assertStructurallySame(assertOk(viewTerm(scope, 'text', [get('f')])), call('Functions', 'text', [get('f')]))
    },
    // The start and the end must be floats; the string is read, then the end, then the start.
    substring: () => {
        const t = shown('substring', [get('s'), get('x'), get('y')])
        assertEq(t.indexOf('s.end') < t.indexOf('s.start') && t.includes('substring'), true)
        assertEq(shown('substring', [get('s'), get('k'), get('y')]), 'error: f: substring from u(8) to f64 is not in this slice')
        assertEq(shown('substring', [get('s'), get('x'), get('k')]), 'error: f: substring from f64 to u(8) is not in this slice')
        assertEq(shown('substring', [get('a'), get('x'), get('y')]), 'error: f: substring of any.only(array): substring takes a string')
    },
    // An item of a container, of one kind of a value of more, of both kinds of a value of more, of no container, and at no float.
    item: () => {
        assertEq(shown('item', [get('a'), get('x')]).includes('a.index'), true)
        assertEq(shown('item', [get('sa'), get('x')]).includes('sa.array'), true)
        assertEq(shown('item', [get('v'), get('x')]).includes('v.item'), true)
        assertEq(shown('item', [get('s'), get('x')]), 'error: f: item of any.only(string): item takes an array or an object')
        assertEq(shown('item', [get('ao'), get('k')]), 'error: f: item at u(8) is not in this slice')
    },
    // A key of an object, of an object among more kinds, of no object, and at no float.
    key: () => {
        assertEq(shown('key', [get('o'), get('x')]).includes('call Containers key get o get o.index'), true)
        assertEq(shown('key', [get('ao'), get('x')]).includes('ao.object'), true)
        assertEq(shown('key', [get('a'), get('x')]), 'error: f: key of any.only(array): key takes an object')
        assertEq(shown('key', [get('o'), get('k')]), 'error: f: key at u(8) is not in this slice')
    },
    // A key that is a string, a key of more kinds, a key of no string, a key that is no `any`, and no object.
    find: () => {
        assertStructurallySame(assertOk(viewTerm(scope, 'find', [get('o'), get('s')])), float(call('Containers', 'find', [get('o'), get('s')])))
        assertEq(shown('find', [get('so'), get('v')]).includes('v.string'), true)
        assertEq(shown('find', [get('o'), call('Any', 'dup', [get('v')])]).includes('find.string'), true)
        assertEq(shown('find', [get('o'), get('nu')]), 'error: f: find of a key of any.only(number, undefined): find takes a string')
        assertEq(shown('find', [get('o'), get('x')]), 'error: f: find of a key of f64: find takes a string')
        assertEq(shown('find', [get('s'), get('s')]), 'error: f: find of any.only(string): find takes an object')
    },
    // A unit at an index that is a local, at one that is not, and at no float.
    unit: () => {
        assertEq(shown('unit', [get('s'), get('x')]).includes('x.index'), true)
        assertEq(shown('unit', [get('s'), call('Any', 'to_f64', [get('num')])]).includes('unit.index'), true)
        assertEq(shown('unit', [get('s'), get('k')]), 'error: f: unit at u(8) is not in this slice')
    },
}
