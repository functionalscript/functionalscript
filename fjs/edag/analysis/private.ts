/**
 * Implementation-private types of the EDAG analysis: what the walk carries
 * from one node to the next.
 *
 * @module
 */

import type { Exp, ExpOp, TagMap } from '../types.ts'
import type { Node, Operand } from './types.ts'
import type { PersistentMap } from '../../types/map/types.ts'
import type { List } from '../../types/list/types.ts'

/**
 * One walk of a function's body, or of a group member's, or of one entry
 * of its `option`: the node that opens it, the scope that node was reached
 * from, the member's place, `-1` for a function, and the entry's place in
 * `option`, `-1` for a body. A node reached from two scopes is walked in
 * each, so the bodies it opens are scopes of their own. Module entries
 * have none.
 */
export type _Scope = {
    readonly node: ExpOp
    readonly parent: _Scope
    readonly index: number
    readonly option: number
    /** The body or the entry the walk starts from. */
    readonly root: Exp
} | null

/** An entry as the walk holds it: its scope, the node as the table has it, and the expression it was walked from. */
export type _Entry = { readonly scope: _Scope, readonly node: Node, readonly exp: ExpOp }

/** The entries of one node, by the scope each was reached from. */
export type _Seen = PersistentMap<_Scope, number>

/** The entries of one scope that may merge, by spelling, to their index. */
export type _Twins = PersistentMap<string, number>

/**
 * The walk so far. `visited` is every node added, by identity and by the
 * scope it was reached from, to its entry — a merged node to the entry it
 * merged into — which is the one structure keyed by identity, and it lives
 * here and nowhere downstream.
 * `added` is the table last entry first, and `count` its length, so
 * adding one shares all before it.
 */
export type _State = {
    readonly visited: PersistentMap<ExpOp, _Seen>
    readonly added: List<_Entry>
    readonly count: number
    readonly twins: PersistentMap<_Scope, _Twins>
    /** First structural failure; an errored walk never yields a public table. */
    readonly problem: string | null
    /** Whether an entry that may merge does so with its twin, or every node is its own entry. */
    readonly merges: boolean
}

/** A walker: given the scope, threads the state through `e` and yields what stands for it in the table. */
export type _Walk<E, R> = (scope: _Scope) => (state: _State, e: E) => readonly [_State, R]

/** A walker whose recursive expression walk is supplied by its caller. */
export type _Handler<E, R> = (walk: _Walk<Exp, Operand>) => _Walk<E, R>

/** One walker per node tag, each seeing its own tuple type. */
export type _Handlers = { readonly [K in ExpOp[0]]: _Handler<TagMap[K], Node> }

/** The expression each entry so far stands for, by index. */
export type _Exps = PersistentMap<number, ExpOp>
