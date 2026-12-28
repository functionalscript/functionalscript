/**
 * What the lowering has found of the calls that pass a program's bound on
 * inlining, which its [scope](./module.f.js) carries.
 *
 * @module
 */

import type { List } from '../../../types/list/types.ts'
import type { OrderedMap } from '../../../types/ordered_map/types.ts'
import type { Constant, Lit, Type } from '../../types.ts'

/** What tells of an argument whether the body inlined on it passes the bound: its type, and the term itself where it is a literal or a constant. */
export type Given = readonly [type: Type, x: Lit | Constant | null]

/** A call that passes the bound: the arguments that the function was given, and the type that its body inlined answers for them. */
export type Call = readonly [args: readonly Given[], answer: Type]

/**
 * The functions, by their names, that pass the program's bound where a call
 * inlines them, and the calls of each that do, by the text of their
 * arguments. A text may stand for more than one call, where two types are
 * of one name, so each has the calls that have it.
 */
export type Past = OrderedMap<OrderedMap<List<Call>>>
