/**
 * Executor callbacks for bare calls of host function values.
 *
 * @module
 */

import type { Function, Value, Values } from '../types.ts'
import type { Result } from '../../../types/result/types.ts'

/** A language value or a thrown one. */
export type ValueResult = Result<Value, Value>

/** A bare call prepared and not yet made: the function with its fixed arguments and its rest array. */
export type Call = readonly ['call', Function, Values, Values]

/**
 * What a body answers: its value, its throw, or the call in its tail
 * position, left for the executor to make in the invocation's place.
 */
export type Outcome = ValueResult | Call

/** Evaluate one body, given the function and its bindings, to its outcome. */
export type Body = (fn: Function, fixed: Values, rest: Values) => Outcome

/**
 * Start a fresh body invocation using the function and its bindings, and
 * make every call the body leaves in its place, to a value.
 */
export type Invoke = (fn: Function, fixed: Values, rest: Values) => ValueResult
