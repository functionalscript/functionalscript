/**
 * Proofs of the paged heap's model: the classes and their sizes, the pages
 * that a class takes and leaves, the runs of pages that hold no block,
 * large blocks, how the memory grows
 * and runs out, and the counts.
 *
 * @import { Paged } from '../types.ts'
 */

import { assertEq, assertNotNullish } from '../../../../../asserts/module.f.js'
import { repeat } from '../../../../../types/array/repeat/module.f.js'
import { alloc, block, classOf, classSize, drop, dup, free, largeClass, none, other, recount, record, start } from './module.f.js'

/** The heap and the address of a block that fits. @type {(h: Paged, n: number) => readonly [Paged, number]} */
const allocated = (h, n) => assertNotNullish(alloc(h, 1, n))

/** The heap with a block of each of `ns` bytes, in order, and their addresses. @type {(h: Paged, ns: readonly number[]) => readonly [Paged, readonly number[]]} */
const all = (h, ns) => ns.reduce(([g, ps], n) => { const [g1, x] = allocated(g, n); return [g1, [...ps, x]] }, /** @type {readonly [Paged, readonly number[]]} */ ([h, []]))

/** The heap after a `drop` that releases `p` and the `free` of it. @type {(h: Paged, p: number) => Paged} */
const released = (h, p) => {
    const [d, last] = assertNotNullish(drop(h, p))
    assertEq(last, true)
    return assertNotNullish(free(d, p))
}

/** A new heap in a memory of one page that may grow to `most`. @type {(most: number) => Paged} */
const started = most => assertNotNullish(start(1, most))

