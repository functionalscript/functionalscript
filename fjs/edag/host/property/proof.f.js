/**
 * A property read answers own data, an indexed value's `length`, and a
 * function's declared `length`, and never reads through a prototype.
 *
 * @import { Function as HostFunction, Group, Object as HostObject, Value, Values } from '../types.ts'
 * @import { Invoke } from '../call/types.ts'
 */

import { assert, assertEq, assertOk, assertError, assertStructurallySame } from '../../../asserts/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { empty } from '../../../types/ref_map/module.f.js'
import { functionAt, ownEntries, read, staticBody } from './module.f.js'

const data = /** @type {const} */ ([1])

/** @type {HostFunction} */
const closure = () => ['=>', 3, [], 0]

/** The body the runtime holds for `Object.is`. @type {HostFunction} */
const objectIs = () => ['=>', 2, [], ['===', ['arg', 0], ['arg', 1]]]

/** The runtime's `static`, by reference. @type {HostFunction} */
const staticTable = () => ['=>', 1, [], 0]

/** @type {HostObject} */
const runtime = { static: staticTable, member: { String: { x: closure, y: 1 } } }

/** An invoker that answers `static` from a table of its own and makes no other call. @type {Invoke} */
const invoke = (fn, fixed) => {
    assertEq(fn, staticTable)
    switch (fixed[0]) {
        case 'Object.is': { return ok(objectIs) }
        case 'Number.isNaN': { return ok(undefined) }
        case 'Number.isFinite': { return ok(() => ['entry']) }
        default: { return error('boom') }
    }
}

/** @type {(receiver: Value, key: string, expected: Value) => void} */
const reads = (receiver, key, expected) => {
    assert(Object.is(assertOk(read(ok(receiver), key)), expected))
}

