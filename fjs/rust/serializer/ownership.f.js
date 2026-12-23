/**
 * Which function locals can borrow a view from their owners.
 * @module
 * @import { Block, Capture, Statement, Value } from '../../js/ast/prepare/types.ts'
 * @import { BindingId } from '../../js/ast/types.ts'
 * @import { _Context, _Names, _Record } from './types.ts'
 * @import { _Counts, _SnapshotPath, _TerminalPath, _Terminals } from './private.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { Stack } from '../../types/stack_walk/types.ts'
 * @import { PersistentMap } from '../../types/map/types.ts'
 */
import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { pushAll } from '../../types/stack_walk/module.f.js'
import { toArray as listToArray } from '../../types/list/alt/module.f.js'
import { empty, fromEntries, mapEntries, mapGet, mapHas, mapSet } from '../../types/map/module.f.js'

/** Peel value-only regions without consuming the host stack. @type {(v: Value) => Value} */
export const _thunkValue = v => {
    let current = v
    while (current instanceof Array && current[0] === 'block' && current[1].statements.length === 0 && current[1].exit[0] === 'yield' && current[1].exit[1].length === 1) {
        current = current[1].exit[1][0]
    }
    return current
}

/** The local or slot a value is read from: the value itself, or the receiver of a chain of properties each
 * read by itself. @type {(v: Value) => BindingId | undefined} */
const rootOf = v => {
    let current = _thunkValue(v)
    while (current instanceof Array && current[0] === '.' && current.length === 3) { current = _thunkValue(current[1]) }
    return current instanceof Array && current[0] === 'ref' ? current[1] : undefined
}

/** Whether a value read from `id` is seen where it lives: a slot of the arguments or of the frame, a constant,
 * or a local that is a view or that nothing writes.
 * @type {(bindings: _Context['bindings'], kinds: _Names['kinds'], id: BindingId | undefined) => boolean} */
const seenFrom = (bindings, kinds, id) => {
    if (id === undefined) { return false }
    const supplied = mapGet(bindings, id)
    return supplied === undefined ? mapHas(kinds, id) : supplied[3] !== undefined
}

/** A logical local can carry either borrow. Trace nested choices without
 * entering statement blocks or treating an owned temporary as a view.
 * @type {(bindings: _Context['bindings'], kinds: _Names['kinds'], value: Value) => boolean} */
const logicalLocal = (bindings, kinds, value) => {
    if (!(value instanceof Array) || (value[0] !== '&&' && value[0] !== '||')) { return false }
    /** @type {Stack<Value>} */
    let pending = { top: value, rest: null }
    while (pending !== null) {
        /** @type {NonNullable<Stack<Value>>} */
        const { top, rest } = pending
        pending = rest
        if (!(top instanceof Array)) { continue }
        if (top[0] === '&&' || top[0] === '||') {
            const right = _thunkValue(top[2])
            if (!(top[1] instanceof Array) && !(right instanceof Array)) { return false }
            pending = pushAll([top[1], right], rest)
        } else if (!seenFrom(bindings, kinds, rootOf(top))) { return false }
    }
    return true
}

/** @type {(v: Value) => BindingId | undefined} */
const refId = v => {
    if (!(v instanceof Array)) { return undefined }
    const [tag, id] = v
    return tag === 'ref' ? id : undefined
}

/** Match `isArray(a) ? a : [...a]`. @type {(value: Value) => BindingId | undefined} */
export const _destructureSource = value => {
    if (!(value instanceof Array)) { return undefined }
    const [tag, test, yes, no] = value
    if (tag !== 'if' || !(test instanceof Array)) { return undefined }
    const [op, input, type] = test
    if (op !== 'instanceof' || type !== 'Array') { return undefined }
    const id = refId(input)
    if (id === undefined || refId(_thunkValue(['block', yes])) !== id) { return undefined }
    const other = _thunkValue(['block', no])
    if (!(other instanceof Array)) { return undefined }
    const [kind, items] = other
    if (kind !== 'array' || items.length !== 1) { return undefined }
    const [item] = items
    if (!(item instanceof Array)) { return undefined }
    const [spread, source] = item
    return spread === '...' && refId(source) === id ? id : undefined
}

