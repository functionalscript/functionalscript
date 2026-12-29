/**
 * Built-in calls on host values. The interpreter resolves own properties
 * before calling this dispatcher, which asks the runtime its executor was
 * given first — `dot` of [`fjs/js/runtime`](../../../js/runtime/module.f.js),
 * a function of the receiver and the key answering the callee,
 * the function of the arguments a body answers, or `undefined` — and
 * answers a name natively otherwise, the host's own built-in on the
 * primitive, or an algorithm over host values, while the name has
 * no body. An executor given no runtime answers a name without a native
 * with the `TypeError` a VM that binds nothing throws. Conversion and callbacks
 * return failures as values, and array operations retain element
 * identities.
 *
 * @module
 * @import { Value, Values, Object as HostObject } from '../types.ts'
 * @import { Invoke, ValueResult } from '../call/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 */

import { isArray } from '../../../types/array/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { ok, error, mapOk, okThen } from '../../../types/result/module.f.js'
import { allowedCalls, prototypes } from '../../../js/prototype/module.f.js'
import { call } from '../call/module.f.js'
import { functionAt } from '../property/module.f.js'
import { isNullish } from '../semantics/module.f.js'
import { toIntegerOrInfinity, toNumber, toString } from '../convert/module.f.js'
import { arrayMethod } from '../array_method/module.f.js'
import { max } from '../../../types/number/max/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { assertNotNullish } from '../../../asserts/module.f.js'

/** A non-nullish receiver's type, by its global's name, as `fjs/js/runtime` keys it. @type {(receiver: Value) => keyof typeof prototypes} */
const typeName = receiver => typeof receiver === 'string' ? 'String'
    : typeof receiver === 'number' ? 'Number'
    : typeof receiver === 'boolean' ? 'Boolean'
    : typeof receiver === 'bigint' ? 'BigInt'
    : isArray(receiver) ? 'Array'
    : typeof receiver === 'function' ? 'Function'
    : 'Object'

/**
 * The callee the runtime's `dot` answers for the receiver and the key: an
 * own property, or the function of the arguments the body of the name
 * answers for the receiver, and `undefined` for neither — or for no
 * runtime, or one without a `dot` function — and the throw where `dot`
 * throws, a body's first step. `dot` is pure, so asking it for the guard
 * of an optional call and again for the call costs and changes nothing.
 * The runtime's shape is `fjs/js/runtime`'s, which its `types.ts` pins.
 *
 * @type {(runtime: HostObject | undefined, key: string, receiver: Value, invoke: Invoke) => Result<Value, Value>}
 */
export const callee = (runtime, key, receiver, invoke) => {
    const dot = functionAt(runtime, ['dot'])
    if (dot === undefined) { return ok(undefined) }
    return call(dot, [receiver, key], invoke)
}

/**
 * Whether `key` is a name a call may make on the receiver: a non-nullish
 * receiver whose type's prototype has the name, and the name one
 * `allowedCalls` admits. What decides that a call goes to this dispatcher
 * rather than to whatever the receiver holds under the key.
 *
 * @type {(receiver: Value, key: string) => boolean}
 */
export const admits = (receiver, key) => {
    if (isNullish(receiver)) { return false }
    return assertNotNullish(entry(prototypes, typeName(receiver))).some(name => name === key) && allowedCalls.some(name => name === key)
}

/**
 * The admitted names this dispatcher has no native implementation of:
 * each is answered by the runtime's `dot`, and by nothing without one. The
 * list is what `native` below leaves out, named once so the guard of an
 * optional call can ask it without running a native. The NaNVM metadata
 * generator reuses it to keep runtime-only fallback consistent.
 *
 * @type {readonly string[]}
 */
export const _runtimeOnly = ['startsWith', 'codePointAt', 'map', 'concat', 'reduce', 'reduceRight']

/**
 * Whether a call of `key` on the receiver has an implementation bound, the
 * guard of an optional call asks before it evaluates arguments: the name
 * is admitted on the receiver's type, and either the runtime's `dot`
 * answers a callee for the receiver or this dispatcher answers the name
 * natively — the same question NaNVM's `Member::is_nullish` asks of its
 * table and its runtime, and a throw where `dot` throws.
 *
 * @type {(receiver: Value, key: string, runtime: HostObject | undefined, invoke: Invoke) => Result<boolean, Value>}
 */
export const hasMethod = (receiver, key, runtime, invoke) => {
    if (!admits(receiver, key)) { return ok(false) }
    return mapOk(f => f !== undefined || !_runtimeOnly.some(name => name === key))(callee(runtime, key, receiver, invoke))
}

