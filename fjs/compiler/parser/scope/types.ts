/**
 * Source scope bookkeeping types reached by the parser's internal helpers.
 * These shapes belong to the published declaration closure; parser worklist
 * frames remain implementation-private.
 *
 * @module
 */

import type { List } from '../../../types/list/types.ts'
import type { OrderedMap } from '../../../types/ordered_map/types.ts'
import type { PersistentSet } from '../../../types/set/types.ts'
import type { PersistentMap } from '../../../types/map/types.ts'
import type { BindingEvent, BindingId, FunctionTarget } from '../../../js/ast/types.ts'
import type { SourceParameter } from '../../../js/ast/sugar/source.ts'
import type { PatternPlan } from '../../../js/ast/sugar/pattern/types.ts'
import type { BindingOrigin, ParseError } from '../types.ts'

/** Remembering reads through a scope preserves the existing shadowing admission. `assignable` is a variable's, a `let`'s or a parameter's. */
export type _Ref = { readonly id: BindingId; readonly kind: 'own' | 'capture' | 'self'; readonly assignable: boolean }
export type _Env = OrderedMap<_Ref>
export type _Plan = PatternPlan

/**
 * An append-only sequence, newest first, with its length: appending a batch
 * or another log is one step, never a copy, and the latest `k` entries are
 * `k` steps away.
 */
export type _Log<T> = { readonly newest: List<T>; readonly length: number }

/** Open source events append without copying; closing materializes their array. The top-level event count, the log's length, keeps source target indices deterministic. */
export type _Trace = {
    readonly target: FunctionTarget
    /** The bindings the scope declares, in declaration order, which a membership question asks without a scan. */
    readonly bindings: PersistentSet<BindingId>
    readonly events: _Log<BindingEvent>
}

/** Consecutive function declarations under resolution in this lexical scope. */
export type _FunctionRun = {
    readonly end: number
    readonly names: _Env
    readonly ids: readonly BindingId[]
    /** Each member's place in the run, by its identity. */
    readonly places: PersistentMap<BindingId, number>
    /** The members' references to one another, as their members closed. */
    readonly edges: List<_RunEdge>
}

/** A reference from one member of a run to another, by their places. */
export type _RunEdge = { readonly from: number; readonly to: number; readonly metadata: ParseError['metadata'] }

export type _Scope = {
    readonly run?: _FunctionRun | undefined
    readonly groups?: List<readonly BindingId[]>
    readonly names: _Env
    readonly origins: OrderedMap<BindingId>
    readonly trace: _Trace
    readonly sourceOrigins: _Log<BindingOrigin>
    readonly structEq?: boolean
    readonly region: boolean
    /** Regions retain whether their owner is an ordinary function, not a module. */
    readonly inFunction: boolean
    /** A direct, argumentless call with no parameter or rest setup. */
    readonly blockCall: boolean
    readonly count: number
    readonly parameters: readonly SourceParameter[]
    readonly rest: _Plan | null
    readonly enclosing: List<_Env>
    readonly outer: _Scope | null
    readonly self: string | null
    readonly selfBinding: BindingId | null
    /** Whether the function's own name is a variable's, a `let`'s: a reference to it is then a capture, refused once the variable is reassigned. */
    readonly selfVariable: boolean
    /** Each reference from a nested function to a binding outside it, in document order, with the refusal a write to the binding earns it once `escaped`: once a function between the two closed held as a value, rather than called where it is written. */
    readonly captures: List<_Capture>
}
export type _Capture = { readonly id: BindingId; readonly refusal: ParseError; readonly escaped: boolean; readonly written: boolean }
/** What declares a name: a `const`, a `let` or a parameter list — the two variables' kinds, and the one an assignment refuses. */
export type _DeclarationKind = 'const' | 'let' | 'parameter'
