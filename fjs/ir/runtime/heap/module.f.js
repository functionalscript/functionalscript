/**
 * Heap written in the IR, the bump arena
 * ([heap.md](../../../../doc/sasha-gil/ir/heap.md#the-bump-arena)): the
 * Heap interface, {@link iface}, and two variants of it, which a runtime
 * picks when it links, and {@link paged}, the paged size classes that
 * reuse a freed block (H4b), which no build links yet. {@link module}, for release builds, keeps no
 * header, counts nothing and frees nothing, so that a block costs a bump
 * of a pointer; {@link counted}, for debug builds, counts in a header
 * before each block and traps on misuse. Both read and write L0's
 * `Memory`, whose calls the emitter writes as instructions, and a plain
 * FunctionalScript [model](./model/module.f.js) answers the same addresses
 * and counts.
 *
 * - **The state lives in the first region.** The constant `state`, which
 *   `init` evaluates, grows the memory by two pages, by six in debug, and
 *   keeps where they start. Its first words hold the pointer, `top`, the
 *   end of the region that the pointer is in, `end`, in debug the count of
 *   live blocks, `live`, and packed call depth with the pending-recount
 *   mark. The first region's blocks start 16 bytes in, 8-aligned. A meta
 *   page after the state's (after the directory in debug) holds the first
 *   region's walk record and the root table (H4a).
 * - **A block is its size rounded up to 8**, at the pointer, which moves
 *   past it, after the 16 bytes that debug keeps before it. A size is at
 *   most `0xFFFF_FFF8`, so the rounding stays below 4 GiB.
 * - **A full region grows the memory** by the larger of the request and 16
 *   pages, 1 MiB, or by the request alone where the host refuses that. New
 *   pages that follow the region extend it; elsewhere, as where another
 *   allocator grew the memory in between, they start a new region with a
 *   16-byte walk header and blocks at `at+0x10`, and the old one's tail is
 *   left. In debug every region is new, as below.
 * - **The arena uses no byte past `0xFFFF_0000`**, where the last page of a
 *   4 GiB memory starts, so every address and every end fit 32 bits. A
 *   growth that the host refuses or that would reach past it traps as a
 *   misuse, out of memory, which the caller does not see as a failure
 *   ([L0 design §11](../../../../doc/sasha-gil/wasm/l0-design.md#11-misuse-traps-and-only-calls-fail)).
 * - **Release counts nothing.** `dup` does nothing and `drop` answers
 *   `false`, so no block is released and nothing that a block holds needs
 *   a `drop`, and `free`, which only a release calls, traps as a misuse.
 * - **Debug counts in a header**
 *   ([What every counting variant shares](../../../../doc/sasha-gil/ir/heap.md#what-every-counting-variant-shares)).
 *   A size word before the block holds the size that `alloc` was asked for
 *   in its low half, so that a region can be walked in birth order, and 1
 *   in its high half once the block is freed. The header word after it
 *   holds the count, 1 at first, in bits 0 to 31 and the type `t` in bits
 *   40 to 47; the class and the tag stay 0, since no block is reused.
 *   `dup` adds 1, `drop` takes 1 and answers `true` at 0, and `free` marks
 *   a block whose count is 0. No block is reused, so a stale reference
 *   finds a count of 0 and traps. `live()` answers how many blocks have a
 *   count above 0, for balance checks.
 * - **Debug knows where each block starts.** A bitmap per page, a KiB, has
 *   a bit for each 8 bytes, which `alloc` sets where a block starts. A
 *   region keeps the bitmaps of its pages in its tail, from
 *   `last * 0xFC00 + g * 0x400` on for pages `g` to `last`, and ends where
 *   they start, so it takes a page more for each 32 that its block needs,
 *   and new pages never extend it. The directory, the four pages after the
 *   state's, holds a word for each page of the memory: the address of the
 *   page's bitmap, or 0 where no region holds the page. The state's own
 *   page keeps its bitmap in its last KiB.
 * - **Debug refuses what no block has.** `dup`, `drop` and `free` trap on
 *   an address that is not 8-aligned, is below the first block, or whose
 *   bit is not set: inside a block, in a region's tail, in a page that no
 *   region holds, or past the pointer. `dup` and `drop` trap on a count of
 *   0, and `free` on a count above 0 and on a block that it freed before.
 * - **Debug tells a block's type**, for a checked Any: `type_of(p)` answers
 *   the type `t` of a block whose count is above 0, and traps where the
 *   address names no block or the count is 0, as NaNVM's `kind_ref` checks
 *   a handle ({@link debugIface}).
 *
 * @module
 *
 * @import { Fn, Interface, Module, Term } from '../../types.ts'
 */

import { memory } from '../../l0/module.f.js'
import { add, and, assumed, bool, call, constant, countsBits, rootMark, div, eq, false_, float, fn, hint, if_, int, le, let_, loop, lt, make, misuse, mul, n, next, or, shl, shr, signature, sub, true_, trunc_sat, u, unit } from '../../module.f.js'

/** An address in the memory, of a block or of the state. */
const address = u(32)

/** A size that `alloc` takes: at most the bytes that round up to 8 below 4 GiB. */
const size = int(0n, 0xFFFF_FFF8n)

/** A block's type, the kind included, which the header of a counting variant keeps. */
const type = u(8)

/** An IR reference box: address in the low 32 bits; H4a keeps tag bits 32–47 at 0. */
const box = u(64)

/**
 * What `alloc` answers, a token of a new block: its address in bits 0 to
 * 31 and its tag in bits 32 to 47, which a box keeps as they are, so that
 * a literal `or` may set its kind in bits 48 to 63 and 0 to 2
 * ([h4.md, choice 4](../../../../doc/sasha-gil/ir/h4.md#4-how-the-debug-tag-reaches-the-box)).
 * A heap that keeps no tag answers 0 in bits 32 to 47.
 */
const token = u(48)

/** The address bits of a box or a token: a block is 8-aligned and below 4 GiB. */
const blockBits = /** @type {const} */ (0xFFFF_FFF8n)

/** Whether a block's count `count` is of one owner; a count of 0 is a block that no one holds. @type {(count: Term) => Term} */
const onlyOwner = count => if_(eq(count, n(0n)), assumed('count of 0'), eq(count, n(1n)))

/** The address of the block that box `b` names, whatever its tag and kind. @type {(b: Term) => Term} */
const addressOf = b => and(b, n(blockBits))

/** A size of the memory in pages of 64 KiB, as `Memory` answers one. */
const pages = int(0n, 0x1_0000n)

/** Where `init` puts the state: at the start of a page, with a page for the first region and one for meta before `0xFFFF_0000`. */
const stateAt = int(0n, 0xFFFD_0000n)

/** Where the debug arena's `init` puts the state: at the start of a page, with four pages of directory and one of meta after it before `0xFFFF_0000`. */
const countedStateAt = int(0n, 0xFFF9_0000n)

/** The pages that the debug arena's `init` takes: the state's page, four for the directory, and one for meta. */
const countedPages = /** @type {const} */ (6n)

/** The page at which the arena's last region must end: no byte of the arena is past `0xFFFF_0000`. */
const lastPage = /** @type {const} */ (0xFFFFn)

/** The pages that a full region asks for at least: 1 MiB. */
const chunk = /** @type {const} */ (16n)

/** A root-table handle: slot index in the low 16 bits, generation above. */
const handle = u(32)

/**
 * Mark-stack capacity on the meta page (u32 entries after the root slots).
 * Leaves room for the header and the mark array on one page.
 */
const marksCapacity = /** @type {const} */ (0x100n)

/**
 * Root-table slot count: leaves 4 bytes at `0xFBF0` for throw-time `at`
 * before the mark stack at `0xFC00`
 * (`(0xFBF0 - 0x20) / 0x10`).
 */
const rootsCapacity = /** @type {const} */ (0xFBDn)

/**
 * The bit of a root-table slot's generation word that `root` sets and
 * `park` leaves clear: the recount counts the slot's box as a reference
 * into the IR heap only where it is set. A freed slot's word holds its next
 * generation alone.
 */
const irRoot = /** @type {const} */ (0x8000_0000n)

/** Free-list sentinel: no next free slot. */
const freeSentinel = /** @type {const} */ (0xFFFF_FFFFn)

/**
 * The Heap interface: `alloc(t, n)`, a block of `n` bytes, 8-aligned, for
 * an object of type `t`, whose token is its first owner's, so `alloc`
 * counts `new` and only a seal of a counted type takes it, straight from
 * the call; and on the box `b` of a block, whatever kind it carries in
 * bits 48 to 63 and 0 to 2 (H4d): `dup(b)`, one owner more; `drop(b)`,
 * one owner less, which answers whether the caller must release what the
 * block holds and `free` it; `free(b)`, after the release; `unique(b)`,
 * whether the block has one owner, whose holder may then move what the
 * block holds out of it (an arena that keeps no count answers no); `check(b)`, the
 * block's address for a read, after a check that the box names the block
 * that lives there; `root(b)` / `park(b)` / `unroot(h)` for
 * the root table (`root` keeps IR boxes whose tag bits 32–47 are 0 until
 * H4d; `park` stores opaque short/NaNVM bits with no IR check), and
 * `parked(h)`, the box that a handle's slot holds, which stays in it, or 0
 * where `recover` revoked the slot or a later one took it
 * ([containers.md, choice 9](../../../../doc/sasha-gil/ir/containers.md)); and
 * `enter` / `leave` / `note_throw` / `recover` for call depth, throw-time
 * admit snapshot, and the pending-recount mark
 * ([h4.md](../../../../doc/sasha-gil/ir/h4.md)).
 *
 * @type {Interface}
 */
export const iface = {
    abi: 'fjs:ir/heap',
    types: [],
    functions: [
        ['alloc', countsBits('new', signature([['t', type], ['n', size]], token))],
        ['dup', signature([['b', box]], unit)],
        ['drop', signature([['b', box]], bool)],
        ['free', signature([['b', box]], unit)],
        ['unique', signature([['b', box]], bool)],
        ['check', signature([['b', box]], address)],
        ['root', signature([['b', box]], handle)],
        ['hold', signature([['b', box]], handle)],
        ['park', rootMark('park', signature([['b', box]], handle))],
        ['unroot', rootMark('unroot', signature([['h', handle]], box))],
        ['parked', rootMark('parked', signature([['h', handle]], box))],
        ['enter', signature([], unit)],
        ['leave', signature([], unit)],
        ['note_throw', signature([], unit)],
        ['recover', signature([], unit)],
        // L3 (host-boundary-inventory.md D10 c): the program's own entries bracket themselves, so a host reads the
        // depth before it calls one, and after a trap gives up every mark the trap abandoned above it
        ['depth', signature([], handle)],
        ['recover_to', signature([['to', handle]], unit)],
        // the pending throw (no-Rust 7b3, host-boundary-inventory.md D6): `throw_value` keeps the owner of a thrown
        // box, `has_thrown` tells whether one waits, and `take_thrown` gives its owner to the caller
        ['throw_value', rootMark('park', signature([['b', box]], unit))],
        ['has_thrown', signature([], bool)],
        ['take_thrown', signature([], box)],
    ],
}

/**
 * The debug arena's interface: the Heap interface, `live()`, how many
 * blocks have a count above 0, and `type_of(p)`, the type of a block whose
 * count is above 0, which traps on any other address. A checked Any asks
 * it the kind of a reference into the IR heap
 * ([long-strings.md, choice 3](../../../../doc/sasha-gil/ir/long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)).
 *
 * @type {Interface}
 */
export const debugIface = {
    ...iface,
    functions: [
        ...iface.functions,
        ['live', signature([], u(32))],
        ['type_of', signature([['b', box]], type)],
    ],
}

/** L0's `Memory`'s function `name` of `args`, which the emitter writes as an instruction. @type {(name: string, args: readonly Term[]) => Term} */
const memoryOf = (name, args) => call('Memory', name, args)

/** The state, which `init` evaluates once. */
const state = constant('self', 'state')

/** Where the state keeps the end of the pointer's region. */
const endAt = add(state, n(4n))

/** Where the debug arena's state keeps the count of live blocks. */
const liveAt = add(state, n(8n))

/** Where the state packs call depth (bits 0–30) and the pending-recount mark (bit 31). */
const depthAt = add(state, n(0xCn))

/** The release arena's meta page: first-region walk record and root table. */
const releaseMeta = add(state, n(0x1_0000n))

/** The debug arena's meta page: after the four directory pages. */
const countedMeta = add(state, n(0x5_0000n))

/** Memory that cannot hold one more block. */
const outOfMemory = misuse('out of memory')

/**
 * `k` bytes rounded up to 8, the bytes of a block, and 0 to 8 too, so that
 * each block has an address of its own.
 *
 * @type {(k: Term) => Term}
 */
const rounded = k => if_(eq(k, n(0n)), n(8n), and(add(k, n(7n)), n(0xFFFF_FFF8n)))

/**
 * The meta page at `meta`: capacity, and the free list of `rootsCapacity`
 * slots, each 16 bytes, then `then`. Grow zeros the rest of the header and
 * every slot's box and generation.
 *
 * @type {(meta: Term, then: Term) => Term}
 */
