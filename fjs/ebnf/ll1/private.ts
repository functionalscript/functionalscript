/**
 * Implementation-private types for the LL(1) machine in `./module.f.js`.
 *
 * @module
 */

import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { RangeSet } from '../../types/range_set/types.ts'
import type { Stack } from '../../types/stack_walk/types.ts'
import type { PersistentMap } from '../../types/map/types.ts'
import type { StringSet } from '../../types/string_set/types.ts'

/**
 * One step of the first-set walk: the map extended with every rule computed
 * on the way, and the first set of the rule the step was asked for.
 */
export type _FirstState = readonly [map: _FirstSets, first: RangeSet]

/**
 * The first sets computed so far, and the order the rules were completed
 * in, newest first.
 */
export type _FirstSets = {
    readonly sets: OrderedMap<RangeSet>
    readonly order: _Names
}

/**
 * The rules a walk from the entry has found so far: a set to ask, and the
 * order they were found in, newest first.
 */
export type _Reach = {
    readonly seen: StringSet
    readonly order: _Names
}

/**
 * What one rule says about the follow set of one rule it names: the symbols
 * that may come right after it there, and whether whatever follows the rule
 * itself may come right after it too.
 */
export type _Follow = readonly [name: string, symbols: RangeSet, inherits: boolean]

/** What one rule says about the follow sets of the rules it names. */
export type _Follows = readonly _Follow[]

/**
 * The follow-set worklist: the sets so far, and the rules whose sets have
 * grown since they were last passed on.
 */
export type _FollowWalk = {
    readonly follow: OrderedMap<RangeSet>
    readonly pending: _Names
}

/** A stack of rule names, newest first. */
export type _Names = null | { readonly first: string, readonly tail: _Names }

/**
 * A mapping's function as the machine holds it, keyed by the rule's name:
 * what it takes is the one mapping's own, so the erased form takes nothing a
 * caller can supply.
 */
export type _Mapper = (children: never) => unknown

/** The rewrite set keyed by rule name, as the machine folds it. */
export type _Mappers = PersistentMap<string, _Mapper>

/**
 * What the machine reads of a rule, the rules it names as their numbers.
 * `select` answers the branch a symbol selects, by its index, and
 * `otherwise` is the branch for no symbol at all; `-1` is no branch.
 */
export type _Shape =
    | { readonly kind: 'set', readonly accepts: (symbol: number) => boolean }
    | { readonly kind: 'sequence', readonly items: readonly number[] }
    | {
        readonly kind: 'variant'
        readonly branches: readonly (readonly [tag: string, item: number])[]
        readonly select: (symbol: number) => number
        readonly otherwise: number
    }
    | _Repeat

/** A repetition as the machine reads it: `starts` is whether a symbol begins one more round. */
export type _Repeat = {
    readonly kind: 'repeat'
    readonly min: number
    readonly max: number
    readonly item: number
    readonly starts: (symbol: number) => boolean
}

/** A rule as the machine holds it: what it reads of it, and its mapping. */
export type _Prepared = {
    readonly shape: _Shape
    readonly mapper: _Mapper | undefined
}

/**
 * A suspended sequence: `items[index]` is being matched, and `done` holds the
 * trees of the items before it. Every frame carries the mapping of the rule
 * it is building a node for, which the node is handed to when the frame
 * closes.
 */
export type _SequenceFrame = {
    readonly kind: 'sequence'
    readonly mapper: _Mapper | undefined
    readonly items: readonly number[]
    readonly index: number
    readonly done: readonly unknown[]
    readonly rest: _Frame | null
}

/** A suspended variant: the branch `tag` selected is being matched. */
export type _VariantFrame = {
    readonly kind: 'variant'
    readonly mapper: _Mapper | undefined
    readonly tag: string
    readonly rest: _Frame | null
}

/**
 * A suspended repetition: one more round of its item is being matched, and
 * `rounds` holds the trees of the `count` rounds before it, newest first. A
 * repetition is as long as its input, and appending to an array per round
 * would copy the whole prefix each time.
 */
export type _RepeatFrame = {
    readonly kind: 'repeat'
    readonly mapper: _Mapper | undefined
    readonly shape: _Repeat
    readonly rounds: Stack<unknown>
    readonly count: number
    readonly rest: _Frame | null
}

/** A suspended rule, and the frames under it, the innermost first. */
export type _Frame = _SequenceFrame | _VariantFrame | _RepeatFrame

/** What one symbol settles alone, or `-1`: read from `ascii` for the code points it answers, asked of `other` for the rest. */
export type _Settled = {
    readonly ascii: readonly (number | undefined)[]
    readonly other: (symbol: number) => number
}

/** A rule as a scan reads it: `settled` for a variant and for a repetition that may have a round. */
export type _Scanned = { readonly shape: _Shape, readonly settled: _Settled | null }

/** What a scan has left to match of a rule: a sequence from its item `index`, or a repetition after `index` rounds. */
export type _ScanFrame = {
    readonly rule: number
    readonly index: number
    readonly rest: _ScanFrame | null
}