export const proof = {
    // each class holds the sizes above the one before it, up to its own, and its own size is its largest
    classes: () => {
        /** @type {(k: number) => readonly number[]} */
        const upTo = k => k === 0 ? [] : [...upTo(k - 1), classSize(k - 1)]
        const sizes = upTo(40)
        assertEq(sizes.join(), '8,16,24,32,40,48,56,64,72,80,88,96,104,112,120,128,160,192,224,256,320,384,448,512,640,768,896,1024,1280,1536,1792,2048,2560,3072,3584,4096,5120,6144,7168,8192')
        for (let c = 0; c < 40; c += 1) {
            assertEq(classOf(sizes[Number(c)]), c)
            assertEq(c === 0 ? 0 : classOf(sizes[Number(c - 1)] + 8), c)
        }
    },
    start: () => {
        const h = started(0x1_0000)
        assertEq(`${h.pages} ${h.state} ${h.bump} ${h.end} ${h.current}`, '3 65536 196608 196608 0')
        assertEq(start(1, 2), null)
        assertEq(start(0xFFFE, 0x1_0000), null)
    },
    // the first block grows the memory by a chunk, a new region whose first page is class 1's
    first: () => {
        const [h, p] = allocated(started(0x1_0000), 10)
        assertEq(`${h.pages} ${h.current} ${h.first} ${p}`, '19 196608 196608 196664')
        assertEq(assertNotNullish(record(h, 0x3_0000)).cls, 1)
        assertEq(h.lists[1].join(), '196608')
        const [h1, q] = allocated(h, 16)
        assertEq(q, p + 24)
        assertEq(`${assertNotNullish(record(h1, 0x3_0000)).used} ${h1.pages}`, '2 19')
    },
    // a freed block is the next of its class, and a page with no block left becomes a run of pages that hold no block, which another class takes
    reuse: () => {
        const [h, p] = allocated(started(0x1_0000), 0x90)
        const [h1, q] = allocated(h, 0x90)
        const [h2, r] = allocated(released(h1, p), 0x98)
        assertEq(r, p)
        const h3 = released(released(h2, q), r)
        assertEq(`${h3.runs.join(' ')} ${h3.lists[16].length} ${assertNotNullish(record(h3, 0x3_0000)).cls === none}`, '196608,1 0 true')
        const [h4, s] = allocated(h3, 0x100)
        assertEq(`${s} ${assertNotNullish(record(h4, 0x3_0000)).cls} ${h4.runs.length}`, '196664 19 0')
    },
    // a block of 128 bytes or less comes back from its class's own list, the last freed first, while its page counts it,
    // and past 4,096 of them a freed block goes to its page's free list
    cached: () => {
        const [h, p] = allocated(started(0x1_0000), 10)
        const [h1, q] = allocated(h, 16)
        const h2 = released(released(h1, p), q)
        assertEq(`${h2.cached[1].join()} ${assertNotNullish(record(h2, 0x3_0000)).used} ${h2.runs.length}`, `${q},${p} 2 0`)
        const [h3, r] = allocated(h2, 9)
        const [h4, s] = allocated(h3, 9)
        assertEq(`${r} ${s} ${h4.cached[1].length}`, `${q} ${p} 0`)
        const full = { ...h4, cached: h4.cached.map((l, c) => c === 1 ? repeat(/** @type {number} */ (0x1000))(8) : l) }
        const h5 = released(full, p)
        assertEq(`${h5.cached[1].length} ${assertNotNullish(record(h5, 0x3_0000)).free.join()}`, `4096 ${p - 8}`)
    },
    // a page that its blocks fill leaves its class's list, and a free puts it back first
    full: () => {
        /** @type {(h: Paged, k: number, ps: readonly number[]) => readonly [Paged, readonly number[]]} */
        const fill = (h, k, ps) => {
            if (k === 0) { return [h, ps] }
            const [h1, p] = allocated(h, 0x2000)
            return fill(h1, k - 1, [...ps, p])
        }
        const [h, ps] = fill(started(0x1_0000), 7, [])
        assertEq(h.lists[39].length, 0)
        const [h1, p] = allocated(h, 0x2000)
        assertEq(`${p - ps[0]} ${h1.lists[39].join()}`, '65536 262144')
        const h2 = released(h1, ps[1])
        assertEq(h2.lists[39].join(), '196608,262144')
        const [, q] = allocated(h2, 0x1F00)
        assertEq(q, ps[1])
    },
    // a block above 8 KiB takes whole pages, which join the runs of pages that hold no block when freed, and a later
    // block takes the last pages of the first run that has as many
    large: () => {
        const [h, p] = allocated(started(0x1_0000), 0x2001)
        assertEq(`${p} ${assertNotNullish(record(h, 0x3_0000)).cls === largeClass} ${assertNotNullish(record(h, 0x3_0000)).run}`, '196664 true 1')
        const [h1, q] = allocated(h, 0x1_0000)
        assertEq(`${q} ${assertNotNullish(record(h1, 0x4_0000)).run}`, '262200 2')
        const h2 = released(h1, q)
        assertEq(h2.runs.join(' '), '262144,2')
        const h3 = released(h2, p)
        assertEq(h3.runs.join(' '), '196608,3')
        const [h4, r] = allocated(h3, 0x1_8000)
        assertEq(`${r} ${h4.runs.join(' ')}`, '262200 196608,1')
        const [h5, s] = allocated(h4, 8)
        assertEq(`${s} ${h5.runs.length}`, '196664 0')
        assertEq(alloc(h2, 1, 0xFFFF_0000), null)
    },
    // a run joins the run before it and the run after it where they touch
    joins: () => {
        const [h, p] = allocated(started(0x1_0000), 0x2001)
        const [h1, q] = allocated(h, 0x2001)
        const [h2, r] = allocated(h1, 0x2001)
        const h3 = released(h2, r)
        const h4 = released(h3, p)
        assertEq(h4.runs.join(' '), '196608,1 327680,1')
        assertEq(released(h4, q).runs.join(' '), '196608,3')
    },
    // a run that is too short is passed over, and a longer one gives its last pages
    firstFit: () => {
        const [h, p] = allocated(started(0x1_0000), 0x2001)
        const [h1] = allocated(h, 0x2001)
        const [h2, q] = allocated(h1, 0x2_0000)
        const h3 = released(released(h2, p), q)
        assertEq(h3.runs.join(' '), '196608,1 327680,3')
        const [h4, r] = allocated(h3, 0x1_0000)
        assertEq(`${r} ${h4.runs.join(' ')}`, '393272 196608,1 327680,1')
    },
    // pages that follow the current region extend it; elsewhere they start a new one, and the pages left become a run
    regions: () => {
        const [h] = allocated(started(0x1_0000), 0x10_0000 - 0x40)
        assertEq(`${h.pages} ${h.bump} ${h.end}`, '19 1245184 1245184')
        const [h1, p] = allocated(h, 8)
        assertEq(`${h1.pages} ${h1.current} ${p}`, '35 196608 1245240')
        const [h2, q] = allocated(other(h1, 1), 0x10_0000)
        assertEq(`${h2.pages} ${h2.current} ${h2.first} ${q} ${h2.runs.join(' ')}`, '53 2359296 196608 2359352 1310720,15')
    },
    // a refused chunk grows by the request alone, near the last page a chunk is the request, and a refused request or
    // pages past the last run out
    outOfMemory: () => {
        const [h, p] = allocated(started(5), 8)
        assertEq(`${h.pages} ${p}`, '4 196664')
        const [h1, q] = assertNotNullish(alloc(assertNotNullish(start(0xFFF0, 0x1_0000)), 1, 8))
        assertEq(`${h1.pages} ${q}`, '65523 4294049848')
        assertEq(alloc(started(3), 1, 8), null)
        assertEq(alloc(assertNotNullish(start(0xFFE0, 0x1_0000)), 1, 0x1D_0001), null)
        assertEq(other(started(3), 1).pages, 3)
        assertEq(other(started(5), 1).pages, 4)
    },
    // the recount gives each block a count of the roots that name it and frees the rest in address order, so the
    // later of two freed blocks of a page is its free list's first
    recount: () => {
        const [h, p] = allocated(started(0x1_0000), 0x90)
        const [h1, q] = allocated(h, 0x90)
        const [h2, r] = allocated(h1, 0x90)
        const [h3, s] = allocated(h2, 0x2001)
        const h4 = assertNotNullish(dup(assertNotNullish(dup(h3, q)), q))
        const h5 = assertNotNullish(recount(h4, [q, q]))
        assertEq(`${assertNotNullish(block(h5, q)).count} ${[p, r, s].map(x => assertNotNullish(block(h5, x)).freed).join()}`, '2 true,true,true')
        assertEq(`${assertNotNullish(record(h5, 0x3_0000)).free.join()} ${h5.runs.join(' ')}`, `${r - 8},${p - 8} 262144,1`)
        const h6 = assertNotNullish(recount(h5, []))
        assertEq(`${h6.runs.join(' ')} ${h6.lists[16].length}`, '196608,2 0')
        assertEq(recount(h5, [p]), null)
        assertEq(recount(h5, [8, q]), null)
        // a block past 1 MB is still after one below it
        const [g, x] = allocated(started(0x1_0000), 0x10_0000 - 0x40)
        const [g1, y] = allocated(g, 0x90)
        const g2 = assertNotNullish(recount(g1, [x, y]))
        assertEq(`${y} ${assertNotNullish(block(g2, y)).count} ${assertNotNullish(recount(g2, [])).runs.join(' ')}`, '1245240 1 196608,17')
    },
    // the debug paged heap moves a freed block's tag on, keeps an empty page with its class and a freed large block's
    // run whole, out of the runs, and retires a block at its last tag
    tagged: () => {
        const h = assertNotNullish(start(1, 0x1_0000, true))
        const [h1, p] = allocated(h, 10)
        const [h2, q] = allocated(released(h1, p), 0x2001)
        const h3 = released(h2, q)
        assertEq(`${assertNotNullish(block(h3, p)).tag} ${assertNotNullish(block(h3, q)).tag} ${h3.runs.length} ${h3.lists[1].join()}`, '1 1 0 262144')
        const [h4, r] = allocated(h3, 10)
        assertEq(`${r} ${assertNotNullish(block(h4, r)).tag}`, `${p} 1`)
        // a freed large block's run is reused in place, with its tag, by the next large block that fits in it
        const [h5, q1] = allocated(h3, 0x2001)
        assertEq(`${q1} ${assertNotNullish(block(h5, q1)).tag} ${h5.freedLarge.length} ${h5.pages}`, `${q} 1 0 ${h3.pages}`)
        let g = h4
        for (let i = 1; i < 0xFFFF; i += 1) {
            const [g1] = allocated(released(g, p), 10)
            g = g1
        }
        assertEq(assertNotNullish(block(g, p)).tag, 0xFFFF)
        const g2 = released(g, p)
        assertEq(`${assertNotNullish(block(g2, p)).retired} ${assertNotNullish(record(g2, 0x4_0000)).free.length}`, 'true 0')
        const [, s] = allocated(g2, 10)
        assertEq(s, p + 24)
        // a page that its blocks fill leaves its class's list, and a free puts it back
        /** @type {(h: Paged, k: number, ps: readonly number[]) => readonly [Paged, readonly number[]]} */
        const fill = (h, k, ps) => {
            if (k === 0) { return [h, ps] }
            const [h1, x] = allocated(h, 0x2000)
            return fill(h1, k - 1, [...ps, x])
        }
        const [f, xs] = fill(assertNotNullish(start(1, 0x1_0000, true)), 7, [])
        assertEq(`${f.lists[39].length} ${released(f, xs[0]).lists[39].join()}`, '0 262144')
    },
    // the debug paged heap reuses the freed large run with the fewest pages that fit, the first freed among them
    // where they tie, and keeps its length; one that has too few pages stays in the list
    taggedLarge: () => {
        const [h, [a, b, c, d]] = all(assertNotNullish(start(1, 0x1_0000, true)), [0x3_0000, 0x1_0000, 0x2_0000, 0x1_0000])
        const h1 = [d, a, c, b].reduce(released, h)
        const [h2, x] = allocated(h1, 0x8000)
        const [h3, y] = allocated(h2, 0x1_8000)
        const [h4, z] = allocated(h3, 0x2_8000)
        // 4, 2, 3 and 2 pages, freed as d, a, c, b, so the list is b, c, a, d: b is the first of the two runs of 2
        assertEq(`${x === b} ${y === d} ${z === c} ${h4.freedLarge.join() === `${a - 0x38}`} ${assertNotNullish(record(h4, a - 0x38)).run} ${h4.pages === h.pages}`, 'true true true true 4 true')
        // 5 pages: a's 4 are too few, so it stays in the list and the block takes new pages
        const [h5, w] = allocated(h4, 0x4_0000)
        assertEq(`${h5.freedLarge.join() === `${a - 0x38}`} ${w > a}`, 'true true')
    },
    counts: () => {
        const [h, p] = allocated(started(0x1_0000), 8)
        const h1 = assertNotNullish(dup(h, p))
        assertEq(assertNotNullish(block(h1, p)).count, 2)
        const [h2, last] = assertNotNullish(drop(h1, p))
        assertEq(`${last} ${free(h2, p)}`, 'false null')
        const h3 = released(h2, p)
        assertEq(`${dup(h3, p)} ${drop(h3, p)} ${free(h3, p)} ${dup(h3, 8)} ${drop(h3, 8)} ${free(h3, 8)}`, 'null null null null null null')
    },
}
