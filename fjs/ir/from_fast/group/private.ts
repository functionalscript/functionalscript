/**
 * Types private to the closures of a program.
 *
 * @module
 */

import type { BindingId, Value } from '../../../js/ast/types.ts'
import type { OrderedMap } from '../../../types/ordered_map/types.ts'

/** A static capture, a binding and the value of the module that it reads, with its place among all of a program. */
export type _Static = readonly [number, readonly [BindingId, Value]]

/** The static captures of a program by their bindings, and how many they are. */
export type _Statics = readonly [OrderedMap<readonly _Static[]>, number]
