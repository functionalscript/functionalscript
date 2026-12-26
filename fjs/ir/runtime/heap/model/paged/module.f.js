/**
 * A plain FunctionalScript model of the IR heap's paged size classes
 * ([heap.md](../../../../../../doc/sasha-gil/ir/heap.md#paged-size-classes-the-production-heap),
 * H4b of [h4.md](../../../../../../doc/sasha-gil/ir/h4.md)), which the
 * host proof runs beside the heap's WASM on the same operations: every
 * address that the heap answers must be the model's, and so must every
 * count, every page's class and the memory's size.
 *
 * - **`start`** is `init`: two pages, the state's and the meta page, and no
 *   page for blocks yet, so the first `alloc` grows the memory.
 * - **A block of 8 KiB or less** takes a slot of its size class: from the
 *   free list of the first page of the class's list, or the next slot that
 *   no block of that page has had. A class with no page takes the last page
 *   of the first run, or the next page that no class has had. A page that a block
 *   fills leaves its class's list.
 * - **A larger block** takes the last pages of the first run that has as
 *   many, or pages that no class has had, and its first page's record holds the run's length.
 * - **A freed block of 128 bytes or less** goes first in its class's own
 *   list, up to 4,096 of them, which the next block of the class takes
 *   from before it looks at a page; its page counts it all the while. The
 *   debug heap keeps no such lists.
 * - **`free`** else puts a block first in its page's free list; a page that
 *   holds no block then becomes a run, and a page that was full goes first
 *   in its class's list. A large block's pages become a run. Runs are in
 *   address order, and a run joins its neighbours where they touch.
 * - **The debug heap** (`tagged`) moves a freed block's tag on, keeps a
 *   page that empties with its class, and puts a freed large block's run
 *   first in a list of its own, whole: a larger block takes the run with
 *   the fewest pages that fit, the first in the list among those, before
 *   it looks at the runs, and its header keeps its place and its tag.
 * - **The memory grows** as the arenas' does: by 16 pages, or by the
 *   request where it is more or a chunk would end past the last page, or
 *   by the request alone where the host refuses a chunk. Pages that follow
 *   the current region extend it; elsewhere they start a new region, and
 *   the pages left in the old one become a run.
 *
 * @module
 *
 * @import { Paged, PagedBlock, PagedPage } from '../types.ts'
 */

import { fold } from '../../../../../types/list/module.f.js'
import { at as entryAt, empty, entries, setReplace } from '../../../../../types/ordered_map/module.f.js'
import { repeat } from '../../../../../types/array/repeat/module.f.js'
import { round } from '../module.f.js'

/** The bytes of a page. */
const page = /** @type {const} */ (0x1_0000)

/** The page at which the heap's last region must end: no byte of it is past `0xFFFF_0000`. */
const lastPage = /** @type {const} */ (0xFFFF)

/** The pages that the memory grows by at least: 1 MiB. */
const chunk = /** @type {const} */ (16)

/** The bytes of a page's record, before its first slot. */
const pageHeader = /** @type {const} */ (0x30)

/** The most bytes that a size class holds. */
const largest = /** @type {const} */ (0x2000)

/** The classes, the first ones, that keep a list of freed blocks of their own. */
const cachedClasses = /** @type {const} */ (16)

/** The most blocks in a class's own list of freed blocks. */
const cachedMost = /** @type {const} */ (0x1000)

/** The class byte of a large run's first page. */
export const largeClass = /** @type {const} */ (0x40)

/** The class byte of a run's first page. */
export const none = /** @type {const} */ (0xFF)

/**
 * The size class of a block of `s` bytes, rounded to 8, at most
 * {@link largest}: 8 to 128 bytes in steps of 8, then 4 classes for each
 * doubling.
 *
 * @type {(s: number) => number}
 */
