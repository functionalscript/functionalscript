/**
 * Groups of functions that a function defines, which call each other: a
 * program makes each member as a function of its own block, whose frame
 * is the group's, and `===` takes two blocks of one member of one group as
 * one function (B2 of #4631). The [host proof](./proof.mjs) runs these as
 * WASM against the functions themselves.
 *
 * @module
 *
 * @import { RefMap, RefMapKey } from '../../types/ref_map/types.ts'
 * @import { _RefMapNode } from '../../types/ref_map/private.ts'
 */

/** Whether 7 and 10 are even, through two functions that it defines, which call each other. @type {() => readonly boolean[]} */
export const even = () => {
    /** @type {(k: number) => boolean} */
    const isEven = k => k === 0 ? true : isOdd(k - 1)
    /** @type {(k: number) => boolean} */
    const isOdd = k => k === 0 ? false : isEven(k - 1)
    return [isEven(7), isEven(10)]
}

/** A member of a group as a value, which captures `n`, and the same member read again. @type {() => readonly unknown[]} */
export const asValue = () => {
    const n = [5]
    /** @type {(x: boolean) => unknown} */
    const a = x => x ? n : b
    /** @type {(x: boolean) => unknown} */
    const b = x => x ? a : n
    const got = a(false)
    return [got === b, got === a, b(false) === n, a(true), /** @type {any} */ (b)(true) === a]
}

/** A group of four, read as values and called through them: each member is one function. @type {() => readonly unknown[]} */
export const four = () => {
    const n = 100
    /** @type {(k: number) => number} */
    const p = k => k <= 0 ? n : q(k - 1) + 1
    /** @type {(k: number) => number} */
    const q = k => k <= 0 ? n : r(k - 1) + 2
    /** @type {(k: number) => number} */
    const r = k => k <= 0 ? n : s(k - 1) + 3
    /** @type {(k: number) => number} */
    const s = k => k <= 0 ? n : p(k - 1) + 4
    /** @type {() => readonly ((k: number) => number)[]} */
    const all = () => [p, q, r, s]
    const fs = all()
    return [p(5), fs[0] === p, fs[1] === q, fs[1] === r, fs[3](2)]
}

/** Two groups of one function: a member of one is not a member of the other. @type {() => readonly boolean[]} */
export const twoMade = () => {
    /** @type {() => unknown} */
    const make = () => {
        /** @type {(k: number) => unknown} */
        const a = k => k === 0 ? b : a(k - 1)
        /** @type {(k: number) => unknown} */
        const b = k => k === 0 ? a : b(k - 1)
        return a(0)
    }
    const x = make()
    const y = make()
    return [x === y, x === x]
}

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

/** Members of a group as keys of a reference map: one member is one key, however many blocks a program makes of it. @type {() => readonly unknown[]} */
export const keys = () => {
    /** @type {(k: number) => unknown} */
    const a = k => k === 0 ? b : b(k - 1)
    /** @type {(k: number) => unknown} */
    const b = k => k === 0 ? a : a(k - 1)
    // other keys first, so that the trie tells keys apart by their addresses, not by `same` at a lone leaf
    let m = empty
    let i = 0
    while (i < 16) {
        m = m(/** @type {RefMapKey} */ ([i]), i)[1]
        i = i + 1
    }
    m = m(/** @type {RefMapKey} */ (a), 'a')[1](/** @type {RefMapKey} */ (b), 'b')[1]
    return [m(/** @type {RefMapKey} */ (a(0)))[0], m(/** @type {RefMapKey} */ (b(0)))[0], m(/** @type {RefMapKey} */ (a(1)))[0], m(/** @type {RefMapKey} */ (b(3)))[0]]
}
