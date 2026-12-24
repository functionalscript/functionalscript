/**
 * L1's bodies of library functions that a program's calls are bound to:
 * `entry` and `hasEntry` of `fjs/types/object/entry`, `in` through them, the
 * `structEq` of `fjs/types/object/struct_eq`, the reads and writes of
 * `fjs/types/ref_map`, and the common runtime's `tryFold`. Each equals the function it stands for.
 *
 * @module
 */

import {
    ARRAY, FUNCTION, NULL, OBJECT, STRING, UNDEFINED, address, asNumber, find, fromUnit, item, key, kind, length, same, unit,
} from '../../l0/module.f.js'
import { error } from '../error/module.f.js'
import { call, get, objectIs, strictEquals, stringEquals, stringIndex, toBoolean, toIterable, toPropertyKey } from '../core/module.f.js'

/**
 * The entry `entry` and `hasEntry` read: `[v]` for the value `v` of the
 * enumerable own property `k` names, or `[]`. The key is converted first.
 * An object's property is found by `find`; an array's item and a string's
 * unit by a canonical index below the length. Any other kind owns nothing
 * enumerable. `undefined` and `null` throw.
 *
 * @type {(o: unknown, k: unknown) => readonly unknown[]}
 */
const own = (o, k) => {
    const ko = kind(o)
    if (ko === UNDEFINED || ko === NULL) { throw error.nullishToObject }
    const name = toPropertyKey(k)
    if (ko === OBJECT) {
        const i = find(o, name)
        return i < 0 ? [] : [item(o, i)]
    }
    if (ko !== ARRAY && ko !== STRING) { return [] }
    const i = stringIndex(name)
    if (i < 0 || i >= length(o)) { return [] }
    return [ko === ARRAY ? item(o, i) : fromUnit(unit(o, i))]
}

/**
 * The `entry` helper of [`fjs/types/object/entry`](../../../types/object/entry/module.f.js):
 * the value of the enumerable own property `k` names, or `undefined`. A
 * program binds the helper, called or read as a value, to this body.
 *
 * @type {(o: unknown, k: unknown) => unknown}
 */
export const entry = (o, k) => {
    const e = own(o, k)
    return length(e) === 0 ? undefined : item(e, 0)
}

/**
 * The `hasEntry` helper: whether there is an enumerable own property `k`
 * names, one holding `undefined` included.
 *
 * @type {(o: unknown, k: unknown) => boolean}
 */
export const hasEntry = (o, k) => length(own(o, k)) !== 0

/**
 * The `in` operator, as the common runtime's `in` body
 * ([`fjs/js/runtime`](../../../js/runtime/module.f.js)) answers it: `k`, a
 * key the parser admits, names an enumerable own property of `o`, or is
 * `length` of an array or a function. A value that is not an object, an
 * array or a function throws.
 *
 * @type {(k: unknown, o: unknown) => boolean}
 */
export const inOperator = (k, o) => {
    const ko = kind(o)
    if (ko !== OBJECT && ko !== ARRAY && ko !== FUNCTION) { throw error.inNotAnObject }
    return hasEntry(o, k) || (ko !== OBJECT && strictEquals(k, 'length'))
}

/**
 * Whether the items of `x` from `i` on equal those of `y`, two arrays or
 * two objects of one length, and so do those that `rest` still holds:
 * `[x, y, i, rest]`, or `[]` where there are none. An object's keys are
 * equal in order. An item that is an array or an object is walked next,
 * and what is left of this one waits in `rest`, unless nothing is left, so
 * neither a deep value nor a long one makes it call itself other than last.
 *
 * @type {(x: unknown, y: unknown, i: number, rest: unknown) => boolean}
 */
const itemsEqual = (x, y, i, rest) => {
    const n = length(x)
    if (i >= n) {
        if (length(rest) === 0) { return true }
        return itemsEqual(item(rest, 0), item(rest, 1), asNumber(item(rest, 2)), item(rest, 3))
    }
    if (kind(x) === OBJECT && !stringEquals(key(x, i), key(y, i))) { return false }
    const a = item(x, i)
    const b = item(y, i)
    if (objectIs(a, b)) { return itemsEqual(x, y, i + 1, rest) }
    const k = kind(a)
    if (k !== kind(b) || k !== ARRAY && k !== OBJECT || length(a) !== length(b)) { return false }
    return itemsEqual(a, b, 0, i + 1 === n ? rest : [x, y, i + 1, rest])
}

/**
 * The `structEq` helper of
 * [`fjs/types/object/struct_eq`](../../../../types/object/struct_eq/module.f.js):
 * whether two values are equal by ordered content. Arrays are equal by
 * their items, objects by their properties in order, and any other two
 * values by {@link objectIs}, functions by identity.
 *
 * @type {(a: unknown, b: unknown) => boolean}
 */
export const structEq = (a, b) => itemsEqual([a], [b], 0, [])

/**
 * The bit of a key's path that a reference map's trie takes at the depth
 * whose `step` is `2 ** depth`: the path is the key's `address`, read from
 * its lowest bit up.
 *
 * @type {(path: number, step: number) => number}
 */
const pathBit = (path, step) => path % (step + step) < step ? 0 : 1

