/**
 * What the [lifetime pass](./module.f.js) carries through a function.
 *
 * @module
 */

import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { Result } from '../../types/result/types.ts'
import type { Sealed, Term, Typed } from '../types.ts'
import type { View } from '../view/types.ts'
import type { Counts, Names, Row } from '../names/types.ts'
import type { RefMap } from '../../types/ref_map/types.ts'

/**
 * A local as the pass sees it: one that its region owns, of its sealed
 * type, which may be a field of a product local; a borrow, a parameter that
 * borrows or the name of an arm; a value that is lent, with its `owners`,
 * the locals that a region owns and the fields of product locals that it
 * is read from, through other borrows too, where they are few, and `null`
 * where they are more, with what it `keeps` then while it is in scope, and
 * with the newest binding that it is read from and that a region owns;
 * one that holds no sealed value; or a product that a `let` binds, whose
 * fields are locals of their own, each named `p[k]` after the product `p`
 * and the field `k`.
 */
export type _Local =
    | readonly ['own', type: Sealed, part?: _Part]
    | readonly ['borrow']
    | readonly ['view', owners: readonly string[] | null, keeps: Names, lender: readonly [number, string] | null]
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
 * A region that a label opens: its label, the owned locals of the region
 * around it where it begins, what the label names, how many regions are
 * around it, and the nearest region around it that keeps owned locals so,
 * or `null`.
 */
export type _Frame = {
    readonly label: string
    readonly outer: Row
    readonly target: _Target
    readonly depth: number
    /** The number of the first binding that is dropped before the region's value is given on, where its context borrows the value. */
    readonly since: number
    readonly owning: _Frame | null
}

/**
 * Where a term stands: the name of its function or its constant, the
 * module's signatures and interfaces, every name that the function or the
 * constant binds, so that no new name takes one, and the locals and the
 * regions in scope.
 */
export type _Env = {
    readonly fn: string
    readonly view: View
    /** The name of the sealed types that the module defines, whose hooks it calls on their bits, or `null`. */
    readonly own: string | null
    /** The constants that the module guards, whose reads keep their place. */
    readonly guarded: readonly string[]
    readonly taken: Names
    readonly locals: OrderedMap<_Local>
    /** The innermost region, or `null` outside every one. */
    readonly frames: _Frame | null
    /** The region that each label in scope names. */
    readonly labels: OrderedMap<_Frame>
    /** Each term of parts of the function with its {@link _Note}. */
    readonly free: RefMap
    /** Each borrow in scope of a few owners, with them: a name is bound once in a function. */
    readonly aliased: OrderedMap<readonly string[]>
    /** What the borrows in scope of more than a few owners keep. */
    readonly pinned: Names
    /** The locals in scope that their region owns, each with the number of its binding and its name; a name that an arm binds, with those of the local that its operand is read from. */
    readonly held: OrderedMap<readonly [number, string]>
    /** The number of the next binding. */
    readonly next: number
    /** The number of the first binding that is dropped before the value of the term is given on: those before it outlive the value. */
    readonly since: number
    /** The parameters of the function's loops that borrow their values, as [the choice](./lending/module.f.js) of them says. */
    readonly lending: Names
}

/** What a term of parts is noted with: the locals that it reads, how many times it reads each, whether its value is lent, and the locals that a lent value is read from. */
export type _Note = readonly [names: Names, counts: Counts, lent: boolean, from: Names]

/**
 * What is read around a term. `after` counts each local by the reads of it
 * that follow the term, and `into` by those and the term's own, so that
 * what follows a part of the term comes of either: of `into` without the
 * parts before, or of `after` with the parts behind, whichever are less.
 * Inside an argument that a call borrows, every local that was in scope
 * where the argument begins, `outer`, is read after the term whatever the
 * counts say, since the call reads the argument's value, and the counts are
 * of the argument alone.
 */
export type _Live = {
    readonly after: Counts
    readonly into: Counts
    readonly outer: OrderedMap<_Local> | null
}

/**
 * A term written in the owned stage: the term, the owned locals of its
 * region alive after it, which mean nothing where its type is `never`,
 * since it never completes, and the number of the next new name.
 */
export type _Step = {
    readonly term: Term
    readonly owned: Row
    readonly n: number
}

/** Terms written in their order: the terms, the owned locals alive after the last, and the number of the next new name. */
export type _Steps = {
    readonly terms: readonly Term[]
    readonly owned: Row
    readonly n: number
}

/** Write one term in the owned stage, from the owned locals of its region alive before it and what is read around it. */
export type _Go = (env: _Env, t: Typed, mode: _Mode, owned: Row, live: _Live, n: number) => Result<_Step, string>

/**
 * How a term may be left before it gives its value: the labels that a `br`
 * in it leaves to, which no `block` or `loop` in it binds, and whether a
 * call in it answers `never`, as a throw does.
 */
export type _Exits = {
    readonly labels: Names
    readonly throws: boolean
}

/** Name the temporaries of one term, from the number of the next new name: the term, the number after the new names and how the term may be left. */
export type _Name = (env: _Env, t: Typed, n: number) => readonly [Typed, number, _Exits]