const metaStarted = (meta, then) =>
    let_('capacity', memoryOf('store32', [or(meta, n(0x10n)), n(rootsCapacity)]), () =>
        // throwAt unset until note_throw; recover then uses admits now.
        let_('throw.clear', memoryOf('store32', [or(meta, n(0xFBF0n)), n(0xFFFF_FFFFn)]), () =>
        let_('thrown.clear', memoryOf('store32', [or(meta, n(0xFBF4n)), n(0n)]), () =>
            loop('slot', [['i', int(0n, rootsCapacity), n(0n)]], i =>
                if_(lt(i, n(rootsCapacity)),
                    let_('slot', add(add(meta, n(0x20n)), shl(i, n(4n))), slot =>
                        let_('linked', memoryOf('store32', [or(slot, n(0xCn)),
                            if_(eq(add(i, n(1n)), n(rootsCapacity)), n(freeSentinel), add(i, n(1n)))]), () =>
                            next('slot', [['i', add(i, n(1n))]]))),
                    then)))))

/**
 * The state that `init` evaluates: `pages` pages that the memory grows by,
 * whose first words hold the pointer, 16 bytes in, and the end of the first
 * region, `end` bytes in; `more` writes a variant's own words at the first
 * page's start, `at`, of page `g`, and answers it.
 *
 * @type {(pages: bigint, end: bigint, more: (at: Term, g: Term) => Term) => Term}
 */
const startedWith = (pages, end, more) => let_('first', memoryOf('grow', [n(pages)]), g =>
    if_(eq(g, n(-1n)), outOfMemory, if_(lt(g, n(lastPage - pages + 1n)),
        let_('at', mul(g, n(0x1_0000n)), at =>
            let_('top.set', memoryOf('store32', [at, add(at, n(0x10n))]), () =>
                let_('end.set', memoryOf('store32', [add(at, n(4n)), add(at, n(end))]), () => more(at, g)))),
        outOfMemory)))

/**
 * How a full region grows: `grown` grows the memory by the larger of the
 * pages that `need` answers for a block of `k` bytes and a chunk, or by
 * those alone, and `taken` makes the `c` new pages from page `g` on, which
 * page `last` ends, into a region, as `region` writes it, before `then`,
 * which asks `place` again, where the block now fits — not `alloc`, so a
 * linked `alloc` that counts `new` is only called from a seal. `more` are
 * the variant's own functions that `region` calls.
 *
 * @type {(need: (k: Term) => Term, region: (g: Term, c: Term, last: Term, then: Term) => Term, more: readonly (readonly [string, Fn])[]) => readonly (readonly [string, Fn])[]}
 */
const growth = (need, region, more) => [
    ['grown', fn([['t', type], ['n', size]], address, (t, k) =>
        let_('need', need(k), need =>
            // no region holds more pages than the last page's index, and a header can take a request past it
            if_(le(need, n(lastPage)),
                // a chunk, unless the request is more, or a chunk would end past the last page
                let_('chunk', if_(lt(need, n(chunk)), if_(le(add(memoryOf('size', []), n(chunk)), n(lastPage)), n(chunk), need), need), c =>
                    let_('before', memoryOf('grow', [c]), g =>
                        if_(eq(g, n(-1n)),
                            let_('exact', memoryOf('grow', [need]), h =>
                                if_(eq(h, n(-1n)), outOfMemory, call('self', 'taken', [t, k, h, need]))),
                            call('self', 'taken', [t, k, g, c])))),
                outOfMemory)))],
    ['taken', fn([['t', type], ['n', size], ['g', pages], ['k', pages]], address, (t, k, g, c) =>
        let_('last', add(g, c), last =>
            if_(lt(g, n(lastPage)), if_(le(last, n(lastPage)),
                region(g, c, last, call('self', 'place', [t, k])),
                outOfMemory), outOfMemory)))],
    ...more,
]

/**
 * On leave of the current region for a new one at `at`: write `blocks_end`
 * and `next` into that region's walk record, zero the 16-byte header at
 * `at`, set `current_region`, set `top` to `at+0x10`, then `then`.
 *
 * @type {(meta: Term, at: Term, then: Term) => Term}
 */
const openRegion = (meta, at, then) =>
    let_('top', memoryOf('load32', [state]), top =>
        let_('cur', memoryOf('load32', [or(meta, n(8n))]), cur =>
            // `eq(cur, 0)` false refines `cur` to `int(1, 2^32-1)`; `add` then
            // overflows `u(32)`. `rec` and `at` are page-aligned, so field
            // offsets are `or` (keeps Memory addresses a `u(32)`).
            let_('rec', if_(eq(cur, n(0n)), meta, cur), rec =>
                let_('blocks', memoryOf('store32', [or(rec, n(4n)), top]), () =>
                    let_('link', memoryOf('store32', [rec, at]), () =>
                        let_('z0', memoryOf('store64', [at, n(0n)]), () =>
                            let_('z1', memoryOf('store64', [or(at, n(8n)), n(0n)]), () =>
                                let_('curr', memoryOf('store32', [or(meta, n(8n)), at]), () =>
                                    let_('restart', memoryOf('store32', [state, or(at, n(0x10n))]), () => then)))))))))

// The meta page is aligned, so or keeps these addresses typed as u(32).
/** @type {(meta: Term) => Term} */
const rootsFreeAt = meta => or(meta, n(0xCn))

/** @type {(meta: Term) => Term} */
const rootsLiveAt = meta => or(meta, n(0x14n))

/** @type {(meta: Term) => Term} */
const rootsBase = meta => or(meta, n(0x20n))

/** @type {(meta: Term) => Term} */
const admitsAt = meta => or(meta, n(0x18n))

/** @type {(meta: Term, slot: Term, gen: Term, index: Term) => Term} */
const freeSlot = (meta, slot, gen, index) => if_(eq(gen, n(0xFFFFn)),
    make([]),
    let_('bumped', memoryOf('store32', [or(slot, n(8n)), add(gen, n(1n))]), () =>
        let_('linked', memoryOf('store32', [or(slot, n(0xCn)), memoryOf('load32', [rootsFreeAt(meta)])]), () =>
            memoryOf('store32', [rootsFreeAt(meta), index]))))

/**
 * `enter` / `leave` / `note_throw` / `recover` for `meta`: depth in bits
 * 0–30 of `depthAt`, pending in bit 31, and a birth-mark stack of admit
 * counters (NaNVM `free_born` shape). Depth 0 clears pending;
 * `note_throw` stores throw-time `at`, and `recover`
 * revokes live slots whose admit id is in `mark+1..=at`. When no call is
 * left, `recount` runs after every `recover`, and at the next outermost
 * `enter` where a nested `recover` left it pending, not at the `leave`
 * (no-Rust 7c1): an entry's result is the host's to read after it; the
 * arenas pass a term that does nothing, and the paged heap its recount
 * (H4c).
 *
 * @type {(meta: Term, recount: Term) => readonly (readonly [string, Fn])[]}
 */
const enterLeaveRecover = (meta, recount) => {
    const marksLenAt = or(meta, n(0x1Cn))
    // throwAt, then marks: roots end at 0xFBF0; marks at 0xFC00.
    const throwAt = or(meta, n(0xFBF0n))
    // the pending throw: a flag at 0xFBF4 and the thrown box at 0xFBF8, before the marks
    const thrownFlagAt = or(meta, n(0xFBF4n))
    const thrownAt = or(meta, n(0xFBF8n))
    const marksBase = or(meta, n(0xFC00n))
    /**
     * Revoke live slots with admit id in `mark+1..=at`, then `then`.
     *
     * @type {(mark: Term, at: Term, then: Term) => Term}
     */
    const revokeSlots = (mark, at, then) =>
        loop('revoke', [['i', int(0n, rootsCapacity), n(0n)]], i =>
            if_(lt(i, n(rootsCapacity)),
                let_('slot', and(add(rootsBase(meta), shl(i, n(4n))), n(0xFFFF_FFFFn)), slot =>
                    let_('b', memoryOf('load64', [slot]), b =>
                        if_(eq(b, n(0n)),
                            next('revoke', [['i', add(i, n(1n))]]),
                            let_('admit', memoryOf('load32', [or(slot, n(0xCn))]), admit =>
                                if_(if_(le(admit, mark), true_, lt(at, admit)),
                                    next('revoke', [['i', add(i, n(1n))]]),
                                    let_('gen', and(memoryOf('load32', [or(slot, n(8n))]), n(0xFFFFn)), gen =>
                                        let_('cleared', memoryOf('store64', [slot, n(0n)]), () =>
                                            let_('live', memoryOf('load32', [rootsLiveAt(meta)]), live =>
                                                if_(eq(live, n(0n)), misuse('no live root'),
                                                    let_('dropped', memoryOf('store32', [rootsLiveAt(meta), sub(live, n(1n))]), () =>
                                                        let_('freed', freeSlot(meta, slot, gen, i), () =>
                                                            next('revoke', [['i', add(i, n(1n))]])))))))))))),
                then))
    /** @type {(d: Term, depth: Term) => Term} */
    const bumpDepth = (d, depth) => memoryOf('store32', [depthAt,
        or(and(d, n(0x8000_0000n)), and(add(depth, n(1n)), n(0x7FFF_FFFFn)))])
    /** Depth 0 and no mark, then the recount; `tag` keeps each binding's name its own. @type {(tag: string) => Term} */
    const outermost = tag => let_(`outermost.${tag}`, memoryOf('store32', [depthAt, n(0n)]), () => recount)
    /** @type {(d: Term, after: Term) => Term} */
    // the outermost `leave` keeps a pending recount for the next outermost `enter` (no-Rust 7c1): an entry's result
    // is then the host's to read, in a local of no frame the recount sees, until the host gives it back
    const storeDepth = (d, after) => memoryOf('store32', [depthAt, or(and(d, n(0x8000_0000n)), after)])
    /** @type {(after: Term) => Term} */
    const storeRecoverDepth = after => if_(eq(after, n(0n)), outermost('nested'),
        memoryOf('store32', [depthAt, or(n(0x8000_0000n), after)]))
    /** @type {(d: Term) => Term} */
    const pushBody = d => let_('depth', and(d, n(0x7FFF_FFFFn)), depth =>
        if_(eq(depth, n(0x7FFF_FFFFn)), misuse('a depth past 31 bits'),
            let_('len', memoryOf('load32', [marksLenAt]), len =>
                if_(eq(len, n(marksCapacity)), misuse('a mark stack past capacity'),
                    let_('pushed', memoryOf('store32', [
                        and(or(marksBase, shl(len, n(2n))), n(0xFFFF_FFFFn)),
                        memoryOf('load32', [admitsAt(meta)]),
                    ]), () =>
                        let_('counted', memoryOf('store32', [
                            marksLenAt,
                            and(add(len, n(1n)), n(0xFFFF_FFFFn)),
                        ]), () => bumpDepth(d, depth)))))))
    /**
     * The outermost `enter` runs the recount that a `recover` left pending (no-Rust 7c1), before it marks: no frame
     * is live, and what the host holds past a call it holds by a root entry.
     *
     * @type {(d: Term) => Term}
     */
    const enterBody = d => if_(eq(d, n(0x8000_0000n)),
        let_('enter.recounted', outermost('enter'), () => pushBody(n(0n))),
        pushBody(d))
    /** @type {(d: Term) => Term} */
    const leaveBody = d => let_('depth', and(d, n(0x7FFF_FFFFn)), depth =>
        if_(eq(depth, n(0n)), misuse('leave at depth 0'),
            let_('len', memoryOf('load32', [marksLenAt]), len =>
                if_(eq(len, n(0n)), misuse('leave at depth 0'),
                    let_('popped', memoryOf('store32', [marksLenAt, sub(len, n(1n))]), () =>
                        storeDepth(d, sub(depth, n(1n))))))))
    /** @type {(mark: Term, at: Term, depth: Term) => Term} */
    const afterAt = (mark, at, depth) => if_(eq(depth, n(0n)),
        revokeSlots(mark, at, outermost('top')),
        revokeSlots(mark, at, storeRecoverDepth(sub(depth, n(1n)))))
    /** @type {(d: Term) => Term} */
    const recoverBody = d => let_('depth', and(d, n(0x7FFF_FFFFn)), depth =>
        let_('noted', memoryOf('load32', [throwAt]), noted =>
            let_('at', if_(eq(noted, n(0xFFFF_FFFFn)), memoryOf('load32', [admitsAt(meta)]), noted), at =>
                let_('throw.cleared', memoryOf('store32', [throwAt, n(0xFFFF_FFFFn)]), () =>
                // a throw that no host took is given up: the recount frees what only it held
                let_('thrown.given_up', memoryOf('store32', [thrownFlagAt, n(0n)]), () =>
                    let_('len', memoryOf('load32', [marksLenAt]), len =>
                        if_(eq(len, n(0n)),
                            outermost('unmarked'),
                            let_('idx', sub(len, n(1n)), idx =>
                                let_('mark', memoryOf('load32', [
                                    and(or(marksBase, shl(idx, n(2n))), n(0xFFFF_FFFFn)),
                                ]), mark =>
                                    let_('popped', memoryOf('store32', [marksLenAt, idx]), () =>
                                        afterAt(mark, at, depth)))))))))))
    return [
        ['enter', fn([], unit, () => let_('d', memoryOf('load32', [depthAt]), enterBody))],
        ['leave', fn([], unit, () => let_('d', memoryOf('load32', [depthAt]), leaveBody))],
        ['note_throw', fn([], unit, () =>
            memoryOf('store32', [throwAt, memoryOf('load32', [admitsAt(meta)])]))],
        ['recover', fn([], unit, () => let_('d', memoryOf('load32', [depthAt]), recoverBody))],
        ['depth', fn([], handle, () => and(memoryOf('load32', [depthAt]), n(0x7FFF_FFFFn)))],
        // `recover` of the call that the host made at depth `to`: the marks of the entries that the trap abandoned
        // inside it, which no host recovered, are given up first, so the revocation runs from the mark of the
        // host's own call, the oldest of them, and covers theirs. A host that recovers at a depth past its call's
        // is misuse; at depth 0 with no call open it is `recover`'s own unmarked recount.
        ['recover_to', fn([['to', handle]], unit, to => loop('unwind', [], () =>
            let_('unwind.d', memoryOf('load32', [depthAt]), d =>
                let_('unwind.depth', and(d, n(0x7FFF_FFFFn)), depth =>
                    if_(le(depth, to),
                        if_(eq(depth, n(0n)), recoverBody(d), misuse('recover past its call')),
                        if_(eq(depth, add(to, n(1n))), recoverBody(d),
                            let_('unwind.len', memoryOf('load32', [marksLenAt]), len =>
                                if_(eq(len, n(0n)), misuse('leave at depth 0'),
                                    let_('unwind.popped', memoryOf('store32', [marksLenAt, sub(len, n(1n))]), () =>
                                        let_('unwind.stored', memoryOf('store32', [depthAt,
                                            or(and(d, n(0x8000_0000n)), sub(depth, n(1n)))]), () =>
                                            next('unwind', [])))))))))))],
        ['throw_value', rootMark('park', fn([['b', box]], unit, b => if_(eq(memoryOf('load32', [thrownFlagAt]), n(0n)),
            let_('thrown.kept', memoryOf('store64', [thrownAt, b]), () => memoryOf('store32', [thrownFlagAt, n(1n)])),
            misuse('a throw after a throw'))))],
        ['has_thrown', fn([], bool, () => if_(eq(memoryOf('load32', [thrownFlagAt]), n(0n)), false_, true_))],
        ['take_thrown', fn([], box, () => if_(eq(memoryOf('load32', [thrownFlagAt]), n(0n)), misuse('no throw to take'),
            let_('thrown.taken', memoryOf('store32', [thrownFlagAt, n(0n)]), () => memoryOf('load64', [thrownAt]))))],
    ]
}

