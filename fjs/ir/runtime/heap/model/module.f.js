/**
 * A plain FunctionalScript model of the IR heap's bump arena
 * ([heap.md](../../../../../doc/sasha-gil/ir/heap.md#how-misuse-and-leaks-are-caught)),
 * which the host proof runs beside the arena's WASM on the same
 * operations: every address that the arena answers must be the model's,
 * and in debug every count. It keeps what the arena keeps in its state
 * words, and the memory's size in pages, which the arena reads by growing
 * it. H4a adds depth/pending, a meta page with the root table, and a
 * 16-byte walk header on later regions.
 *
 * - **`start`** is `init`: it grows the memory by two pages (six in
 *   debug), where the state words come first and the first region's
 *   blocks start 16 bytes in; the meta / root table lives on the last
 *   init page.
 * - **`alloc`** rounds a size up to 8 bytes and moves the pointer past the
 *   block. Where the region is full, the memory grows by the larger of the
 *   request and 16 pages, or by the request alone where the host refuses
 *   that. New pages that follow the region extend it; elsewhere they start
 *   a new region with a 16-byte header (blocks at `at+0x10`), and the old
 *   one's tail is left.
 * - **`root` / `park` / `unroot`**: one slot table; `root` admits boxes
 *   whose bits 32–47 are 0; `park` admits any non-zero opaque box; each
 *   admission stamps a monotonic admit id.
 * - **`enter` / `leave` / `noteThrow` / `recover`**: depth, pending, and an admit birth
 *   mark stack (NaNVM `free_born` shape); no recount body.
 *
 * @module
 *
 * @import { Arena, Block, Counted, RootSlot } from './types.ts'
 */

import { fold } from '../../../../types/list/module.f.js'
import { at as entryAt, empty, entries, setReplace } from '../../../../types/ordered_map/module.f.js'

/** The bytes of a page. */
const page = /** @type {const} */ (0x1_0000)

/** The page at which the arena's last region must end: no byte of the arena is past `0xFFFF_0000`. */
const lastPage = /** @type {const} */ (0xFFFF)

/** The pages that a full region asks for at least: 1 MiB. */
const chunk = /** @type {const} */ (16)

/** The bytes that the debug arena keeps before each block: the size word, then the header. */
const header = /** @type {const} */ (16)

/** The pages that the release arena's `init` takes: the state's, and one for meta/roots. */
const releasePages = /** @type {const} */ (2)

/** The pages that the debug arena's `init` takes: the state's, four for the directory, one for meta. */
const countedPages = /** @type {const} */ (6)

/** The bytes of a page's bitmap of block starts, which the debug arena keeps in the tail of the page's region. */
const bitmap = /** @type {const} */ (0x400)

/** Mark-stack capacity on the meta page (u32 entries after the root slots). */
const marksCapacity = /** @type {const} */ (0x100)

/** Root-table slot count: leaves 4 bytes at `0xFBF0` for throw-time `at`. */
const rootsCapacity = /** @type {const} */ (0xFBD)

/** Free-list sentinel: no next free slot. */
const freeSentinel = /** @type {const} */ (0xFFFF_FFFF)

/** `n` rounded up to 8, and 0 to 8 too, so that each block has an address of its own. @type {(n: number) => number} */
export const round = n => n === 0 ? 8 : n + 7 - (n + 7) % 8

/** The pages that hold `n` bytes. @type {(n: number) => number} */
const pagesOf = n => (n + page - 1 - (n + page - 1) % page) / page

/**
 * The memory of `pages` pages, of which the host lets `most`, grown by `k`
 * pages: the size before, and the memory after, or `null` where the host
 * refuses, as `memory.grow` answers `-1`.
 *
 * @type {(pages: number, most: number, k: number) => number | null}
 */
const grow = (pages, most, k) => pages + k <= most ? pages : null

/**
 * The arena that `init` makes in a memory of `pages` pages, which the host
 * lets grow to `most`: its state at the start of a new page, its first
 * region the rest of that page, and a meta page after. `null` where the
 * memory cannot grow by two pages before the last.
 *
 * @type {(pages: number, most: number) => Arena | null}
 */
export const start = (pages, most) => {
    const g = grow(pages, most, releasePages)
    if (g === null || g + releasePages > lastPage) { return null }
    const state = g * page
    return {
        pages: pages + releasePages,
        most,
        state,
        top: state + 16,
        end: state + page,
        depth: 0,
        pending: false,
        admits: 0,
        marks: [],
        throwAt: null,
        rootsFree: 0,
        rootsLive: 0,
        roots: empty,
    }
}

