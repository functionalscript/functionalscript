/**
 * The claims of the components that every program links: String, BigInt,
 * Containers and Functions, in the order of their nibbles. Any declares
 * its shapes for them, and the composition root checks that they stand
 * together.
 *
 * @import { Claim } from './types.ts'
 */

import { claim as bigint } from '../bigint/claim.f.js'
import { arrayClaim, objectClaim } from '../containers/claim.f.js'
import { claim as functions } from '../functions/claim.f.js'
import { claim as string } from '../string/claim.f.js'

/** @type {readonly Claim[]} */
export const stock = [string, bigint, arrayClaim, objectClaim, functions]
