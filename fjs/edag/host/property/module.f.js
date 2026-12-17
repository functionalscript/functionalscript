/**
 * Property lookup over host values. An object answers its own enumerable
 * properties, an array its elements and `length`, a string its UTF-16 code
 * units and `length`, and a function its declared `length` — a static
 * function's the length of the body the runtime holds for it. Any other
 * key reads `undefined`: nothing is read through a prototype, and method
 * dispatch belongs to the caller.
 *
 * A data read is [`entry`](../../../types/object/entry/module.f.js), the
 * host's own.
 *
 * @module
 * @import { Function as HostFunction, Object as HostObject, Value, Values } from '../types.ts'
 * @import { StaticId } from '../../types.ts'
 * @import { Invoke, ValueResult } from '../call/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 */

import { ok, error } from '../../../types/result/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { isStatic, noStatic } from '../../module.f.js'
import { call, functionLength } from '../call/module.f.js'

/** The enumerable own property `key` names, or `undefined`: `entry`, over host values. @type {(value: string | Values | HostObject, key: string) => Value} */
const own = (value, key) => /** @type {Value} */ (entry(value, key))

/**
 * The function at a path of keys into an object, or `undefined` where a
 * key is missing, a step is no object, or the end is no function: how an
 * executor reads its runtime's functions.
 *
 * @type {(object: Value, path: readonly string[]) => HostFunction | undefined}
 */
export const functionAt = (object, path) => {
    if (path.length === 0) { return typeof object === 'function' ? object : undefined }
    return typeof object === 'object' && object !== null ? functionAt(own(object, path[0]), path.slice(1)) : undefined
}

/**
 * The body of a static function, asked of the runtime's `static` by the
 * id: the closure or group member the runtime answers, or `undefined` for
 * no runtime, one without a `static` function, or an id its table lacks —
 * which a caller refuses by name — or the throw of `static` itself.
 *
 * @type {(runtime: HostObject | undefined, id: StaticId, invoke: Invoke) => Result<HostFunction | undefined, Value>}
 */
export const staticBody = (runtime, id, invoke) => {
    const read = functionAt(runtime, ['static'])
    if (read === undefined) { return ok(undefined) }
    const answer = call(read, [id], invoke)
    if (answer[0] === 'error') { return answer }
    const body = answer[1]
    if (typeof body !== 'function') { return ok(undefined) }
    const [tag] = body()
    return ok(tag === '=>' || tag === 'fn' ? body : undefined)
}

/**
 * The `length` of a static function: what every executor answers natively
 * has its own, and any other has the length of the body the runtime's
 * `static` answers for its id; with no runtime, no invoker to ask it
 * through, or no body for the id, the failure naming the static, as its
 * call would fail.
 *
 * @type {(id: StaticId, runtime: HostObject | undefined, invoke: Invoke | undefined) => ValueResult}
 */
const staticLength = (id, runtime, invoke) => {
    if (id === 'Math.imul' || id === 'Math.max' || id === 'Math.min') { return ok(2) }
    if (id === 'Object.entries' || id === 'String.fromCharCode' || id === 'Math.trunc' || id === 'Math.floor' || id === 'Math.abs' || id === 'Math.sqrt' || id === 'Math.ceil' || id === 'Math.clz32') { return ok(1) }
    const body = invoke === undefined ? ok(undefined) : staticBody(runtime, id, invoke)
    if (body[0] === 'error') { return body }
    return body[1] === undefined ? error(noStatic(id)) : ok(functionLength(body[1]()))
}

/**
 * Read a resolved property, preserving a failed receiver unchanged. A
 * nullish receiver fails with `undefined`. The runtime, where the reader
 * has one and an invoker to ask it through, answers a static function's
 * `length`.
 *
 * @type {(receiver: ValueResult, key: string, runtime?: HostObject, invoke?: Invoke) => ValueResult}
 */
export const read = (receiver, key, runtime, invoke) => {
    const [kind, value] = receiver
    if (kind === 'error') { return receiver }
    if (value === null || value === undefined) { return error(undefined) }
    if (typeof value === 'function') {
        if (key !== 'length') { return ok(undefined) }
        const description = value()
        return isStatic(description) ? staticLength(description[0], runtime, invoke) : ok(functionLength(description))
    }
    if (typeof value === 'string' || value instanceof Array) { return ok(key === 'length' ? value.length : own(value, key)) }
    return ok(typeof value === 'object' ? own(value, key) : undefined)
}

/**
 * `Object.entries`, the one static no body can define: the own enumerable
 * properties as `[key, value]` pairs, each a new array in a new array, a
 * string's by UTF-16 code unit, none for a value that owns none, and a
 * failure for a nullish receiver.
 *
 * @type {(receiver: Value) => ValueResult}
 */
export const ownEntries = receiver => receiver === null || receiver === undefined ? error(undefined)
    // the host's own for every value, one that owns none included: an
    // empty array written here would be one array for all of them
    : ok(Object.entries(receiver))