/**
 * The arena with a block of `size` bytes at its pointer, and where the
 * block starts, or `null` where the region cannot hold it.
 *
 * @type {(a: Arena, size: number) => readonly [Arena, number] | null}
 */
const fit = (a, size) => {
    const next = a.top + size
    return next <= a.end ? [{ ...a, top: next }, a.top] : null
}

/**
 * The arena after a full region took `k` new pages from page `g` on: they
 * extend the region where they follow it, and start a new one elsewhere
 * with a 16-byte walk header. `null` where they reach past the last page.
 *
 * @type {(a: Arena, g: number, k: number) => Arena | null}
 */
const taken = (a, g, k) => {
    const last = g + k
    if (g >= lastPage || last > lastPage) { return null }
    const at = g * page
    const end = last * page
    return at === a.end ? { ...a, end } : { ...a, top: at + 16, end }
}

/**
 * The arena whose region cannot hold `size` more bytes, after the memory
 * grew by the larger of the pages that `need` answers for the request and
 * {@link chunk}, or by those alone where a chunk would end past
 * {@link lastPage} or the host refuses it, and `taken` made a region of
 * them; or
 * `null` where the host refuses both, or where no region could hold the
 * request.
 *
 * @type {(need: (a: Arena, size: number) => number, taken: (a: Arena, g: number, k: number) => Arena | null) => (a: Arena, size: number) => Arena | null}
 */
const grownBy = (need, taken) => (a, size) => {
    const pages = need(a, size)
    if (pages > lastPage) { return null }
    const k = pages < chunk && a.pages + chunk <= lastPage ? chunk : pages
    const g = grow(a.pages, a.most, k)
    if (g !== null) { return taken({ ...a, pages: a.pages + k }, g, k) }
    const h = grow(a.pages, a.most, pages)
    return h === null ? null : taken({ ...a, pages: a.pages + pages }, h, pages)
}

/**
 * The arena with a block of `size` bytes, and where the block starts, or
 * `null` where it is out of memory. A region that `grown` made holds the
 * block.
 *
 * @type {(grown: (a: Arena, size: number) => Arena | null) => (a: Arena, size: number) => readonly [Arena, number] | null}
 */
const placedBy = grown => (a, size) => {
    const p = fit(a, size)
    if (p !== null) { return p }
    const b = grown(a, size)
    return b === null ? null : fit(b, size)
}

/**
 * The pages that a full region of the release arena takes for `size`
 * bytes: those that hold them, or, where the region ends where the memory
 * does, those that hold the bytes past its end, since new pages extend it;
 * elsewhere a new region also needs its 16-byte walk header.
 *
 * @type {(a: Arena, size: number) => number}
 */
const releaseNeed = (a, size) => pagesOf(a.end === a.pages * page ? a.top + size - a.end : size + 16)

/** The release arena's {@link placedBy}. */
const placed = placedBy(grownBy(releaseNeed, taken))

/**
 * The pages that a region of the debug arena takes for `size` bytes: those
 * that hold them, and one more for each 32 of those, for the bitmaps in its
 * tail.
 *
 * @type {(size: number) => number}
 */
const countedNeed = size => {
    const k = pagesOf(size)
    return k + (k + 31 - (k + 31) % 32) / 32
}

/**
 * The debug arena after a full region took `k` new pages from page `g` on:
 * always a new region with a 16-byte walk header, which ends where the
 * bitmaps of its pages start, a KiB each. `null` where they reach past the
 * last page.
 *
 * @type {(a: Arena, g: number, k: number) => Arena | null}
 */
const countedTaken = (a, g, k) => {
    const last = g + k
    if (g >= lastPage || last > lastPage) { return null }
    return { ...a, top: g * page + 16, end: last * page - k * bitmap }
}

/** The debug arena's {@link placedBy}. */
const placedCounted = placedBy(grownBy((_, size) => countedNeed(size), countedTaken))

/**
 * The arena with its next block of `n` bytes, and the block's address, or
 * `null` where it is out of memory.
 *
 * @type {(a: Arena, n: number) => readonly [Arena, number] | null}
 */
export const alloc = (a, n) => placed(a, round(n))

/**
 * The arena after another allocator grew the memory by `k` pages, which
 * the arena's next region then does not follow, or as it was where the
 * host refused.
 *
 * @type {(a: Arena, k: number) => Arena}
 */
export const other = (a, k) => grow(a.pages, a.most, k) === null ? a : { ...a, pages: a.pages + k }

