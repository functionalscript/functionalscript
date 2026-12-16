/**
 * The counting host's rules as transitions of one state: cells and their
 * counts, the counts that `keep` kept and the pins and owners that raise them, the
 * builders that are not sealed, and the value that a throw holds.
 * [The host](../module.mjs) keeps one state at its boundary, applies a
 * transition, and throws a refusal's text as it threw it before.
 *
 * None of these touches WebAssembly: a cell's value is the host's, and no
 * rule inspects one past an array test for `push_all`.
 *
 * @module
 *
 * @import { PersistentMap } from '../../../../types/map/types.ts'
 * @import { Result } from '../../../../types/result/types.ts'
 * @import { Builder, Cell, Held, State } from './types.ts'
 */

import { empty as noMap, mapDelete, mapEntries, mapGet, mapHas, mapSet } from '../../../../types/map/module.f.js'
import { isArray } from '../../../../types/array/module.f.js'
import { error, ok } from '../../../../types/result/module.f.js'

/** The text of each refusal, as the host throws it. @type {(why: string) => string} */
const refusal = why => `fjs:l0 host: ${why}`

/** The state with no cell, no kept or owned count, no builder and nothing held. @type {State} */
export const empty = { cells: noMap, kept: noMap, owned: noMap, pins: noMap, builders: noMap, held: null, next: 0n, nextBuilder: 0 }

/** The cell of handle `h`. @type {(s: State, h: bigint) => Result<Cell, string>} */
export const cellOf = (s, h) => {
    const c = mapGet(s.cells, h)
    return c === undefined ? error(refusal('not a handle')) : ok(c)
}

/** A new cell of `value`, with one owner, and its handle. @type {(s: State, value: unknown) => readonly [State, bigint]} */
export const newCell = (s, value) => {
    const { cells, next } = s
    return [{ ...s, cells: mapSet(cells, next, { value, count: 1 }), next: next + 1n }, next]
}

/** One more owner of the cell `h`. @type {(s: State, h: bigint) => Result<State, string>} */
export const dupCell = (s, h) => {
    const { cells } = s
    const c = mapGet(cells, h)
    if (c === undefined) { return error(refusal('not a handle')) }
    const { value, count } = c
    return ok({ ...s, cells: mapSet(cells, h, { value, count: count + 1 }) })
}

/**
 * One owner fewer of the cell `h`: the last one frees it, and with it each
 * count that `own` answered or `take` took over and the host has not dropped
 * ({@link ownKept}): such a count went into a value of the IR's (an
 * admission puts the host's function into an array or an object), and the IR
 * gave it back (Codex P2 on #4689).
 *
 * @type {(s: State, h: bigint) => Result<State, string>}
 */
export const dropCell = (s, h) => {
    const { cells, owned, kept } = s
    const c = mapGet(cells, h)
    if (c === undefined) { return error(refusal('not a handle')) }
    const { value, count } = c
    if (count !== 1) { return ok({ ...s, cells: mapSet(cells, h, { value, count: count - 1 }) }) }
    const k = (mapGet(kept, h) ?? 0) - (mapGet(owned, h) ?? 0)
    return ok({
        ...s,
        cells: mapDelete(cells, h),
        owned: mapDelete(owned, h),
        kept: k > 0 ? mapSet(kept, h, k) : mapDelete(kept, h),
    })
}

/** Keeps the count of every cell: `live` and `recover` measure from it. @type {(s: State) => State} */
export const keep = s => {
    const { cells, kept } = s
    return { ...s, kept: mapEntries(cells).reduce((k, [h, { count }]) => mapSet(k, h, count), kept) }
}

/**
 * Each cell whose count is not the kept one, with its count, then each kept
 * cell that is gone, with `0`.
 *
 * @type {(s: State) => readonly (readonly [bigint, number])[]}
 */
export const live = ({ cells, kept }) => [
    ...mapEntries(cells).flatMap(([h, { count }]) => mapGet(kept, h) === count ? [] : [/** @type {const} */ ([h, count])]),
    ...mapEntries(kept).flatMap(([h]) => mapHas(cells, h) ? [] : [/** @type {const} */ ([h, 0])]),
]

/**
 * What a trap abandoned: the held value and the open builders go, and each
 * cell goes back to its kept count, or away where none was kept. The freed
 * owners are listed, each with the handle.
 *
 * @type {(s: State) => readonly [State, readonly (readonly [bigint, number])[]]}
 */
export const recover = s => {
    const { cells: before, kept } = s
    const over = mapEntries(before).flatMap(([h, { value, count }]) => {
        const k = mapGet(kept, h) ?? 0
        return count <= k ? [] : [/** @type {const} */ ([h, value, count, k])]
    })
    const cells = over.reduce((cs, [h, value, , k]) => k === 0 ? mapDelete(cs, h) : mapSet(cs, h, { value, count: k }), before)
    return [{ ...s, cells, builders: noMap, held: null }, over.map(([h, , count, k]) => /** @type {const} */ ([h, count - k]))]
}

/** Raises (`by` 1) or lowers (`by` -1) the kept count of the cell `h`: a pin of a host value that a held IR value reaches. @type {(s: State, h: bigint, by: 1 | -1) => State} */
export const pinKept = (s, h, by) => {
    const { kept } = s
    const k = (mapGet(kept, h) ?? 0) + by
    return { ...s, kept: k > 0 ? mapSet(kept, h, k) : mapDelete(kept, h) }
}

/**
 * A count of the cell `h` that the contract host's `own` answered or its `take` took over: it is
 * kept, so that no `recover` takes it, until {@link dropOwned}.
 *
 * @type {(s: State, h: bigint) => State}
 */
export const ownKept = (s, h) => {
    const { owned } = s
    return pinKept({ ...s, owned: mapSet(owned, h, (mapGet(owned, h) ?? 0) + 1) }, h, 1)
}

