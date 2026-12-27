/**
 * What BigInt claims of Any's word: the short bigint, which holds no
 * address, and the long one's block, a reference of nibble 10 that the
 * host reads as kind 5, of the Heap's type `0x50`.
 *
 * @import { Block, Claim } from '../claims/types.ts'
 */

import { SHORT_BIGINT } from '../box/module.f.js'

/** The long bigint's block. @type {Block} */
export const block = { nibble: 10n, kind: 5n, type: 0x50n }

/** @type {Claim} */
export const claim = {
    component: 'BigInt',
    variant: 'bigint',
    free: [[SHORT_BIGINT, SHORT_BIGINT]],
    block,
}