/**
 * The debug arena that `init` makes in a memory of `pages` pages, which the
 * host lets grow to `most`, with no blocks: its state at the start of the
 * first of six new pages, its first region the rest of that page but for
 * the page's bitmap, its directory the next four, and meta the sixth.
 * `null` where the memory cannot grow by six pages before the last.
 *
 * @type {(pages: number, most: number) => Counted | null}
 */
export const startCounted = (pages, most) => {
    const g = grow(pages, most, countedPages)
    if (g === null || g + countedPages > lastPage) { return null }
    const state = g * page
    return {
        arena: {
            pages: pages + countedPages,
            most,
            state,
            top: state + 16,
            end: state + page - bitmap,
            depth: 0,
            pending: false,
            admits: 0,
            marks: [],
            throwAt: null,
            rootsFree: 0,
            rootsLive: 0,
            roots: empty,
        },
        live: 0,
        blocks: empty,
    }
}

/**
 * The debug arena with its next block of `n` bytes for an object of type
 * `t`, after the size word and the header, with a count of 1, and the
 * block's address, or `null` where it is out of memory.
 *
 * @type {(c: Counted, t: number, n: number) => readonly [Counted, number] | null}
 */
export const allocCounted = (c, t, n) => {
    const r = placedCounted(c.arena, header + round(n))
    if (r === null) { return null }
    const [arena, at] = r
    const p = at + header
    return [{ arena, live: c.live + 1, blocks: setReplace(`${p}`)({ n, t, count: 1, freed: false })(c.blocks) }, p]
}

/** The block at `p`, or `null` where none is. @type {(c: Counted, p: number) => Block | null} */
export const block = (c, p) => entryAt(`${p}`)(c.blocks)

/** The debug arena where block `p` is `b`. @type {(c: Counted, p: number, b: Block) => Counted} */
const withBlock = (c, p, b) => ({ ...c, blocks: setReplace(`${p}`)(b)(c.blocks) })

/**
 * The debug arena after a `dup` of `p`: one owner more, or `null` where no
 * block is at `p`, its count is 0, or one more owner would not fit in 32
 * bits, as the arena traps with 'a count past 32 bits'.
 *
 * @type {(c: Counted, p: number) => Counted | null}
 */
export const dup = (c, p) => {
    const b = block(c, p)
    return b === null || b.count === 0 || b.count === 0xFFFF_FFFF ? null : withBlock(c, p, { ...b, count: b.count + 1 })
}

/**
 * The debug arena after a `drop` of `p`, and whether its count reached 0,
 * or `null` where no block is at `p` or its count is 0.
 *
 * @type {(c: Counted, p: number) => readonly [Counted, boolean] | null}
 */
export const drop = (c, p) => {
    const b = block(c, p)
    if (b === null || b.count === 0) { return null }
    const d = withBlock(c, p, { ...b, count: b.count - 1 })
    return b.count === 1 ? [{ ...d, live: d.live - 1 }, true] : [d, false]
}

/**
 * The debug arena after a `free` of `p`, or `null` where no block is at
 * `p`, its count is above 0, or a `free` took it before.
 *
 * @type {(c: Counted, p: number) => Counted | null}
 */
export const free = (c, p) => {
    const b = block(c, p)
    return b === null || b.count !== 0 || b.freed ? null : withBlock(c, p, { ...b, freed: true })
}

/**
 * The type of block `p`, as the debug arena's `type_of` answers it, or
 * `null` where no block is at `p` or its count is 0.
 *
 * @type {(c: Counted, p: number) => number | null}
 */
export const typeOf = (c, p) => {
    const b = block(c, p)
    return b === null || b.count === 0 ? null : b.t
}

/**
 * Push the current admit counter as a birth mark and bump depth.
 *
 * @type {(a: Arena) => Arena | null}
 */
export const enter = a => a.depth === 0x7FFF_FFFF || a.marks.length === marksCapacity ? null
    : { ...a, depth: a.depth + 1, marks: [...a.marks, a.admits] }

/**
 * Pop the birth mark without revoking; clear pending at depth 0.
 *
 * @type {(a: Arena) => Arena | null}
 */
export const leave = a => {
    if (a.depth === 0 || a.marks.length === 0) { return null }
    const depth = a.depth - 1
    return {
        ...a,
        depth,
        marks: a.marks.slice(0, -1),
        pending: depth === 0 ? false : a.pending,
    }
}

