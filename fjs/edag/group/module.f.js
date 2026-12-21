/**
 * The source language admits an interval of consecutive functions when each
 * can reach every other by following references within that interval.
 * @module
 */
/**
 * @import { PersistentSet } from '../../types/set/types.ts'
 * @import { _Adjacency, _Members } from './private.ts'
 */
import { empty as emptyMap, mapGet, mapSet } from '../../types/map/module.f.js'
import { empty as emptySet, add, has, size } from '../../types/set/module.f.js'

/** @type {(m: _Adjacency, from: number, to: number) => _Adjacency} */
const link = (m, from, to) => mapSet(m, from, { first: to, tail: mapGet(m, from) ?? null })

/**
 * Whether `start` reaches every member of the interval along `next`: a walk
 * that visits each member once and each of its links once.
 *
 * @type {(start: number, last: number, next: _Adjacency) => boolean}
 */
const reachesAll = (start, last, next) => {
    /** @type {PersistentSet<number>} */
    let reached = add(start)(emptySet)
    /** @type {_Members} */
    let pending = { first: start, tail: null }
    while (pending !== null) {
        /** @type {_Members} */
        let out = mapGet(next, pending.first) ?? null
        pending = pending.tail
        while (out !== null) {
            const to = out.first
            out = out.tail
            if (!has(to)(reached)) {
                reached = add(to)(reached)
                pending = { first: to, tail: pending }
            }
        }
    }
    return size(reached) === last - start + 1
}

/**
 * The first member reaches every member in both directions exactly when they
 * are one strongly connected component. Only links inside the interval count.
 *
 * @type {(start: number, last: number, edges: readonly { readonly from: number, readonly to: number }[]) => boolean}
 */
export const isFunctionGroup = (start, last, edges) => {
    /** @type {_Adjacency} */
    let forward = emptyMap
    /** @type {_Adjacency} */
    let backward = emptyMap
    for (const { from, to } of edges) {
        if (from >= start && from <= last && to >= start && to <= last) {
            forward = link(forward, from, to)
            backward = link(backward, to, from)
        }
    }
    return reachesAll(start, last, forward) && reachesAll(start, last, backward)
}
