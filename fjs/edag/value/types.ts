/**
 * Evaluated EDAG value forms. Shape/schema agreement is checked here;
 * constructors establish closedness, canonical metadata and graph scope;
 * explicit boundaries accepting EDAG data validate those invariants.
 *
 * @module
 */

import type { Exp, GroupMember, IntrinsicId, Primitive as EdagPrimitive, StaticId } from '../types.ts'
import type { Assert } from '../../asserts/types.ts'
import type { Equal } from '../../types/ts/types.ts'
import type { Check, Check3 } from '../../rtti/ts/types.ts'
import type { _value, value, values, array, property, object, func, groupFunction, entryFunction, hasEntryFunction, intrinsicFunction, staticFunction } from './module.f.js'

/** Evaluated primitives include EDAG's tagged undefined. */
export type Primitive = EdagPrimitive | readonly ['undefined']

export type EdagValue = Primitive | Array | Object | Function

export type Values = readonly EdagValue[]

export type Array = readonly ['[]', Values]

export type Property = readonly [':', string, EdagValue]

export type Object = readonly ['{}', readonly Property[]]

/** A closure: its length, evaluated captures, unevaluated body and, where it has optional parameters, their unevaluated defaults. */
export type Closure =
    | readonly ['=>', number, Values, Exp]
    | readonly ['=>', number, Values, Exp, readonly Exp[]]

/** One frame shared by every member, with immutable code and no references back to its functions. */
export type Group = readonly ['group', Values, readonly GroupMember[]]
export type GroupFunction = readonly ['fn', Group, number]
export type CodeFunction = Closure | GroupFunction

/** The `entry` helper as a value: a function of `length` `2` the executor calls natively, answering the value of the enumerable own property or `undefined`, fresh where the node is established. */
export type EntryFunction = readonly ['entry']

/** The `hasEntry` helper as a value, as `EntryFunction`: a function of `length` `2` answering the presence. */
export type HasEntryFunction = readonly ['hasEntry']

/** An intrinsic as a value, the EDAG's node, `['slice']`: a function of its helper's `length` the executor calls natively, the member call of the name on the receiver with no runtime, fresh where the node is established. */
export type Intrinsic = readonly [IntrinsicId]

/** A static function as a value, the EDAG's node: the built-in by its name, one function however often read, its call and `length` the executor's to answer. */
export type Static = readonly [StaticId]

/** The empty reference map as a value: the built-in itself, as the EDAG names it. */
export type EmptyRefMap = readonly ['refMap']

/**
 * A reference map holding entries, as a value: the expression that makes
 * it, `map(key, value)[1]`, the map it was made from first. It is a function
 * of `length` `2` as the empty map is. Written out, it is the built-in and
 * the calls that filled it, so what reads the text reads a reference map.
 */
export type FilledRefMap = readonly ['.', readonly ['()', EdagValue, readonly [EdagValue, EdagValue]], 1]

/** A reference map as a value. */
export type RefMapValue = EmptyRefMap | FilledRefMap

export type Function = Closure | GroupFunction | EntryFunction | HasEntryFunction | readonly ['structEq'] | RefMapValue | Intrinsic | Static

/**
 * The runtime an executor answers member, static and runtime-backed
 * operators from: the evaluated `runtime` export of `fjs/js/runtime`.
 * Its four functions are `static`, answering a static body by id; `dot`,
 * answering a member callee by receiver and key; and the `in` and `Boolean`
 * operator bodies. A lookup can answer `undefined` for an absent body.
 * `fjs/js/runtime/types.ts` pins the module's shape.
 */
export type Runtime = Object

type _Value = Assert<Check3<EdagValue, typeof _value, typeof value>>
type _Values = Assert<Check<Values, typeof values>>
type _Array = Assert<Check<Array, typeof array>>
type _Property = Assert<Check<Property, typeof property>>
type _Object = Assert<Check<Object, typeof object>>
type _GroupFunction = Assert<Check<GroupFunction, typeof groupFunction>>
type _Closure = Assert<Check<Closure, typeof func>>
type _EntryFunction = Assert<Check<EntryFunction, typeof entryFunction>>
type _HasEntryFunction = Assert<Check<HasEntryFunction, typeof hasEntryFunction>>
type _Intrinsic = Assert<Check<Intrinsic, typeof intrinsicFunction>>
type _Static = Assert<Check<Static, typeof staticFunction>>
type _Subset = Assert<Equal<EdagValue extends Exp ? true : false, true>>
type _ProperSubset = Assert<Equal<Exp extends EdagValue ? true : false, false>>
