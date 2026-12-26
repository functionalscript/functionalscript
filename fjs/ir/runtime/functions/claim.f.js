/**
 * What Functions claims of Any's word: a function's block, a reference of
 * nibble 13 that the host reads as kind 8, of the Heap's type `0x80`. It
 * has no word without an address.
 *
 * @import { Block, Claim } from '../claims/types.ts'
 */

/** A function's block. @type {Block} */
export const block = { nibble: 13n, kind: 8n, type: 0x80n }

/** @type {Claim} */
export const claim = { component: 'Functions', variant: 'function', free: [], block }
