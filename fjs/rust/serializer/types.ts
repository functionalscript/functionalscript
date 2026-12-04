/** Rust spelling of prepared FAST, including the VM names the text uses. @module */

import type { BindingId } from '../../js/ast/types.ts'
import type { TokenKind } from '../../text/marked/types.ts'
import type { Result } from '../../types/result/types.ts'
import type { Block, Function, Value } from '../../js/ast/prepare/types.ts'

export type Use = readonly [module: 'vm' | 'unstable', name: string]
export type Printed<T> = readonly [value: T, uses: readonly Use[]]
export type Uses = {
    readonly vm: readonly string[]
    readonly unstable: readonly string[]
}
export type Scope = { readonly lines: readonly string[]; readonly uses: Uses }

/** Target runtime spelling and externally chosen function representation. */
export type Options = {
    readonly runtime: string | null
    readonly text: (fn: Function) => string
}

/** A prepared binding rendered as a target expression, for corpus adapters. */
export type External = { readonly binding: BindingId; readonly text: string; readonly uses?: readonly Use[] }

/** One token spelling shared by the prepared program, its imports and the enclosing Rust item. */
export type Printer = {
    readonly mark: (kind: TokenKind) => (text: string) => string
    readonly scope: (b: Block, options: Options, external?: readonly External[], native?: boolean) => Result<Scope, readonly unknown[]>
    readonly value: (v: Value, options: Options, external?: readonly External[], result?: boolean) => Result<Printed<string>, readonly unknown[]>
    readonly binding: (name: string, value: Value, options: Options, external?: readonly External[]) => Result<Printed<string>, readonly unknown[]>
    readonly useLines: (uses: Uses, bound: string | null) => readonly string[]
}
