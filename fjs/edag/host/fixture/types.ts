/**
 * Evaluated EDAG a fixture is written in.
 *
 * @module
 */

import type { Exp, Primitive } from '../../types.ts'
import type { Named } from '../types.ts'

/**
 * The evaluated EDAG that names a host value by itself: data, a closure
 * over such captures, and a function with no body. A group member and a
 * reference map holding entries are not among them, since each is one
 * value only together with what it shares.
 */
export type Fixture = Primitive | readonly ['undefined'] | FixtureArray | FixtureObject
    | readonly ['=>', number, readonly Fixture[], Exp] | readonly ['=>', number, readonly Fixture[], Exp, readonly Exp[]] | Named

export type FixtureArray = readonly ['[]', readonly Fixture[]]

export type FixtureObject = readonly ['{}', readonly (readonly [':', string, Fixture])[]]
