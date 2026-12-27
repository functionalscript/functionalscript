/**
 * Host proof of the paged heap ([`paged`](./module.f.js), H4b) on the
 * host's WebAssembly engine, against its plain FunctionalScript
 * [model](./model/paged/module.f.js). Seeded sequences of allocations of
 * every size, large runs among them, mixed with `dup`, `drop` and `free`
 * of the blocks so far and with another allocator growing the memory
 * between them, answer the model's addresses and `drop`s, keep the model's
 * memory size, page records and headers, and leave every live block's
 * bytes as they were written. A freed block is reused, and so are the
 * pages of a freed large block, so the memory stops growing once a program
 * frees what it allocates. A caught throw, among the steps, keeps only
 * the blocks that the root table names, with a count of its entries, as
 * the model's recount does (H4c); a nested `recover` waits for the next
 * outermost `enter`, and a clean `leave` frees nothing. Misuse of a count traps,
 * and the root table and the call brackets are the arenas'. The effect is
 * the run on the engine.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 *
 * @import { Paged } from './model/types.ts'
 */

import { assert, assertEq, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { emit } from '../../wasm/module.f.js'
import { alloc, block, classOf, drop, dup, free, other, recount, record, start } from './model/paged/module.f.js'
import { round } from './model/module.f.js'
import { checkedPaged, copied, paged } from './module.f.js'
import { byAddress } from './testlib.mjs'
import { DYN_REF } from '../box/module.f.js'
import { ownedReadyOf, wasmChecked } from '../../pipeline/module.f.js'

/** What the WASM emitter reads of a module that has its own `dup` and `drop`. */
const ownedWasm = ownedReadyOf(wasmChecked)

/**
 * The box of a reference into the IR heap whose block's token is `t`, as
 * Any hands it to `root`: an array's nibble, 11, though the Heap reads
 * none of it but the token.
 *
 * @type {(t: bigint) => bigint}
 */
const ir = t => DYN_REF | 11n << 48n | t

/** The WebAssembly modules of the paged heap, of the debug one, which tags, and of the one for copies of the process, each compiled once. */
const [compiled, tagging, copying] = [paged, checkedPaged, copied].map(m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(ownedWasm(m)))))))

/**
 * A paged heap on a memory of one page that may grow to `most`, after
 * `init`, the debug one where `tagged`, or the one of `code`: the heap's functions that the
 * proofs call by address, the same by box, and the memory.
 *
 * @param {number} most
 * @param {boolean} [tagged]
 * @param {WebAssembly.Module} [code]
 */
const load = (most, tagged = false, code = tagged ? tagging : compiled) => {
    /**
     * The heap's functions that the proofs call.
     *
     * @typedef {{
     *     readonly alloc: (t: number, n: number) => number
     *     readonly dup: (p: number) => unknown
     *     readonly drop: (p: number) => number
     *     readonly free: (p: number) => unknown
     *     readonly root: (b: bigint) => number
     *     readonly park: (b: bigint) => number
     *     readonly unroot: (h: number) => bigint
     *     readonly enter: () => unknown
     *     readonly leave: () => unknown
     *     readonly note_throw: () => unknown
     *     readonly recover: () => unknown
     *     readonly copy_start: () => number
     *     readonly copy_size: (p: number) => number
     *     readonly copy_place: (t: number, n: number) => number
     * }} Heap
     */
    /**
     * The heap's functions by box: `alloc` answers a token, and the rest take a box.
     *
     * @typedef {{
     *     readonly alloc: (t: number, n: number) => bigint
     *     readonly dup: (b: bigint) => unknown
     *     readonly drop: (b: bigint) => number
     *     readonly free: (b: bigint) => unknown
     *     readonly check: (b: bigint) => number
     *     readonly type_of: (b: bigint) => number
     *     readonly live: () => number
     *     readonly root: (b: bigint) => number
     *     readonly unroot: (h: number) => bigint
     *     readonly enter: () => unknown
     *     readonly note_throw: () => unknown
     *     readonly recover: () => unknown
     * }} Boxed
     */
    const memory = new WebAssembly.Memory({ initial: 1, maximum: most })
    const { exports } = new WebAssembly.Instance(code, { 'fjs:l0': { memory } })
    const init = /** @type {() => void} */ (exports.init)
    init()
    return {
        heap: /** @type {Heap} */ (/** @type {unknown} */ (byAddress(exports))),
        raw: /** @type {Boxed} */ (/** @type {unknown} */ (exports)),
        memory,
    }
}

