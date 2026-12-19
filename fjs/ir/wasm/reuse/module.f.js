/**
 * Local reuse: a function's locals after the emitter, renumbered so that
 * locals of one WASM type whose ranges do not meet share an index.
 *
 * The emitter gives each value a local of its own for the whole function,
 * and V8's baseline compiler takes memory in proportion to the locals times
 * the blocks of a function, so a function of 16,641 locals took gigabytes to
 * compile. The pass changes no instruction but the index of a `local.get`,
 * `local.set` or `local.tee`, and the declarations of the locals.
 *
 * Each local's range is a span of instruction positions; locals whose
 * ranges are apart may share an index. The range holds:
 *
 * - every access of the local;
 * - position 0, when a read may come before any write (it reads the zero
 *   that WASM sets each local to, so no other local may have used the
 *   index before it);
 * - each loop between a read and the region of the write that dominates
 *   it (the value that a read sees can come from an earlier pass of such
 *   a loop, or from before it).
 *
 * A write dominates a read when it comes before the read in the region of
 * the write, or in a region that holds the read's: a region is the body of
 * the function, of a `block`, of a `loop`, or an arm of an `if`, and a write
 * inside a region counts after the region only as far as it did at its
 * entry, which holds for a branch out of the region, for an arm not taken
 * and for a loop whose body runs once. A branch goes to the end of a region
 * around it or to the head of a loop around it, so it can skip no write of
 * a region it stays in before the instructions after that write. A trap ends
 * the function and with it every local, so it reads none.
 *
 * Parameters keep their indices, and a local takes the index of an
 * earlier one only when their types are the same `ValType`. A local never
 * accessed is dropped.
 *
 * @module
 *
 * @import { Expr, Instruction, ValType } from '../../../media/wasm/types.ts'
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 */

import { at, empty, remove, setReplace } from '../../../types/ordered_map/module.f.js'

/**
 * A function's code and the names and types of its locals after its
 * parameters, as the emitter makes them.
 *
 * @typedef {{
 *     readonly code: Expr,
 *     readonly locals: readonly (readonly [name: string, type: ValType])[],
 * }} Code
 */

/**
 * A region of the walk: its number, whether it is a loop's body, the
 * position it starts at, the locals whose first write is in it, the locals
 * whose ranges take the whole of it (for a loop), and the region around it.
 *
 * @typedef {{
 *     readonly id: number,
 *     readonly loop: boolean,
 *     readonly start: number,
 *     readonly written: readonly number[],
 *     readonly widened: readonly number[],
 *     readonly outer: Region | null,
 * }} Region
 */

/**
 * What the walk knows at a position: the open regions, the next region's
 * number, the region of the write that dominates each written local, and
 * each local's range so far.
 *
 * @typedef {{
 *     readonly region: Region,
 *     readonly regions: number,
 *     readonly assigned: OrderedMap<number>,
 *     readonly lo: OrderedMap<number>,
 *     readonly hi: OrderedMap<number>,
 * }} Walk
 */

/** The key of local `k`. @type {(k: number) => string} */
const key = k => `${k}`

/**
 * `walk` with local `k`'s range taking `from` to `to`. The walk goes forward,
 * so `to`, a position it has reached, is past every end so far.
 *
 * @type {(walk: Walk, k: number, from: number, to: number) => Walk}
 */
const cover = (walk, k, from, to) => {
    const lo = at(key(k))(walk.lo)
    return {
        ...walk,
        lo: lo !== null && lo <= from ? walk.lo : setReplace(key(k))(from)(walk.lo),
        hi: setReplace(key(k))(to)(walk.hi),
    }
}

/** `walk` in a new region inside its innermost one, starting at `p`. @type {(walk: Walk, loop: boolean, p: number) => Walk} */
const open = (walk, loop, p) => ({
    ...walk,
    region: { id: walk.regions, loop, start: p, written: [], widened: [], outer: walk.region },
    regions: walk.regions + 1,
})

/**
 * The walk past the end of its innermost region at `p`: the writes in it no
 * longer dominate, and a loop's widened locals take the whole loop.
 *
 * @type {(walk: Walk, p: number) => Walk}
 */
const close = (walk, p) => {
    const r = walk.region
    // The function's body has no `end` of its own, so each `end` closes a region inside it.
    const outer = /** @type {Region} */ (r.outer)
    const assigned = r.written.reduce((m, k) => remove(key(k))(m), walk.assigned)
    const widened = r.widened.reduce((w, k) => cover(w, k, r.start, p), walk)
    return { ...widened, region: outer, assigned }
}

/**
 * `region` with `k` widened over each loop from it out to the region `upto`
 * (a write's), or out to the function's body where `upto` is `null`.
 *
 * @type {(region: Region, k: number, upto: number | null) => Region}
 */
const widen = (region, k, upto) => {
    if (region.id === upto || region.outer === null) { return region }
    const outer = widen(region.outer, k, upto)
    return { ...region, widened: region.loop ? [...region.widened, k] : region.widened, outer }
}

/** The walk past a read of local `k` at `p`. @type {(walk: Walk, k: number, p: number) => Walk} */
const read = (walk, k, p) => {
    const w = at(key(k))(walk.assigned)
    const covered = cover(walk, k, w === null ? 0 : p, p)
    return { ...covered, region: widen(walk.region, k, w) }
}

