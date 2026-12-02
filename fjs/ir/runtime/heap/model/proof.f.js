/**
 * Proofs of the arena's model: the pointer moves by sizes rounded to 8, a
 * full region grows the memory by 16 pages or by the request, new pages
 * extend the region where they follow it and start one elsewhere (blocks
 * at `at+0x10`), and the arena runs out of memory where the host refuses
 * or past `0xFFFF_0000`. The debug arena keeps 16 bytes before each block
 * and counts in a map from offset to block; its `init` takes six pages.
 * H4a adds depth/pending and a bit-level root table.
 *
 * @import { Arena, Counted } from './types.ts'
 */

import { assert, assertEq, assertNotNullish } from '../../../../asserts/module.f.js'
import { at, setReplace } from '../../../../types/ordered_map/module.f.js'
import {
    alloc, allocCounted, block, drop, dup, enter, free, leave, noteThrow, other, park, recover, root, round,
    start, startCounted, typeOf, unroot,
} from './module.f.js'

/** The arena and the address of a block that fits. @type {(a: Arena, n: number) => readonly [Arena, number]} */
const allocated = (a, n) => assertNotNullish(alloc(a, n))

/** The debug arena and the address of a block of type `t` that fits. @type {(c: Counted, t: number, n: number) => readonly [Counted, number]} */
const counted = (c, t, n) => assertNotNullish(allocCounted(c, t, n))

/** The block at `p` as its size, type, count and whether it was freed. @type {(c: Counted, p: number) => string} */
const shown = (c, p) => {
    const b = block(c, p)
    return b === null ? 'none' : `${b.n} ${b.t} ${b.count} ${b.freed}`
}

