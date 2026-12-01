/** JavaScript serialization state, containing syntax identities only. @module */

import type { BindingId, LoopTarget } from '../types.ts'
import type { Block, Function as PreparedFunction, Statement, Value } from '../prepare/types.ts'
import type { Primitive } from '../../../media/datajs/types.ts'
import type { HelperId } from '../../../edag/types.ts'
import type { PersistentMap } from '../../../types/map/types.ts'
import type { RequiredMap } from '../../../types/object/types.ts'

export type _Syntax = {
    readonly values: readonly Value[]
    readonly loops: readonly LoopTarget[]
}

/** Word constructors for snippets shared by the plain and marked JavaScript writers. */
export type _Words<T> = RequiredMap<'keyword' | 'literal', (word: string) => T>

export type _Spelling = {
    readonly tryFold: () => string
    readonly keyword: (word: string) => string
    readonly primitive: (value: Primitive) => string
    readonly helper: (id: HelperId) => (path: string) => string
    readonly memberPresent: (path: string) => string
    readonly visible: (text: string) => string
}

export type _Context = _Syntax & {
    readonly spelling: _Spelling
    readonly ids: readonly BindingId[]
    /** How many times the region names each binding: its declaration and every read of it. */
    readonly named: PersistentMap<BindingId, number>
    readonly captureAliases: readonly (readonly [PreparedFunction, readonly BindingId[]])[]
    /** An unused read makes a pruned dependency visible to source name resolution. */
    readonly sourceLinks: readonly (readonly [PreparedFunction, BindingId, BindingId])[]
    readonly runtime: boolean
    readonly aliases: readonly (readonly [BindingId, BindingId])[]
    readonly binding: BindingId | null
    readonly external: boolean
    readonly rendered?: readonly (readonly [Value, string])[]
}

export type _ScanTask = readonly ['value', Value] | readonly ['block', Block] | readonly ['statement', Statement] | readonly ['function', PreparedFunction]
export type _Scan = _Syntax & { readonly bindings: readonly BindingId[] }
export type _ExpressionTask = readonly ['value', Value] | readonly ['finish', Value, readonly Value[]]

/** An expression renderer, with the caller's minimum precedence. */
export type _Expression = (context: _Context, value: Value, minimum?: number) => string

/** A block renderer and the disposition of a normal result. */
export type _BlockText = (context: _Context, block: Block, normal: 'return' | 'export' | 'none') => string

/**
 * A lazy operator the writer puts in place of a choice on a name, or on a
 * definition: the name or the definition's value, and the block of the
 * other operand. No prepared value.
 */
export type _Lazy = readonly ['||' | '&&' | '??', Value, readonly ['block', Block]]
