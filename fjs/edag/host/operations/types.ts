/** The state-independent interface shared by EDAG interpreters over host values. @module */

import type { Exp } from '../../types.ts'
import type { Function, Object, Values } from '../types.ts'
import type { Invoke, Outcome, ValueResult } from '../call/types.ts'

/**
 * Established bindings of one module or function invocation. `self` is the
 * function being invoked, what its body's `['self']` reads — the invoked
 * value itself — and absent at a module's scope. `args` is the array
 * `['args']` reads, as it stands. `fixed` holds the first arguments of the
 * call, as many as the function's `length`, and `rest` the ones after
 * them: `['arg', N]` reads argument `N` from whichever holds it.
 */
export type Context = {
    readonly frame: Values
    readonly args: Values
    readonly fixed?: Values
    readonly rest?: Values
    readonly self?: Function
    /**
     * The runtime whose bodies answer the member functions the dispatcher
     * has no native implementation of, and every static function, reaching
     * every invocation under this one. Absent, such a member call throws
     * the `TypeError` a VM that binds nothing throws, and a read of a
     * static function fails naming it.
     */
    readonly runtime?: Object | undefined
}

/** A successful or thrown language value together with the resulting VM state. */
export type Evaluation<S> = readonly [S, ValueResult]

/**
 * An evaluation in tail position: a value, a throw, or the call left for the
 * executor to make in the invocation's place, with the resulting VM state.
 */
export type Tail<S> = readonly [S, Outcome]

/**
 * Operands are raw expressions or table references, according to the VM.
 * `operand` answers an operand's value; `tail` answers one in tail position,
 * where a call is left for the executor rather than made.
 * `expression` retains a function's body as EDAG without evaluating it;
 * `invoke` keeps the VM's execution model through calls and coercions.
 */
export type Evaluator<E, S> = {
    readonly context: Context
    readonly operand: (e: E, state: S) => Evaluation<S>
    readonly tail: (e: E, state: S) => Tail<S>
    readonly expression: (e: E) => Exp
    readonly invoke: Invoke
}