/** The walk past a write of local `k` at `p`. @type {(walk: Walk, k: number, p: number) => Walk} */
const write = (walk, k, p) => {
    const covered = cover(walk, k, p, p)
    if (at(key(k))(walk.assigned) !== null) { return covered }
    const r = walk.region
    return { ...covered, assigned: setReplace(key(k))(r.id)(walk.assigned), region: { ...r, written: [...r.written, k] } }
}

/** The walk past instruction `x` at `p`, for a function of `params` parameters. @type {(params: number) => (walk: Walk, x: Instruction, p: number) => Walk} */
const step = params => (walk, x, p) => {
    switch (x[0]) {
        case 'block': case 'if': { return open(walk, false, p) }
        case 'loop': { return open(walk, true, p) }
        case 'else': { return open(close(walk, p), false, p) }
        case 'end': { return close(walk, p) }
        case 'local.get': { return x[1] < params ? walk : read(walk, x[1] - params, p) }
        case 'local.set': case 'local.tee': { return x[1] < params ? walk : write(walk, x[1] - params, p) }
        default: { return walk }
    }
}

/**
 * The slots so far: each local's index among the new locals, the type of
 * each new local, the names of the locals that took it, joined by `|` (the
 * first few, then `|...`), and
 * the free indices of each type.
 *
 * @typedef {{
 *     readonly slot: OrderedMap<number>,
 *     readonly types: readonly ValType[],
 *     readonly names: readonly string[],
 *     readonly free: OrderedMap<readonly number[]>,
 * }} Slots
 */

/** The most names a reused local's name lists before `|...`. */
const shown = /** @type {number} */ (4)

/** The name of a local that `name` takes as well, past `names`: the first few names, then `|...`. @type {(names: string, name: string) => string} */
const joined = (names, name) => {
    const n = names.split('|').length
    return n < shown ? `${names}|${name}` : n === shown ? `${names}|...` : names
}

/** `slots` with local `k`, of `name` and `type`, given a free index of its type or a new one. @type {(slots: Slots, k: number, name: string, type: ValType) => Slots} */
const take = (slots, k, name, type) => {
    const free = at(type)(slots.free) ?? []
    const index = free.at(-1)
    if (index !== undefined) {
        return {
            ...slots,
            slot: setReplace(key(k))(index)(slots.slot),
            names: slots.names.map((n, j) => j === index ? joined(n, name) : n),
            free: setReplace(type)(/** @type {readonly number[]} */ (free.slice(0, -1)))(slots.free),
        }
    }
    const fresh = slots.types.length
    return { ...slots, slot: setReplace(key(k))(fresh)(slots.slot), types: [...slots.types, type], names: [...slots.names, name] }
}

/** `slots` with the index of local `k`, of `type`, free again. @type {(slots: Slots, k: number, type: ValType) => Slots} */
const give = (slots, k, type) => {
    const index = /** @type {number} */ (at(key(k))(slots.slot))
    /** @type {readonly number[]} */
    const free = [...(at(type)(slots.free) ?? []), index]
    return { ...slots, free: setReplace(type)(free)(slots.free) }
}

/** `m` with local `k` among those at position `p`. @type {(m: OrderedMap<readonly number[]>, p: number, k: number) => OrderedMap<readonly number[]>} */
const pushAt = (m, p, k) => {
    /** @type {readonly number[]} */
    const ks = [...(at(key(p))(m) ?? []), k]
    return setReplace(key(p))(ks)(m)
}

/** The instruction `x` with its local's new index. @type {(params: number, slot: OrderedMap<number>) => (x: Instruction) => Instruction} */
const renamed = (params, slot) => x => {
    switch (x[0]) {
        case 'local.get': case 'local.set': case 'local.tee': {
            return x[1] < params ? x : [x[0], params + /** @type {number} */ (at(key(x[1] - params))(slot))]
        }
        default: { return x }
    }
}

/**
 * `c`, a function's code after its `params` parameters, with its locals
 * reused as the module's documentation says.
 *
 * @type {(params: number, c: Code) => Code}
 */
export const reuseLocals = (params, c) => {
    /** @type {Region} */
    const body = { id: 0, loop: false, start: 0, written: [], widened: [], outer: null }
    /** @type {Walk} */
    const init = { region: body, regions: 1, assigned: empty, lo: empty, hi: empty }
    const walked = c.code.reduce(step(params), init)
    // Each range's start and end, by position: a local takes an index at its start, and gives it back after its end.
    /** @type {OrderedMap<readonly number[]>} */
    let starts = empty
    /** @type {OrderedMap<readonly number[]>} */
    let ends = empty
    let k = 0
    while (k < c.locals.length) {
        const lo = at(key(k))(walked.lo)
        const hi = at(key(k))(walked.hi)
        if (lo !== null && hi !== null) {
            starts = pushAt(starts, lo, k)
            ends = pushAt(ends, hi, k)
        }
        k = k + 1
    }
    /** @type {Slots} */
    let slots = { slot: empty, types: [], names: [], free: empty }
    let p = 0
    while (p <= c.code.length) {
        slots = (at(key(p))(starts) ?? []).reduce((s, j) => take(s, j, c.locals[Number(j)][0], c.locals[Number(j)][1]), slots)
        slots = (at(key(p))(ends) ?? []).reduce((s, j) => give(s, j, c.locals[Number(j)][1]), slots)
        p = p + 1
    }
    const { slot, types, names } = slots
    return {
        code: c.code.map(renamed(params, slot)),
        locals: types.map((t, j) => /** @type {const} */ ([names[Number(j)], t])),
    }
}