/**
 * `then` where box `b`, which `root` takes, has tag bits 32 to 47 of 0, as
 * in a heap that keeps no tag; a misuse otherwise.
 *
 * @type {(b: Term, then: Term) => Term}
 */
const untaggedRoot = (b, then) => if_(eq(and(shr(b, n(32n)), n(0xFFFFn)), n(0n)), then, misuse('not a box'))

/**
 * `root` / `park` / `unroot` / `parked` for the root table on `meta`: one slot table;
 * `root` admits IR boxes whose tag bits 32–47 are 0 (until H4d); `park`
 * admits any non-zero opaque box; a handle packs index and generation.
 *
 * @type {(meta: Term, irBox?: (b: Term, then: Term) => Term) => readonly (readonly [string, Fn])[]}
 */
const rootFns = (meta, irBox = untaggedRoot) => {
    /** @type {(slot: Term, gen: Term, index: Term, b: Term) => Term} */
    const afterDrop = (slot, gen, index, b) => let_('freed', freeSlot(meta, slot, gen, index), () => b)
    /** @type {(slot: Term, gen: Term, index: Term, b: Term, live: Term) => Term} */
    const afterLive = (slot, gen, index, b, live) => if_(eq(live, n(0n)), misuse('no live root'),
        let_('dropped', memoryOf('store32', [rootsLiveAt(meta), sub(live, n(1n))]), () => afterDrop(slot, gen, index, b)))
    /** @type {(slot: Term, gen: Term, index: Term, b: Term) => Term} */
    const afterClear = (slot, gen, index, b) => let_('live', memoryOf('load32', [rootsLiveAt(meta)]), live =>
        afterLive(slot, gen, index, b, live))
    /** @type {(slot: Term, gen: Term, index: Term, b: Term, h: Term) => Term} */
    const afterGen = (slot, gen, index, b, h) => if_(eq(gen, shr(h, n(16n))),
        let_('cleared', memoryOf('store64', [slot, n(0n)]), () => afterClear(slot, gen, index, b)),
        misuse('a stale handle'))
    /** @type {(slot: Term, index: Term, b: Term, h: Term) => Term} */
    const afterBox = (slot, index, b, h) => if_(eq(b, n(0n)), misuse('a stale handle'),
        let_('gen', and(memoryOf('load32', [or(slot, n(8n))]), n(0xFFFFn)), gen => afterGen(slot, gen, index, b, h)))
    /** @type {(index: Term, h: Term) => Term} */
    const afterIndex = (index, h) => if_(lt(index, n(rootsCapacity)),
        let_('slot', and(add(rootsBase(meta), shl(index, n(4n))), n(0xFFFF_FFFFn)), slot =>
            let_('b', memoryOf('load64', [slot]), b => afterBox(slot, index, b, h))),
        misuse('a stale handle'))
    /** @type {(free: Term, b: Term, flag: bigint, durable?: boolean) => Term} */
    const takeSlot = (free, b, flag, durable = false) =>
        let_('slot', and(add(rootsBase(meta), shl(free, n(4n))), n(0xFFFF_FFFFn)), slot =>
            let_('gen', and(memoryOf('load32', [or(slot, n(8n))]), n(0xFFFFn)), gen =>
                let_('rest', memoryOf('load32', [or(slot, n(0xCn))]), rest =>
                    let_('admits', memoryOf('load32', [admitsAt(meta)]), admits =>
                        if_(eq(admits, n(0xFFFF_FFFFn)), misuse('an admit count past 32 bits'),
                            let_('next', add(admits, n(1n)), nextAdmit =>
                                let_('boxed', memoryOf('store64', [slot, b]), () =>
                                    let_('flagged', memoryOf('store32', [or(slot, n(8n)), or(gen, n(flag))]), () =>
                                    let_('born', memoryOf('store32', [or(slot, n(0xCn)), durable ? n(0n) : nextAdmit]), () =>
                                        let_('advanced', memoryOf('store32', [admitsAt(meta), nextAdmit]), () =>
                                            let_('popped', memoryOf('store32', [rootsFreeAt(meta), rest]), () =>
                                                let_('live', memoryOf('load32', [rootsLiveAt(meta)]), live =>
                                                    if_(lt(live, n(0xFFFF_FFFFn)),
                                                        let_('counted', memoryOf('store32', [rootsLiveAt(meta), add(live, n(1n))]), () =>
                                                            or(shl(gen, n(16n)), free)),
                                                        misuse('a live root count past 32 bits'))))))))))))))
    /** @type {(free: Term, b: Term, flag: bigint, durable?: boolean) => Term} */
    const afterFree = (free, b, flag, durable = false) => if_(eq(free, n(freeSentinel)), misuse('no free root'),
        if_(lt(free, n(rootsCapacity)), takeSlot(free, b, flag, durable), misuse('no free root')))
    /** @type {(b: Term, flag: bigint, durable?: boolean) => Term} */
    const admit = (b, flag, durable = false) => let_('free', memoryOf('load32', [rootsFreeAt(meta)]), free => afterFree(free, b, flag, durable))
    return [
        ['root', fn([['b', box]], handle, b =>
            if_(eq(b, n(0n)), misuse('not a box'), irBox(b, admit(b, irRoot))))],
        // a root that no call owns (no-Rust 7c2b, Codex P1 on #4515): its admit id is 0, so the `recover` of a call
        // that was open when the host took it does not revoke it; the host gives it back with `unroot`
        ['hold', fn([['b', box]], handle, b =>
            if_(eq(b, n(0n)), misuse('not a box'), irBox(b, admit(b, irRoot, true))))],
        ['park', rootMark('park', fn([['b', box]], handle, b =>
            if_(eq(b, n(0n)), misuse('not a box'), admit(b, 0n))))],
        ['unroot', rootMark('unroot', fn([['h', handle]], box, h =>
            let_('index', and(h, n(0xFFFFn)), index => afterIndex(index, h))))],
        // the box that the slot of `h` holds, or 0 where its slot is empty or of a later generation
        ['parked', rootMark('parked', fn([['h', handle]], box, h =>
            let_('index', and(h, n(0xFFFFn)), index => if_(lt(index, n(rootsCapacity)),
                let_('slot', and(add(rootsBase(meta), shl(index, n(4n))), n(0xFFFF_FFFFn)), slot =>
                    let_('b', memoryOf('load64', [slot]), b => if_(eq(b, n(0n)), n(0n),
                        if_(eq(and(memoryOf('load32', [or(slot, n(8n))]), n(0xFFFFn)), shr(h, n(16n))), b, n(0n))))),
                misuse('a stale handle')))))],
    ]
}

/**
 * The pages that the release arena's full region takes for a block of `k`
 * bytes: those that hold it, or, where the region ends where the memory
 * does, those that hold the bytes past its end, since new pages extend it.
 *
 * @type {(k: Term) => Term}
 */
const releaseNeed = k =>
    let_('size', rounded(k), s =>
        let_('end', memoryOf('load32', [endAt]), end =>
            // the bytes past the region's end: more than 0, since the region is full, and at most the request, since
            // the pointer is never past the end
            // A new region keeps a 16-byte walk header, so the non-extend path
            // asks for those too.
            let_('over', sub(add(memoryOf('load32', [state]), s), end), over =>
                shr(add(if_(eq(end, mul(memoryOf('size', []), n(0x1_0000n))),
                    if_(lt(n(0n), over), if_(le(over, s), over, outOfMemory), outOfMemory),
                    add(s, n(0x10n))), n(0xFFFFn)), n(16n)))))

/**
 * The release arena's region of the pages from `g` to `last`: they extend
 * the pointer's region where they follow it, and start a new region
 * elsewhere, whose pointer is 16 bytes into their start.
 *
 * @type {(g: Term, c: Term, last: Term, then: Term) => Term}
 */
const releaseRegion = (g, c, last, then) =>
    // mask to `u(32)`: `g`/`last` are page indices whose product type still
    // admits `0x1_0000 * 0x1_0000`, which Memory refuses as an address.
    let_('at', and(mul(g, n(0x1_0000n)), n(0xFFFF_FFFFn)), at =>
        let_('stop', and(mul(last, n(0x1_0000n)), n(0xFFFF_FFFFn)), stop =>
            let_('placed', if_(eq(at, memoryOf('load32', [endAt])),
                memoryOf('store32', [endAt, stop]),
                openRegion(releaseMeta, at, memoryOf('store32', [endAt, stop]))),
                () => then)))

/**
 * The release arena: `place` moves the pointer, and asks `grown` where the
 * region is full; `alloc` is the export that answers a new owner and calls
 * `place`; `dup` does nothing, `drop` answers `false`, and a `free` is a
 * misuse.
 *
 * @type {Module}
 */
export const module = {
    imports: [memory],
    constants: [['state', { type: stateAt, value: startedWith(2n, 0x1_0000n, at =>
        metaStarted(add(at, n(0x1_0000n)), at)) }]],
    functions: [
        // `place` is the bump; `alloc` wraps it so a linked counts:`new` mark
        // stays on the export that only a seal calls, while grown/taken retry here.
        ['place', fn([['t', type], ['n', size]], address, (t, k) =>
            let_('size', rounded(k), s =>
                let_('top', memoryOf('load32', [state]), top =>
                    let_('next', add(top, s), next =>
                        if_(le(next, memoryOf('load32', [endAt])),
                            let_('moved', memoryOf('store32', [state, next]), () => top),
                            call('self', 'grown', [t, k]))))))],
        ['alloc', fn([['t', type], ['n', size]], token, (t, k) => call('self', 'place', [t, k]))],
        ...growth(releaseNeed, releaseRegion, []),
        ['dup', fn([['b', box]], unit, () => make([]))],
        ['drop', fn([['b', box]], bool, () => false_)],
        ['free', fn([['b', box]], unit, () => misuse('free in the release arena, where no drop releases a block'))],
        ['unique', fn([['b', box]], bool, () => false_)],
        ['check', hint({ inline: 'always' }, fn([['b', box]], address, addressOf))],
        ...rootFns(releaseMeta),
        ...enterLeaveRecover(releaseMeta, make([])),
    ],
    exports: ['alloc', 'dup', 'drop', 'free', 'unique', 'check', 'root', 'hold', 'park', 'unroot', 'parked', 'enter', 'leave', 'note_throw', 'recover', 'depth', 'recover_to', 'throw_value', 'has_thrown', 'take_thrown'],
}

/** An address that no block of the debug arena has. */
const notBlock = misuse('not a block')

/**
 * The debug arena's directory, in the four pages after its state's: a word
 * for each page of the memory, the address of the page's bitmap of block
 * starts, or 0 where no region of the arena holds the page.
 */
const directory = add(state, n(0x1_0000n))

