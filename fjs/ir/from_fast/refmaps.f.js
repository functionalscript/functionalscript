/**
 * The FunctionalScript original of the language's helper `refMap` in a
 * program: the compiler reads the body of `empty` below, the text of
 * [`fjs/types/ref_map`](../../types/ref_map/module.f.js), as the helper
 * itself, which the lowering binds to a function value whose frame holds
 * the map's trie and whose call reads and sets it with L1's bodies. The
 * [host proof](./proof.mjs) lowers this text as
 * [closures.f.js](./closures.f.js) is lowered, and runs it as WASM against
 * the functions themselves.
 *
 * @module
 *
 * @import { RefMap, RefMapKey } from '../../types/ref_map/types.ts'
 * @import { _RefMapNode } from '../../types/ref_map/private.ts'
 */

/** @type {RefMap} */
const empty = (key, value) => {
    /** @type {WeakMap<RefMapKey, bigint>} */
    const ids = new WeakMap()
    let next = 1n
    // A node is `{ value, zero, one }`; the path to an id is its bits, low first.
    /** @type {(node: _RefMapNode, i: bigint) => unknown} */
    const get = (node, i) => {
        while (true) {
            if (node === undefined) { return undefined }
            if (i === 1n) { return node.value }
            node = i & 1n ? node.one : node.zero
            i >>= 1n
        }
    }
    /** @type {(node: _RefMapNode, i: bigint, newValue: unknown) => _RefMapNode} */
    const set = (node, i, newValue) => {
        const { value, zero, one } = node ?? {}
        return i === 1n ? { value: newValue, zero, one } :
            i & 1n ? { value, zero, one: set(one, i >> 1n, newValue) } :
            { value, zero: set(zero, i >> 1n, newValue), one }
    }
    /** @type {(root: _RefMapNode) => RefMap} */
    const make = root => {
        /** @type {RefMap} */
        const self = (key, value) => {
            const existing = ids.get(key)
            const old = existing === undefined ? undefined : get(root, existing)
            if (value === undefined) { return [old, self] }
            const i = existing ?? next
            if (existing === undefined) { next += 1n }
            ids.set(key, i)
            return [old, make(set(root, i, value))]
        }
        return self
    }
    return value === undefined ? [undefined, empty] : make(undefined)(key, value)
}

/** A read of the empty map, which answers `undefined` for every key. @type {(k: any) => unknown} */
export const readEmpty = k => empty(k)[0]

/** A set of `k` to `v` and a read back: a primitive key throws where `v` is a value. @type {(k: any, v: any) => unknown} */
export const setRead = (k, v) => {
    const [, m] = empty(k, v)
    return m(k)[0]
}

/** A function that answers `i`, a key of the function kind. @type {(i: number) => () => number} */
const constantOf = i => () => i

/** An object of `i`, a key of the object kind, made with a spread so that it is a value, not a record. @type {(i: number) => object} */
const objectOf = i => ({ ...[], i })

/**
 * Many keys of each kind set and read back: each map keeps what it holds
 * after a later one sets a key again, and a key that no map set reads
 * `undefined`.
 *
 * @type {() => readonly unknown[]}
 */
export const many = () => {
    /** @type {readonly unknown[]} */
    let keys = []
    let m = empty
    let i = 0
    while (i < 40) {
        const key = [[i], objectOf(i), constantOf(i)][Number(i % 3)]
        keys = [...keys, key]
        m = m(/** @type {RefMapKey} */ (key), i)[1]
        i = i + 1
    }
    const [before, again] = m(/** @type {RefMapKey} */ (keys[7]), 'seven')
    /** @type {unknown[]} */
    let read = []
    let j = 0
    while (j < 40) {
        read = [...read, m(/** @type {RefMapKey} */ (keys[Number(j)]))[0]]
        j = j + 1
    }
    return [before, again(/** @type {RefMapKey} */ (keys[7]))[0], m(/** @type {RefMapKey} */ (keys[7]))[0], m([0])[0], ...read]
}

/**
 * The map as a value: a read answers the same map, `empty` included, a set
 * a new one, and each has two parameters.
 *
 * @type {() => readonly unknown[]}
 */
export const asValue = () => {
    const key = [1]
    const [, m] = empty(key, 'a')
    const r = empty(key)[1]
    return [r === empty, m === empty, m(key)[1] === m, m(key, 'b')[1] === m, empty.length, m.length]
}
