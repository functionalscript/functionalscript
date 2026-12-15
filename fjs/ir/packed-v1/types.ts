import type { Parts } from '../types.ts'

export type Layout = readonly [32 | 64, readonly (readonly [bigint, bigint, bigint | Parts[number]])[]]
export type P2 = readonly ['packed', Layout]
export type P3 = readonly ['product', Parts, Layout | 'flat']