/**
 * The digits of a number or a bigint in a radix from 2 to 36, the same on
 * every engine: an integer's are exact, where V8's own lose the low ones
 * above `2 ** 53`, and a fraction with a radix other than ten is refused, as
 * [the language says](../../../../spec/built-ins/member-functions/README.md).
 *
 * @type {(receiver: number | bigint, radix: number) => ValueResult}
 */
const digits = (receiver, radix) =>
    typeof receiver === 'bigint' || radix === 10 || !Number.isFinite(receiver) ? ok(receiver.toString(radix))
        : Number.isInteger(receiver) ? ok(BigInt(receiver).toString(radix))
        : error(undefined)

/** @type {(receiver: number | bigint, key: string, value: Value, invoke: Invoke) => ValueResult} */
const numberMethod = (receiver, key, value, invoke) => {
    if (key === 'toString') {
        const result = value === undefined ? ok(10) : toNumber(value, invoke)
        const [kind, number] = result
        if (kind === 'error') { return result }
        const radix = toIntegerOrInfinity(number)
        return radix < 2 || radix > 36 ? error(undefined) : digits(receiver, radix)
    }
    // Only numbers have the three formatting methods.
    const number = /** @type {number} */ (receiver)
    if (value === undefined) {
        return ok(key === 'toFixed' ? number.toFixed() : key === 'toPrecision' ? number.toPrecision() : number.toExponential())
    }
    const result = toNumber(value, invoke)
    const [kind, places] = result
    if (kind === 'error') { return result }
    const count = toIntegerOrInfinity(places)
    if (key !== 'toFixed' && !Number.isFinite(number)) { return ok(String(number)) }
    if (count < (key === 'toPrecision' ? 1 : 0) || count > 100) { return error(undefined) }
    return ok(key === 'toFixed' ? number.toFixed(count) : key === 'toPrecision' ? number.toPrecision(count) : number.toExponential(count))
}

/** Pieces gathered newest first, then the last one, as one string. @type {(pieces: List<string>, last: string) => string} */
const joined = (pieces, last) => toArray({ first: last, tail: pieces }).toReversed().join('')

/** @type {(receiver: string, search: string, replacement: Value, all: boolean, invoke: Invoke) => ValueResult} */
const replace = (receiver, search, replacement, all, invoke) => {
    if (typeof replacement !== 'function') {
        const result = toString(replacement, invoke)
        const [kind, text] = result
        if (kind === 'error') { return result }
        return ok(all ? receiver.replaceAll(search, text) : receiver.replace(search, text))
    }
    // the pieces, newest first, joined once at the end
    /** @type {List<string>} */
    let pieces = null
    let copied = 0
    let start = 0
    for (;;) {
        const at = receiver.indexOf(search, start)
        if (at < 0 || start > receiver.length) { return ok(joined(pieces, receiver.slice(copied))) }
        const result = call(replacement, [search, at, receiver], invoke)
        const [kind, value] = result
        if (kind === 'error') { return result }
        const converted = toString(value, invoke)
        const [convertedKind, part] = converted
        if (convertedKind === 'error') { return converted }
        pieces = { first: part, tail: { first: receiver.slice(copied, at), tail: pieces } }
        copied = at + search.length
        if (!all) { return ok(joined(pieces, receiver.slice(copied))) }
        start = at + max(1, search.length)
    }
}