/** Where the directory keeps the bitmap of the page that `p` is in. @type {(p: Term) => Term} */
const entryOf = p => add(directory, shl(shr(p, n(16n)), n(2n)))

/**
 * The word of `bitmap`, the bitmap of `p`'s page, that holds `p`'s bit: a
 * bit for each 8 bytes, 32 to a word, a KiB for the page. A bitmap starts
 * at a KiB, so the word's offset is its low bits.
 *
 * @type {(bitmap: Term, p: Term) => Term}
 */
const wordOf = (bitmap, p) => or(bitmap, shl(shr(and(p, n(0xFFFFn)), n(8n)), n(2n)))

/** `p`'s bit in its word. @type {(p: Term) => Term} */
const bitOf = p => and(shr(p, n(3n)), n(31n))

/**
 * Sets the bit of `p`, where a block starts, in its page's bitmap, which
 * the region that holds `p` keeps in its tail.
 *
 * @type {(p: Term) => Term}
 */
const markStart = p => let_('word', wordOf(memoryOf('load32', [entryOf(p)]), p), w =>
    memoryOf('store32', [w, or(memoryOf('load32', [w]), shl(n(1n), bitOf(p)))]))

/**
 * `body` of the address that box `b` names, where its tag, bits 32 to 47,
 * is 0, as every block of a heap that keeps no tag has; elsewhere a misuse.
 *
 * @type {(b: Term, body: (p: Term) => Term) => Term}
 */
const untagged = (b, body) => if_(eq(and(shr(b, n(32n)), n(0xFFFFn)), n(0n)), let_('p', addressOf(b), body), misuse('a stale reference'))

/**
 * `body` of where block `p`'s header word is, where a block of the debug
 * arena starts at `p`: `p` is 8-aligned, at or past the first block, 32
 * bytes into the state's page, and its bit is set in the bitmap that the
 * directory keeps for its page. Elsewhere a misuse: an address inside a
 * block, in a region's tail, in a page that no region holds or past the
 * pointer has no bit.
 *
 * @type {(p: Term, body: (at: Term) => Term) => Term}
 */
const headerOf = (p, body) =>
    if_(eq(and(p, n(7n)), n(0n)),
        if_(lt(p, add(state, n(0x20n))), notBlock,
            let_('bitmap', memoryOf('load32', [entryOf(p)]), bitmap =>
                if_(eq(bitmap, n(0n)), notBlock,
                    if_(eq(and(shr(memoryOf('load32', [wordOf(bitmap, p)]), bitOf(p)), n(1n)), n(0n)), notBlock,
                        let_('header', sub(p, n(8n)), body))))),
        notBlock)

/** {@link headerOf} the block that box `b` names, where its tag is 0. @type {(b: Term, body: (at: Term) => Term) => Term} */
const boxedHeaderOf = (b, body) => untagged(b, p => headerOf(p, body))

/**
 * The pages that a region of the debug arena takes for a block of `k`
 * bytes and its 16: those that hold them, and one more for each 32 of
 * those, since the region's tail keeps a KiB of bitmap for each of its
 * pages.
 *
 * @type {(k: Term) => Term}
 */
const countedNeed = k => let_('held', shr(add(rounded(k), n(0x10n + 0xFFFFn)), n(16n)), h => add(h, shr(add(h, n(31n)), n(5n))))

/**
 * The debug arena's region of the pages from `g` to `last`: always a new
 * one, since its tail keeps the bitmaps of its pages, a KiB each, from
 * `last * 0xFC00 + g * 0x400` on, where the region ends. `paged` writes
 * their addresses into the directory. The new region's blocks start 16
 * bytes in.
 *
 * @type {(g: Term, c: Term, last: Term, then: Term) => Term}
 */
const countedRegion = (g, c, last, then) =>
    let_('paged', call('self', 'paged', [g, last]), () =>
        let_('at', and(mul(g, n(0x1_0000n)), n(0xFFFF_FFFFn)), at =>
            openRegion(countedMeta, at,
                let_('ended', memoryOf('store32', [endAt, add(mul(last, n(0xFC00n)), shl(g, n(10n)))]), () => then))))

/**
 * Writes the address of each page's bitmap into the directory, for the
 * pages from `g` to `last` of a new region: page `q`'s is at
 * `last * 0xFC00 + q * 0x400`.
 */
const directoryPaged = /** @type {const} */ (['paged', fn([['g', int(0n, lastPage - 1n)], ['last', int(0n, lastPage)]], unit, (g, last) =>
    loop('page', [['q', int(0n, lastPage), g]], q =>
        if_(lt(q, last),
            let_('set', memoryOf('store32', [add(directory, shl(q, n(2n))), add(mul(last, n(0xFC00n)), shl(q, n(10n)))]), () =>
                next('page', [['q', add(q, n(1n))]])),
            make([]))))])

/** A block whose count reached 0: one live block less, and the caller releases it. */
const released = let_('live', memoryOf('load32', [liveAt]), live =>
    if_(eq(live, n(0n)), misuse('no live block'),
        let_('counted', memoryOf('store32', [liveAt, sub(live, n(1n))]), () => true_)))

/**
 * The debug arena: `place` writes the size word and a header with a count
 * of 1 before each block, `alloc` wraps `place` as the export that answers
 * a new owner, `dup` and `drop` count in the header and trap on misuse,
 * `free` marks a released block in its size word, `live` answers how many
 * blocks have a count above 0, and `type_of` the type of a block whose
 * count is above 0.
 *
 * @type {Module}
 */
export const counted = {
    imports: [memory],
    // the state's page holds the first region, with the page's bitmap in its last KiB, and the directory's entry for it
    constants: [['state', { type: countedStateAt, value: startedWith(countedPages, 0xFC00n, (at, g) =>
        let_('live.set', memoryOf('store32', [add(at, n(8n)), n(0n)]), () =>
            let_('paged', memoryOf('store32', [add(add(at, n(0x1_0000n)), shl(g, n(2n))), add(at, n(0xFC00n))]), () =>
                metaStarted(add(at, n(0x5_0000n)), at)))) }]],
    functions: [
        // `place` is the bump; `alloc` wraps it so a linked counts:`new` mark
        // stays on the export that only a seal calls, while grown/taken retry here.
        ['place', fn([['t', type], ['n', size]], address, (t, k) =>
            let_('size', rounded(k), s =>
                let_('top', memoryOf('load32', [state]), top =>
                    // the pointer is never past the arena's last byte, so the block after its 16 bytes is a `u(32)`
                    if_(le(top, n(0xFFFF_0000n)),
                        let_('next', add(add(top, n(0x10n)), s), next =>
                            if_(le(next, memoryOf('load32', [endAt])),
                                let_('moved', memoryOf('store32', [state, next]), () =>
                                    let_('sized', memoryOf('store64', [top, k]), () =>
                                        let_('headed', memoryOf('store64', [add(top, n(8n)), or(n(1n), shl(t, n(40n)))]), () =>
                                            let_('started', markStart(add(top, n(0x10n))), () =>
                                                let_('live', memoryOf('load32', [liveAt]), live =>
                                                    if_(lt(live, n(0xFFFF_FFFFn)),
                                                        let_('counted', memoryOf('store32', [liveAt, add(live, n(1n))]), () => add(top, n(0x10n))),
                                                        misuse('a count past 32 bits'))))))),
                                call('self', 'grown', [t, k]))),
                        misuse('a pointer past the arena')))))],
        ['alloc', fn([['t', type], ['n', size]], token, (t, k) => call('self', 'place', [t, k]))],
        ...growth(countedNeed, countedRegion, [directoryPaged]),
        ['dup', fn([['b', box]], unit, b => boxedHeaderOf(b, at =>
            let_('count', memoryOf('load32', [at]), count =>
                if_(eq(count, n(0n)), misuse('count of 0'),
                    if_(eq(count, n(0xFFFF_FFFFn)), misuse('a count past 32 bits'),
                        memoryOf('store32', [at, add(count, n(1n))]))))))],
        ['drop', fn([['b', box]], bool, b => boxedHeaderOf(b, at =>
            let_('count', memoryOf('load32', [at]), count =>
                if_(eq(count, n(0n)), misuse('count of 0'),
                    let_('dropped', memoryOf('store32', [at, sub(count, n(1n))]), () =>
                        if_(eq(count, n(1n)), released, false_))))))],
        ['unique', fn([['b', box]], bool, b => boxedHeaderOf(b, at => onlyOwner(memoryOf('load32', [at]))))],
        // the address of a block whose count is above 0, for a read
        ['check', fn([['b', box]], address, b => untagged(b, p => headerOf(p, at =>
            if_(eq(memoryOf('load32', [at]), n(0n)), misuse('count of 0'), p))))],
        ['free', fn([['b', box]], unit, b => boxedHeaderOf(b, at =>
            if_(eq(memoryOf('load32', [at]), n(0n)),
                let_('mark', sub(at, n(4n)), mark =>
                    if_(eq(memoryOf('load32', [mark]), n(0n)), memoryOf('store32', [mark, n(1n)]), misuse('a second free'))),
                misuse('free of a live block'))))],
        ...rootFns(countedMeta),
        ...enterLeaveRecover(countedMeta, make([])),
        ['live', fn([], u(32), () => memoryOf('load32', [liveAt]))],
        // the type is the header word's sixth byte, bits 40 to 47
        ['type_of', fn([['b', box]], type, b => boxedHeaderOf(b, at =>
            if_(eq(memoryOf('load32', [at]), n(0n)), misuse('count of 0'), memoryOf('load8', [add(at, n(5n))]))))],
    ],
    exports: ['alloc', 'dup', 'drop', 'free', 'unique', 'check', 'root', 'hold', 'park', 'unroot', 'parked', 'enter', 'leave', 'note_throw', 'recover', 'depth', 'recover_to', 'throw_value', 'has_thrown', 'take_thrown', 'live', 'type_of'],
}

/** A size class of the paged heap: 0 to 15 for 8 to 128 bytes in steps of 8, then 4 for each doubling to 8 KiB. */
const sizeClass = int(0n, 39n)

/** The most bytes that a size class holds; a block above takes whole pages. */
const largest = /** @type {const} */ (0x2000n)

/** The class byte of the first page of a run that holds one large block. */
const largeClass = /** @type {const} */ (0x40n)

/** The class byte of a run's first page, and the class byte of a freed block. */
const none = /** @type {const} */ (0xFFn)

/** The bytes at the start of each page of the paged heap that hold its record; its first block's header follows. */
const pageHeader = /** @type {const} */ (0x30n)

/** `x` as an address, where it is one: its low 32 bits. @type {(x: Term) => Term} */
const word = x => and(x, n(0xFFFF_FFFFn))

/** Field `offset` of the page or state at the page-aligned `base`. @type {(base: Term, offset: bigint) => Term} */
const field = (base, offset) => or(base, n(offset))

/** The paged heap's words in its state's page: the next page that no class has had, the end of its region, the first of the runs of pages that hold no block, the first and current regions. */
const bumpAt = field(state, 0n)
const regionEndAt = field(state, 4n)
const runsAt = field(state, 8n)
const firstRegionAt = field(state, 0x10n)
const currentRegionAt = field(state, 0x14n)

/** Where the state keeps the first page of class `c`'s list of pages with a free block. @type {(c: Term) => Term} */
const headAt = c => or(state, add(n(0x40n), shl(c, n(2n))))

/** How many of the first size classes, blocks of 128 bytes or less, keep a list of freed blocks of their own. */
const cachedClasses = /** @type {const} */ (16n)

/** The most blocks in a class's own list of freed blocks: with every list full, the lists hold 5 MB. */
const cachedMost = /** @type {const} */ (0x1000n)

/**
 * Where the state keeps the first block of class `c`'s own list of freed
 * blocks, in bits 0 to 31, and how many the list holds, above them; 0
 * where it holds none. The same word of the rest of the list is a listed
 * block's first.
 *
 * @type {(c: Term) => Term}
 */
const cachedAt = c => or(state, add(n(0x100n), shl(c, n(3n))))

/** The paged heap's meta page: the root table and the marks, after the state's. */
const pagedMeta = add(state, n(0x1_0000n))

/** L0's `Memory`'s `store32` of `v` at `a`, then `then`. @type {(name: string, a: Term, v: Term, then: Term) => Term} */
const stored = (name, a, v, then) => let_(name, memoryOf('store32', [a, v]), () => then)

/**
 * Puts the page at `page` first in class `c`'s list of pages with a free
 * block.
 *
 * @type {(c: Term, page: Term) => Term}
 */
const listed = (c, page) =>
    let_('list.old', memoryOf('load32', [headAt(c)]), old =>
        stored('list.prev', field(page, 0x10n), n(0n),
            stored('list.next', field(page, 0x14n), old,
                let_('list.back', if_(eq(old, n(0n)), make([]), memoryOf('store32', [field(old, 0x10n), page])), () =>
                    stored('list.head', headAt(c), page,
                        memoryOf('store32', [field(page, 0x1Cn), n(1n)]))))))

/**
 * Takes the page at `page` out of class `c`'s list.
 *
 * @type {(c: Term, page: Term) => Term}
 */
