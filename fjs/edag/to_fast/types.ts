/** Invocation values supplied by a separately established graph fragment. */
import type { BindingId, Block, Function as FastFunction } from '../../js/ast/types.ts'

export type Invocation = {
    readonly parameters?: readonly BindingId[]
    readonly rest?: BindingId
    readonly self?: BindingId
    readonly captures?: readonly BindingId[]
    readonly args?: BindingId
}

/** A function's body, placed: all of the function but what it captures. */
export type _FunctionBody = Pick<FastFunction, 'target' | 'parameters' | 'rest' | 'self' | 'body'> & {
    /** Preserve the established function owner after generic tail elimination. */
    readonly named: boolean
}

/** A conversion in parts that depend on nothing of each other: `last` makes the block of the answers of `part(0)` to `part(count - 1)`. */
export type FastParts = {
    readonly count: number
    readonly part: (k: number) => _FunctionBody
    readonly last: (bodies: readonly _FunctionBody[]) => Block
}