/** The native string built-ins, `undefined` for a name the runtime's body answers. @type {(receiver: string, key: string, args: Values, invoke: Invoke) => ValueResult | undefined} */
const stringMethod = (receiver, key, args, invoke) => {
    const first = args[0]
    const second = args[1]
    switch (key) {
        case 'toString': { return ok(receiver) }
        // Supported hosts provide these admitted ES2024 methods; the
        // repository's declaration target still uses the ES2023 library.
        case 'isWellFormed': { return ok(/** @type {string & { isWellFormed(): boolean }} */ (receiver).isWellFormed()) }
        case 'toWellFormed': { return ok(/** @type {string & { toWellFormed(): string }} */ (receiver).toWellFormed()) }
        case 'trim': { return ok(receiver.trim()) }
        case 'trimStart': { return ok(receiver.trimStart()) }
        case 'trimEnd': { return ok(receiver.trimEnd()) }
        // The host's Unicode Default Case Conversion; the language pins its
        // Unicode version, which NaNVM asserts at compile time.
        case 'toLowerCase': { return ok(receiver.toLowerCase()) }
        case 'toUpperCase': { return ok(receiver.toUpperCase()) }
        case 'replace': case 'replaceAll': {
            const result = toString(first, invoke)
            const [kind, search] = result
            return kind === 'error' ? result : replace(receiver, search, second, key === 'replaceAll', invoke)
        }
        case 'split': {
            const result = second === undefined ? ok(0xFFFF_FFFF) : toNumber(second, invoke)
            const [kind, limit] = result
            if (kind === 'error') { return result }
            const separator = first === undefined ? ok(undefined) : toString(first, invoke)
            const [separatorKind, text] = separator
            if (separatorKind === 'error') { return separator }
            return ok(receiver.split(/** @type {string} */ (text), limit >>> 0))
        }
        case 'at': case 'charAt': case 'charCodeAt': case 'repeat':
        case 'padStart': case 'padEnd': case 'slice': case 'substring': {
            const result = toNumber(first, invoke)
            const [kind, index] = result
            if (kind === 'error') { return result }
            switch (key) {
                case 'at': { return ok(receiver.at(index)) }
                case 'charAt': { return ok(receiver.charAt(index)) }
                case 'charCodeAt': { return ok(receiver.charCodeAt(index)) }
                case 'repeat': {
                    const count = toIntegerOrInfinity(index)
                    return count < 0 || count === Infinity ? error(undefined) : ok(receiver.repeat(count))
                }
                case 'padStart': case 'padEnd': {
                    // ToLength can establish a no-op before fill conversion.
                    if (toIntegerOrInfinity(index) <= receiver.length) { return ok(receiver) }
                    const fill = second === undefined ? ok(' ') : toString(second, invoke)
                    const [fillKind, text] = fill
                    if (fillKind === 'error') { return fill }
                    return ok(key === 'padStart' ? receiver.padStart(index, text) : receiver.padEnd(index, text))
                }
                default: {
                    const end = second === undefined ? ok(undefined) : toNumber(second, invoke)
                    const [endKind, last] = end
                    if (endKind === 'error') { return end }
                    return ok(key === 'slice' ? receiver.slice(index, last) : receiver.substring(index, last))
                }
            }
        }
        case 'includes': case 'indexOf': case 'lastIndexOf': case 'endsWith': {
            const result = toString(first, invoke)
            const [kind, search] = result
            if (kind === 'error') { return result }
            const position = second === undefined ? ok(undefined) : toNumber(second, invoke)
            const [positionKind, index] = position
            if (positionKind === 'error') { return position }
            switch (key) {
                case 'includes': { return ok(receiver.includes(search, index)) }
                case 'indexOf': { return ok(receiver.indexOf(search, index)) }
                case 'lastIndexOf': { return ok(receiver.lastIndexOf(search, index)) }
                default: { return ok(receiver.endsWith(search, index)) }
            }
        }
        // `_runtimeOnly`'s: the runtime's body, no host built-in.
        default: { return undefined }
    }
}

/** The native answer, `undefined` for a name this dispatcher leaves to the runtime. @type {(receiver: Value, key: string, args: Values, invoke: Invoke) => ValueResult | undefined} */
const native = (receiver, key, args, invoke) => {
    if (typeof receiver === 'string') { return stringMethod(receiver, key, args, invoke) }
    if (typeof receiver === 'number' || typeof receiver === 'bigint') { return numberMethod(receiver, key, args[0], invoke) }
    if (isArray(receiver)) { return arrayMethod(receiver, key, args, invoke) }
    // Ordinary objects inherit the stock method regardless of valueOf.
    return typeof receiver === 'object' ? ok('[object Object]') : toString(receiver, invoke)
}

/**
 * Call an admitted built-in after operands have been evaluated: the callee
 * the runtime's `dot` answers for the receiver, with the arguments, else
 * natively where this dispatcher implements the name, else — no
 * implementation bound, the name not admitted on the receiver's type or
 * `dot` answering `undefined` for it — the `TypeError` of a VM that
 * binds nothing.
 *
 * @type {(receiver: Value, key: string, args: Values, invoke: Invoke, runtime: HostObject | undefined) => ValueResult}
 */
export const method = (receiver, key, args, invoke, runtime) => {
    if (!admits(receiver, key)) { return error(undefined) }
    return okThen((/** @type {Value} */ f) => {
        if (f !== undefined) { return call(f, args, invoke) }
        const answer = native(receiver, key, args, invoke)
        return answer === undefined ? error(undefined) : answer
    })(callee(runtime, key, receiver, invoke))
}