const unlisted = (c, page) =>
    let_('unlist.prev', memoryOf('load32', [field(page, 0x10n)]), prev =>
        let_('unlist.next', memoryOf('load32', [field(page, 0x14n)]), next =>
            let_('unlist.forward', if_(eq(prev, n(0n)), memoryOf('store32', [headAt(c), next]), memoryOf('store32', [field(prev, 0x14n), next])), () =>
                let_('unlist.backward', if_(eq(next, n(0n)), make([]), memoryOf('store32', [field(next, 0x10n), prev])), () =>
                    memoryOf('store32', [field(page, 0x1Cn), n(0n)])))))

/**
 * A new region from `at` to `stop`, after the current region, `current`,
 * which ends at `end`, or the first: the pages left in the current region become
 * a run, the current region's first page links the new one, or the
 * state does where it is the first, and the next page that no class has
 * had is the new region's first.
 *
 * @type {(at: Term, stop: Term, end: Term, current: Term) => Term}
 */
const newRegion = (at, stop, end, current) =>
    let_('region.bump', memoryOf('load32', [bumpAt]), bump =>
    let_('region.gap', sub(end, bump), gap =>
    let_('region.left', if_(lt(gap, n(0x1_0000n)), make([]),
        let_('region.pages', shr(gap, n(16n)), k => if_(le(k, n(lastPage)), call('self', 'insert_run', [bump, k]), outOfMemory))), () =>
        stored('region.linked', if_(eq(current, n(0n)), firstRegionAt, field(current, 0x20n)), at,
            stored('region.next', field(at, 0x20n), n(0n),
                stored('region.stop', field(at, 0x24n), stop,
                    stored('region.current', currentRegionAt, at,
                        stored('region.bumped', bumpAt, at,
                            memoryOf('store32', [regionEndAt, stop])))))))))

/**
 * A block above the largest class, of type `t` and `s` bytes: whole pages,
 * the last of the first run of pages that hold no block that has as many,
 * or pages that no class has had, in a run whose first page's record says
 * how many.
 *
 * @type {Fn}
 */
const largeBlock = fn([['t', type], ['s', int(largest + 1n, 0xFFFF_FFF8n)]], address, (t, s) =>
    let_('k', shr(add(s, n(pageHeader + 8n + 0xFFFFn)), n(16n)), k =>
        if_(le(k, n(lastPage)),
            let_('run', call('self', 'take_run', [k]), run =>
            let_('page', if_(eq(run, n(0n)), call('self', 'pages', [k]), run), page =>
                stored('free', page, n(0n),
                    stored('bump', field(page, 4n), n(0n),
                        stored('used', field(page, 8n), n(1n),
                            stored('cls', field(page, 0xCn), n(largeClass),
                                stored('length', field(page, 0x18n), k,
                                    stored('listed', field(page, 0x1Cn), n(0n),
                                        let_('headed', memoryOf('store64', [field(page, pageHeader), or(n((largeClass << 32n) | 1n), shl(t, n(40n)))]), () =>
                                            field(page, pageHeader + 8n)))))))))),
            outOfMemory)))

/**
 * The paged heap's functions besides the root table and the call brackets:
 * `place` and `alloc`, the size classes, the pages and their growth, and
 * the counts.
 *
 * @type {readonly (readonly [string, Fn])[]}
 */
const pagedFunctions = [
    ['place', fn([['t', type], ['n', size]], address, (t, k) =>
        let_('size', rounded(k), s =>
            if_(le(s, n(largest)),
                call('self', 'small', [t, call('self', 'class_of', [s])]),
                call('self', 'large', [t, s]))))],
    ['alloc', fn([['t', type], ['n', size]], token, (t, k) => call('self', 'place', [t, k]))],
    // 8 to 128 bytes in steps of 8, then 4 classes for each doubling, each the doubling's start and a quarter more each
    ['class_of', fn([['s', int(0n, largest)]], sizeClass, s =>
        if_(le(s, n(0x80n)), if_(le(s, n(8n)), n(0n), sub(shr(s, n(3n)), n(1n))),
            if_(le(s, n(0x100n)), add(n(16n), shr(sub(s, n(0x81n)), n(5n))),
                if_(le(s, n(0x200n)), add(n(20n), shr(sub(s, n(0x101n)), n(6n))),
                    if_(le(s, n(0x400n)), add(n(24n), shr(sub(s, n(0x201n)), n(7n))),
                        if_(le(s, n(0x800n)), add(n(28n), shr(sub(s, n(0x401n)), n(8n))),
                            if_(le(s, n(0x1000n)), add(n(32n), shr(sub(s, n(0x801n)), n(9n))),
                                add(n(36n), shr(sub(s, n(0x1001n)), n(10n))))))))))],
    ['class_size', fn([['c', sizeClass]], int(8n, largest), c =>
        if_(lt(c, n(16n)), mul(add(c, n(1n)), n(8n)),
            let_('k', sub(c, n(16n)), k =>
                let_('base', shl(n(0x80n), shr(k, n(2n))), base =>
                    add(base, mul(add(and(k, n(3n)), n(1n)), shr(base, n(2n))))))))],
    // the first page of class `c`'s list, or a new one from the runs or the pages that no class has had
    ['small', fn([['t', type], ['c', sizeClass]], address, (t, c) =>
        let_('head', memoryOf('load32', [headAt(c)]), head =>
            call('self', 'take', [t, c, if_(eq(head, n(0n)), call('self', 'fresh', [c]), head)])))],
    ['fresh', fn([['c', sizeClass]], address, c =>
        let_('run', call('self', 'take_run', [n(1n)]), run =>
            let_('page', if_(eq(run, n(0n)), call('self', 'pages', [n(1n)]), run), page =>
                stored('free', page, n(0n),
                    stored('bump', field(page, 4n), field(page, pageHeader),
                        stored('used', field(page, 8n), n(0n),
                            stored('cls', field(page, 0xCn), c,
                                let_('listed', listed(c, page), () => page))))))))],
    // a block of class `c` from `page`, which has one free: its free list's first, or the next that no block has had
    ['take', fn([['t', type], ['c', sizeClass], ['page', address]], address, (t, c, page) =>
        let_('slot', add(call('self', 'class_size', [c]), n(8n)), slot =>
            let_('free', memoryOf('load32', [page]), free =>
                let_('at', if_(eq(free, n(0n)), memoryOf('load32', [field(page, 4n)]), free), at =>
                    let_('moved', if_(eq(free, n(0n)),
                        memoryOf('store32', [field(page, 4n), word(add(at, slot))]),
                        memoryOf('store32', [page, memoryOf('load32', [word(add(at, n(8n)))])])), () =>
                        let_('used', memoryOf('load32', [field(page, 8n)]), used =>
                            stored('counted', field(page, 8n), word(add(used, n(1n))),
                                let_('full', if_(eq(memoryOf('load32', [page]), n(0n)),
                                    if_(lt(add(page, n(0x1_0000n)), add(memoryOf('load32', [field(page, 4n)]), slot)), unlisted(c, page), make([])),
                                    make([])), () =>
                                    let_('headed', memoryOf('store64', [at, or(n(1n), or(shl(c, n(32n)), shl(t, n(40n))))]), () =>
                                        word(add(at, n(8n))))))))))))],
    // a block above the largest class: whole pages, a run whose first page's record says how many
    ['large', largeBlock],
    // `k` pages that no class has had, in a row
    ['pages', fn([['k', int(1n, lastPage)]], address, k =>
        let_('bump', memoryOf('load32', [bumpAt]), bump =>
            let_('after', add(bump, mul(k, n(0x1_0000n))), after =>
                if_(le(after, memoryOf('load32', [regionEndAt])),
                    let_('moved', memoryOf('store32', [bumpAt, word(after)]), () => bump),
                    let_('grown', call('self', 'grown', [k]), () => call('self', 'pages', [k]))))))],
    // the memory grown by a chunk, or by `k` pages where the request is more, a chunk would end past the last page,
    // or the host refuses a chunk; out of memory, with the memory as it was, where `k` pages would end past the last
    ['grown', fn([['k', int(1n, lastPage)]], unit, k =>
        // `k` pages that would end past the last page are out of memory before the memory grows at all
        if_(le(add(memoryOf('size', []), k), n(lastPage)),
            let_('chunk', if_(lt(k, n(chunk)), if_(le(add(memoryOf('size', []), n(chunk)), n(lastPage)), n(chunk), k), k), c =>
                let_('before', memoryOf('grow', [c]), g =>
                    if_(eq(g, n(-1n)),
                        let_('exact', memoryOf('grow', [k]), h =>
                            if_(eq(h, n(-1n)), outOfMemory, call('self', 'region', [h, k]))),
                        call('self', 'region', [g, c])))),
            outOfMemory))],
    // the `c` new pages from page `g` on: they extend the current region where they follow it, and start a new one
    // elsewhere, whose first page's record links it from the region before; the pages left in the region before
    // become a run
    ['region', fn([['g', pages], ['c', pages]], unit, (g, c) =>
        let_('last', add(g, c), last =>
            if_(lt(g, n(lastPage)),
                if_(le(last, n(lastPage)),
                    let_('at', word(mul(g, n(0x1_0000n))), at =>
                        let_('stop', word(mul(last, n(0x1_0000n))), stop =>
                            let_('end', memoryOf('load32', [regionEndAt]), end =>
                                let_('current', memoryOf('load32', [currentRegionAt]), current =>
                                    if_(if_(eq(current, n(0n)), false_, eq(at, end)),
                                        stored('extended', regionEndAt, stop, memoryOf('store32', [field(current, 0x24n), stop])),
                                        newRegion(at, stop, end, current)))))),
                    outOfMemory),
                outOfMemory)))],
    // the run of `k` pages from `at` among the runs of pages that hold no block, which are in address order, joined
    // with the run before it and the run after it where they touch
    ['insert_run', fn([['at', address], ['k', int(1n, lastPage)]], unit, (at, k) =>
        stored('cls', field(at, 0xCn), n(none),
            // the pages' own length, kept where they join the run before, so a walk that steps onto them from the
            // page before, as the recount's sweep may once it freed that page, passes over them
            stored('own', field(at, 0x18n), k,
                stored('used', field(at, 8n), n(0n),
                    stored('listed', field(at, 0x1Cn), n(0n),
                        loop('find', [['prev', address, n(0n)], ['cur', address, memoryOf('load32', [runsAt])]], (prev, cur) =>
                            if_(if_(eq(cur, n(0n)), false_, lt(cur, at)),
                                next('find', [['prev', cur], ['cur', memoryOf('load32', [field(cur, 0x14n)])]]),
                                call('self', 'linked_run', [prev, at, k, cur]))))))))],
    ['linked_run', fn([['prev', address], ['at', address], ['k', int(1n, lastPage)], ['cur', address]], unit, (prev, at, k, cur) =>
        let_('joins', if_(eq(cur, n(0n)), false_, eq(add(at, mul(k, n(0x1_0000n))), cur)), joins =>
            let_('len', if_(joins, add(k, memoryOf('load32', [field(cur, 0x18n)])), k), len =>
                let_('after', if_(joins, memoryOf('load32', [field(cur, 0x14n)]), cur), after =>
                    let_('before', if_(eq(prev, n(0n)), n(0n), memoryOf('load32', [field(prev, 0x18n)])), before =>
                        if_(if_(eq(prev, n(0n)), false_, eq(add(prev, mul(before, n(0x1_0000n))), at)),
                            stored('grown', field(prev, 0x18n), word(add(before, len)),
                                memoryOf('store32', [field(prev, 0x14n), after])),
                            stored('length', field(at, 0x18n), word(len),
                                stored('next', field(at, 0x14n), after,
                                    memoryOf('store32', [if_(eq(prev, n(0n)), runsAt, field(prev, 0x14n)), at])))))))))],
    // the last `k` pages of the first run of pages that hold no block that has as many, or 0 where none has
    ['take_run', fn([['k', int(1n, lastPage)]], address, k =>
        loop('take', [['prev', address, n(0n)], ['cur', address, memoryOf('load32', [runsAt])]], (prev, cur) =>
            if_(eq(cur, n(0n)), n(0n),
                let_('len', memoryOf('load32', [field(cur, 0x18n)]), len =>
                    if_(lt(len, k),
                        next('take', [['prev', cur], ['cur', memoryOf('load32', [field(cur, 0x14n)])]]),
                        if_(eq(len, k),
                            let_('unlinked', memoryOf('store32', [if_(eq(prev, n(0n)), runsAt, field(prev, 0x14n)), memoryOf('load32', [field(cur, 0x14n)])]), () => cur),
                            // `len` is above `k` here, which a range cannot say, so the difference is taken past 2^32 and masked
                            let_('left', word(sub(add(len, n(0x1_0000_0000n)), k)), left =>
                                stored('shrunk', field(cur, 0x18n), left,
                                    word(add(cur, mul(left, n(0x1_0000n))))))))))))],
    ['dup', fn([['b', box]], unit, b => let_('p', addressOf(b), p =>
        if_(lt(p, n(8n)), assumed('not a block'),
            let_('at', sub(p, n(8n)), at =>
                let_('count', memoryOf('load32', [at]), count =>
                    if_(eq(count, n(0n)), assumed('count of 0'),
                        if_(eq(count, n(0xFFFF_FFFFn)), assumed('a count past 32 bits'),
                            memoryOf('store32', [at, add(count, n(1n))]))))))))],
    ['drop', fn([['b', box]], bool, b => let_('p', addressOf(b), p =>
        if_(lt(p, n(8n)), assumed('not a block'),
            let_('at', sub(p, n(8n)), at =>
                let_('count', memoryOf('load32', [at]), count =>
                    if_(eq(count, n(0n)), assumed('count of 0'),
                        let_('dropped', memoryOf('store32', [at, sub(count, n(1n))]), () =>
                            if_(eq(count, n(1n)), true_, false_))))))))],
    ['unique', fn([['b', box]], bool, b => let_('p', addressOf(b), p =>
        if_(lt(p, n(8n)), assumed('not a block'), onlyOwner(memoryOf('load32', [sub(p, n(8n))])))))],
    // the address of a block, for a read: the paged heap keeps no tag yet, so a box names its block by its address
    ['check', hint({ inline: 'always' }, fn([['b', box]], address, addressOf))],
    // a released block back to its page's free list, or a large block's pages to the runs; a page with no block left
    // becomes a run, and one that was full goes back to its class's list
    ['free', fn([['b', box]], unit, b => let_('p', addressOf(b), p =>
        if_(lt(p, n(8n)), assumed('not a block'),
            let_('at', sub(p, n(8n)), at =>
                if_(eq(memoryOf('load32', [at]), n(0n)),
                    let_('c', memoryOf('load8', [add(at, n(4n))]), c =>
                        if_(eq(c, n(none)), assumed('a second free'),
                            let_('freed', memoryOf('store8', [add(at, n(4n)), n(none)]), () =>
                                let_('page', and(p, n(0xFFFF_0000n)), page =>
                                    if_(eq(c, n(largeClass)), call('self', 'free_run', [page]),
                                        if_(lt(c, n(40n)), call('self', 'free_small', [c, page, at, p]), assumed('not a block'))))))),
                    assumed('free of a live block'))))))],
    ['free_small', fn([['c', sizeClass], ['page', address], ['at', address], ['p', address]], unit, (c, page, at, p) =>
        stored('link', p, memoryOf('load32', [page]),
            stored('free', page, at,
                let_('used', memoryOf('load32', [field(page, 8n)]), used =>
                    if_(eq(used, n(0n)), assumed('no live block'),
                        let_('left', sub(used, n(1n)), left =>
                            stored('counted', field(page, 8n), left,
                                if_(eq(left, n(0n)),
                                    // a page holds 7 blocks or more, so the free of one of them listed it again before the last
                                    let_('out', unlisted(c, page), () => call('self', 'insert_run', [page, n(1n)])),
                                    if_(eq(memoryOf('load32', [field(page, 0x1Cn)]), n(0n)), listed(c, page), make([]))))))))))],
    ['free_run', fn([['page', address]], unit, page =>
        let_('k', memoryOf('load32', [field(page, 0x18n)]), k =>
            if_(lt(k, n(1n)), assumed('not a block'), if_(le(k, n(lastPage)), call('self', 'insert_run', [page, k]), assumed('not a block')))))],
]