export const classOf = s => {
    if (s <= 0x80) { return s <= 8 ? 0 : s / 8 - 1 }
    /** The class among the four of the doubling that ends at `top`, whose first is `first`. @type {(top: number, first: number, shift: number) => number} */
    const within = (top, first, shift) => s <= top ? first + ((s - top / 2 - 1) >> shift) : within(top * 2, first + 4, shift + 1)
    return within(0x100, 16, 5)
}

/** The bytes that a block of class `c` holds. @type {(c: number) => number} */
export const classSize = c => {
    if (c < 16) { return (c + 1) * 8 }
    const k = c - 16
    const base = 0x80 << (k >> 2)
    return base + ((k & 3) + 1) * (base >> 2)
}

/**
 * The memory of `pages` pages, of which the host lets `most`, grown by `k`
 * pages: the size before, or `null` where the host refuses.
 *
 * @type {(pages: number, most: number, k: number) => number | null}
 */
const grow = (pages, most, k) => pages + k <= most ? pages : null

/**
 * The paged heap that `init` makes in a memory of `pages` pages, which the
 * host lets grow to `most`, or `null` where the memory cannot grow by two
 * pages before the last (the state and meta pages); with `tagged`, the
 * debug paged heap (H4d), whose third page is its page map.
 *
 * @type {(pages: number, most: number, tagged?: boolean) => Paged | null}
 */
export const start = (pages, most, tagged = false) => {
    const own = tagged ? 3 : 2
    const g = grow(pages, most, own)
    if (g === null || g + own > lastPage) { return null }
    const state = g * page
    return {
        pages: pages + own,
        most,
        state,
        bump: state + own * page,
        end: state + own * page,
        current: 0,
        first: 0,
        runs: [],
        lists: repeat(40)(/** @type {readonly number[]} */ ([])),
        cached: repeat(tagged ? 0 : cachedClasses)(/** @type {readonly number[]} */ ([])),
        records: empty,
        blocks: empty,
        tagged,
        freedLarge: [],
    }
}

/** The record of the page at `at`, or `null` where no page was taken there. @type {(h: Paged, at: number) => PagedPage | null} */
export const record = (h, at) => entryAt(`${at}`)(h.records)

/** The heap where the page at `at` has the record `r`. @type {(h: Paged, at: number, r: PagedPage) => Paged} */
const withRecord = (h, at, r) => ({ ...h, records: setReplace(`${at}`)(r)(h.records) })

/** The block at `p`, or `null` where none was. @type {(h: Paged, p: number) => PagedBlock | null} */
export const block = (h, p) => entryAt(`${p}`)(h.blocks)

/** The heap where the block at `p` is `b`. @type {(h: Paged, p: number, b: PagedBlock) => Paged} */
const withBlock = (h, p, b) => ({ ...h, blocks: setReplace(`${p}`)(b)(h.blocks) })

/** The heap where class `c`'s list is `list`. @type {(h: Paged, c: number, list: readonly number[]) => Paged} */
const withList = (h, c, list) => ({ ...h, lists: h.lists.map((l, k) => k === c ? list : l) })

/** The heap where class `c`'s own list of freed blocks is `list`. @type {(h: Paged, c: number, list: readonly number[]) => Paged} */
const withCached = (h, c, list) => ({ ...h, cached: h.cached.map((l, k) => k === c ? list : l) })

/**
 * The heap where the run of `k` pages from `at` holds no block: among the
 * runs, in address order, joined with the run before and the run after
 * where they touch. Its first page's record says it holds no block.
 *
 * @type {(h: Paged, at: number, k: number) => Paged}
 */
const insertRun = (h, at, k) => {
    const h1 = withRecord(h, at, { cls: none, free: [], bump: 0, used: 0, run: 0 })
    const i = h1.runs.findIndex(([start]) => start > at)
    const before = i === -1 ? h1.runs : h1.runs.slice(0, i)
    const after = i === -1 ? [] : h1.runs.slice(i)
    const [cur] = after
    const joins = cur !== undefined && at + k * page === cur[0]
    const run = /** @type {const} */ ([at, joins ? k + cur[1] : k])
    const rest = joins ? after.slice(1) : after
    const prev = before[Number(before.length - 1)]
    return prev !== undefined && prev[0] + prev[1] * page === at
        ? { ...h1, runs: [...before.slice(0, -1), [prev[0], prev[1] + run[1]], ...rest] }
        : { ...h1, runs: [...before, run, ...rest] }
}

