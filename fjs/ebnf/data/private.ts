/**
 * Implementation-private types for the lowering in `./module.f.js`.
 *
 * @module
 */

import type { StringSet } from '../../types/string_set/types.ts'
import type { Rule as FRule } from '../types.ts'
import type { Entry } from '../../types/object/types.ts'
import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { EmptyTag, Rule, RuleNameMap } from './types.ts'

/**
 * The lowering's memo: every front-end rule met so far with its name, the
 * names already taken — a rule is named before its body is lowered, so a
 * name can be taken before its rule is emitted — and the rules emitted,
 * newest first.
 */
export type _State = {
    readonly names: RuleNameMap
    readonly taken: StringSet
    readonly rules: _Stack<Entry<Rule>>
}

/** A stack, newest first: what a lowering step conses rather than copies. */
export type _Stack<T> = null | { readonly first: T, readonly tail: _Stack<T> }

/** One lowering step: the extended memo and what the step produced. */
export type _Lowered<T> = readonly [_State, T]

/** The recursive lowering step passed to its module-scope helpers. */
export type _Lower = (state: _State, hint: string, fr: FRule) => _Lowered<string>

/**
 * The nullability worklist: the tags found so far, and the rules to
 * recompute, newest first.
 */
export type _TagWalk = {
    readonly tags: OrderedMap<EmptyTag>
    readonly pending: _Stack<string>
}
