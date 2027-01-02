/**
 * Proofs of [the lifted helpers a program binds](./module.f.js): the names
 * of the code and of its value, the frame of that value, and the code of
 * `refMap`, of `slice`, of a variadic static, of a helper of two
 * parameters, and of a static whose answer is a float or a boolean; and
 * the code and the value of one that takes its arguments one by one.
 *
 * @import { Fn, Interface, Module, Signature } from '../../types.ts'
 */

import { assert, assertEq } from '../../../asserts/module.f.js'
import { any } from '../../l0/module.f.js'
import { bool, f64, signature } from '../../module.f.js'
import { print } from '../../print/module.f.js'
import { iface } from '../../runtime/containers/module.f.js'
import { nanvmArrays } from '../spread/module.f.js'
import { helperArity, helperCode, helperCodeOf, helperFrame, helperValue, helperValueOf } from './module.f.js'

/** The function `h` as text. @type {(f: Fn) => string} */
const text = f => print(/** @type {Module} */ ({ imports: [], functions: [['h', f]], exports: [] }))

/** A signature of the given `any` parameters and `result`. @type {(params: readonly string[], result: Signature['result']) => Signature} */
const ofAny = (params, result) => signature(params.map(k => /** @type {const} */ ([k, any])), result)

/** The value of the bound helper `id` of the code `f` as text. @type {(id: string, f: Fn) => string} */
const value = (id, f) => print(/** @type {Module} */ ({ imports: [], functions: [], constants: [['f', { type: any, value: helperValue(id, f, nanvmArrays) }]], exports: [] }))

/** The imports of a module whose `Arrays` calls functions of fixed code. @type {readonly (readonly [string, Interface])[]} */
const arrays = [['Arrays', iface]]

export const proof = /** @type {const} */ ({
    names: () => {
        assertEq(helperCodeOf('slice'), '#helper.slice')
        assertEq(helperValueOf('refMap'), '#helper.refMap.value')
    },
    frames: () => {
        const empty = print(/** @type {Module} */ ({ imports: [], functions: [], constants: [['f', { type: any, value: helperFrame('slice', nanvmArrays) }]], exports: [] }))
        const map = print(/** @type {Module} */ ({ imports: [], functions: [], constants: [['f', { type: any, value: helperFrame('refMap', nanvmArrays) }]], exports: [] }))
        assert(empty.includes('Containers.begin_array'))
        assert(!empty.includes('undefined'))
        assert(map.includes('Any.undefined'))
    },
    code: () => {
        const map = text(helperCode('refMap', ofAny(['k', 'v'], any), nanvmArrays, []))
        assert(map.includes('l1.refMapRead'))
        assert(map.includes('l1.refMapWrite'))
        const sliced = text(helperCode('slice', ofAny(['s', 'start', 'end'], any), nanvmArrays, []))
        assert(sliced.includes('l1.sliceMethod'))
        assert(sliced.includes('Containers.begin_array'))
        const max = text(helperCode('Math.max', ofAny([], any), nanvmArrays, []))
        assert(max.includes('l1.mathMax'))
        assert(max.includes('#args'))
        const keys = text(helperCode('Object.keys', ofAny(['o'], any), nanvmArrays, []))
        assert(keys.includes('l1.objectKeys'))
        const at = text(helperCode('charCodeAt', ofAny(['s', 'i'], f64), nanvmArrays, []))
        assert(at.includes('Any.from_f64'))
        const is = text(helperCode('Object.is', ofAny(['a', 'b'], bool), nanvmArrays, []))
        assert(is.includes('Any.from_bool'))
        const entry = text(helperCode('entry', ofAny(['o', 'k'], any), nanvmArrays, []))
        assert(entry.includes('l1.entry'))
    },
    // Where the module makes functions of fixed code, a helper takes its
    // arguments one by one, and only a variadic static takes an array.
    fixed: () => {
        const two = ofAny(['a', 'b'], any)
        assertEq(helperArity('refMap', two, arrays), 2)
        assertEq(helperArity('slice', two, arrays), 3)
        assertEq(helperArity('entry', two, arrays), 2)
        assertEq(helperArity('entry', two, []), null)
        assertEq(helperArity('Math.max', ofAny([], any), arrays), null)
        const map = helperCode('refMap', two, nanvmArrays, arrays)
        const entry = helperCode('entry', two, nanvmArrays, arrays)
        const max = helperCode('Math.max', ofAny([], any), nanvmArrays, arrays)
        assert([map, entry].every(f => !text(f).includes('#args')))
        assert(text(entry).includes('#a1'))
        assert(text(max).includes('#args'))
        assert(value('refMap', map).includes('Any.undefined'))
        assert(!value('refMap', map).includes('Functions.make_function'))
        assert(!value('entry', entry).includes('Functions.make_function'))
        assert(value('Math.max', max).includes('Functions.make_function'))
    },
    throw: {
        unboxed: () => {
            helperCode('entry', ofAny(['o', 'k'], ['product', []]), nanvmArrays, [])
        },
    },
})