/**
 * The host's drop of the cell `h`: where a count that `own` answered or `take` took over is
 * left, it is no longer kept; any other drop changes nothing here.
 *
 * @type {(s: State, h: bigint) => State}
 */
export const dropOwned = (s, h) => {
    const { owned } = s
    const n = mapGet(owned, h) ?? 0
    return n === 0 ? s : pinKept({ ...s, owned: n === 1 ? mapDelete(owned, h) : mapSet(owned, h, n - 1) }, h, -1)
}

/**
 * Counts one more (`by` 1) or one fewer (`by` -1) pinned value that reaches
 * the reference `key` (its holder and slot) to the cell `h`: the first pin
 * raises the cell's kept count and the last lowers it, so that a reference
 * that another pinned value reaches already counts once (Codex P2 on #4515).
 *
 * @type {(s: State, key: string, h: bigint, by: 1 | -1) => State}
 */
export const pin = (s, key, h, by) => {
    const { pins } = s
    const n = (mapGet(pins, key) ?? 0) + by
    /** @type {State} */
    const t = { ...s, pins: n > 0 ? mapSet(pins, key, n) : mapDelete(pins, key) }
    return (by === 1 ? n === 1 : n === 0) ? pinKept(t, h, by) : t
}

/** A new builder of `n` items or properties, and its index. @type {(s: State, kind: 'array' | 'object', n: number) => readonly [State, number]} */
export const begin = (s, kind, n) => {
    const { builders, nextBuilder } = s
    return [{ ...s, builders: mapSet(builders, nextBuilder, { kind, length: n, items: [] }), nextBuilder: nextBuilder + 1 }, nextBuilder]
}

/** The open builder `b`. @type {(s: State, b: number) => Result<Builder, string>} */
const builderOf = (s, b) => {
    const x = mapGet(s.builders, b)
    return x === undefined ? error(refusal('not a builder')) : ok(x)
}

/** `s` with the builder `b` holding `more` past its items. @type {(s: State, b: number, x: Builder, more: readonly unknown[]) => State} */
const grown = (s, b, { kind, length, items }, more) => ({ ...s, builders: mapSet(s.builders, b, { kind, length, items: [...items, ...more] }) })

/**
 * Whether the array builder `b` takes one more item, and then the state
 * that it holds `value` in. The host reads the value only once the builder
 * takes it, so that a wrong builder refuses first.
 *
 * @type {(s: State, b: number) => Result<(value: unknown) => State, string>}
 */
export const push = (s, b) => {
    const [tag, x] = builderOf(s, b)
    if (tag === 'error') { return error(x) }
    const { kind, length, items } = x
    return kind !== 'array' ? error(refusal('push of an object builder'))
        : items.length >= length ? error(refusal('push past the length of a builder'))
        : ok(value => grown(s, b, x, [value]))
}

/**
 * Whether `b` is an array builder, and then the state that it holds every
 * item of `all`, which must be an array that fits.
 *
 * @type {(s: State, b: number) => Result<(all: unknown) => Result<State, string>, string>}
 */
export const pushAll = (s, b) => {
    const [tag, x] = builderOf(s, b)
    if (tag === 'error') { return error(x) }
    const { kind, length, items } = x
    return kind !== 'array' ? error(refusal('push_all of an object builder'))
        : ok(all => !isArray(all) ? error(refusal('push_all of a value that is not an array'))
            : items.length + all.length > length ? error(refusal('push_all past the length of a builder'))
            : ok(grown(s, b, x, all)))
}

/**
 * Whether the object builder `b` takes one more property, then whether
 * `key` is a string, and then the state that it holds `key` and `value`.
 *
 * @type {(s: State, b: number) => Result<(key: unknown) => Result<(value: unknown) => State, string>, string>}
 */
export const pushProperty = (s, b) => {
    const [tag, x] = builderOf(s, b)
    if (tag === 'error') { return error(x) }
    const { kind, length, items } = x
    return kind !== 'object' ? error(refusal('push_property of an array builder'))
        : items.length >= length ? error(refusal('push_property past the length of a builder'))
        : ok(key => typeof key !== 'string' ? error(refusal('push_property of a key that is not a string'))
            : ok(value => grown(s, b, x, [[key, value]])))
}

/**
 * The value that the full builder `b` makes, and the state without it: an
 * array of its items, or an object where a repeated key keeps its first
 * position and its last value.
 *
 * @type {(s: State, b: number) => Result<readonly [State, unknown], string>}
 */
export const seal = (s, b) => {
    const [tag, x] = builderOf(s, b)
    if (tag === 'error') { return error(x) }
    const { kind, length, items } = x
    if (items.length !== length) { return error(refusal('seal of a builder that is not full')) }
    /** @type {State} */
    const rest = { ...s, builders: mapDelete(s.builders, b) }
    if (kind === 'array') { return ok([rest, items]) }
    /** @type {PersistentMap<string, unknown>} */
    const none = noMap
    const properties = /** @type {readonly (readonly [string, unknown])[]} */ (items).reduce((m, [key, value]) => mapSet(m, key, value), none)
    return ok([rest, Object.fromEntries(mapEntries(properties))])
}

/** The indexes of the builders that are not sealed. @type {(s: State) => readonly number[]} */
export const builders = s => mapEntries(s.builders).map(([b]) => b)

/** Holds `value` as a throw's: one at a time. @type {(s: State, value: unknown) => Result<State, string>} */
export const hold = (s, value) => s.held !== null ? error(refusal('a throw after a throw')) : ok({ ...s, held: [value] })

/** The held value, if any, and the state without it. @type {(s: State) => readonly [State, Held | null]} */
export const take = s => [{ ...s, held: null }, s.held]