/**
 * The last `k` pages of the first run of pages that hold no block that has
 * as many, and where they start, or `null` where none has.
 *
 * @type {(h: Paged, k: number) => readonly [Paged, number] | null}
 */
const takeRun = (h, k) => {
    const i = h.runs.findIndex(([, len]) => len >= k)
    if (i === -1) { return null }
    const [start, len] = h.runs[Number(i)]
    return len === k
        ? [{ ...h, runs: h.runs.filter((_, j) => j !== i) }, start]
        : [{ ...h, runs: h.runs.map((r, j) => j === i ? [start, len - k] : r) }, start + (len - k) * page]
}

/**
 * The heap after the memory grew by `c` pages from page `g` on, or `null`
 * where they reach past the last page.
 *
 * @type {(h: Paged, g: number, c: number) => Paged | null}
 */
const region = (h, g, c) => {
    const last = g + c
    if (g >= lastPage || last > lastPage) { return null }
    const at = g * page
    const stop = last * page
    if (h.current !== 0 && at === h.end) { return { ...h, end: stop } }
    const left = h.bump < h.end ? insertRun(h, h.bump, (h.end - h.bump) / page) : h
    return { ...left, current: at, first: h.first === 0 ? at : h.first, bump: at, end: stop }
}

/**
 * The heap after the memory grew for `k` pages in a row, or `null` where
 * the host refuses or the pages reach past the last.
 *
 * @type {(h: Paged, k: number) => Paged | null}
 */
const grown = (h, k) => {
    const c = k < chunk && h.pages + chunk <= lastPage ? chunk : k
    const g = grow(h.pages, h.most, c)
    if (g !== null) { return region({ ...h, pages: h.pages + c }, g, c) }
    const e = grow(h.pages, h.most, k)
    return e === null ? null : region({ ...h, pages: h.pages + k }, e, k)
}

/**
 * `k` pages in a row that no class has had, and where they start, or `null`
 * where the memory runs out.
 *
 * @type {(h: Paged, k: number) => readonly [Paged, number] | null}
 */
const pages = (h, k) => {
    if (h.bump + k * page <= h.end) { return [{ ...h, bump: h.bump + k * page }, h.bump] }
    const g = grown(h, k)
    return g === null ? null : pages(g, k)
}

/**
 * A page for class `c`: the last page of the first run, or a page that no class has had,
 * first in the class's list.
 *
 * @type {(h: Paged, c: number) => readonly [Paged, number] | null}
 */
const fresh = (h, c) => {
    const taken = takeRun(h, 1) ?? pages(h, 1)
    if (taken === null) { return null }
    const [h1, at] = taken
    const h2 = withRecord(h1, at, { cls: c, free: [], bump: at + pageHeader, used: 0, run: 0 })
    return [withList(h2, c, [at, ...h2.lists[Number(c)]]), at]
}

/**
 * The debug heap without the run of the freed large block with the fewest
 * pages that are `k` or more, the first in the list among those, and its
 * first page, or `null` where none has as many. A run of `k` pages is the
 * first of the fewest.
 *
 * @type {(h: Paged, k: number) => readonly [Paged, number] | null}
 */
const takeFreed = (h, k) => {
    /** @type {(at: number) => number} */
    const length = at => /** @type {PagedPage} */ (record(h, at)).run
    /** @type {(best: number | null, at: number) => number | null} */
    const better = (best, at) => length(at) < k || (best !== null && length(best) <= length(at)) ? best : at
    const best = h.freedLarge.reduce(better, /** @type {number | null} */ (null))
    return best === null ? null : [{ ...h, freedLarge: h.freedLarge.filter(x => x !== best) }, best]
}