/**
 * The release paged heap's functions that keep the freed blocks of the
 * small classes in a list for each class, whatever page they are in, so
 * that a block that a program frees and the next that it allocates of that
 * class read and write no page's record. A listed block is as free as one in
 * its page's list, by its class byte, so a second `free` and the recount
 * see it as such, but its page still counts it, and so stays its class's.
 *
 * @type {readonly (readonly [string, Fn])[]}
 */
const cachedFunctions = [
    ['place', fn([['t', type], ['n', size]], address, (t, k) =>
        let_('size', rounded(k), s =>
            if_(le(s, n(8n * cachedClasses)),
                let_('c', if_(le(s, n(8n)), n(0n), sub(shr(s, n(3n)), n(1n))), c =>
                    let_('list', memoryOf('load64', [cachedAt(c)]), list =>
                        if_(eq(list, n(0n)), call('self', 'small', [t, c]),
                            let_('p', word(list), p =>
                                let_('rest', memoryOf('store64', [cachedAt(c), memoryOf('load64', [p])]), () =>
                                    if_(lt(p, n(8n)), assumed('not a block'),
                                        let_('headed', memoryOf('store64', [sub(p, n(8n)), or(n(1n), or(shl(c, n(32n)), shl(t, n(40n))))]), () => p))))))),
                if_(le(s, n(largest)),
                    call('self', 'small', [t, call('self', 'class_of', [s])]),
                    call('self', 'large', [t, s])))))],
    // a released block to its class's own list, or, where the class has none or it is full, to its page
    ['free', fn([['b', box]], unit, b => let_('p', addressOf(b), p =>
        if_(lt(p, n(8n)), assumed('not a block'),
            let_('at', sub(p, n(8n)), at =>
                if_(eq(memoryOf('load32', [at]), n(0n)),
                    let_('c', memoryOf('load8', [add(at, n(4n))]), c =>
                        if_(eq(c, n(none)), assumed('a second free'),
                            let_('freed', memoryOf('store8', [add(at, n(4n)), n(none)]), () =>
                                if_(lt(c, n(cachedClasses)),
                                    let_('list', memoryOf('load64', [cachedAt(c)]), list =>
                                        let_('held', shr(list, n(32n)), held =>
                                            if_(lt(held, n(cachedMost)),
                                                let_('rest', memoryOf('store64', [p, list]), () =>
                                                    memoryOf('store64', [cachedAt(c), or(p, shl(add(held, n(1n)), n(32n)))])),
                                                call('self', 'free_small', [c, and(p, n(0xFFFF_0000n)), at, p])))),
                                    call('self', 'free_paged', [c, at, p]))))),
                    assumed('free of a live block'))))))],
    ['free_paged', fn([['c', u(8)], ['at', address], ['p', address]], unit, (c, at, p) =>
        let_('page', and(p, n(0xFFFF_0000n)), page =>
            if_(eq(c, n(largeClass)), call('self', 'free_run', [page]),
                if_(lt(c, n(40n)), call('self', 'free_small', [c, page, at, p]), assumed('not a block')))))],
]

/**
 * Which pass of the recount a walk takes: 0 sets each count to 0, 2 adds
 * 1 to each block that an item of a block that holds references names, 1
 * frees each block whose count is still 0.
 */
const pass = int(0n, 2n)

/**
 * Whether the type `t` of a block is one whose blocks hold references: an
 * array's, L0's kind 6, or an object's, kind 7, whose key list holds a key
 * and then its value in each pair of slots, so its items are walked as an
 * array's are
 * ([containers.md, choice 2](../../../../doc/sasha-gil/ir/containers.md#2-how-the-recount-sees-an-element)),
 * or a function's, kind 8, whose text, word of code and frame are slots as
 * an array's items are
 * ([functions.md, choice 1](../../../../doc/sasha-gil/ir/functions.md#1-a-functions-block)).
 *
 * @type {(t: Term) => Term}
 */
const holdsRefs = t => if_(eq(shr(t, n(5n)), n(3n)), true_, eq(shr(t, n(4n)), n(8n)))

/**
 * Whether the box `b` names a block of the IR heap: a dynamic reference
 * whose kind nibble is 9 to 13. A number, a scalar, a short string and a
 * reference of NaNVM's name none, and the recount leaves them alone
 * (containers.md, choice 9).
 *
 * @type {(b: Term) => Term}
 */
const isIrRef = b => if_(eq(and(b, n(0xFFF0_0000_0000_0003n)), n(0x7FF0_0000_0000_0002n)),
    let_('nibble', and(shr(b, n(48n)), n(0xFn)), t => if_(le(n(9n), t), le(t, n(13n)), false_)),
    false_)

/**
 * `body` of each item of the block at `p` that holds references, as an
 * array's block does: its length in the low 32 bits at `+0`, its capacity
 * in the high 32, and from `+16` one box per item; a length past the
 * capacity is forged.
 *
 * @type {(p: Term, body: (b: Term) => Term) => Term}
 */
const eachItem = (p, body) => let_('len', memoryOf('load32', [p]), len =>
    if_(le(len, memoryOf('load32', [or(p, n(4n))])),
        loop('items', [['j', u(32), n(0n)]], j => if_(lt(j, len),
            let_('item', memoryOf('load64', [word(add(add(p, n(16n)), shl(j, n(3n))))]), b =>
                let_('visited', body(b), () => next('items', [['j', word(add(j, n(1n)))]]))),
            make([]))),
        misuse('not a block')))

/**
 * The worklist after the items of the block at `p`, which holds references,
 * are given up onto `head`, the box at the top of a list of blocks whose
 * count reached 0 and whose items are still to give up, each linked to the
 * next through its word at `+8`, 0 at the end: a block of the IR heap that
 * an item names loses 1 from its count, and where it reaches 0, it is freed
 * at once where it holds no references, or gives back the root of its
 * NaNVM copy, whose handle the word at `+8` held, and goes on top of the
 * list. The
 * list lets a release go as deep as the arrays nest with no call per level
 * ([containers.md, choice 2](../../../../doc/sasha-gil/ir/containers.md#2-how-the-recount-sees-an-element)).
 *
 * @type {(p: Term, head: Term) => Term}
 */
const releaseItems = (p, head) => let_('len', memoryOf('load32', [p]), len =>
    if_(le(len, memoryOf('load32', [or(p, n(4n))])),
        loop('items', [['j', u(32), n(0n)], ['top', box, head]], (j, h) => if_(lt(j, len),
            let_('item', memoryOf('load64', [word(add(add(p, n(16n)), shl(j, n(3n))))]), x =>
                let_('rest', if_(isIrRef(x),
                    if_(call('self', 'drop', [x]),
                        if_(holdsRefs(memoryOf('load8', [word(add(addressOf(x), n(0xFFFF_FFFDn)))])),
                            let_('gone', call('self', 'release_copy', [addressOf(x)]), () =>
                                let_('linked', memoryOf('store64', [word(add(addressOf(x), n(8n))), h]), () => x)),
                            let_('freed', call('self', 'free', [x]), () => h)),
                        h),
                    h), rest => next('items', [['j', word(add(j, n(1n)))], ['top', rest]]))),
            h)),
        misuse('not a block')))

/**
 * The paged heap's recount from the roots (H4c,
 * [heap.md, A caught throw](../../../../doc/sasha-gil/ir/heap.md#a-caught-throw)),
 * which `recover` runs, and `leave` where a nested `recover` marked it,
 * once no call is left: a walk of every block sets its count to 0, each
 * slot that `root` filled adds 1 to its block's count, and a second walk
 * frees each block whose count is still 0, as `free` does, so its page and
 * its class's list end as they would after the program's own `free`. The
 * walk goes through the regions in the order they were made, which is
 * address order, and through each region's pages: a class's page slot by
 * slot up to the next slot that no block has had, a large block's run as
 * its one block, and a run of pages that hold no block passed over.
 * Between the roots and the sweep a third walk counts edges: each item of
 * a block that holds references (an array's, type `0x6X`, or an object's, `0x7X`) that names a
 * block of the IR heap adds 1 to that block's count,
 * live or not, so the sweep frees a block that only abandoned blocks hold,
 * and a block that a rooted array holds keeps its count. The sweep
 * releases a block at 0 as the hooks' last drop would: each item of the IR
 * heap that it holds is dropped, and freed in turn where its count reaches
 * 0, before the block is freed. FJS values make no cycle, so no edge keeps
 * a dead block alive, and a block that the sweep frees ahead of the walk
 * is passed over there as free. NaNVM's items are left alone
 * (containers.md, choice 9).
 *
 * @type {readonly (readonly [string, Fn])[]}
 */
