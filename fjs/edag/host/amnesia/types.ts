import type { Exp } from '../../types.ts'
import type { Value } from '../types.ts'
import type { Context as OperationsContext } from '../operations/types.ts'

/**
 * What an invocation holds: the bindings every executor has
 * (`../operations/types.ts`), and the nodes the caller established, if any.
 */
export type Context = OperationsContext & {
    /**
     * Nodes whose values the caller already established, consulted by node
     * identity before anything is computed — `../../execution-models.md`'s
     * §2.2, "memoize only shared nodes", in the form where the caller did the
     * analysis. Absent is the model this evaluator is named for: nothing
     * remembered, every incoming edge walked again.
     *
     * A caller that supplies one owes the order: an entry may only be built
     * from entries before it, since this is consulted and never extended.
     */
    readonly memo?: Established
}

/** Nodes with the values established for them. */
export type Established = readonly (readonly [Exp, Value])[]
