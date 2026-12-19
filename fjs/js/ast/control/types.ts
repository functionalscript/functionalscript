/** The rebuilding walk over a FAST tree. @module */

import type { Block, Statement, Value } from '../types.ts'
import type { Result } from '../../../types/result/types.ts'
import type { Task } from '../task/types.ts'

/** A rebuilt node, or the first refusal of the walk. */
export type Rebuilt<T> = Task<Result<T, string>>

/** What a rebuilding walk hands each rebuilt node to. */
export type Rebuild = {
    /** Keep observable function text when a target changes the body. */
    readonly preserveText?: boolean
    readonly value: (value: Value) => Rebuilt<Value>
    readonly statement: (statement: Statement) => Rebuilt<Statement>
    readonly block: (block: Block) => Rebuilt<Block>
    /**
     * Whether the walk stays in the regions that run in this invocation: a
     * function's captures are rebuilt and its body is the body it was.
     */
    readonly own?: boolean
}
