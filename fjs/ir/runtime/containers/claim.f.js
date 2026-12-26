/**
 * What Containers claims of Any's word: an array's block, a reference of
 * nibble 11 that the host reads as kind 6, of the Heap's type `0x60`, and
 * an object's, of nibble 12, kind 7 and type `0x70`. Neither has a word
 * without an address.
 *
 * @import { Block, Claim } from '../claims/types.ts'
 */

/** An array's block. @type {Block} */
export const arrayBlock = { nibble: 11n, kind: 6n, type: 0x60n }

/** An object's block. @type {Block} */
export const objectBlock = { nibble: 12n, kind: 7n, type: 0x70n }

/** @type {Claim} */
export const arrayClaim = { component: 'Containers', variant: 'array', free: [], block: arrayBlock }

/** @type {Claim} */
export const objectClaim = { component: 'Containers', variant: 'object', free: [], block: objectBlock }
