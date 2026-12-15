/**
 * Host values: what an interpreter evaluates to ([`README.md`](./README.md)).
 * A primitive, an array and an
 * object are what they are in the host, `undefined` included, and their
 * identity is the host's. A function is the one exception: a host function
 * of no arguments that answers its {@link Description}, so `typeof` tells a
 * function from data, and the function's reference is its identity.
 *
 * [`toEdag`](./module.f.js) writes one out as the evaluated EDAG the linker
 * and every output read.
 *
 * @module
 */

import type { Exp, GroupMember } from '../types.ts'
import type { EntryFunction, HasEntryFunction, Intrinsic, Static } from '../value/types.ts'
import type { RefMap } from '../../types/ref_map/types.ts'

/** A primitive, the host's `undefined` included. */
export type Primitive = null | boolean | number | string | bigint | undefined

export type Value = Primitive | Values | Object | Function

export type Values = readonly Value[]

/** Own enumerable properties only; no operation reads through the prototype. */
export type Object = { readonly [key in string]?: Value }

/**
 * A function value. Calling it answers what the function is, never the
 * function's result. A closure is one host function, and so is a static
 * function, one by its name however often it is read: the host's `===`
 * compares them as the language does.
 *
 * A member of a group is not: two host functions may answer one
 * `['fn', group, index]`. A member reaches its siblings and they reach it,
 * which as host functions would be a cycle of closures, and
 * FunctionalScript builds none. It is identified by its group and index,
 * as it is in evaluated EDAG, and what compares two values asks
 * [`same`](./semantics/module.f.js).
 */
export type Function = () => Description

/**
 * A closure: its length, its frame of captured values, its unevaluated
 * body and, where it has parameters between its length and its rest
 * array, how many.
 */
export type Closure =
    | readonly ['=>', number, Values, Exp]
    | readonly ['=>', number, Values, Exp, number]

/** One frame shared by every member, with no reference back to its functions. */
export type Group = readonly ['group', Values, readonly GroupMember[]]

/** A member of a group, by its index. */
export type GroupFunction = readonly ['fn', Group, number]

/** A function with no captures and no body: the EDAG node that names it. */
export type Named = EntryFunction | HasEntryFunction | readonly ['structEq'] | Intrinsic | Static

/** The empty reference map: the host's map itself. */
export type EmptyRefMap = readonly ['refMap', RefMap]

/**
 * A reference map holding entries: the host's map, which answers every
 * call, and the write that made it — the map it was made from, the key and
 * the value. The host's map has no iteration, so the write is what the map
 * is written out from.
 */
export type FilledRefMap = readonly ['refMap', RefMap, Function, Value, Value]

export type Description = Closure | GroupFunction | Named | EmptyRefMap | FilledRefMap