export const proof = {
    round: () => {
        assertEq([0, 1, 7, 8, 9, 0xFFFF_FFF1, 0xFFFF_FFF8].map(round).join(), '8,8,8,8,16,4294967288,4294967288')
    },
    start: () => {
        const a = assertNotNullish(start(1, 0x1_0000))
        assertEq(`${a.pages} ${a.state} ${a.top} ${a.end}`, '3 65536 65552 131072')
        assertEq(`${a.depth} ${a.pending} ${a.admits} ${a.marks.length} ${a.rootsFree} ${a.rootsLive}`, '0 false 0 0 0 0')
        assertEq(start(1, 1), null)
        assertEq(start(0xFFFE, 0x1_0000), null)
        assertEq(assertNotNullish(start(0xFFFD, 0x1_0000)).state, 0xFFFD_0000)
    },
    alloc: () => {
        const a = assertNotNullish(start(1, 0x1_0000))
        const [b, p] = allocated(a, 5)
        const [c, q] = allocated(b, 0)
        const [d, r] = allocated(c, 16)
        assertEq(`${p} ${q} ${r} ${d.top}`, '65552 65560 65568 65584')
        const [e, s] = allocated(d, d.end - d.top)
        assertEq(`${s} ${e.top === e.end} ${e.pages}`, '65584 true 3')
    },
    grown: () => {
        const a = assertNotNullish(start(1, 0x1_0000))
        const [b, p] = allocated(a, 0x1_0000)
        assertEq(`${p} ${b.pages} ${b.end} ${b.top}`, '196624 19 1245184 262160')
        const [c, q] = allocated(b, 0x20_0000)
        assertEq(`${q} ${c.pages} ${c.end}`, '262160 37 2424832')
    },
    nearLastPage: () => {
        const a = assertNotNullish(start(65_518, 0x1_0000))
        const [b, p] = allocated(a, 0xFFF0)
        const [c, q] = allocated(b, 8)
        assertEq(`${q - p} ${c.pages} ${c.end / 0x1_0000} ${c.top - q}`, '131072 65521 65521 8')
    },
    tail: () => {
        const [b, p] = allocated(assertNotNullish(start(1, 5)), 0x1_0008)
        assertEq(`${p} ${b.pages} ${b.top} ${b.end}`, '196624 5 262168 327680')
    },
    elsewhere: () => {
        const a = other(assertNotNullish(start(1, 0x1_0000)), 3)
        assertEq(a.pages, 6)
        const [b, p] = allocated(a, 0x1_0000)
        assertEq(`${p} ${b.top} ${b.end} ${b.pages}`, '393232 458768 1441792 22')
        assertEq(other(b, 0x1_0000).pages, 22)
    },
    refused: () => {
        const a = assertNotNullish(start(1, 5))
        const [b, p] = allocated(a, 0x1_0000)
        assertEq(`${p} ${b.pages} ${b.end}`, '196624 5 327680')
        assertEq(alloc(b, 0x4_0000), null)
        const last = assertNotNullish(start(0xFFFC, 0x1_0000))
        assertEq(alloc(last, 0x2_0000), null)
        assertEq(alloc(last, 0x1_0000), null)
        assert(alloc(assertNotNullish(start(0xFFFB, 0x1_0000)), 0x8000) !== null)
        const full = assertNotNullish(start(0xFFFD, 0x1_0000))
        assertEq(alloc(full, 0x1_0000), null)
    },
    countedStart: () => {
        const c = assertNotNullish(startCounted(1, 0x1_0000))
        assertEq(`${c.arena.pages} ${c.arena.state} ${c.arena.top} ${c.arena.end}`, '7 65536 65552 130048')
        assertEq(`${startCounted(1, 5)} ${startCounted(0xFFFA, 0x1_0000)}`, 'null null')
        assertEq(assertNotNullish(startCounted(1, 7)).arena.pages, 7)
        assertEq(assertNotNullish(startCounted(0xFFF9, 0x1_0000)).arena.state, 0xFFF9_0000)
    },
    counted: () => {
        const c = assertNotNullish(startCounted(1, 0x1_0000))
        assertEq(`${c.live} ${c.arena.top}`, '0 65552')
        const [d, p] = counted(c, 7, 5)
        const [e, q] = counted(d, 9, 0)
        assertEq(`${p} ${d.arena.top} ${q} ${e.arena.top} ${e.live}`, '65568 65576 65592 65600 2')
        assertEq(`${shown(e, p)}, ${shown(e, q)}, ${shown(e, p + 8)}`, '5 7 1 false, 0 9 1 false, none')
        assertEq(startCounted(1, 1), null)
    },
    counts: () => {
        const [c, p] = counted(assertNotNullish(startCounted(1, 0x1_0000)), 3, 8)
        const [d, first] = assertNotNullish(drop(assertNotNullish(dup(c, p)), p))
        const [e, last] = assertNotNullish(drop(d, p))
        assertEq(`${shown(d, p)}, ${first}, ${shown(e, p)}, ${last}, ${d.live} ${e.live}`, '8 3 1 false, false, 8 3 0 false, true, 1 0')
        assertEq(shown(assertNotNullish(free(e, p)), p), '8 3 0 true')
        assertEq(`${dup(e, p)} ${drop(e, p)} ${free(c, p)} ${free(assertNotNullish(free(e, p)), p)}`, 'null null null null')
        assertEq(`${dup(c, p + 8)} ${drop(c, p - 16)} ${free(e, 0)}`, 'null null null')
        const top = { ...c, blocks: setReplace(`${p}`)({ n: 8, t: 3, count: 0xFFFF_FFFF, freed: false })(c.blocks) }
        assertEq(dup(top, p), null)
        assertEq(shown(assertNotNullish(dup(assertNotNullish(drop(top, p))[0], p)), p), '8 3 4294967295 false')
    },
    typeOf: () => {
        const [c, p] = counted(assertNotNullish(startCounted(1, 0x1_0000)), 0x40, 8)
        const [e] = assertNotNullish(drop(c, p))
        assertEq(`${typeOf(c, p)} ${typeOf(assertNotNullish(dup(c, p)), p)} ${typeOf(e, p)} ${typeOf(c, p + 8)}`, '64 64 null null')
    },
    headers: () => {
        const c = assertNotNullish(startCounted(1, 0x1_0000))
        const [d] = counted(c, 0, c.arena.end - c.arena.top - 16)
        assertEq(d.arena.top, d.arena.end)
        const [e, q] = counted(d, 0, 0)
        assertEq(`${q} ${e.arena.pages} ${e.arena.end}`, '458784 23 1490944')
        assertEq(allocCounted(c, 0, 0xFFFF_FFF8), null)
        assertEq(alloc(assertNotNullish(start(1, 0x1_0000)), 0xFFFF_FFF8), null)
    },
    countedRegions: () => {
        const c = assertNotNullish(startCounted(1, 0x1_0000))
        const [d, p] = counted(c, 0, 0x20_0000)
        assertEq(`${p} ${d.arena.pages} ${d.arena.end} ${d.arena.end - p >= 0x20_0000}`, '458784 42 2716672 true')
        const [e, q] = counted(d, 0, 0x20_0000)
        assertEq(`${q} ${e.arena.pages} ${e.arena.end}`, '2752544 77 5010432')
        assertEq(allocCounted(assertNotNullish(startCounted(0xFFF7, 0x1_0000)), 0, 0x1_0000), null)
        assertEq(allocCounted(assertNotNullish(startCounted(0xFFF9, 0x2_0000)), 0, 0x1_0000), null)
    },
    depth: () => {
        const a = assertNotNullish(start(1, 0x1_0000))
        const b = assertNotNullish(enter(a))
        const c = assertNotNullish(enter(b))
        assertEq(`${c.depth} ${c.pending} ${c.marks.length}`, '2 false 2')
        const d = recover(c)
        assertEq(`${d.depth} ${d.pending} ${d.marks.length}`, '1 true 1')
        const e = assertNotNullish(leave(d))
        assertEq(`${e.depth} ${e.pending} ${e.marks.length}`, '0 false 0')
        assertEq(leave(e), null)
        assertEq(recover(e).pending, false)
        assertEq(enter({ ...a, depth: 0x7FFF_FFFF }), null)
        /** @type {(n: number) => readonly number[]} */
        const zeros = n => n === 0 ? [] : [...zeros(n - 1), 0]
        assertEq(enter({ ...a, marks: zeros(0x100) }), null)
    },
    roots: () => {
        const a = assertNotNullish(start(1, 0x1_0000))
        const box = /** @type {const} */ (0x1_0010n)
        const [b, h] = assertNotNullish(root(a, box))
        assertEq(`${b.rootsLive} ${b.admits} ${h & 0xFFFF} ${h >>> 16}`, '1 1 0 0')
        const [c, out] = assertNotNullish(unroot(b, h))
        assertEq(`${out === box} ${c.rootsLive} ${c.rootsFree}`, 'true 0 0')
        assertEq(unroot(c, h), null)
        assertEq(root(a, 0n), null)
        assertEq(root(a, 0x1_0000_0010n), null)
        assertEq(root({ ...a, rootsFree: 0xFFFF_FFFF }, box), null)
        assertEq(root({ ...a, rootsLive: 0xFFFF_FFFF }, box), null)
        assertEq(root({ ...a, admits: 0xFFFF_FFFF }, box), null)
        assertEq(root({ ...a, rootsFree: -1 }, box), null)
        assertEq(root({ ...a, rootsFree: 0xFBD }, box), null)
        const [d, h2] = assertNotNullish(root(c, box))
        assertEq(h2 >>> 16, 1)
        assertEq(unroot(d, h), null)
        const opaque = /** @type {const} */ (0x1_0000_0000_0010n)
        assertEq(park(a, 0n), null)
        const [e, hp] = assertNotNullish(park(c, opaque))
        assertEq(`${e.rootsLive} ${hp & 0xFFFF}`, '1 0')
        const [f, parked] = assertNotNullish(unroot(e, hp))
        assertEq(`${parked === opaque} ${f.rootsLive}`, 'true 0')
        // Free-list link and last-slot sentinel, as the IR arena's free list does.
        /** @type {Arena} */
        const linked = {
            ...f,
            rootsFree: 2,
            roots: setReplace('2')(/** @type {import('./types.ts').RootSlot} */ (
                { box: 0n, gen: 0, nextFree: 5 }
            ))(f.roots),
        }
        const [g, h3] = assertNotNullish(root(linked, box))
        assertEq(`${h3 & 0xFFFF} ${g.rootsFree}`, '2 5')
        /** @type {Arena} */
        const last = {
            ...f,
            rootsFree: 0xFBC,
            roots: setReplace('4028')(/** @type {import('./types.ts').RootSlot} */ (
                { box: 0n, gen: 3 }
            ))(f.roots),
        }
        const [lasted, hl] = assertNotNullish(root(last, box))
        assertEq(`${hl & 0xFFFF} ${hl >>> 16} ${lasted.rootsFree}`, '4028 3 4294967295')
        assertEq(unroot(f, 0xFBD), null)
        // Live slot with a zero live-count is refused before freeRoot.
        const [liveAgain, hLive] = assertNotNullish(root(f, box))
        assertEq(unroot({ ...liveAgain, rootsLive: 0 }, hLive), null)
    },
    admitRange: () => {
        const a = assertNotNullish(start(1, 0x1_0000))
        const durable = /** @type {const} */ (0x1_0010n)
        const [b, hd] = assertNotNullish(root(a, durable))
        const outer = assertNotNullish(enter(b))
        const nested = assertNotNullish(enter(outer))
        const child = /** @type {const} */ (0x1_0020n)
        const [withChild, hc] = assertNotNullish(park(nested, child))
        const afterNest = assertNotNullish(leave(withChild))
        assertEq(`${afterNest.rootsLive} ${afterNest.depth}`, '2 1')
        const abandoned = recover(noteThrow(afterNest))
        assertEq(`${abandoned.depth} ${abandoned.pending} ${abandoned.rootsLive}`, '0 false 1')
        assertEq(unroot(abandoned, hc), null)
        const [kept, out] = assertNotNullish(unroot(abandoned, hd))
        assertEq(`${out === durable} ${kept.rootsLive}`, 'true 0')
        const first = assertNotNullish(enter(kept))
        const [seq1, h1] = assertNotNullish(park(first, 0x1_0030n))
        const afterFirst = assertNotNullish(leave(seq1))
        const second = assertNotNullish(enter(afterFirst))
        const [seq2, h2] = assertNotNullish(park(second, 0x1_0040n))
        const afterThrow = recover(noteThrow(seq2))
        assertEq(`${afterThrow.rootsLive}`, '1')
        assertEq(unroot(afterThrow, h2), null)
        const [ok, bits] = assertNotNullish(unroot(afterThrow, h1))
        assertEq(`${bits === 0x1_0030n} ${ok.rootsLive}`, 'true 0')
    },
    // `noteThrow` closes the revoke range: admissions after `throwAt` (as in thrown()) survive.
    throwAt: () => {
        const a = assertNotNullish(start(1, 0x1_0000))
        const entered = assertNotNullish(enter(a))
        const [withAbandoned, ha] = assertNotNullish(park(entered, 0x1_0010n))
        const noted = noteThrow(withAbandoned)
        assertEq(`${noted.throwAt}`, '1')
        const [withThrown, ht] = assertNotNullish(park(noted, 0x1_0020n))
        assertEq(`${withThrown.admits} ${withThrown.throwAt}`, '2 1')
        const after = recover(withThrown)
        assertEq(`${after.rootsLive} ${after.depth}`, '1 0')
        assertEq(unroot(after, ha), null)
        const [kept, out] = assertNotNullish(unroot(after, ht))
        assertEq(`${out === 0x1_0020n} ${kept.rootsLive}`, 'true 0')
    },
    // Generation `0xFFFF` retires the slot (off the free list), as the IR arena's `freeSlot`.
    retireGen: () => {
        const a = assertNotNullish(start(1, 0x1_0000))
        /** @type {import('./types.ts').RootSlot} */
        const saturated = { box: 0x1_0010n, gen: 0xFFFF, admit: 1 }
        /** @type {Arena} */
        const live = {
            ...a,
            rootsFree: 1,
            rootsLive: 1,
            admits: 1,
            roots: setReplace('0')(saturated)(a.roots),
        }
        const h = (0xFFFF << 16) | 0
        const [b, out] = assertNotNullish(unroot(live, h))
        assertEq(`${out === 0x1_0010n} ${b.rootsLive} ${b.rootsFree}`, 'true 0 1')
        const slot = at('0')(b.roots)
        assert(slot !== null)
        assertEq(`${slot.box === 0n} ${slot.gen} ${slot.nextFree === undefined}`, 'true 65535 true')
        /** @type {import('./types.ts').RootSlot} */
        const revoked = { box: 0x1_0020n, gen: 0xFFFF, admit: 1 }
        /** @type {Arena} */
        const nested = {
            ...a,
            rootsFree: 1,
            rootsLive: 1,
            admits: 1,
            depth: 1,
            marks: [0],
            roots: setReplace('0')(revoked)(a.roots),
        }
        const abandoned = recover(noteThrow(nested))
        assertEq(`${abandoned.rootsLive} ${abandoned.rootsFree}`, '0 1')
        const cleared = at('0')(abandoned.roots)
        assert(cleared !== null)
        assertEq(`${cleared.box === 0n} ${cleared.gen} ${cleared.nextFree === undefined}`, 'true 65535 true')
    },
}