/** Whether `f` traps, as a misuse reaches an `unreachable`. @type {(f: () => unknown) => boolean} */
const traps = f => {
    try {
        f()
        return false
    } catch (e) {
        return e instanceof WebAssembly.RuntimeError
    }
}

/** A seeded generator of integers below a bound: the same seed gives the same sequence. @type {(seed: number) => (bound: number) => number} */
const random = seed => {
    let s = seed >>> 0
    return bound => {
        s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0
        return s % bound
    }
}

/** A size for the next block: mostly of a small class, at times of a large one, at times a run of pages. @type {(next: (bound: number) => number) => number} */
const sizeOf = next => {
    const k = next(100)
    return k < 80 ? next(0x140) : k < 95 ? next(0x2010) : 0x2000 + next(0x3_0000)
}

/** The byte that block `j` holds at offset `i`. @type {(j: number, i: number) => number} */
const byte = (j, i) => (j * 31 + i) & 0xFF

/** Writes block `j`'s bytes at `at`. @type {(memory: WebAssembly.Memory, j: number, at: number, n: number) => void} */
const fill = (memory, j, at, n) => {
    const bytes = new Uint8Array(memory.buffer)
    for (let i = 0; i < n; i += 1) { bytes[at + i] = byte(j, i) }
}

/**
 * Checks the memory against the model `h`: its size, each page's class and
 * count in its record, each live block's header, and the bytes of each
 * live block of `live`, each `[p, j, n]`, as block `j` wrote them.
 *
 * @type {(memory: WebAssembly.Memory, h: Paged, live: ReadonlyMap<number, readonly [j: number, n: number]>) => void}
 */
const matches = (memory, h, live) => {
    assertEq(memory.buffer.byteLength, h.pages * 0x1_0000)
    const words = new DataView(memory.buffer)
    const bytes = new Uint8Array(memory.buffer)
    for (const [p, [j, n]] of live) {
        const { t, count, tag } = assertNotNullish(block(h, p))
        const at = p - p % 0x1_0000
        const r = assertNotNullish(record(h, at))
        assertEq(`${words.getUint32(at + 0xC, true)} ${words.getUint32(at + 8, true)}`, `${r.cls} ${r.used}`)
        assertEq(words.getBigUint64(p - 8, true), BigInt(count) | BigInt(r.cls) << 32n | BigInt(t) << 40n | BigInt(tag) << 48n)
        for (let i = 0; i < n; i += 1) { assert(bytes[p + i] === byte(j, i), [p, j, i]) }
    }
}

/** Grows `memory` by `k` pages, where the host lets it, as another allocator does. @type {(memory: WebAssembly.Memory, k: number) => void} */
const growOther = (memory, k) => {
    try { memory.grow(k) } catch { /* a refused growth leaves the memory as it was, as the model says */ }
}

/**
 * Runs `steps` operations from `seed` on a paged heap that may grow to
 * `most` pages, the debug one where `tagged`, beside the model, caught
 * throws among them where `throws`. Every call takes the box that the
 * model's tag makes. Answers how many steps ran before both
 * ran out of memory, or `steps`, how many allocations took an address
 * that a freed block had, and how many blocks a recount freed.
 *
 * @type {(seed: number, steps: number, most: number, throws: boolean, tagged?: boolean) => readonly [ran: number, reused: number, recounted: number]}
 */