const recountFunctions = [
    ['recount', fn([], unit, () =>
        let_('zeroed', call('self', 'walk', [n(0n)]), () =>
            let_('marked', call('self', 'mark_roots', []), () =>
                let_('edges', call('self', 'walk', [n(2n)]), () =>
                    call('self', 'walk', [n(1n)])))))],
    // 1 more on the count of the block that each item of the block at `p` names, where it is the IR heap's
    ['mark_items', fn([['p', address]], unit, p => eachItem(p, b => if_(isIrRef(b), call('self', 'mark', [b]), make([]))))],
    // the block of box `b`, whose count is 0: each item of the IR heap that it holds given up first, which may free
    // more, and the root that parks its NaNVM copy, then the block itself, as `free` does; a block whose count the
    // items take to 0 gives back its copy's root and waits on a worklist, linked through its `+8` word, so the release
    // takes no call per level of nesting
    ['release_block', fn([['b', box]], unit, b => let_('p', addressOf(b), p => if_(lt(p, n(8n)), misuse('not a block'),
        let_('copied', if_(holdsRefs(memoryOf('load8', [add(sub(p, n(8n)), n(5n))])), call('self', 'release_copy', [p]), make([])), () =>
            loop('release', [['cur', box, b], ['head', box, n(0n)]], (cur, head) =>
                let_('q', addressOf(cur), q =>
                    let_('rest', if_(holdsRefs(memoryOf('load8', [word(add(q, n(0xFFFF_FFFDn)))])), releaseItems(q, head), head), rest =>
                        let_('freed', call('self', 'free', [cur]), () =>
                            if_(eq(rest, n(0n)), make([]),
                                next('release', [['cur', rest], ['head', memoryOf('load64', [word(add(addressOf(rest), n(8n)))])]]))))))))))],
    // the root that parks the NaNVM copy of the container at `p`, whose word at `+8` holds its handle plus one, or 0,
    // given back where `recover` has not revoked it: NaNVM's count of the copy is not dropped, as the heap reaches no
    // NaNVM (containers.md, choice 9)
    ['release_copy', fn([['p', address]], unit, p => let_('word', memoryOf('load64', [word(add(p, n(8n)))]), w => if_(eq(w, n(0n)), make([]),
        // the handle is the low word less one, which the mask keeps a handle where the word is 0 past bit 31
        let_('h', and(add(and(w, n(0xFFFF_FFFFn)), n(0xFFFF_FFFFn)), n(0xFFFF_FFFFn)), h => if_(eq(call('self', 'parked', [h]), n(0n)), make([]),
            let_('unrooted', call('self', 'unroot', [h]), () => make([])))))))],
    // the regions from the first, each up to its end, or the current one up to the next page that no class has had
    ['walk', fn([['pass', pass]], unit, phase =>
        loop('regions', [['r', address, memoryOf('load32', [firstRegionAt])]], r =>
            if_(eq(r, n(0n)), make([]),
                let_('stop', if_(eq(r, memoryOf('load32', [currentRegionAt])), memoryOf('load32', [bumpAt]), memoryOf('load32', [field(r, 0x24n)])), stop =>
                    let_('pages', call('self', 'walk_pages', [phase, r, stop]), () =>
                        next('regions', [['r', memoryOf('load32', [field(r, 0x20n)])]]))))))],
    // the pages from `from` up to `stop`: a run's length is read before its block is freed, which may join it with
    // the run before
    ['walk_pages', fn([['pass', pass], ['from', address], ['stop', address]], unit, (phase, from, stop) =>
        loop('pages', [['page', address, from]], page =>
            if_(lt(page, stop),
                let_('cls', memoryOf('load32', [field(page, 0xCn)]), c =>
                    if_(lt(c, n(40n)),
                        let_('slots', call('self', 'walk_slots', [phase, c, page]), () =>
                            next('pages', [['page', word(add(page, n(0x1_0000n)))]])),
                        let_('k', memoryOf('load32', [field(page, 0x18n)]), k =>
                            if_(eq(k, n(0n)), misuse('not a page'),
                                let_('after', add(page, mul(k, n(0x1_0000n))), after =>
                                    if_(le(after, stop),
                                        let_('large', if_(eq(c, n(largeClass)), call('self', 'visit', [phase, field(page, pageHeader + 8n)]),
                                            if_(eq(c, n(none)), make([]), misuse('not a page'))), () =>
                                            next('pages', [['page', word(after)]])),
                                        misuse('not a page'))))))),
                make([]))))],
    // the slots of class `c`'s page at `page`, up to the next that no block has had
    ['walk_slots', fn([['pass', pass], ['c', sizeClass], ['page', address]], unit, (phase, c, page) =>
        let_('slot', add(call('self', 'class_size', [c]), n(8n)), slot =>
            let_('end', memoryOf('load32', [field(page, 4n)]), end =>
                loop('slots', [['at', address, field(page, pageHeader)]], at =>
                    if_(lt(at, end),
                        let_('visited', call('self', 'visit', [phase, word(add(at, n(8n)))]), () =>
                            next('slots', [['at', word(add(at, slot))]])),
                        make([]))))))],
    // the block at `p`, where no `free` took it: its count set to 0, its items counted, or released where its count is 0
    ['visit', fn([['pass', pass], ['p', address]], unit, (phase, p) =>
        if_(lt(p, n(8n)), misuse('not a block'),
            let_('at', sub(p, n(8n)), at =>
                if_(eq(memoryOf('load8', [add(at, n(4n))]), n(none)), make([]),
                    if_(eq(phase, n(0n)), memoryOf('store32', [at, n(0n)]),
                        if_(eq(phase, n(2n)),
                            if_(holdsRefs(memoryOf('load8', [add(at, n(5n))])), call('self', 'mark_items', [p]), make([])),
                            if_(eq(memoryOf('load32', [at]), n(0n)), call('self', 'release_block', [p]), make([]))))))))],
    // 1 more on the count of the block of each box that `root` keeps
    ['mark_roots', fn([], unit, () =>
        loop('roots', [['i', int(0n, rootsCapacity), n(0n)]], i =>
            if_(lt(i, n(rootsCapacity)),
                let_('slot', and(add(rootsBase(pagedMeta), shl(i, n(4n))), n(0xFFFF_FFFFn)), slot =>
                    let_('b', memoryOf('load64', [slot]), b =>
                        let_('counted', if_(eq(b, n(0n)), make([]),
                            if_(eq(and(memoryOf('load32', [or(slot, n(8n))]), n(irRoot)), n(0n)), make([]),
                                call('self', 'mark', [b]))), () =>
                            next('roots', [['i', add(i, n(1n))]])))),
                make([]))))],
    ['mark', fn([['b', box]], unit, b => let_('p', addressOf(b), p =>
        if_(lt(p, n(8n)), misuse('not a block'),
            let_('at', sub(p, n(8n)), at =>
                if_(eq(memoryOf('load8', [add(at, n(4n))]), n(none)), misuse('a root of a free block'),
                    let_('count', memoryOf('load32', [at]), count =>
                        if_(eq(count, n(0xFFFF_FFFFn)), misuse('a count past 32 bits'),
                            memoryOf('store32', [at, add(count, n(1n))]))))))))],
]

/** Where the debug paged heap's state keeps the count of blocks whose count is above 0. */
const pagedLiveAt = field(state, 0x18n)

/**
 * Where the debug paged heap's state keeps the first run of its list of
 * freed large blocks, linked through each run's first page's `+0x14`
 * word, which a large run's record does not use otherwise.
 */
const freedLargeAt = field(state, 0x1Cn)

/**
 * The byte of the debug paged heap's page map for the page at `page`: the
 * third page from the state, one byte for each of the memory's 65,536
 * pages, 1 where a block has started its page (a class's page, or a large
 * block's run's first), 0 elsewhere, so a run's later pages, which hold a
 * block's payload, are never read as a page record.
 *
 * @type {(page: Term) => Term}
 */
const pageMapAt = page => word(add(add(state, n(0x2_0000n)), shr(page, n(16n))))

/**
 * `body` of the address `p` that box `b` names and its header's address
 * `at`, in the debug paged heap, where a block starts there and its
 * header's tag, bits 48 to 63, is the box's, bits 32 to 47: in a page
 * that the page map marks, a slot of a class's page below the next
 * slot that no block has had, or a large block's run's first. Elsewhere a
 * misuse.
 *
 * @type {(b: Term, body: (p: Term, at: Term) => Term) => Term}
 */
const taggedBlock = (b, body) => let_('p', addressOf(b), p =>
    if_(lt(p, n(pageHeader + 8n)), notBlock,
        let_('at', sub(p, n(8n)), at =>
            let_('page', and(p, n(0xFFFF_0000n)), page =>
                // only a page where a block has started holds a page record: not the state, meta or map pages,
                // not the memory below them, and not a large block's run's later pages, which hold its payload
                if_(eq(memoryOf('load8', [pageMapAt(page)]), n(0n)), notBlock,
                let_('cls', memoryOf('load32', [field(page, 0xCn)]), c =>
                    let_('starts', if_(lt(c, n(40n)),
                        let_('slot', add(call('self', 'class_size', [c]), n(8n)), slot =>
                            let_('offset', word(sub(add(at, n(0x1_0000_0000n)), field(page, pageHeader))), offset =>
                                if_(lt(offset, n(0x1_0000n)),
                                    // the quotient of two integers below 2^16 is exact enough in a float for its floor
                                    if_(lt(at, memoryOf('load32', [field(page, 4n)])), eq(mul(trunc_sat(int(0n, 0xFFFFn), div(float(offset), float(slot))), slot), offset), false_),
                                    false_))),
                        if_(eq(c, n(largeClass)), eq(at, field(page, pageHeader)), false_)), starts =>
                        if_(starts,
                            if_(eq(memoryOf('load16', [or(at, n(6n))]), and(shr(b, n(32n)), n(0xFFFFn))), body(p, at), misuse('a stale reference')),
                            notBlock))))))))

/** One live block more or less in the debug paged heap, then `then`. @type {(more: boolean, then: Term) => Term} */
const lived = (more, then) => let_('live', memoryOf('load32', [pagedLiveAt]), live =>
    more
        ? if_(eq(live, n(0xFFFF_FFFFn)), misuse('a count past 32 bits'), stored('lived', pagedLiveAt, add(live, n(1n)), then))
        : if_(eq(live, n(0n)), misuse('no live block'), stored('lived', pagedLiveAt, sub(live, n(1n)), then)))

/**
 * The debug paged heap's functions that differ from the release one's
 * (H4d): each header keeps a 16-bit tag in bits 48 to 63, which `alloc`
 * puts in its token and every function that takes a box compares, and
 * which a `free`, the recount's included, moves on, so that a stale box
 * traps even where its block was reused. A block whose tag has taken all
 * 65,536 values is retired and never reused. Storage keeps its shape
 * ([heap.md](../../../../doc/sasha-gil/ir/heap.md#what-every-counting-variant-shares)):
 * a page that empties stays with its class, and a freed large block's
 * run is reused whole, in place, by the next large block that fits in it,
 * so a header never moves and its tag only moves on. It counts its live blocks for `live`, and `type_of` answers a
 * block's type.
 *
 * @type {readonly (readonly [string, Fn])[]}
 */
