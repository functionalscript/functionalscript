/**
 * What String claims of Any's word: the nine short boxes, which hold no
 * address, and the long string's block, a reference of nibble 9 that the
 * host reads as kind 4, of the Heap's type `0x40`.
 *
 * @import { Block, Claim } from '../claims/types.ts'
 */

import { patterns } from './short.f.js'

/** The long string's block. @type {Block} */
export const block = { nibble: 9n, kind: 4n, type: 0x40n }

/** @type {Claim} */
export const claim = {
    component: 'String',
    variant: 'string',
    free: patterns.map(([, mask, value]) => /** @type {const} */ ([mask, value])),
    block,
}
