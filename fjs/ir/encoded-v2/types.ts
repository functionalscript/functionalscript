/** Experimental unsigned prefix and two contiguous fields, high first. */

export type Layout = readonly [name: string, bits: number, prefix: bigint, fixed: number, high: number, low: number]