/** Visit both arms of every conditional, then save the counts for this block.
 * @type {(block: Block, items: readonly Statement[], counts: _Counts, rest: Stack<_TerminalPath>) => Stack<_TerminalPath>} */
const branches = (block, items, counts, rest) => {
    /** @type {readonly _TerminalPath[]} */
    const children = items.flatMap(([tag, , yes, no]) => tag === 'if' ? [/** @type {const} */ ([yes]), /** @type {const} */ ([no])] : [])
    return pushAll(children, { top: [block, counts], rest })
}

/** Resolve aliases once in declaration order. An owned computation ends
 * the chain. A borrowed slot or unknown source blocks all earlier writes.
 * @type {(records: readonly _Record[], borrowed: PersistentMap<BindingId, readonly BindingId[]>) => PersistentMap<BindingId, BindingId | 'owned'>} */
const writeSources = (records, borrowed) => {
    /** @type {PersistentMap<BindingId, BindingId | 'owned'>} */
    let sources = empty
    for (const [tag, id, , , value] of records) {
        if (tag === 'slot' && !mapHas(borrowed, id)) { sources = mapSet(sources, id, id) }
        if (tag !== 'define') { continue }
        // Either arm of a logical local may still borrow the old slot.
        if (value instanceof Array && (value[0] === '&&' || value[0] === '||')) { continue }
        const root = rootOf(value) ?? _destructureSource(value)
        const source = root === undefined ? 'owned' : mapGet(sources, root)
        if (source !== undefined) { sources = mapSet(sources, id, source) }
    }
    return sources
}

/** Count terminal writes in descendant arms, never crossing a nested loop.
 * Record the prefix after the block's own suffix so only its parent can
 * count those writes. Key by block because flattening copies statement lists.
 * @type {(root: Block, statements: readonly Statement[], sources: ReturnType<typeof writeSources>, previous: _Terminals, flatten: (block: Block) => Block) => _Terminals} */
const terminalWrites = (root, statements, sources, previous, flatten) => {
    let paths = branches(root, statements, empty, null)
    /** @type {_Counts} */
    let counts = empty
    let terminals = previous
    while (paths !== null) {
        /** @type {NonNullable<Stack<_TerminalPath>>} */
        const { top, rest } = paths
        const [block, before] = top
        if (before !== undefined) {
            terminals = mapSet(terminals, block, [before, counts])
            paths = rest
            continue
        }
        const { statements: items, exit } = flatten(block)
        if (exit[0] === 'continue') {
            /** @type {PersistentMap<BindingId, boolean>} */
            let blocked = empty
            for (let i = items.length - 1; i >= 0; i -= 1) {
                const [tag, slot, value] = items[Number(i)]
                if (tag !== 'write') { break }
                if (!mapHas(blocked, slot)) {
                    counts = mapSet(counts, slot, (mapGet(counts, slot) ?? 0) + 1)
                    blocked = mapSet(blocked, slot, true)
                }
                const id = refId(value)
                const source = id === undefined ? undefined : mapGet(sources, id)
                if (source === undefined) { break }
                if (source !== 'owned') { blocked = mapSet(blocked, source, true) }
            }
        }
        paths = branches(block, items, counts, rest)
    }
    return terminals
}

/** @typedef {(s: _Context, value: Value) => readonly BindingId[] | undefined} _ConsumedReads */

/** Share one scan across snapshots. Arms inherit active IDs until a write or join.
 * @type {(s: _Context, statements: readonly Statement[], start: number, previous: _Names['reads'], consumedReads: _ConsumedReads) => _Names['reads']}
 */
