/**
 * Pure array methods over host values. New arrays retain their elements'
 * identities; callbacks receive values and return failures as values.
 * Sorting is stable for consistent comparators; the
 * [inconsistent-comparator caveat](../../../js/prototype/todo/to-sorted-inconsistent-comparator.md)
 * still applies.
 *
 * @module
 * @import { Value, Values, Function as HostFunction } from '../types.ts'
 * @import { Invoke, ValueResult } from '../call/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 */

import { isArray } from '../../../types/array/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { call } from '../call/module.f.js'
import { join, toNumber, toString } from '../convert/module.f.js'
import { toIntegerOrInfinity } from '../../value/convert/module.f.js'
import { same } from '../semantics/module.f.js'
import { min } from '../../../types/number/min/module.f.js'
import { max } from '../../../types/number/max/module.f.js'

/** A relative position clamped to a length. @type {(value: number, length: number) => number} */
const position = (value, length) => value < 0 ? max(length + value, 0) : min(value, length)

/** @type {(values: Values, depth: number) => Values} */
const flatten = (values, depth) => values.flatMap(value =>
    depth > 0 && isArray(value) ? flatten(value, depth - 1) : [value])

/** Callback methods sharing element/index/receiver arguments. @type {(values: Values, key: string, fn: HostFunction, invoke: Invoke) => ValueResult} */
const visit = (values, key, fn, invoke) => {
    const reverse = key === 'findLast' || key === 'findLastIndex'
    // Made from the values, an empty one too: an array written as a
    // literal is one array wherever it is evaluated once, and what a
    // method answers is a value of the program, new at each call.
    let output = values.slice(0, 0)
    for (let offset = 0; offset < values.length; offset += 1) {
        const index = reverse ? values.length - 1 - offset : offset
        const element = values[Number(index)]
        const result = call(fn, [element, index, values], invoke)
        const [kind, value] = result
        if (kind === 'error') { return result }
        if (key === 'flatMap') {
            output = [...output, ...flatten([value], 1)]
        } else if (key === 'filter') {
            if (value) { output = [...output, element] }
        } else if (key === 'every') {
            if (!value) { return ok(false) }
        } else if (value) {
            return ok(key === 'some' ? true : key === 'findIndex' || key === 'findLastIndex' ? index : element)
        }
    }
    switch (key) {
        case 'flatMap': case 'filter': { return ok(output) }
        case 'every': { return ok(true) }
        case 'some': { return ok(false) }
        case 'findIndex': case 'findLastIndex': { return ok(-1) }
        default: { return ok(undefined) }
    }
}

/** Search uses SameValueZero for includes and strict equality otherwise. @type {(values: Values, key: string, args: Values, invoke: Invoke) => ValueResult} */
const search = (values, key, args, invoke) => {
    const missing = key === 'includes' ? false : -1
    if (values.length === 0) { return ok(missing) }
    const reverse = key === 'lastIndexOf'
    const result = reverse && args.length < 2 ? ok(values.length - 1) : toNumber(args[1], invoke)
    const [kind, number] = result
    if (kind === 'error') { return result }
    const start = toIntegerOrInfinity(number)
    const index = reverse ? min(start < 0 ? values.length + start : start, values.length - 1) : position(start, values.length)
    const sought = args[0]
    for (let i = index; i >= 0 && i < values.length; i += reverse ? -1 : 1) {
        const value = values[Number(i)]
        if (same(value, sought) || key === 'includes' && Object.is(value, sought)) { return ok(key === 'includes' ? true : i) }
    }
    return ok(missing)
}

/** Undefined sorts last without conversion or comparator invocation. @type {(a: Value, b: Value, comparator: Value, invoke: Invoke) => Result<number, Value>} */
const compare = (a, b, comparator, invoke) => {
    if (a === undefined) { return ok(b === undefined ? 0 : 1) }
    if (b === undefined) { return ok(-1) }
    if (typeof comparator === 'function') {
        const result = call(comparator, [a, b], invoke)
        const [kind, value] = result
        return kind === 'error' ? result : toNumber(value, invoke)
    }
    const left = toString(a, invoke)
    const [leftKind, first] = left
    if (leftKind === 'error') { return left }
    const right = toString(b, invoke)
    const [rightKind, second] = right
    return rightKind === 'error' ? right : ok(first < second ? -1 : first > second ? 1 : 0)
}

/** Stable insertion keeps equal elements in their original order. @type {(values: Values, comparator: Value, invoke: Invoke) => ValueResult} */
const sorted = (values, comparator, invoke) => {
    if (comparator !== undefined && typeof comparator !== 'function') { return error(undefined) }
    // made from the values for the reason `visit` gives
    let output = values.slice(0, 0)
    for (const value of values) {
        let index = 0
        for (const previous of output) {
            const result = compare(value, previous, comparator, invoke)
            const [kind, order] = result
            if (kind === 'error') { return result }
            if (order < 0) { break }
            index += 1
        }
        output = [...output.slice(0, index), value, ...output.slice(index)]
    }
    return ok(output)
}

/** Call an array's admitted method with already evaluated arguments. @type {(values: Values, key: string, args: Values, invoke: Invoke) => ValueResult} */
export const arrayMethod = (values, key, args, invoke) => {
    const [first, second] = args
    switch (key) {
        case 'toReversed': { return ok(values.toReversed()) }
        case 'toSorted': { return sorted(values, first, invoke) }
        case 'includes': case 'indexOf': case 'lastIndexOf': { return search(values, key, args, invoke) }
        case 'toString': case 'join': {
            const result = key === 'toString' || first === undefined ? ok(',') : toString(first, invoke)
            const [kind, separator] = result
            return kind === 'error' ? result : join(values, separator, invoke)
        }
        case 'flat': {
            const result = first === undefined ? ok(1) : toNumber(first, invoke)
            const [kind, depth] = result
            return kind === 'error' ? result : ok(flatten(values, toIntegerOrInfinity(depth)))
        }
        case 'at': case 'slice': case 'with': case 'toSpliced': {
            const result = toNumber(first, invoke)
            const [kind, number] = result
            if (kind === 'error') { return result }
            if (key === 'at') { return ok(values.at(number)) }
            if (key === 'slice') {
                const end = second === undefined ? ok(undefined) : toNumber(second, invoke)
                const [endKind, last] = end
                return endKind === 'error' ? end : ok(values.slice(number, last))
            }
            const relative = toIntegerOrInfinity(number)
            if (key === 'with') {
                const index = relative < 0 ? values.length + relative : relative
                return index < 0 || index >= values.length ? error(undefined) : ok([...values.slice(0, index), second, ...values.slice(index + 1)])
            }
            const start = position(relative, values.length)
            const removed = args.length < 2 ? ok(args.length === 0 ? 0 : values.length - start) : toNumber(second, invoke)
            const [removedKind, count] = removed
            if (removedKind === 'error') { return removed }
            const end = start + min(max(toIntegerOrInfinity(count), 0), values.length - start)
            return ok([...values.slice(0, start), ...args.slice(2), ...values.slice(end)])
        }
        case 'every': case 'filter': case 'find': case 'findIndex': case 'findLast':
        case 'findLastIndex': case 'flatMap': case 'some': {
            if (typeof first !== 'function') { return error(undefined) }
            return visit(values, key, first, invoke)
        }
        default: { return error(undefined) }
    }
}