/**
 * Clear slot `index` after an unroot or revoke. Generation `0xFFFF` retires
 * the slot (off the free list), matching the IR arena's `freeSlot`.
 *
 * @type {(a: Arena, index: number, slot: RootSlot) => Arena}
 */
const freeRoot = (a, index, slot) => {
    const retired = slot.gen === 0xFFFF
    const nextGen = retired ? slot.gen : slot.gen + 1
    const freed = retired
        ? /** @type {RootSlot} */ ({ box: 0n, gen: nextGen })
        : /** @type {RootSlot} */ ({ box: 0n, gen: nextGen, nextFree: a.rootsFree })
    return {
        ...a,
        rootsFree: retired ? a.rootsFree : index,
        rootsLive: a.rootsLive - 1,
        roots: setReplace(`${index}`)(freed)(a.roots),
    }
}

/**
 * Snapshot the current admit counter as throw-time `at` (NaNVM's `throw`).
 * Call before materializing a thrown value that may root, then `recover`.
 *
 * @type {(a: Arena) => Arena}
 */
export const noteThrow = a => ({ ...a, throwAt: a.admits })

/**
 * Revoke every live slot whose admit id is in `mark+1..=throwAt` (NaNVM
 * `free_born`), pop depth, and mark pending — cleared again when the
 * abandon is outermost. `throwAt` comes from `noteThrow`; admissions made
 * while materializing `thrown()` after that snapshot survive.
 *
 * @type {(a: Arena) => Arena}
 */
export const recover = a => {
    if (a.marks.length === 0) { return { ...a, pending: false, throwAt: null } }
    const mark = a.marks[Number(a.marks.length - 1)]
    const at = a.throwAt === null ? a.admits : a.throwAt
    const depth = a.depth - 1
    const revoked = fold((/** @type {readonly [string, RootSlot]} */ e) => (/** @type {Arena} */ acc) => {
        const [key, slot] = e
        if (slot.box === 0n || slot.admit === undefined
            || slot.admit <= mark || slot.admit > at) { return acc }
        return freeRoot(acc, Number(key), slot)
    })(a)(entries(a.roots))
    return {
        ...revoked,
        depth,
        marks: a.marks.slice(0, -1),
        pending: depth === 0 ? false : true,
        throwAt: null,
    }
}

/**
 * Admit `box` into the root table with the next admit id. `null` where the
 * free list is empty or a counter would overflow.
 *
 * @type {(a: Arena, box: bigint) => readonly [Arena, number] | null}
 */
const admit = (a, box) => {
    if (a.rootsFree === freeSentinel || a.rootsLive === 0xFFFF_FFFF || a.admits === 0xFFFF_FFFF) {
        return null
    }
    const index = a.rootsFree
    if (index < 0 || index >= rootsCapacity) { return null }
    const slot = entryAt(`${index}`)(a.roots)
    const gen = slot === null ? 0 : slot.gen
    const freeNext = slot !== null && slot.box === 0n && slot.nextFree !== undefined
        ? slot.nextFree
        : (index + 1 < rootsCapacity ? index + 1 : freeSentinel)
    const admits = a.admits + 1
    const roots = setReplace(`${index}`)(/** @type {RootSlot} */ ({ box, gen, admit: admits }))(a.roots)
    return [{ ...a, admits, rootsFree: freeNext, rootsLive: a.rootsLive + 1, roots }, (gen << 16) | index]
}

/**
 * `root(box)`: admit an IR box whose bits 32–47 are 0. `null` on misuse.
 *
 * @type {(a: Arena, box: bigint) => readonly [Arena, number] | null}
 */
export const root = (a, box) => {
    if (box === 0n) { return null }
    if (((box >> 32n) & 0xFFFFn) !== 0n) { return null }
    return admit(a, box)
}

/**
 * `park(box)`: admit an opaque non-zero box with no IR tag check.
 *
 * @type {(a: Arena, box: bigint) => readonly [Arena, number] | null}
 */
export const park = (a, box) => box === 0n ? null : admit(a, box)

/**
 * `unroot(h)`: hand back the box of handle `h`, or `null` on a stale handle.
 *
 * @type {(a: Arena, h: number) => readonly [Arena, bigint] | null}
 */
export const unroot = (a, h) => {
    const index = h & 0xFFFF
    const want = (h >>> 16) & 0xFFFF
    if (index >= rootsCapacity) { return null }
    const slot = entryAt(`${index}`)(a.roots)
    if (slot === null || slot.box === 0n || slot.gen !== want) { return null }
    if (a.rootsLive === 0) { return null }
    return [freeRoot(a, index, slot), slot.box]
}
