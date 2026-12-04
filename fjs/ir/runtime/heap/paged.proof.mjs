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
 * the model's recount does (H4c); a nested `recover` waits for the outer
 * `leave`, and a clean `leave` frees nothing. Misuse of a count traps,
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
import { check } from '../../check/module.f.js'
import { emit } from '../../wasm/module.f.js'
import { alloc, block, classOf, drop, dup, free, other, recount, record, start } from './model/paged/module.f.js'
import { round } from './model/module.f.js'
import { paged } from './module.f.js'
import { byAddress } from './testlib.mjs'

/** The paged heap's WebAssembly module, compiled once. */
const compiled = new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(paged))))))

/**
 * A paged heap on a memory of one page that may grow to `most`, after
 * `init`: the heap's functions that the proofs call, and the memory.
 *
 * @param {number} most
 */
const load = most => {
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
     * }} Heap
     */
    const memory = new WebAssembly.Memory({ initial: 1, maximum: most })
    const { exports } = new WebAssembly.Instance(compiled, { 'fjs:l0': { memory } })
    const init = /** @type {() => void} */ (exports.init)
    init()
    return { heap: /** @type {Heap} */ (/** @type {unknown} */ (byAddress(exports))), memory }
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
        const { t, count } = assertNotNullish(block(h, p))
        const at = p - p % 0x1_0000
        const r = assertNotNullish(record(h, at))
        assertEq(`${words.getUint32(at + 0xC, true)} ${words.getUint32(at + 8, true)}`, `${r.cls} ${r.used}`)
        assertEq(words.getBigUint64(p - 8, true), BigInt(count) | BigInt(r.cls) << 32n | BigInt(t) << 40n)
        for (let i = 0; i < n; i += 1) { assert(bytes[p + i] === byte(j, i), [p, j, i]) }
    }
}

/** Grows `memory` by `k` pages, where the host lets it, as another allocator does. @type {(memory: WebAssembly.Memory, k: number) => void} */
const growOther = (memory, k) => {
    try { memory.grow(k) } catch { /* a refused growth leaves the memory as it was, as the model says */ }
}

/**
 * Runs `steps` operations from `seed` on a paged heap that may grow to
 * `most` pages, beside the model, caught throws among them where `throws`. Answers how many steps ran before both
 * ran out of memory, or `steps`, how many allocations took an address
 * that a freed block had, and how many blocks a recount freed.
 *
 * @type {(seed: number, steps: number, most: number, throws: boolean) => readonly [ran: number, reused: number, recounted: number]}
 */
const run = (seed, steps, most, throws) => {
    const { heap, memory } = load(most)
    const next = random(seed)
    /** The blocks alive, by address: the index of the block that wrote it, and its size. @type {Map<number, readonly [number, number]>} */
    const live = new Map()
    /** One entry for each owner of a live block. @type {number[]} */
    const owners = []
    /** @type {Set<number>} */
    const freed = new Set()
    let model = assertNotNullish(start(1, most))
    let born = 0
    let reused = 0
    let recounted = 0
    for (let s = 0; s < steps; s += 1) {
        if (throws && owners.length > 0 && next(40) === 0) {
            // a caught throw: the owners that a root keeps stay, and the recount frees what the others held
            const kept = owners.filter(() => next(2) === 0)
            const handles = kept.map(p => heap.root(BigInt(p)))
            heap.enter()
            heap.note_throw()
            heap.recover()
            handles.forEach((h, i) => assertEq(Number(heap.unroot(h)), kept[i]))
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
            const t = next(0x100)
            const expected = alloc(model, t, n)
            if (expected === null) {
                assert(traps(() => heap.alloc(t, n)), [seed, s, n, 'expected out of memory'])
                matches(memory, model, live)
                return [s, reused, recounted]
            }
            const [after, p] = expected
            assertEq(heap.alloc(t, n) >>> 0, p)
            reused += freed.delete(p) ? 1 : 0
            model = after
            fill(memory, born, p, n)
            live.set(p, [born, n])
            owners.push(p)
            born += 1
        } else if (op < 7) {
            const p = owners[next(owners.length)]
            heap.dup(p)
            model = assertNotNullish(dup(model, p))
            owners.push(p)
        } else {
            const i = next(owners.length)
            const p = owners[i]
            owners.splice(i, 1)
            const [after, last] = assertNotNullish(drop(model, p))
            assertEq(heap.drop(p), last ? 1 : 0)
            model = after
            if (last) {
                heap.free(p)
                model = assertNotNullish(free(model, p))
                live.delete(p)
                freed.add(p)
            }
        }
    }
    matches(memory, model, live)
    return [steps, reused, recounted]
}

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
    },
    // A small memory, with no throw to free its blocks, runs out where the model does, after the host refused a chunk and the heap grew by the request.
    outOfMemory: () => {
        for (let seed = 1; seed <= 12; seed += 1) {
            const [ran] = run(seed, 1_500, 60 + seed * 5, false)
            assert(ran < 1_500, [seed, ran])
        }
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
    // A caught throw keeps what a root from before the call names, with a count of its roots, and frees the rest,
    // the roots that the call made included, so the next block of the class takes the freed one's address.
    caughtThrow: () => {
        const { heap, memory } = load(0x1_0000)
        const a = heap.alloc(1, 16) >>> 0
        const ha = heap.root(BigInt(a))
        heap.enter()
        const b = heap.alloc(1, 16) >>> 0
        heap.dup(a)
        const hb = heap.root(BigInt(b))
        heap.note_throw()
        heap.recover()
        assertEq(new DataView(memory.buffer).getUint32(a - 8, true), 1)
        assert(traps(() => heap.unroot(hb)))
        assertEq(heap.alloc(1, 16) >>> 0, b)
        assertEq(heap.unroot(ha), BigInt(a))
    },
    // A clean `leave` frees nothing; a nested `recover` frees nothing either, and the outer `leave` recounts.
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
        // both freed, the page holds no block, and the next blocks take it from its start again
        assertEq(heap.alloc(1, 16) >>> 0, x)
        assertEq(heap.alloc(1, 16) >>> 0, y)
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
        heap.root(BigInt(q))
        assertEq(heap.drop(q), 1)
        heap.free(q)
        assert(traps(() => heap.recover()))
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
        const h = heap.root(BigInt(p))
        assertEq(heap.unroot(h), BigInt(p))
        assert(traps(() => heap.unroot(h)))
        heap.enter()
        heap.leave()
        assert(traps(() => heap.leave()))
    },
}
