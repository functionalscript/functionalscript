/**
 * Persistent maps and sets of binding identities. An identity is a number, so
 * one ordered tree holds the entries and a lookup compares numbers; a general
 * map would spell each key as a string first. The empty map is `null`.
 *
 * @module
 *
 * @example
 *
 * ```js
 * import { idFrom, idGet, idHas, idSet } from './module.f.js'
 *
 * const names = idSet(idFrom([[7, 'a'], [3, 'b']]), 7, 'c')
 * if (idGet(names, 7) !== 'c') { throw 'error' }
 * if (idHas(names, 5)) { throw 'error' }
 * ```
 *
 * @import { BindingId } from '../types.ts'
 * @import { ById, Ids } from './types.ts'
 * @import { Sign } from '../../../types/function/compare/types.ts'
 */

import { values } from '../../../types/btree/module.f.js'
import { search } from '../../../types/btree/find/module.f.js'
import { put } from '../../../types/btree/set/module.f.js'
import { remove as btreeRemove } from '../../../types/btree/remove/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'

/**
 * The order of an identity and that of an entry, whatever it maps to. `NaN`,
 * which `<` and `>` place nowhere, comes after every other number: were it
 * taken for equal to each, it would replace the entry of another identity.
 *
 * @type {(id: BindingId, entry: readonly [BindingId, any]) => Sign}
 */
const cmpId = (id, [other]) =>
    id < other ? -1
    : id > other ? 1
    : id === other ? 0
    // one of them is `NaN` at least
    : other === other ? 1
    : id === id ? -1
    : 0

/** {@link cmpId} for a search that takes its key first. @type {(id: BindingId) => (entry: readonly [BindingId, any]) => Sign} */
const byId = id => entry => cmpId(id, entry)

/** Order by the identities of two entries. @type {(a: readonly [BindingId, any], b: readonly [BindingId, any]) => Sign} */
const byIds = ([id], entry) => cmpId(id, entry)

/** The identity's entry, or `null`. @type {<T>(map: ById<T>, id: BindingId) => readonly [BindingId, T] | null} */
export const idEntry = (map, id) => search(cmpId, id, map)

/** What the map has for the identity, or `undefined`. @type {<T>(map: ById<T>, id: BindingId) => T | undefined} */
export const idGet = (map, id) => idEntry(map, id)?.[1]

/** @type {(map: ById<any>, id: BindingId) => boolean} */
export const idHas = (map, id) => idEntry(map, id) !== null

/** @type {<T>(map: ById<T>, id: BindingId, value: T) => ById<T>} */
export const idSet = (map, id, value) => put(byIds, /** @type {const} */ ([id, value]), map)

/** @type {<T>(map: ById<T>, id: BindingId) => ById<T>} */
export const idRemove = (map, id) => btreeRemove(byId(id))(map)

/** Of repeated identities the last entry wins. @type {<T>(entries: readonly (readonly [BindingId, T])[]) => ById<T>} */
export const idFrom = entries => entries.reduce(
    /** @type {(map: ById<any>, entry: readonly [BindingId, any]) => ById<any>} */
    ((map, [id, value]) => idSet(map, id, value)),
    null)

/** The set with each further identity. @type {(ids: Ids, more: readonly BindingId[]) => Ids} */
export const idsWith = (ids, more) => more.reduce((/** @type {Ids} */ ids, id) => idSet(ids, id, true), ids)

/** The identities a map has, in their order. @type {(map: ById<any>) => readonly BindingId[]} */
export const idsOf = map => map === null ? [] : toArray(values(map)).map(([id]) => id)
