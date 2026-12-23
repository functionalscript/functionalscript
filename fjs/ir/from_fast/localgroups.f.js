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

/**
 * Whether each member of a group of 18 without captures is itself and no
 * other, as a value and as a key of a reference map: member 17 has the
 * address of the byte 17 of its group's block, which only an item past its
 * captures holds. Two such groups, made one after the other, have 36 keys.
 *
 * @type {() => readonly unknown[]}
 */
export const eighteen = () => {
    /** @type {() => readonly ((k: number) => unknown)[]} */
    const make = () => {
        /** @type {(k: number) => unknown} */
        const f0 = k => k <= 0 ? f0 : f1(k - 1)
        /** @type {(k: number) => unknown} */
        const f1 = k => k <= 0 ? f1 : f2(k - 1)
        /** @type {(k: number) => unknown} */
        const f2 = k => k <= 0 ? f2 : f3(k - 1)
        /** @type {(k: number) => unknown} */
        const f3 = k => k <= 0 ? f3 : f4(k - 1)
        /** @type {(k: number) => unknown} */
        const f4 = k => k <= 0 ? f4 : f5(k - 1)
        /** @type {(k: number) => unknown} */
        const f5 = k => k <= 0 ? f5 : f6(k - 1)
        /** @type {(k: number) => unknown} */
        const f6 = k => k <= 0 ? f6 : f7(k - 1)
        /** @type {(k: number) => unknown} */
        const f7 = k => k <= 0 ? f7 : f8(k - 1)
        /** @type {(k: number) => unknown} */
        const f8 = k => k <= 0 ? f8 : f9(k - 1)
        /** @type {(k: number) => unknown} */
        const f9 = k => k <= 0 ? f9 : f10(k - 1)
        /** @type {(k: number) => unknown} */
        const f10 = k => k <= 0 ? f10 : f11(k - 1)
        /** @type {(k: number) => unknown} */
        const f11 = k => k <= 0 ? f11 : f12(k - 1)
        /** @type {(k: number) => unknown} */
        const f12 = k => k <= 0 ? f12 : f13(k - 1)
        /** @type {(k: number) => unknown} */
        const f13 = k => k <= 0 ? f13 : f14(k - 1)
        /** @type {(k: number) => unknown} */
        const f14 = k => k <= 0 ? f14 : f15(k - 1)
        /** @type {(k: number) => unknown} */
        const f15 = k => k <= 0 ? f15 : f16(k - 1)
        /** @type {(k: number) => unknown} */
        const f16 = k => k <= 0 ? f16 : f17(k - 1)
        /** @type {(k: number) => unknown} */
        const f17 = k => k <= 0 ? f17 : f0(k - 1)
        return [f0, f1, f2, f3, f4, f5, f6, f7, f8, f9, f10, f11, f12, f13, f14, f15, f16, f17]
    }
    /** @type {readonly ((k: number) => unknown)[]} */
    const all = [...make(), ...make()]
    let m = empty
    let i = 0
    while (i < 36) {
        m = m(/** @type {RefMapKey} */ (all[Number(i)]), i)[1]
        i = i + 1
    }
    const keyed = m
    // member j of each group, reached from its member 0 by j steps and from its member 17 by j + 1
    /** @type {(start: number, j: number) => readonly unknown[]} */
    const seen = (start, j) => {
        const g = all[Number(start + j)]
        const reached = all[Number(start)](j)
        return [reached === g && all[Number(start + 17)](j + 1) === g, all.filter(x => x === g).length, keyed(/** @type {RefMapKey} */ (reached))[0]]
    }
    return all.map((_, k) => k < 18 ? seen(0, k) : seen(18, k - 18))
}

/** A group of two that captures `n`, both members and what the second gives for 0. @type {(n: readonly number[]) => readonly ((k: number) => unknown)[]} */
const pair = n => {
    /** @type {(k: number) => unknown} */
    const a = k => k <= 0 ? n : b(k - 1)
    /** @type {(k: number) => unknown} */
    const b = k => k <= 0 ? a : a(k - 1)
    return [a, /** @type {(k: number) => unknown} */ (b(0)), b]
}

/**
 * One member of a group leaves the function that made it, its peers do
 * not: the group's shared array of captures lives on with it, so the member
 * still reaches its peers and their captures through it, and two members
 * that left the same call are still one group.
 *
 * @type {() => readonly unknown[]}
 */
export const escaped = () => {
    const [a, again, b] = pair([7])
    const other = pair([7])[0]
    return [a(0), a(1) === a, a(2), again === a, b(0) === a, other === a, other(1) === a, other(2)]
}