/**
 * The heap with a new block of `n` bytes for an object of type `t`, with a
 * count of 1, and the block's address, or `null` where the memory runs
 * out.
 *
 * @type {(h: Paged, t: number, n: number) => readonly [Paged, number] | null}
 */
export const alloc = (h, t, n) => {
    const s = round(n)
    if (s > largest) {
        const bytes = s + pageHeader + 8 + page - 1
        const k = (bytes - bytes % page) / page
        if (k > lastPage) { return null }
        const reused = h.tagged ? takeFreed(h, k) : null
        if (reused !== null) {
            const [h0, at] = reused
            const p = at + pageHeader + 8
            const r = /** @type {PagedPage} */ (record(h0, at))
            const b = /** @type {PagedBlock} */ (block(h0, p))
            return [withBlock(withRecord(h0, at, { ...r, used: 1 }), p, { t, count: 1, freed: false, tag: b.tag }), p]
        }
        const r = takeRun(h, k) ?? pages(h, k)
        if (r === null) { return null }
        const [h1, at] = r
        const p = at + pageHeader + 8
        return [withBlock(withRecord(h1, at, { cls: largeClass, free: [], bump: 0, used: 1, run: k }), p, { t, count: 1, freed: false, tag: 0 }), p]
    }
    const c = classOf(s)
    const [last, ...others] = h.cached[Number(c)] ?? []
    if (last !== undefined) { return [withBlock(withCached(h, c, others), last, { t, count: 1, freed: false, tag: 0 }), last] }
    const [head] = h.lists[Number(c)]
    const f = head === undefined ? fresh(h, c) : /** @type {const} */ ([h, head])
    if (f === null) { return null }
    const [h1, at] = f
    const r = /** @type {PagedPage} */ (record(h1, at))
    const slot = classSize(c) + 8
    const [first, ...rest] = r.free
    const [slotAt, r1] = first === undefined ? [r.bump, { ...r, bump: r.bump + slot }] : [first, { ...r, free: rest }]
    const r2 = { ...r1, used: r1.used + 1 }
    const full = r2.free.length === 0 && at + page < r2.bump + slot
    const h2 = withRecord(h1, at, r2)
    const h3 = full ? withList(h2, c, h2.lists[Number(c)].filter(x => x !== at)) : h2
    const p = slotAt + 8
    // a slot keeps its tag, which a free moved on, and a slot that no block has had holds 0
    return [withBlock(h3, p, { t, count: 1, freed: false, tag: block(h, p)?.tag ?? 0 }), p]
}

/**
 * The heap after another allocator grew the memory by `k` pages, or as it
 * was where the host refused.
 *
 * @type {(h: Paged, k: number) => Paged}
 */
export const other = (h, k) => grow(h.pages, h.most, k) === null ? h : { ...h, pages: h.pages + k }

/**
 * The heap after a `dup` of `p`, or `null` where no block is at `p` or its
 * count is 0.
 *
 * @type {(h: Paged, p: number) => Paged | null}
 */
export const dup = (h, p) => {
    const b = block(h, p)
    return b === null || b.count === 0 ? null : withBlock(h, p, { ...b, count: b.count + 1 })
}

/**
 * The heap after a `drop` of `p`, and whether its count reached 0, or
 * `null` where no block is at `p` or its count is 0.
 *
 * @type {(h: Paged, p: number) => readonly [Paged, boolean] | null}
 */
export const drop = (h, p) => {
    const b = block(h, p)
    return b === null || b.count === 0 ? null : [withBlock(h, p, { ...b, count: b.count - 1 }), b.count === 1]
}

/**
 * The heap after a `free` of `p`, or `null` where no block is at `p`, its
 * count is above 0, or a `free` took it before.
 *
 * @type {(h: Paged, p: number) => Paged | null}
 */
