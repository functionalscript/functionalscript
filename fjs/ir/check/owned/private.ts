/**
 * What the [owned-stage check](./module.f.js) carries through a function.
 *
 * @module
 */

import type { List } from '../../../types/list/types.ts'
import type { OrderedMap } from '../../../types/ordered_map/types.ts'
import type { RefMap } from '../../../types/ref_map/types.ts'
import type { Names, Row } from '../../names/types.ts'
import type { Result } from '../../../types/result/types.ts'
import type { Interface, Signature, Slot, Type, Typed } from '../../types.ts'

/**
 * A value as the check sees it: of a type that holds no sealed value; owned,
 * so that whoever takes it consumes it; or borrowed, leaning on the owned
 * locals that must outlive it. A borrow of a parameter that borrows leans on
 * none, since the parameter outlives the body.
 */
export type _Value =
    | readonly ['plain']
    | readonly ['owned']
    | readonly ['borrowed', roots: Names]
    | readonly ['product', fields: readonly (readonly [key: string, value: _Value])[]]

/**
 * A local: one that the function owns, a borrow that leans on owned locals,
 * one of a type that holds no sealed value, or a product whose fields are
 * locals of their own, each named `p[k]` after the product `p` and the
 * field `k`.
 */
export type _Local = readonly ['own'] | readonly ['borrow', roots: Names] | readonly ['plain'] | readonly ['parts', keys: readonly string[]]

/** How a term's context takes its value: it may take an owned local's value over, or it only borrows the value. */
export type _Mode = 'take' | 'read'

/**
 * What a label names: the function's `return`; a block, with the owned
 * locals alive where its region begins and how its context takes its value;
 * or a loop, with the owned locals alive where it begins and its parameters
 * as locals.
 */
export type _Label =
    | readonly ['return']
    | readonly ['block', start: Row, mode: _Mode]
    | readonly ['loop', start: Row, params: readonly (readonly [name: string, local: _Local])[]]

/** An end of a path: the owned locals alive there, and the path's value. */
export type _End = readonly [alive: Row, value: _Value]

/**
 * The `br`s that leave to the blocks around a term, by the block's label,
 * each block's in their order, with how many labels there are; `null`
 * where there is none.
 */
export type _Exits = {
    readonly by: OrderedMap<List<_End>>
    readonly count: number
} | null

/**
 * How a term may be left before it gives its value: the labels that a `br`
 * in it leaves to, which no `block` or `loop` in it binds, and whether a
 * call in it answers `never`, as a throw does.
 */
export type _Ways = {
    readonly labels: Names
    readonly throws: boolean
}

/**
 * What a term does: the owned locals alive after it, `null` where it never
 * completes; its value; and the exits it takes to the blocks around it.
 */
export type _Out = {
    readonly next: Row | null
    readonly value: _Value
    readonly exits: _Exits
}

/** Terms walked in their order: the owned locals alive after the last, `null` where one never completes; their values; and their exits. */
export type _Seq = {
    readonly owned: Row | null
    readonly results: readonly _Value[]
    readonly exits: _Exits
}

/** Where a term stands: the name and the result of its function, or the name and the type of its constant, the module's signatures, the interfaces, and the locals and labels in scope. */
export type _Env = {
    readonly name: string
    readonly result: Type
    readonly functions: OrderedMap<Signature>
    readonly imports: OrderedMap<Interface>
    readonly locals: OrderedMap<_Local>
    readonly labels: OrderedMap<_Label>
    /** The slot mark of the function whose body the term is in, `null` in any other function and in a constant. */
    readonly slot: Slot | null
    /** Whether the function lends its result, which its end then borrows. */
    readonly lends: boolean
    /** Each term of the function that may be left before it gives its value, noted with how. */
    readonly ways: RefMap
}

/** Walk one term from the owned locals alive before it, as its context takes its value. */
export type _Walk = (env: _Env, owned: Row, t: Typed, mode: _Mode) => Result<_Out, string>
