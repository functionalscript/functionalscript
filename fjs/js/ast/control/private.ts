/** Work items for the helper-boundary lexical walk. @module */

import type { BindingId, Block, Statement, Value } from '../types.ts'
import type { Result } from '../../../types/result/types.ts'
import type { Task } from '../task/types.ts'

export type _Context = {
    readonly bound: readonly BindingId[]
}

export type _Task =
    | (_Context & { readonly kind: 'value'; readonly value: Value })
    | (_Context & { readonly kind: 'block'; readonly block: Block })

export type _Link<T> = { readonly first: T; readonly tail: _Link<T> | null }

/** A rebuilt node, or the first refusal of the walk. */
export type _Rebuilt<T> = Task<Result<T, string>>

/** What a rebuilding walk hands each rebuilt node to. */
export type _Rebuild = {
    readonly value: (value: Value) => _Rebuilt<Value>
    readonly statement: (statement: Statement) => _Rebuilt<Statement>
    readonly block: (block: Block) => _Rebuilt<Block>
}