/** Whether `v` may be a reference map's key: an array, an object or a function. @type {(v: unknown) => boolean} */
const isRefKey = v => {
    const k = kind(v)
    return k === ARRAY || k === OBJECT || k === FUNCTION
}

/**
 * The value `key` has in a reference map's trie under `node`, or
 * `undefined`. A node is `[key, value, zero, one]`, as NaNVM's `ref_map`
 * has it, and `undefined` where the trie ends; `path` is the key's
 * `address`, and `step` the depth's, as {@link pathBit} reads it.
 *
 * @type {(node: unknown, key: unknown, path: number, step: number) => unknown}
 */
const refFind = (node, key, path, step) => {
    if (kind(node) === UNDEFINED) { return undefined }
    if (same(item(node, 0), key)) { return item(node, 1) }
    return refFind(item(node, 2 + pathBit(path, step)), key, path, step + step)
}

/**
 * The trie that `made` ends, with each node of `trail` above it made anew:
 * `trail` is `[node, bit, rest]` for the node a set passed last, the child
 * it took and the trail above it, or `[]` at the root.
 *
 * @type {(trail: unknown, made: unknown) => unknown}
 */
const refUp = (trail, made) => {
    if (length(trail) === 0) { return made }
    const node = item(trail, 0)
    const next = asNumber(item(trail, 1)) === 0 ? [item(node, 0), item(node, 1), made, item(node, 3)]
        : [item(node, 0), item(node, 1), item(node, 2), made]
    return refUp(item(trail, 2), next)
}

/**
 * The trie under `node` with `key` set to `value`: the nodes on the key's
 * path made anew, the rest shared, so a map that holds `node` keeps what
 * it has. It walks down to the key's node, or to where the trie ends,
 * keeping the `trail` of the nodes it passes, and makes them anew on the
 * way up, so neither walk calls itself other than last.
 *
 * @type {(node: unknown, key: unknown, value: unknown, path: number, step: number, trail: unknown) => unknown}
 */
const refDown = (node, key, value, path, step, trail) => {
    if (kind(node) === UNDEFINED) { return refUp(trail, [key, value, undefined, undefined]) }
    if (same(item(node, 0), key)) { return refUp(trail, [key, value, item(node, 2), item(node, 3)]) }
    const bit = pathBit(path, step)
    return refDown(item(node, 2 + bit), key, value, path, step + step, [node, bit, trail])
}

/**
 * A read of a reference map whose entries are the trie under `root`, as
 * [`fjs/types/ref_map`](../../../types/ref_map/module.f.js) reads one: the
 * value `key` has, or `undefined`, which a primitive always has. A key is
 * found by `same` on the path of its L0 `address`, so the answer is right
 * whatever number `address` gives, and the trie is shallow where it gives
 * two keys two numbers, as WASM's block addresses do. A program's
 * `refMap` is a function value whose frame holds `root`, and whose call
 * reads through this, and sets through {@link refMapWrite}
 * ([callable-representation.md](../../../../doc/sasha-gil/ir/callable-representation.md)).
 *
 * @type {(root: unknown, key: unknown) => unknown}
 */
export const refMapRead = (root, key) => isRefKey(key) ? refFind(root, key, address(key), 1) : undefined

/**
 * A set of a reference map whose entries are the trie under `root`: the
 * trie of a new map with `key` set to `value`, the old one unchanged. The
 * trie holds each key, so no other key takes its address while a map
 * holds it (Sasha, 2026-12-15). A primitive is never a key: setting one
 * throws.
 *
 * @type {(root: unknown, key: unknown, value: unknown) => unknown}
 */
export const refMapWrite = (root, key, value) => {
    if (!isRefKey(key)) { throw error.referenceMapKey }
    return refDown(root, key, value, address(key), 1, [])
}

/**
 * The rest of a fold from item `i` of `items`, of which there are `n`,
 * with `state` so far: {@link tryFold}'s loop, a call of itself last, so
 * that it is one, and its state a value of `any`, which no record of a
 * loop holds.
 *
 * @type {(step: unknown, complete: unknown, items: readonly unknown[], n: number, i: number, state: unknown) => unknown}
 */
const foldFrom = (step, complete, items, n, i, state) => {
    if (i >= n) { return call(complete, [state]) }
    const iteration = call(step, [item(items, i), state])
    const next = get(iteration, '1')
    if (toBoolean(get(iteration, '0'))) { return next }
    return foldFrom(step, complete, items, n, i + 1, next)
}

/**
 * The common runtime's `tryFold`
 * ([`fjs/js/runtime`](../../../js/runtime/module.f.js)), the fold that a
 * source `for...of` the compiler does not recover as a loop is: `state`
 * from `initial` threaded through each item of `source`, an array or a
 * string's code points, by `step`, which answers `[false, state]` to go on
 * or `[true, result]` to answer `result` at once; `complete` of the last
 * state where no step stops. A source of any other kind throws, as its
 * spread does.
 *
 * @type {(step: unknown, complete: unknown, source: unknown, initial: unknown) => unknown}
 */
export const tryFold = (step, complete, source, initial) => {
    const items = toIterable(source)
    return foldFrom(step, complete, items, length(items), 0, initial)
}

// member functions of the FJS specification (spec/built-ins/member-functions), each `<name>Method(o, args)`:
// the receiver and the array of the arguments as the call passed them, so a missing one differs from `undefined`