const snapshotReads = (s, statements, start, previous, consumedReads) => {
    let counts = previous
    /** @type {Stack<_SnapshotPath>} */
    let paths = { top: [statements, start, empty], rest: null }
    while (paths !== null) {
        /** @type {NonNullable<Stack<_SnapshotPath>>} */
        const { top, rest } = paths
        /** @type {_SnapshotPath} */
        const [items, first, inherited] = top
        paths = rest
        /** @type {PersistentMap<BindingId, boolean>} */
        let active = inherited
        for (let i = first; i < items.length; i += 1) {
            /** @type {Statement} */
            const [tag, target, body, alternate] = items[Number(i)]
            if (tag === 'define' && body instanceof Array && body[0] === 'ref') {
                active = mapSet(active, target, true)
                counts = mapSet(counts, target, 0)
                continue
            }
            if (tag !== 'define' && tag !== 'if') { break }
            const reads = consumedReads(s, tag === 'if' ? target : body)
            if (reads === undefined) { break }
            for (const id of reads) {
                if (mapHas(active, id)) { counts = mapSet(counts, id, assertNotNullish(mapGet(counts, id)) + 1) }
            }
            if (tag === 'if') {
                paths = pushAll(/** @type {const} */ ([[body.statements, 0, active], [alternate.statements, 0, active]]), paths)
                break
            }
        }
    }
    return counts
}

/**
 * Which locals are views. A `define` is one where its value is seen where it lives. A mutable slot is one
 * where every value stored in it is, and is rooted in what outlives the slot: a slot of the arguments or of
 * the frame, a constant, a local declared no deeper than the slot, the slot itself, or another such slot. A
 * value rooted in what one round of a loop declares dies with the round, and the slot keeps a copy.
 *
 * @type {(records: readonly _Record[], moved: PersistentMap<BindingId, boolean>, snapshots: PersistentMap<BindingId, readonly [readonly Statement[], number, BindingId | undefined, Block]>, reads: _Names['reads'], consumedReads: _ConsumedReads, flatten: (block: Block) => Block) => _Names['kinds']}
 */