export const proof = /** @type {const} */ ({
    failedReceiver: () => {
        const failure = error(data)
        assertEq(read(failure, 'length'), failure)
    },
    nullish: () => {
        assertEq(assertError(read(ok(null), 'x')), undefined)
        assertEq(assertError(read(ok(undefined), 'length')), undefined)
    },
    primitives: () => {
        for (const value of [false, true, 0, NaN, 1n]) {
            reads(value, 'length', undefined)
            reads(value, 'toString', undefined)
        }
    },
    strings: () => {
        reads('a😀', 'length', 3)
        reads('a😀', '0', 'a')
        reads('a😀', '1', '\ud83d')
        reads('a😀', '3', undefined)
        reads('a😀', '01', undefined)
        reads('a😀', 'slice', undefined)
    },
    arrays: () => {
        const items = /** @type {const} */ ([data, undefined, -0])
        reads(items, 'length', 3)
        reads(items, '0', data)
        reads(items, '1', undefined)
        reads(items, '2', -0)
        reads(items, '3', undefined)
        reads(items, '-1', undefined)
        reads(items, '00', undefined)
        reads(items, 'map', undefined)
    },
    // own enumerable properties only: nothing an object inherits is read
    objects: () => {
        const record = Object.fromEntries([['__proto__', data], ['constructor', closure], ['length', null], ['0', undefined], ['', NaN]])
        reads(record, '__proto__', data)
        reads(record, 'constructor', closure)
        reads(record, 'length', null)
        reads(record, '0', undefined)
        reads(record, '', NaN)
        reads(record, 'toString', undefined)
        reads({}, '__proto__', undefined)
        reads({}, 'constructor', undefined)
        reads({}, 'hasOwnProperty', undefined)
    },
    functions: () => {
        /** @type {Group} */
        const group = ['group', [], [[1, ['self', 1]], [4, ['self', 0]]]]
        reads(closure, 'length', 3)
        reads(() => ['fn', group, 1], 'length', 4)
        // an `option` counts parameters the `length` does not
        reads(() => ['=>', 1, [], ['rest'], 2], 'length', 1)
        reads(() => ['fn', ['group', [], [[1, ['self', 1], 2], [4, ['self', 0]]]], 0], 'length', 1)
        reads(() => ['entry'], 'length', 2)
        reads(() => ['slice'], 'length', 3)
        reads(() => ['refMap', empty], 'length', 2)
        for (const key of ['name', '0', 'call', 'prototype']) { reads(closure, key, undefined) }
    },
    // a static function's `length`: its own where every executor answers
    // it natively, else the length of the body the runtime holds, failing
    // by name with no runtime, no invoker or no body
    staticFunctions: () => {
        /** @type {HostFunction} */
        const is = () => ['Object.is']
        reads(() => ['Math.max'], 'length', 2)
        reads(() => ['Math.imul'], 'length', 2)
        reads(() => ['Object.entries'], 'length', 1)
        reads(() => ['Math.clz32'], 'length', 1)
        reads(is, 'name', undefined)
        assertEq(assertOk(read(ok(is), 'length', runtime, invoke)), 2)
        assertEq(assertOk(read(ok(is), 'name', runtime, invoke)), undefined)
        assertEq(assertError(read(ok(is), 'length')), 'no binding for the static Object.is')
        assertEq(assertError(read(ok(is), 'length', undefined, invoke)), 'no binding for the static Object.is')
        assertEq(assertError(read(ok(is), 'length', runtime)), 'no binding for the static Object.is')
        assertEq(assertError(read(ok(is), 'length', {}, invoke)), 'no binding for the static Object.is')
        // the runtime answers no body, or one that is no code
        assertEq(assertError(read(ok(() => ['Number.isNaN']), 'length', runtime, invoke)), 'no binding for the static Number.isNaN')
        assertEq(assertError(read(ok(() => ['Number.isFinite']), 'length', runtime, invoke)), 'no binding for the static Number.isFinite')
        // a throw of `static` is the read's
        assertEq(assertError(read(ok(() => ['Math.round']), 'length', runtime, invoke)), 'boom')
    },
    staticBody: () => {
        assertEq(assertOk(staticBody(runtime, 'Object.is', invoke)), objectIs)
        assertEq(assertOk(staticBody(runtime, 'Number.isNaN', invoke)), undefined)
        assertEq(assertOk(staticBody(undefined, 'Object.is', invoke)), undefined)
        assertEq(assertError(staticBody(runtime, 'Math.round', invoke)), 'boom')
    },
    functionAt: () => {
        assertEq(functionAt(runtime, ['member', 'String', 'x']), closure)
        assertEq(functionAt(runtime, ['static']), staticTable)
        assertEq(functionAt(closure, []), closure)
        assertEq(functionAt(runtime, []), undefined)
        assertEq(functionAt(runtime, ['member', 'String', 'y']), undefined)
        assertEq(functionAt(runtime, ['member', 'String', 'z']), undefined)
        assertEq(functionAt(runtime, ['member', 'Number', 'x']), undefined)
        assertEq(functionAt(runtime, ['static', 'x']), undefined)
        assertEq(functionAt(undefined, ['static']), undefined)
        assertEq(functionAt(null, ['static']), undefined)
    },
    // `Object.entries`: own enumerable properties in JavaScript's own-key
    // order, an entry holding `undefined` included; an array's elements
    // and a string's code units under their index strings; nothing for a
    // value that owns none; fresh arrays each call; a nullish receiver fails.
    ownEntries: () => {
        assertStructurallySame(assertOk(ownEntries({ b: undefined, 1: 2, a: 3 })), [['1', 2], ['b', undefined], ['a', 3]])
        assertStructurallySame(assertOk(ownEntries([7, []])), [['0', 7], ['1', []]])
        assertStructurallySame(assertOk(ownEntries('a\u{1f600}')), [['0', 'a'], ['1', '\ud83d'], ['2', '\ude00']])
        for (const receiver of [0, NaN, true, false, 1n, '', closure, {}, []]) {
            assertStructurallySame(assertOk(ownEntries(receiver)), [])
        }
        const object = /** @type {const} */ ({ a: data })
        const first = /** @type {Values} */ (assertOk(ownEntries(object)))
        const second = /** @type {Values} */ (assertOk(ownEntries(object)))
        assert(first !== second)
        assert(first[0] !== second[0])
        assertEq(/** @type {Values} */ (first[0])[1], data)
        for (const receiver of [null, undefined]) { assertEq(assertError(ownEntries(receiver)), undefined) }
    },
})