const run = (seed, steps, most, throws, tagged = false) => {
    const { raw: heap, memory } = load(most, tagged)
    const next = random(seed)
    /** The blocks alive, by address: the index of the block that wrote it, and its size. @type {Map<number, readonly [number, number]>} */
    const live = new Map()
    /** One entry for each owner of a live block. @type {number[]} */
    const owners = []
    /** @type {Set<number>} */
    const freed = new Set()
    let model = assertNotNullish(start(1, most, tagged))
    /** The box of the block at `p`, with its tag. @type {(p: number) => bigint} */
    const box = p => BigInt(p) | BigInt(assertNotNullish(block(model, p)).tag) << 32n
    let born = 0
    let reused = 0
    let recounted = 0
    for (let s = 0; s < steps; s += 1) {
        if (throws && owners.length > 0 && next(40) === 0) {
            // a caught throw: the owners that a root keeps stay, and the recount frees what the others held
            const kept = owners.filter(() => next(2) === 0)
            const handles = kept.map(p => heap.root(ir(box(p))))
            heap.enter()
            heap.note_throw()
            heap.recover()
            handles.forEach((h, i) => assertEq(heap.unroot(h), ir(box(kept[i]))))
            model = assertNotNullish(recount(model, kept))
            for (const p of live.keys()) {
                if (assertNotNullish(block(model, p)).freed) {
                    live.delete(p)
                    freed.add(p)
                    recounted += 1
                }
            }
            owners.splice(0, owners.length, ...kept)
            continue
        }
        if (next(25) === 0) {
            const k = 1 + next(3)
            model = other(model, k)
            growOther(memory, k)
        }
        const op = next(10)
        if (op < 5 || owners.length === 0) {
            const n = sizeOf(next)
            // a type of kind 6, 7 or 8 holds slots, which the recount reads, so these blocks of random bytes take the others
            const t = (x => (x >> 4) === 6 || (x >> 4) === 7 || (x >> 4) === 8 ? x ^ 0x40 : x)(next(0x100))
            const expected = alloc(model, t, n)
            if (expected === null) {
                assert(traps(() => heap.alloc(t, n)), [seed, s, n, 'expected out of memory'])
                matches(memory, model, live)
                return [s, reused, recounted]
            }
            const [after, p] = expected
            model = after
            assertEq(heap.alloc(t, n), box(p))
            reused += freed.delete(p) ? 1 : 0
            fill(memory, born, p, n)
            live.set(p, [born, n])
            owners.push(p)
            born += 1
        } else if (op < 7) {
            const p = owners[next(owners.length)]
            heap.dup(box(p))
            model = assertNotNullish(dup(model, p))
            owners.push(p)
        } else {
            const i = next(owners.length)
            const p = owners[i]
            owners.splice(i, 1)
            const [after, last] = assertNotNullish(drop(model, p))
            assertEq(heap.drop(box(p)), last ? 1 : 0)
            model = after
            if (last) {
                heap.free(box(p))
                model = assertNotNullish(free(model, p))
                live.delete(p)
                freed.add(p)
            }
        }
    }
    matches(memory, model, live)
    if (tagged) { assertEq(heap.live(), live.size) }
    return [steps, reused, recounted]
}

/** The sizes of `boundedLarge`'s round `r`: one to five pages, in an order that moves with `r`. @type {(r: number) => readonly number[]} */
const largeSizes = r => Array.from({ length: 12 }, (_, i) => 0x2001 + ((i * 7 + r) % 5) * 0x1_0000)