export const _kindsOf = (records, moved, snapshots, reads, consumedReads, flatten) => {
    /** @type {PersistentMap<BindingId, Exclude<_Record, readonly ['write', ...unknown[]]>>} */
    let declared = empty
    /** @type {PersistentMap<BindingId, List<readonly [_Context, Value]>>} */
    let stores = empty
    for (const r of records) {
        if (r[0] !== 'write') { declared = mapSet(declared, r[1], r) }
        const store = r[0] === 'write' ? /** @type {const} */ ([r[2], r[3]]) : r[0] === 'slot' ? /** @type {const} */ ([r[3], r[4]]) : undefined
        if (store !== undefined) { stores = mapSet(stores, r[1], { first: store, tail: mapGet(stores, r[1]) ?? null }) }
    }
    const all = declared
    /** What a stored value is rooted in: `true` for what outlives the slot, `false` for what does not or is
     * no view, and a slot for a view of that slot. A `define` one round declares is followed to its value.
     * @type {(slot: BindingId, depth: number, context: _Context, value: Value) => BindingId | boolean} */
    const rooted = (slot, depth, context, value) => {
        let c = context
        let v = value
        while (true) {
            const id = rootOf(v)
            if (id === undefined) { return false }
            const supplied = mapGet(c.bindings, id)
            if (supplied !== undefined) { return supplied[3] !== undefined }
            // A function reads no local but the ones it declares.
            const r = mapGet(all, id)
            assert(r !== undefined)
            if (r[0] === 'slot') { return id === slot || r[2] <= depth ? id : false }
            if (r[2] <= depth) { return true }
            if (r[0] !== 'define' || mapHas(moved, id)) { return false }
            c = r[3]
            v = r[4]
        }
    }
    /** @type {PersistentMap<BindingId, readonly BindingId[]>} */
    let needs = empty
    /** Writes excluding the initializer. @type {PersistentMap<BindingId, number>} */
    let writes = empty
    for (const [slot, values] of mapEntries(stores)) {
        const r = mapGet(all, slot)
        if (r === undefined || r[0] !== 'slot') { continue }
        const roots = listToArray(values).map(([c, v]) => rooted(slot, r[2], c, v))
        if (roots.length > 1) { writes = mapSet(writes, slot, roots.length - 1) }
        if (!roots.includes(false)) { needs = mapSet(needs, slot, roots.flatMap(root => typeof root === 'number' ? [root] : [])) }
    }
    // A slot that is a view of a slot that keeps its own values keeps its own too.
    while (true) {
        const current = needs
        const lost = mapEntries(current).filter(([, slots]) => slots.some(id => !mapHas(current, id)))
        if (lost.length === 0) { break }
        needs = fromEntries(mapEntries(current).filter(([, slots]) => slots.every(id => mapHas(current, id))))
    }
    /** @type {ReturnType<typeof writeSources> | undefined} */
    let sources = undefined
    /** @type {_Names['kinds']} */
    let kinds = empty
    /** @type {_Names['reads']} */
    let counted = empty
    /** @type {_Terminals} */
    let terminals = empty
    for (const r of records) {
        switch (r[0]) {
            case 'place': { kinds = mapSet(kinds, r[1], 'place'); break }
            case 'slot': { if (mapHas(needs, r[1])) { kinds = mapSet(kinds, r[1], 'view') } break }
            case 'result': { kinds = mapSet(kinds, r[1], mapHas(needs, r[3]) ? 'view' : 'place'); break }
            case 'define': {
                const [, id, , context, value] = r
                const source = rootOf(value)
                const site = mapGet(snapshots, id)
                let snapshot = false
                if (site !== undefined && source !== undefined && mapGet(all, source)?.[0] === 'slot') {
                    const [items, start, finalSlot, block] = site
                    if (!mapHas(counted, id)) { counted = snapshotReads(context, items, start, counted, consumedReads) }
                    snapshot = mapGet(reads, id) === mapGet(counted, id)
                        || finalSlot === source && mapGet(writes, source) === 1
                    if (!snapshot) {
                        if (!mapHas(terminals, block)) {
                            if (sources === undefined) { sources = writeSources(records, needs) }
                            terminals = terminalWrites(block, items, sources, terminals, flatten)
                        }
                        const [before, after] = assertNotNullish(mapGet(terminals, block))
                        snapshot = mapGet(writes, source) === (mapGet(after, source) ?? 0) - (mapGet(before, source) ?? 0)
                    }
                }
                const view = mapGet(kinds, id) !== 'place' && !mapHas(moved, id) && (snapshot
                    || logicalLocal(context.bindings, kinds, value)
                    || seenFrom(context.bindings, kinds, source) || seenFrom(context.bindings, kinds, _destructureSource(value)))
                kinds = mapSet(kinds, id, view ? 'view' : 'place')
                break
            }
            default: { break }
        }
    }
    return kinds
}

/** Keep the first slot for each immutable binding. A supplied expression can
 * create a fresh value on every read, so leave it alone. The index list maps
 * every original binding to the slot the closure actually stores.
 * @type {(slots: readonly Capture[], kinds: _Names['kinds'], aliases: PersistentMap<BindingId, BindingId>, bindings: _Context['bindings']) => readonly [readonly Capture[], readonly number[]]} */
export const _captureLayout = (slots, kinds, aliases, bindings) => {
    // A computed capture can change a mutable view slot before its next read.
    const simple = slots.every(({ value }) => !(value instanceof Array) || value[0] === 'ref')
    /** @type {PersistentMap<BindingId, number>} */
    let seen = empty
    /** @type {List<Capture>} */
    let kept = null
    /** @type {List<number>} */
    let indices = null
    let count = 0
    for (const slot of slots) {
        const v = slot.value
        const key = v instanceof Array && v[0] === 'ref' && seenFrom(bindings, kinds, v[1])
            && (simple || mapGet(kinds, v[1]) !== 'view')
            ? mapGet(aliases, v[1]) ?? v[1] : undefined
        const prior = key === undefined ? undefined : mapGet(seen, key)
        indices = { first: prior ?? count, tail: indices }
        if (prior !== undefined) { continue }
        if (key !== undefined) { seen = mapSet(seen, key, count) }
        kept = { first: slot, tail: kept }
        count += 1
    }
    return [listToArray(kept).toReversed(), listToArray(indices).toReversed()]
}
