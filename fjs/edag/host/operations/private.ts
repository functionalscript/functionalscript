/** Member resolution retained between the property read and call guard. @module */

import type { Object, Value } from '../types.ts'
import type { Fixture, FixtureArray, FixtureObject } from '../fixture/types.ts'

export type _ResolvedMember = {
    readonly name: string
    readonly value: Value
    readonly builtin: boolean
}

/** A proof's context: its bindings as fixtures, its runtime as one or as a host value. */
export type _ProofContext = {
    readonly frame: readonly Fixture[]
    readonly args: readonly Fixture[]
    readonly fixed?: readonly Fixture[]
    readonly rest?: FixtureArray
    readonly runtime?: FixtureObject | Object | undefined
}
