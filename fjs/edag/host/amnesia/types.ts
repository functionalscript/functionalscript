import type { Exp } from '../../types.ts'
import type { Value } from '../types.ts'

/**
 * Nodes whose values the caller already established, consulted by node
 * identity before anything is computed — `../../execution-models.md`'s
 * §2.2, "memoize only shared nodes", in the form where the caller did the
 * analysis. With none is the model this evaluator is named for: nothing
 * remembered, every incoming edge walked again.
 *
 * A caller that supplies them owes the order: an entry may only be built
 * from entries before it, since this is consulted and never extended.
 */
export type Established = readonly (readonly [Exp, Value])[]