const taggedFunctions = [
    ['alloc', fn([['t', type], ['n', size]], token, (t, k) => let_('p', call('self', 'place', [t, k]), p =>
        if_(lt(p, n(8n)), notBlock,
            // its page, a class's or a large run's first, is marked as one where a block starts
            let_('mapped', memoryOf('store8', [pageMapAt(and(p, n(0xFFFF_0000n))), n(1n)]), () =>
                lived(true, or(p, shl(memoryOf('load16', [sub(p, n(2n))]), n(32n))))))))],
    ['take', fn([['t', type], ['c', sizeClass], ['page', address]], address, (t, c, page) =>
        let_('slot', add(call('self', 'class_size', [c]), n(8n)), slot =>
            let_('free', memoryOf('load32', [page]), free =>
                let_('at', if_(eq(free, n(0n)), memoryOf('load32', [field(page, 4n)]), free), at =>
                    let_('moved', if_(eq(free, n(0n)),
                        memoryOf('store32', [field(page, 4n), word(add(at, slot))]),
                        memoryOf('store32', [page, memoryOf('load32', [word(add(at, n(8n)))])])), () =>
                        let_('used', memoryOf('load32', [field(page, 8n)]), used =>
                            stored('counted', field(page, 8n), word(add(used, n(1n))),
                                let_('full', if_(eq(memoryOf('load32', [page]), n(0n)),
                                    if_(lt(add(page, n(0x1_0000n)), add(memoryOf('load32', [field(page, 4n)]), slot)), unlisted(c, page), make([])),
                                    make([])), () =>
                                    // the slot's tag stays: a free moved it on, and a slot that no block has had holds 0
                                    let_('headed', memoryOf('store64', [at, or(or(n(1n), or(shl(c, n(32n)), shl(t, n(40n)))), shl(memoryOf('load16', [or(at, n(6n))]), n(48n)))]), () =>
                                        word(add(at, n(8n))))))))))))],
    ['dup', fn([['b', box]], unit, b => taggedBlock(b, (_, at) =>
        let_('count', memoryOf('load32', [at]), count =>
            if_(eq(count, n(0n)), misuse('count of 0'),
                if_(eq(count, n(0xFFFF_FFFFn)), misuse('a count past 32 bits'),
                    memoryOf('store32', [at, add(count, n(1n))]))))))],
    ['drop', fn([['b', box]], bool, b => taggedBlock(b, (_, at) =>
        let_('count', memoryOf('load32', [at]), count =>
            if_(eq(count, n(0n)), misuse('count of 0'),
                let_('dropped', memoryOf('store32', [at, sub(count, n(1n))]), () =>
                    if_(eq(count, n(1n)), lived(false, true_), false_))))))],
    ['unique', fn([['b', box]], bool, b => taggedBlock(b, (_, at) => onlyOwner(memoryOf('load32', [at]))))],
    // the address of a block whose count is above 0 and whose tag is the box's, for a read
    ['check', fn([['b', box]], address, b => taggedBlock(b, (p, at) =>
        if_(eq(memoryOf('load32', [at]), n(0n)), misuse('count of 0'), p)))],
    // a released block's tag moves on, or the block retires at the last tag; a small one goes back to its page's free
    // list, and a large one's run goes to the list of freed large blocks
    ['free', fn([['b', box]], unit, b => taggedBlock(b, (p, at) =>
        if_(eq(memoryOf('load32', [at]), n(0n)),
            let_('c', memoryOf('load8', [add(at, n(4n))]), c =>
                if_(eq(c, n(none)), misuse('a second free'),
                    let_('freed', memoryOf('store8', [add(at, n(4n)), n(none)]), () =>
                        let_('tag', memoryOf('load16', [or(at, n(6n))]), tag =>
                            if_(eq(tag, n(0xFFFFn)), make([]),
                                let_('moved', memoryOf('store16', [or(at, n(6n)), add(tag, n(1n))]), () =>
                                    if_(lt(c, n(40n)), call('self', 'free_small', [c, and(p, n(0xFFFF_0000n)), at, p]),
                                        call('self', 'free_large', [and(p, n(0xFFFF_0000n))])))))))),
            misuse('free of a live block'))))],
    // a freed large block's run first in the list of freed large blocks, its header where it was, with its tag
    ['free_large', fn([['page', address]], unit, page =>
        stored('link', field(page, 0x14n), memoryOf('load32', [freedLargeAt]),
            memoryOf('store32', [freedLargeAt, page])))],
    // a large block in the run of a freed large block, the smallest that has as many pages, or the release heap's
    // large block where none has: the run keeps its length and its header its place, and the header's tag stays, as
    // its free moved it on
    ['large', fn([['t', type], ['s', int(largest + 1n, 0xFFFF_FFF8n)]], address, (t, s) =>
        let_('k', shr(add(s, n(pageHeader + 8n + 0xFFFFn)), n(16n)), k =>
            if_(le(k, n(lastPage)),
                let_('page', call('self', 'take_freed', [k]), page =>
                    if_(eq(page, n(0n)), call('self', 'new_large', [t, s]),
                        let_('used', memoryOf('store32', [field(page, 8n), n(1n)]), () =>
                            let_('headed', memoryOf('store64', [field(page, pageHeader),
                                or(n((largeClass << 32n) | 1n), or(shl(t, n(40n)), shl(memoryOf('load16', [field(page, pageHeader + 6n)]), n(48n))))]), () =>
                                field(page, pageHeader + 8n))))),
                outOfMemory)))],
    ['new_large', largeBlock],
    // the run of the freed large block with the fewest pages that are `k` or more, out of the list, or 0 where none
    // has as many: a run of exactly `k` pages ends the search
    ['take_freed', fn([['k', int(1n, lastPage)]], address, k =>
        loop('find', [
            ['prev', address, n(0n)],
            ['cur', address, memoryOf('load32', [freedLargeAt])],
            ['bestPrev', address, n(0n)],
            ['best', address, n(0n)],
            ['bestLen', address, n(0xFFFF_FFFFn)],
        ], (prev, cur, bestPrev, best, bestLen) =>
            let_('len', if_(eq(cur, n(0n)), n(0n), memoryOf('load32', [field(cur, 0x18n)])), len =>
                if_(if_(eq(cur, n(0n)), false_, if_(lt(len, k), false_, lt(len, bestLen))),
                    if_(eq(len, k),
                        call('self', 'unfreed', [prev, cur]),
                        next('find', [['prev', cur], ['cur', memoryOf('load32', [field(cur, 0x14n)])], ['bestPrev', prev], ['best', cur], ['bestLen', len]])),
                    if_(eq(cur, n(0n)),
                        if_(eq(best, n(0n)), n(0n), call('self', 'unfreed', [bestPrev, best])),
                        next('find', [['prev', cur], ['cur', memoryOf('load32', [field(cur, 0x14n)])], ['bestPrev', bestPrev], ['best', best], ['bestLen', bestLen]]))))))],
    // the run at `cur`, after `prev` or first, out of the list of freed large blocks
    ['unfreed', fn([['prev', address], ['cur', address]], address, (prev, cur) =>
        let_('unlinked', memoryOf('store32', [if_(eq(prev, n(0n)), freedLargeAt, field(prev, 0x14n)), memoryOf('load32', [field(cur, 0x14n)])]), () => cur))],
    // a page that holds no block stays with its class, in its list
    ['free_small', fn([['c', sizeClass], ['page', address], ['at', address], ['p', address]], unit, (c, page, at, p) =>
        stored('link', p, memoryOf('load32', [page]),
            stored('free', page, at,
                let_('used', memoryOf('load32', [field(page, 8n)]), used =>
                    if_(eq(used, n(0n)), misuse('no live block'),
                        stored('counted', field(page, 8n), sub(used, n(1n)),
                            if_(eq(memoryOf('load32', [field(page, 0x1Cn)]), n(0n)), listed(c, page), make([]))))))))],
    // the sweep releases a block by its box, with its tag
    ['visit', fn([['pass', pass], ['p', address]], unit, (phase, p) =>
        if_(lt(p, n(8n)), misuse('not a block'),
            let_('at', sub(p, n(8n)), at =>
                if_(eq(memoryOf('load8', [add(at, n(4n))]), n(none)), make([]),
                    if_(eq(phase, n(0n)), memoryOf('store32', [at, n(0n)]),
                        if_(eq(phase, n(2n)),
                            if_(holdsRefs(memoryOf('load8', [add(at, n(5n))])), call('self', 'mark_items', [p]), make([])),
                            if_(eq(memoryOf('load32', [at]), n(0n)),
                                call('self', 'release_block', [or(p, shl(memoryOf('load16', [or(at, n(6n))]), n(32n)))]),
                                make([]))))))))],
    ['recount', fn([], unit, () =>
        stored('unlived', pagedLiveAt, n(0n),
            let_('zeroed', call('self', 'walk', [n(0n)]), () =>
                let_('marked', call('self', 'mark_roots', []), () =>
                    let_('edges', call('self', 'walk', [n(2n)]), () =>
                        call('self', 'walk', [n(1n)]))))))],
    ['mark', fn([['b', box]], unit, b => taggedBlock(b, (_, at) =>
        if_(eq(memoryOf('load8', [add(at, n(4n))]), n(none)), misuse('a root of a free block'),
            let_('count', memoryOf('load32', [at]), count =>
                if_(eq(count, n(0xFFFF_FFFFn)), misuse('a count past 32 bits'),
                    let_('marked', memoryOf('store32', [at, add(count, n(1n))]), () =>
                        if_(eq(count, n(0n)), lived(true, make([])), make([]))))))))],
    ['live', fn([], u(32), () => memoryOf('load32', [pagedLiveAt]))],
    ['type_of', fn([['b', box]], type, b => taggedBlock(b, (_, at) =>
        if_(eq(memoryOf('load32', [at]), n(0n)), misuse('count of 0'), memoryOf('load8', [add(at, n(5n))]))))],
]

/** `fns` with each of `more` in place of the function of its name, and those of no such name after. @type {(fns: readonly (readonly [string, Fn])[], more: readonly (readonly [string, Fn])[]) => readonly (readonly [string, Fn])[]} */
const overridden = (fns, more) => [
    ...fns.map(([k, f]) => /** @type {const} */ ([k, more.find(([m]) => m === k)?.[1] ?? f])),
    ...more.filter(([m]) => !fns.some(([k]) => k === m)),
]

/**
 * `then` where box `b`, which a paged heap's `root` takes, is a reference
 * into the IR heap (`isIrRef`), a misuse otherwise: the recount counts each
 * root at its block's header, so a host's box or a NaNVM handle there would
 * have it write where no block is
 * ([host-held-roots.md, defect C](../../../../doc/sasha-gil/ir/host-held-roots.md#1-summary)).
 *
 * @type {(b: Term, then: Term) => Term}
 */
const rootable = (b, then) => if_(isIrRef(b), then, misuse('not a box'))

/**
 * The paged heap, the production heap of release builds
 * ([heap.md, Paged size classes](../../../../doc/sasha-gil/ir/heap.md#paged-size-classes-the-production-heap),
 * [h4.md](../../../../doc/sasha-gil/ir/h4.md), H4b): memory in pages of
 * 64 KiB, each page of one size class with its own free list, and a block
 * above the largest class in a run of whole pages. It counts in the
 * 8-byte header before each block, as the debug arena does, and a block
 * whose count reached 0 and that `free` took is reused by its class.
 *
 * - **The state's page** holds the next page that no class has had, the
 *   end of the region it is in, the first run of pages that hold no block,
 *   call depth, the first and current regions, and from `0x40` the first
 *   page of each class's list of pages that have a free block. The meta
 *   page after it holds the root table and the marks, as in the arenas.
 * - **A page's record is its first 48 bytes**, found from an address by
 *   clearing its low 16 bits: its free list, the next slot that no block
 *   has had, how many blocks it holds, its class, its links in its
 *   class's list, the pages of a large run, whether it is in the list, and
 *   on a region's first page the next region and the region's end. A
 *   slot is the class's bytes and its header; the first starts at `0x30`.
 * - **A header** holds the count in bits 0 to 31, the class in 32 to 39,
 *   and the type in 40 to 47; `free` sets the class byte to `0xFF`, so a
 *   second `free` traps. A free block's first word links its page's free
 *   list.
 * - **A class of 128 bytes or less keeps its freed blocks** in a list of
 *   its own as well, up to 4,096 of them, from whatever pages, at `0x100` in
 *   the state's page ({@link cachedFunctions}): `alloc` takes from it before
 *   it looks at a page, and `free` gives to a page only once it is full. A
 *   listed block counts as one of its page's, so its page becomes no run.
 * - **Pages that hold no block are runs** in one list in address order,
 *   each joined with the run before and after it where they touch. A page
 *   with no block left and a freed large block's pages become a run; a
 *   class or a large block takes the last pages of the first run that has
 *   as many, before pages that no class has had.
 * - **The memory grows** by a chunk of 16 pages, or by the request where it
 *   is more, as the arenas do. New pages that follow the current region
 *   extend it; elsewhere they start a new region, and the pages left in
 *   the one before become a run.
 * - **A caught throw is recounted from the roots** once no call is left
 *   (H4c): `recover` runs the recount, and so does a `leave` where a nested
 *   `recover` left the mark pending; a clean `leave` costs nothing.
 * - **No tags yet** (H4d), so no debug build links this heap until tags
 *   gate the reuse.
 *
 * @type {Module}
 */
export const paged = {
    imports: [memory],
    constants: [['state', { type: stateAt, value: startedWith(2n, 0x2_0000n, at =>
        stored('bump', at, add(at, n(0x2_0000n)), metaStarted(add(at, n(0x1_0000n)), at))) }]],
    functions: [
        ...overridden(pagedFunctions, cachedFunctions),
        ...recountFunctions,
        ...rootFns(pagedMeta, (b, then) => rootable(b, untaggedRoot(b, then))),
        ...enterLeaveRecover(pagedMeta, call('self', 'recount', [])),
    ],
    exports: module.exports,
}

/**
 * What a host calls that works in copies of the program's process, each
 * with the whole heap as it was
 * ([copies.h](../../c/host/copies.h)): `copy_start()`, in a copy, gives up
 * each free block and page that the heap keeps, so that no block after it
 * is placed among those before, and answers the least address that one may
 * have; `copy_size(p)` answers the bytes of the slot of the block at `p`;
 * and `copy_place(t, n)`, in the program's own process, is `place`, for a
 * block of `n` bytes that a copy made.
 *
 * @type {readonly (readonly [string, Fn])[]}
 */
const copyFunctions = [
    ['copy_start', fn([], address, () =>
        stored('runs', runsAt, n(0n),
            loop('heads', [['c', int(0n, 40n), n(0n)]], c => if_(lt(c, n(40n)),
                stored('head', headAt(c), n(0n), next('heads', [['c', add(c, n(1n))]])),
                loop('lists', [['k', int(0n, cachedClasses), n(0n)]], k => if_(lt(k, n(cachedClasses)),
                    let_('list', memoryOf('store64', [cachedAt(k), n(0n)]), () => next('lists', [['k', add(k, n(1n))]])),
                    memoryOf('load32', [bumpAt])))))))],
    ['copy_size', fn([['p', address]], address, p => if_(lt(p, n(8n)), misuse('not a block'),
        let_('c', memoryOf('load8', [sub(p, n(4n))]), c =>
            if_(lt(c, n(40n)), call('self', 'class_size', [c]),
                if_(eq(c, n(largeClass)),
                    word(add(shl(memoryOf('load32', [field(and(p, n(0xFFFF_0000n)), 0x18n)]), n(16n)), n(0x1_0000_0000n - pageHeader - 8n))),
                    misuse('not a block'))))))],
    ['copy_place', fn([['t', type], ['n', size]], address, (t, k) => call('self', 'place', [t, k]))],
]

/** {@link paged}, for a host that works in copies of the process: with {@link copyFunctions}. @type {Module} */
export const copied = {
    ...paged,
    functions: [...paged.functions, ...copyFunctions],
    exports: [...paged.exports, ...copyFunctions.map(([name]) => name)],
}

/**
 * The debug paged heap (H4d): {@link paged} with a tag in each header,
 * which every function that takes a box checks, so that a stale reference
 * traps even after its block is reused, with `root` taking only a box of
 * a live block of its tag, and with `live` and `type_of` for a checked
 * Any, as the debug arena's ({@link taggedFunctions}).
 *
 * @type {Module}
 */
export const checkedPaged = {
    ...paged,
    // the state page, the meta page and the page map
    constants: [['state', { type: stateAt, value: startedWith(3n, 0x3_0000n, at =>
        stored('bump', at, add(at, n(0x3_0000n)), metaStarted(add(at, n(0x1_0000n)), at))) }]],
    functions: [
        ...overridden([...pagedFunctions, ...recountFunctions], taggedFunctions),
        ...rootFns(pagedMeta, (b, then) => rootable(b, let_('rooted', call('self', 'check', [b]), () => then))),
        ...enterLeaveRecover(pagedMeta, call('self', 'recount', [])),
    ],
    exports: counted.exports,
}
