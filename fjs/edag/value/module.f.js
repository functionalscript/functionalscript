/**
 * Shape schemas for evaluated EDAG values: data and functions whose captures
 * are values while their bodies remain expressions, and the `entry` helper
 * and the static functions, `Object.is`, functions with neither. Every form
 * uses EDAG's existing vocabulary; computation nodes occur only inside
 * function bodies.
 *
 * Recursive expansion builds one schema level from an already-bound self
 * thunk. Internal descriptor arrays and branch thunks can be fresh on each
 * expansion; the exported schemas stay stable and accept the same values.
 *
 * Shape checks do not establish closed-graph validity or canonical metadata.
 * `metadata/module.f.js` checks evaluated object keys;
 * `closure/module.f.js` checks body scopes, bindings and function lengths.
 * These helpers validate supplied FJS data at an explicit EDAG boundary;
 * VM constructors maintain the invariants directly. FJS data is acyclic by
 * construction. Use `validate`
 * to retain input identity; `parse` rebuilds containers, as documented in
 * `../../rtti/todo/identity-aware-parse.md`.
 *
 * @module
 * @import { EdagValue, RefMapValue } from './types.ts'
 * @import { Phantom } from '../../types/phantom/types.ts'
 */

import { exp, groupMember, intrinsicId, primitive, staticId } from '../module.f.js'
import { array as rttiArray, number, or, string } from '../../rtti/module.f.js'

const entrySchema = /** @type {const} */ (['entry'])
const hasEntrySchema = /** @type {const} */ (['hasEntry'])
const structEqSchema = /** @type {const} */ (['structEq'])
const refMapSchema = /** @type {const} */ (['refMap'])
const intrinsicSchema = /** @type {const} */ ([intrinsicId])
const staticSchema = /** @type {const} */ ([staticId])

/**
 * One level of value-form containers, using an already-bound recursion anchor.
 * @template {() => readonly ['or', ...readonly import('../../rtti/types.ts').Type[]]} V
 * @param {V} recursiveValue
 */
const schemasFor = recursiveValue => {
    /** @type {Phantom<V, EdagValue>} */
    const value = recursiveValue
    const values = rttiArray(value)
    const array = /** @type {const} */ (['[]', values])
    const property = /** @type {const} */ ([':', string, value])
    const object = /** @type {const} */ (['{}', rttiArray(property)])
    const func = or(
        /** @type {const} */ (['=>', number, values, exp]),
        /** @type {const} */ (['=>', number, values, exp, rttiArray(exp)]),
    )
    const group = /** @type {const} */ (['group', values, rttiArray(groupMember)])
    const groupFunction = /** @type {const} */ (['fn', group, number])
    // A reference map is the built-in or the call that set its newest
    // key: the map that call was made on is a reference map, and its key
    // an object or a function, so what is admitted is what a map's call
    // can make and what writes out as a map. The value it holds is not
    // `undefined`.
    // Its type is stated, `RefMapValue`, and not derived: the structural
    // check of a schema that names itself twice is deeper than TypeScript
    // instantiates. The proofs pin what it admits.
    /** @type {Phantom<() => readonly ['or', typeof refMapSchema], RefMapValue>} */
    const refMap = () => {
        /** @type {() => readonly ['or', ...readonly import('../../rtti/types.ts').Type[]]} */
        const key = () => ['or', array, object, func, groupFunction, entrySchema, hasEntrySchema, structEqSchema, refMap, intrinsicSchema, staticSchema]
        // a call with `undefined` reads, and answers the map it was made
        // on: no map holds `undefined`
        /** @type {() => readonly ['or', ...readonly import('../../rtti/types.ts').Type[]]} */
        const held = () => ['or', primitive, key]
        return /** @type {readonly ['or', typeof refMapSchema]} */ (/** @type {unknown} */ (['or', refMapSchema, ['.', ['()', refMap, [key, held]], 1]]))
    }
    return { valueList: values, array, property, object, func, groupFunction, refMap }
}

/**
 * The raw recursive schema, pinned separately from its phantom annotation.
 * Undefined is tagged just as in EDAG, rather than a bare missing position.
 * @type {() => readonly ['or', typeof primitive, readonly ['undefined'],
 *  typeof array, typeof object, typeof func, typeof groupFunction, typeof entryFunction, typeof hasEntryFunction, typeof structEqSchema, ReturnType<typeof schemasFor>['refMap'], typeof intrinsicFunction, typeof staticFunction]}
 */
export const _value = () => {
    const schemas = schemasFor(_value)
    return ['or', primitive, ['undefined'], schemas.array, schemas.object, schemas.func, schemas.groupFunction,
        entrySchema, hasEntrySchema, structEqSchema, schemas.refMap, intrinsicSchema, staticSchema]
}

/** Shape of an evaluated value, excluding computation outside function bodies. @type {Phantom<typeof _value, EdagValue>} */
export const value = _value

const schemas = schemasFor(value)

/** Evaluated array elements or captured slots; no spreads or expressions. @type {import('../../rtti/types.ts').Array<typeof value>} */
export const values = schemas.valueList

/** An array whose elements have already been evaluated. @type {readonly ['[]', typeof values]} */
export const array = schemas.array

/** An own property with its key and value already resolved. @type {readonly [':', typeof string, typeof value]} */
export const property = schemas.property

/** An object whose properties have already been evaluated. @type {readonly ['{}', import('../../rtti/types.ts').Array<typeof property>]} */
export const object = schemas.object

/**
 * A closure's length, evaluated captures, unevaluated invocation body and,
 * where it has optional parameters, their unevaluated defaults.
 *
 * @type {() => readonly ['or',
 *  readonly ['=>', typeof number, typeof values, typeof exp],
 *  readonly ['=>', typeof number, typeof values, typeof exp, import('../../rtti/types.ts').Array<typeof exp>]]}
 */
export const func = schemas.func

/** A group member selected from a group whose captures are evaluated. */
export const groupFunction = schemas.groupFunction

/** A reference map: the built-in, or the call that set its newest key on a reference map, the key an object or a function. */
export const refMap = schemas.refMap

/**
 * The `entry` helper as a value, the EDAG's `['entry']` established: a
 * function of `length` `2` with no captures and no body to interpret —
 * the executor answers its call itself, with the value or `undefined` —
 * fresh wherever the node is established, as a closure is.
 */
export const entryFunction = entrySchema

/** The `hasEntry` helper as a value, `['hasEntry']` established: as `entryFunction`, answering the presence. */
export const hasEntryFunction = hasEntrySchema

/**
 * An intrinsic as a value, the EDAG's node, `['slice']`: a function of the
 * helper's `length` with no captures and no body to interpret — the
 * executor answers its call itself, the member call of the name on the
 * receiver with no runtime — fresh wherever the node is established, as
 * `entry` is.
 */
export const intrinsicFunction = intrinsicSchema

/**
 * A static function as a value, the EDAG's own node, `['Object.is']`: the
 * built-in, identified by its name, so, unlike `entry`, one function
 * however often it is read, `Object.is === Object.is`, with no captures
 * and no body of its own — its text is its name's, and its call and its
 * `length` are the executor's to answer, from the body the runtime holds
 * at its path, or natively, `Object.entries` (`./entries/module.f.js`).
 */
export const staticFunction = staticSchema