export const free = (h, p) => {
    const b = block(h, p)
    if (b === null || b.count !== 0 || b.freed) { return null }
    const at = p - p % page
    const r = /** @type {PagedPage} */ (record(h, at))
    if (h.tagged) {
        // the tag moves on, or the block retires at the last; a large block's run goes first in the list of freed large
        // blocks, where its header stays, and an empty page stays with its class
        if (b.tag === 0xFFFF) { return withBlock(h, p, { ...b, freed: true, retired: true }) }
        const h0 = withBlock(h, p, { ...b, freed: true, tag: b.tag + 1 })
        if (r.cls === largeClass) { return { ...h0, freedLarge: [at, ...h0.freedLarge] } }
        const r1 = { ...r, free: [p - 8, ...r.free], used: r.used - 1 }
        const listed = h0.lists[Number(r.cls)].includes(at)
        const h1 = withRecord(h0, at, r1)
        return listed ? h1 : withList(h1, r.cls, [at, ...h1.lists[Number(r.cls)]])
    }
    const h0 = withBlock(h, p, { ...b, freed: true })
    if (r.cls === largeClass) { return insertRun(h0, at, r.run) }
    const held = h0.cached[Number(r.cls)]
    if (held !== undefined && held.length < cachedMost) { return withCached(h0, r.cls, [p, ...held]) }
    const listed = h0.lists[Number(r.cls)].includes(at)
    const r1 = { ...r, free: [p - 8, ...r.free], used: r.used - 1 }
    const h1 = withRecord(h0, at, r1)
    // a page holds 7 blocks or more, so the free of one of its blocks put it back in its class's list before the last
    if (r1.used === 0) { return insertRun(withList(h1, r.cls, h1.lists[Number(r.cls)].filter(x => x !== at)), at, 1) }
    return listed ? h1 : withList(h1, r.cls, [at, ...h1.lists[Number(r.cls)]])
}

/** `xs`, in increasing order, with `x` in its place. @type {(xs: readonly number[], x: number) => readonly number[]} */
const inserted = (xs, x) => {
    const i = xs.findIndex(y => y > x)
    return i === -1 ? [...xs, x] : [...xs.slice(0, i), x, ...xs.slice(i)]
}

/**
 * The heap after the recount from the roots that a `recover` runs once no
 * call is left (H4c): every block that no `free` took gets the count of
 * the entries of `roots`, the address of each box that `root` keeps, that
 * name it, and then each whose count is 0 is freed, in address order, as
 * the walk of the heap's regions and pages meets it. `null` where a root
 * names no block, or one that a `free` took.
 *
 * @type {(h: Paged, roots: readonly number[]) => Paged | null}
 */
export const recount = (h, roots) => {
    /** @type {(e: readonly [string, PagedBlock]) => (xs: readonly number[]) => readonly number[]} */
    const add = ([k, b]) => xs => b.freed ? xs : inserted(xs, Number(k))
    const live = fold(add)(/** @type {readonly number[]} */ ([]))(entries(h.blocks))
    /** @type {(p: number) => (h: Paged) => Paged} */
    const zero = p => g => withBlock(g, p, { .../** @type {PagedBlock} */ (block(g, p)), count: 0 })
    /** @type {(p: number) => (h: Paged | null) => Paged | null} */
    const mark = p => g => {
        if (g === null) { return null }
        const b = block(g, p)
        return b === null || b.freed ? null : withBlock(g, p, { ...b, count: b.count + 1 })
    }
    const marked = fold(mark)(/** @type {Paged | null} */ (fold(zero)(h)(live)))(roots)
    if (marked === null) { return null }
    /** @type {(p: number) => (h: Paged) => Paged} */
    const sweep = p => g => /** @type {PagedBlock} */ (block(g, p)).count === 0 ? /** @type {Paged} */ (free(g, p)) : g
    return fold(sweep)(marked)(live)
}
