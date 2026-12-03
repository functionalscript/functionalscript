/**
 * The native fixture starts from a computed value, preserving slot positions
 * and sharing. `nanvm-harness` compiles and invokes its generated Rust module.
 * @import { Closure, Object as ValueObject } from '../../edag/value/types.ts'
 * @import { Closure as HostClosure, Object as HostObject, Value, Values } from '../../edag/host/types.ts'
 * @import { ValueResult } from '../../edag/host/call/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { call } from '../../edag/host/call/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { invoke } from '../../edag/host/memo/module.f.js'
import { computed, generate, path, value } from './module.f.js'

/** The computed export object. @type {() => HostObject} */
const exports = () => {
    const result = computed()
    assert(typeof result === 'object' && result !== null && !(result instanceof Array))
    return result
}

/** A function called by the interpreter that computed it. @type {(fn: Value, args: Values) => ValueResult} */
const apply = (fn, args) => call(fn, args, invoke)

/** What a closure is. @type {(value: Value) => HostClosure} */
const closure = value => {
    assert(typeof value === 'function')
    const description = value()
    assert(description[0] === '=>')
    return description
}

/** An array as a value. @type {(value: Value) => Values} */
const items = value => {
    assert(value instanceof Array)
    return value
}

export const proof = /** @type {const} */ ({
    captures: () => {
        const [, properties] = /** @type {ValueObject} */ (value())
        assertStructurallySame(properties.map(([, key]) => key),
            ['shared', 'alias', 'call', 'again', 'other', 'make'])
        const [shared, alias, call, again, other] = properties.map(([, , v]) => v)
        assertEq(shared, alias)
        assertEq(call, again)
        assert(call !== other)
        assertStructurallySame(call, other)
        const [, length, slots, body] = /** @type {Closure} */ (call)
        const [, , otherSlots, otherBody] = /** @type {Closure} */ (other)
        assertEq(length, 1)
        assertStructurallySame(slots, [
            2, ['[]', [3]], ['[]', [3]], ['{}', [[':', 'unused', 9]]],
        ])
        assertEq(slots[1], shared)
        assertEq(slots[2], shared)
        for (const [i, slot] of slots.map((slot, i) => /** @type {const} */ ([i, slot]))) { assertEq(slot, otherSlots[Number(i)]) }
        assert(body !== otherBody)
    },
    invocation: () => {
        const all = exports()
        const { shared } = all
        // `call` is no property name a pattern may spell
        const fn = /** @type {Value} */ (entry(all, 'call'))
        const first = assertOk(apply(fn, [3]))
        const second = assertOk(apply(fn, [3]))
        assert(first !== second)
        for (const result of [first, second]) {
            assertStructurallySame(result, [5, shared, shared])
            const [, one, other] = items(result)
            assertEq(one, shared)
            assertEq(other, shared)
        }
    },
    nestedCaptures: () => {
        const { shared, make } = exports()
        assertEq(closure(make)[1], 1)
        const first = assertOk(apply(make, [7]))
        const second = assertOk(apply(make, [7]))
        assert(first !== second)
        // two functions made by one arrow are two functions over one body
        assertEq(closure(first)[3], closure(second)[3])
        assert(closure(first)[2][1] !== closure(second)[2][1])
        for (const fn of [first, second]) {
            const [, length, [outer, local]] = closure(fn)
            assertEq(length, 1)
            assertEq(outer, shared)
            assertStructurallySame(local, [7])
            const before = assertOk(apply(fn, [true]))
            assertEq(assertError(apply(fn, [false])), local)
            const after = assertOk(apply(fn, [true]))
            assert(before !== after)
            for (const result of [before, after]) {
                assertStructurallySame(result, [shared, local, local])
                const [captured, one, other] = items(result)
                assertEq(captured, shared)
                assertEq(one, local)
                assertEq(other, local)
            }
        }
    },
    generate: () => {
        assertEq(path, 'nanvm/harness/gen.values/captures.rs')
        const rust = generate()
        assert(rust.startsWith('// Fixture source: `fjs/nanvm/values/module.f.js`; regenerate with `npm run gen`.'))
        assert(rust.includes('pub fn module<A: IStaticFunction>(_runtime: Any<A>) -> Result<Any<A>, Any<A>>'))
    },
})