export const proof = {
    // Every size, large runs among them, answers the model's address, and frees make room that the next blocks reuse.
    sequences: () => {
        let reused = 0
        let recounted = 0
        for (let seed = 1; seed <= 12; seed += 1) {
            const [ran, r, c] = run(seed, 1_500, 0x1_0000, true)
            assertEq(ran, 1_500)
            reused += r
            recounted += c
        }
        assert(reused > 1_000, reused)
        assert(recounted > 1_000, recounted)
        // the debug paged heap answers the model's tokens too, each with its block's tag
        for (let seed = 1; seed <= 6; seed += 1) {
            assertEq(run(seed, 1_500, 0x1_0000, true, true)[0], 1_500)
        }
    },
    // A copy of the process places no block among those that were there, though the heap had free ones of every kind; the
    // size of a block that a copy made is that of its slot; and the process itself places such a block as any other.
    copies: () => {
        const next = random(7)
        const { heap, memory } = load(0x1_0000, false, copying)
        const sizes = /** @type {const} */ ([0, 1, 8, 9, 40, 500, 0x2000, 0x2009, 0xFFC8, 0xFFC9, 0x3_0000])
        /** @type {(j: number, n: number) => readonly [j: number, p: number, n: number]} */
        const made = (j, n) => {
            const p = heap.alloc(1, n) >>> 0
            fill(memory, j, p, n)
            return [j, p, n]
        }
        const before = Array.from({ length: 3_000 }, (_, j) => made(j, j < 200 ? sizes[j % sizes.length] : sizeOf(next)))
        const dropped = before.filter(([j]) => j % 3 === 0)
        for (const [, p] of dropped) {
            assertEq(heap.drop(p), 1)
            heap.free(p)
        }
        const kept = before.filter(([j]) => j % 3 !== 0)
        /** Whether each block of `blocks` has the bytes that it was given. @type {(blocks: typeof before) => boolean} */
        const whole = blocks => {
            const bytes = new Uint8Array(memory.buffer)
            return blocks.every(([j, p, n]) => bytes.subarray(p, p + n).every((x, i) => x === byte(j, i)))
        }
        assert(whole(kept))
        // the process: a freed block is taken again, so without `copy_start` a copy's could be too
        const again = heap.copy_place(1, 40) >>> 0
        assert(dropped.some(([, p]) => p === again), again)
        assertEq(new DataView(memory.buffer).getBigUint64(again - 8, true) & 0xFFFF_FFFFn, 1n)
        const low = heap.copy_start() >>> 0
        assert(kept.every(([, p, n]) => p + n <= low))
        const after = Array.from({ length: 1_000 }, (_, j) => made(j, j < 200 ? sizes[j % sizes.length] : sizeOf(next)))
        for (const [, p, n] of after) {
            assert(p >= low, [p, low])
            assert(heap.copy_size(p) >= n, [p, n])
        }
        // a slot's bytes are the block's own: no two overlap, and a block of the slot's size takes one as large
        const sorted = after.toSorted(([, a], [, b]) => a - b)
        sorted.forEach(([, p], k) => assert(k === 0 || sorted[k - 1][1] + heap.copy_size(sorted[k - 1][1]) <= p - 8, k))
        for (const [, p] of after) {
            const n = heap.copy_size(p)
            assertEq(heap.copy_size(heap.copy_place(1, n) >>> 0), n)
        }
        assert(whole(kept) && whole(after))
        // an address that is no block's
        assert(traps(() => heap.copy_size(4)))
    },
    // A small memory, with no throw to free its blocks, runs out where the model does, after the host refused a chunk and the heap grew by the request.
    outOfMemory: () => {
        for (let seed = 1; seed <= 12; seed += 1) {
            const [ran] = run(seed, 1_500, 60 + seed * 5, false)
            assert(ran < 1_500, [seed, ran])
        }
    },
    // A request of pages that would end past the last page traps before the memory grows, so the next small one
    // still takes a block.
    pastLastPage: () => {
        const { heap, memory } = load(0x1_0000)
        const pages = memory.buffer.byteLength
        assert(traps(() => heap.alloc(1, 0xFFFC_0000)))
        assertEq(memory.buffer.byteLength, pages)
        assert((heap.alloc(1, 8) >>> 0) > 0)
    },
    // A program that frees what it allocates stops growing the memory after its first round.
    bounded: () => {
        const { heap, memory } = load(0x1_0000)
        /** @type {(round: number) => void} */
        const cycle = r => {
            const ps = Array.from({ length: 2_000 }, (_, i) => heap.alloc(1, (i * 37 + r) % 0x3000) >>> 0)
            for (const p of ps) {
                assertEq(heap.drop(p), 1)
                heap.free(p)
            }
        }
        cycle(0)
        const pages = memory.buffer.byteLength
        for (let r = 1; r < 20; r += 1) { cycle(r) }
        assertEq(memory.buffer.byteLength, pages)
    },
    // A class of 128 bytes or less keeps 4,096 freed blocks of its own, which come back the last freed first, and
    // frees the rest to their pages: with all of them freed the pages past those that the list's blocks are in are
    // runs again, which a large block takes with no growth.
    cached: () => {
        const { heap, memory } = load(0x1_0000)
        const ps = Array.from({ length: 0x4000 }, () => heap.alloc(1, 0x78) >>> 0)
        for (const p of ps) {
            assertEq(heap.drop(p), 1)
            heap.free(p)
        }
        const pages = memory.buffer.byteLength
        assertEq(heap.alloc(1, 0x14_0000) >>> 0 > 0, true)
        assertEq(memory.buffer.byteLength, pages)
        for (let i = 0xFFF; i >= 0; i -= 1) { assertEq(heap.alloc(1, 0x78) >>> 0, ps[i]) }
        assert(traps(() => heap.free(ps[0x1000])))
    },
    // A caught throw keeps what a root from before the call names, with a count of its roots, and frees the rest,
    // the roots that the call made included, so the next block of the class takes the freed one's address.
    caughtThrow: () => {
        const { heap, memory } = load(0x1_0000)
        const a = heap.alloc(1, 16) >>> 0
        const ha = heap.root(ir(BigInt(a)))
        heap.enter()
        const b = heap.alloc(1, 16) >>> 0
        heap.dup(a)
        const hb = heap.root(ir(BigInt(b)))
        heap.note_throw()
        heap.recover()
        assertEq(new DataView(memory.buffer).getUint32(a - 8, true), 1)
        assert(traps(() => heap.unroot(hb)))
        assertEq(heap.alloc(1, 16) >>> 0, b)
        assertEq(heap.unroot(ha), ir(BigInt(a)))
    },
    // A clean `leave` frees nothing; a nested `recover` frees nothing either, nor does the outer `leave`, whose
    // entry's result is the host's to read (no-Rust 7c1): the next outermost `enter` recounts.
    nested: () => {
        const { heap, memory } = load(0x1_0000)
        heap.enter()
        const x = heap.alloc(1, 16) >>> 0
        heap.leave()
        assertEq(new DataView(memory.buffer).getUint32(x - 8, true), 1)
        heap.enter()
        heap.enter()
        const y = heap.alloc(1, 16) >>> 0
        heap.note_throw()
        heap.recover()
        assertEq(new DataView(memory.buffer).getUint32(y - 8, true), 1)
        heap.leave()
        assertEq(new DataView(memory.buffer).getUint32(y - 8, true), 1)
        heap.enter()
        heap.leave()
        // both freed, in address order, the next blocks take them back, the last freed first
        assertEq(heap.alloc(1, 16) >>> 0, y)
        assertEq(heap.alloc(1, 16) >>> 0, x)
    },
    // A parked box is no reference into the IR heap, and a root of a block that a `free` took traps at the recount.
    parked: () => {
        const { heap } = load(0x1_0000)
        const p = heap.alloc(1, 16) >>> 0
        const h = heap.park(BigInt(p))
        heap.recover()
        assertEq(heap.alloc(1, 16) >>> 0, p)
        assertEq(heap.unroot(h), BigInt(p))
        const q = heap.alloc(1, 16) >>> 0
        heap.root(ir(BigInt(q)))
        assertEq(heap.drop(q), 1)
        heap.free(q)
        assert(traps(() => heap.recover()))
    },
    // Large blocks that a program frees, by `free` or by a caught throw's recount, are reused, so the memory stops
    // growing after the first rounds, on both paged heaps; the debug one reuses a freed large block's run in place,
    // with its tag moved on, so the old box traps and the new one reads.
    boundedLarge: () => {
        for (const tagged of [false, true]) {
            const { raw: heap, memory } = load(0x1_0000, tagged)
            /** @type {(r: number) => void} */
            const round = r => {
                const bs = largeSizes(r).map(n => heap.alloc(1, n))
                for (const b of bs) {
                    assertEq(heap.drop(b), 1)
                    heap.free(b)
                }
                heap.enter()
                for (const n of largeSizes(r + 1)) { heap.alloc(1, n) }
                heap.note_throw()
                heap.recover()
            }
            round(0)
            round(1)
            const pages = memory.buffer.byteLength
            for (let r = 2; r < 40; r += 1) { round(r) }
            assertEq(memory.buffer.byteLength, pages, tagged)
            if (tagged) {
                const old = heap.alloc(1, 0x3_0000)
                assertEq(heap.drop(old), 1)
                heap.free(old)
                const fresh = heap.alloc(2, 0x3_0000)
                assertEq(fresh & 0xFFFF_FFFFn, old & 0xFFFF_FFFFn)
                assert(fresh !== old)
                for (const f of [heap.dup, heap.drop, heap.free, heap.check, heap.type_of]) { assert(traps(() => f(old))) }
                assertEq(heap.type_of(fresh), 2)
            }
        }
    },
    // Calls that throw and leave all they made stop growing the memory after the first.
    boundedThrows: () => {
        const { heap, memory } = load(0x1_0000)
        /** @type {(round: number) => void} */
        const call = r => {
            heap.enter()
            for (let i = 0; i < 1_000; i += 1) { heap.alloc(1, (i * 37 + r) % 0x3000) }
            heap.note_throw()
            heap.recover()
        }
        call(0)
        const pages = memory.buffer.byteLength
        for (let r = 1; r < 20; r += 1) { call(r) }
        assertEq(memory.buffer.byteLength, pages)
    },
    // A freed block's tag moves on, so its reuse answers a new token and every call with the old box traps; a box
    // whose address starts no block traps too, and `live` and `type_of` answer as the debug arena's do.
    stale: () => {
        const { raw: heap } = load(0x1_0000, true)
        const old = heap.alloc(7, 16)
        const p = Number(old)
        const large = heap.alloc(7, 0x3000)
        assertEq(`${heap.type_of(old)} ${heap.check(old)} ${heap.live()}`, `7 ${p} 2`)
        assertEq(heap.drop(old), 1)
        heap.free(old)
        const fresh = heap.alloc(9, 16)
        assertEq(fresh, old | 1n << 32n)
        for (const f of [heap.dup, heap.drop, heap.free, heap.check, heap.type_of]) { assert(traps(() => f(old))) }
        assert(traps(() => heap.root(ir(old))))
        for (const b of [old + 8n, old + 0x18n + 0x10n, BigInt(p & ~0xFFFF), large + 0x1_0000n, large + 8n]) {
            assert(traps(() => heap.dup(b)), b)
        }
        heap.unroot(heap.root(ir(fresh)))
        assertEq(`${heap.type_of(fresh)} ${heap.live()}`, '9 2')
        assertEq(heap.drop(large), 1)
        heap.free(large)
        assert(traps(() => heap.check(large)))
        assertEq(heap.live(), 1)
    },
    // A box into the state page or the meta page names no block, even where their words read as a live block's
    // header in a page of class 0 with room past it.
    metadata: () => {
        const { raw: heap, memory } = load(0x1_0000, true)
        const first = Number(heap.alloc(7, 8)) & ~0xFFFF
        const view = new DataView(memory.buffer)
        for (const page of [first - 0x3_0000, first - 0x2_0000, first - 0x1_0000]) {
            const at = page + 0x40
            const end = view.getUint32(page + 4, true)
            const cls = view.getUint32(page + 0xC, true)
            const head = view.getBigUint64(at, true)
            view.setUint32(page + 4, 0xFFFF_0000, true)
            view.setUint32(page + 0xC, 0, true)
            view.setBigUint64(at, 1n, true)
            assert(traps(() => heap.check(BigInt(at + 8))), page)
            view.setUint32(page + 4, end, true)
            view.setUint32(page + 0xC, cls, true)
            view.setBigUint64(at, head, true)
        }
        assertEq(heap.live(), 1)
    },
    // A large block's later pages hold its payload, not a page record: a box into one names no block, whatever
    // the payload reads as.
    continuation: () => {
        const { raw: heap, memory } = load(0x1_0000, true)
        const large = heap.alloc(7, 0x2_0000)
        const page = (Number(large) & ~0xFFFF) + 0x1_0000
        const view = new DataView(memory.buffer)
        view.setUint32(page + 4, 0xFFFF_0000, true)
        view.setUint32(page + 0xC, 0x40, true)
        view.setBigUint64(page + 0x30, 1n, true)
        for (const b of [page + 0x38, page + 0x40]) { assert(traps(() => heap.check(BigInt(b))), b) }
        assertEq(heap.check(large), Number(large))
    },
    // A block retires at its last tag: its 65,536th free leaves it out of its page's free list for good.
    retired: () => {
        const { raw: heap } = load(0x1_0000, true)
        let b = heap.alloc(1, 8)
        for (let i = 0; i < 0xFFFF; i += 1) {
            assertEq(heap.drop(b), 1)
            heap.free(b)
            const next = heap.alloc(1, 8)
            assertEq(next, b + (1n << 32n))
            b = next
        }
        assertEq(heap.drop(b), 1)
        heap.free(b)
        assertEq(heap.alloc(1, 8), (b & 0xFFFF_FFFFn) + 0x10n)
        assert(traps(() => heap.dup(b)))
    },
    // The classes of the IR are the model's: a block of each size takes a slot of its class, in a page of its own.
    classes: () => {
        const { heap, memory } = load(0x1_0000)
        for (let s = 0; s <= 0x2000; s += 8) {
            const p = heap.alloc(1, s) >>> 0
            assertEq(new DataView(memory.buffer).getUint8(p - 4), classOf(round(s)))
        }
    },
    // A count of 0 traps on `dup` and `drop`, and `free` traps on a live block, a second time, and below the first page.
    misuse: () => {
        const { heap } = load(0x1_0000)
        const p = heap.alloc(1, 8) >>> 0
        assert(traps(() => heap.free(p)))
        assertEq(heap.drop(p), 1)
        heap.free(p)
        assert(traps(() => heap.free(p)))
        assert(traps(() => heap.dup(p)))
        assert(traps(() => heap.drop(p)))
        assert(traps(() => heap.dup(4)))
        assert(traps(() => heap.drop(4)))
        assert(traps(() => heap.free(4)))
    },
    // The root table and the call brackets are the arenas': a box goes in and comes back, and a leave needs an enter.
    roots: () => {
        const { heap } = load(0x1_0000)
        const p = heap.alloc(1, 8) >>> 0
        const h = heap.root(ir(BigInt(p)))
        assertEq(heap.unroot(h), ir(BigInt(p)))
        assert(traps(() => heap.unroot(h)))
        heap.enter()
        heap.leave()
        assert(traps(() => heap.leave()))
    },
    // A root takes only a reference into the IR heap: a bare token, a host's box and a NaNVM handle trap on both
    // paged heaps, since the recount would count them where no block's header is (host-held-roots.md, defect C).
    rootRefusesOthers: () => {
        for (const tagged of [false, true]) {
            const { raw: heap } = load(0x1_0000, tagged)
            const t = heap.alloc(1, 8)
            for (const b of [t, 0x7FF6_0000_0000_0006n, 0x7FF7_0000_0000_0012n, DYN_REF | 6n << 48n | t]) {
                assert(traps(() => heap.root(b)), [tagged, b])
            }
            assertEq(heap.unroot(heap.root(ir(t))), ir(t))
        }
    },
    // An abandoned array whose one item is an array on the next page, the only block there: the sweep frees the
    // outer page, then the inner one, which joins the run that the outer page began, and the walk, which had
    // already stepped onto it, passes over it; both pages are reused (host-held-roots.md, defect B).
    sweepJoinsRun: () => {
        for (const tagged of [false, true]) {
            const { raw: heap, memory } = load(0x1_0000, tagged)
            /** The memory's words now: an `alloc` may grow it. @type {() => DataView} */
            const view = () => new DataView(memory.buffer)
            /** An empty array's block, or one of `n` items. @type {(n: number) => bigint} */
            const array = n => {
                const t = heap.alloc(0x60, 16 + 8 * n)
                const p = Number(t & 0xFFFF_FFF8n)
                view().setUint32(p, n, true)
                view().setUint32(p + 4, n, true)
                view().setBigUint64(p + 8, 0n, true)
                return t
            }
            const outer = array(0x7E)
            const inner = array(0x10)
            assertEq((Number(inner) & ~0xFFFF) - (Number(outer) & ~0xFFFF), 0x1_0000)
            view().setBigUint64(Number(outer & 0xFFFF_FFF8n) + 16, ir(inner), true)
            for (let i = 0; i < 0x10; i += 1) { view().setBigUint64(Number(inner & 0xFFFF_FFF8n) + 16 + 8 * i, 0n, true) }
            for (let i = 1; i < 0x7E; i += 1) { view().setBigUint64(Number(outer & 0xFFFF_FFF8n) + 16 + 8 * i, 0n, true) }
            const pages = memory.buffer.byteLength
            heap.enter()
            heap.note_throw()
            heap.recover()
            if (tagged) { assertEq(heap.live(), 0) }
            array(0x7E)
            array(0x10)
            assertEq(memory.buffer.byteLength, pages)
        }
    },
}
