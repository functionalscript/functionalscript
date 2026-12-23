/**
 * What the [lifetime pass](./module.f.js) carries through a function.
 *
 * @module
 */

import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { Result } from '../../types/result/types.ts'
import type { Interface, Sealed, Signature, Term, Typed } from '../types.ts'

/**
 * A local as the pass sees it: one that its region owns, of its sealed
 * type, which may be a field of a product local; a borrow, a parameter that
 * borrows or the name of an arm; a value that is lent, with the locals
 * that it was made from, which it leans on; one that holds no sealed value;
 * or a product that a `let` binds, whose fields are locals of their own,
 * each named `p[k]` after the product `p` and the field `k`.
 */
export type _Local =
    | readonly ['own', type: Sealed, part?: _Part]
    | readonly ['borrow']
    | readonly ['view', from: readonly string[]]
    | readonly ['plain']
    | readonly ['parts', keys: readonly string[]]

/**
 * Where an owned field of a product local is: the product local that `let`
 * binds, outermost, which is live while the field may be read, and the
 * term that reads the field.
 */
export type _Part = readonly [product: string, at: Term]

/** How a term's context takes its value: it takes it over, so that it owns it, or it only borrows it. */
export type _Mode = 'take' | 'read'

/**
 * What a label names: the function's `return`, with how its caller takes
 * its value (a function that lends answers a borrow); a block, with how its
 * context takes its value; or a loop, with how a repeat gives each of its
 * parameters.
 */
export type _Target =
    | readonly ['return', mode: _Mode]
    | readonly ['block', mode: _Mode]
    | readonly ['loop', modes: readonly _Mode[]]

/**
 * A region that a label opens, outermost first: its label, the owned locals
 * of the region around it where it begins, what the label names, and the
 * number of the first binding that is dropped before the region's value is
 * given on, where its context borrows the value.
 */
export type _Frame = readonly [label: string, outer: readonly string[], target: _Target, since: number]

/**
 * Where a term stands: the name of its function or its constant, the
 * module's signatures and interfaces, every name that the function or the
 * constant binds, so that no new name takes one, and the locals and the
 * regions in scope.
 */
export type _Env = {
    readonly fn: string
    readonly functions: OrderedMap<Signature>
    readonly imports: OrderedMap<Interface>
    /** The name of the sealed types that the module defines, whose hooks it calls on their bits, or `null`. */
    readonly own: string | null
    /** The constants that the module guards, whose reads keep their place. */
    readonly guarded: readonly string[]
    readonly taken: readonly string[]
    readonly locals: OrderedMap<_Local>
    readonly frames: readonly _Frame[]
    /** The locals in scope that their region owns, each with the number of its binding and its name; a name that an arm binds, with those of the local that its operand is read from. */
    readonly held: OrderedMap<readonly [number, string]>
    /** The number of the next binding. */
    readonly next: number
    /** The number of the first binding that is dropped before the value of the term is given on: those before it outlive the value. */
    readonly since: number
}

/**
 * A term written in the owned stage: the term, the owned locals of its
 * region alive after it, which mean nothing where its type is `never`,
 * since it never completes, and the number of the next new name.
 */
export type _Step = {
    readonly term: Term
    readonly owned: readonly string[]
    readonly n: number
}

/** Terms written in their order: the terms, the owned locals alive after the last, and the number of the next new name. */
export type _Steps = {
    readonly terms: readonly Term[]
    readonly owned: readonly string[]
    readonly n: number
}

/** Write one term in the owned stage, from the owned locals of its region alive before it and the locals that are read after it. */
export type _Go = (env: _Env, t: Typed, mode: _Mode, owned: readonly string[], live: readonly string[], n: number) => Result<_Step, string>

/** Name the temporaries of one term, from the number of the next new name. */
export type _Name = (env: _Env, t: Typed, n: number) => readonly [Typed, number]
