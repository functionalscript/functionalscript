/** Rust spelling of prepared FAST, including the VM names the text uses. @module */

import type { BindingId } from '../../js/ast/types.ts'
import type { TokenKind } from '../../text/marked/types.ts'
import type { Result } from '../../types/result/types.ts'
import type { Block, Function, Value } from '../../js/ast/prepare/types.ts'
import type { PersistentMap } from '../../types/map/types.ts'

export type Use = readonly [module: 'vm' | 'unstable', name: string]
export type Printed<T> = readonly [value: T, uses: readonly Use[]]
export type Uses = {
    readonly vm: readonly string[]
    readonly unstable: readonly string[]
}
/** A scope's string and bigint literals, each with the number of its `LITERAL_n` static. */
export type Literals = PersistentMap<string | bigint, number>

/**
 * A printed scope: the statics it declares for its literals, its lines, the
 * names both spell, and every literal in reach of it, the ones it was given
 * and its own, for a later scope of the same function to be given.
 */
export type Scope = {
    readonly statics: readonly string[]
    readonly lines: readonly string[]
    readonly uses: Uses
    readonly literals: Literals
}

/** A static built-in ID and the Rust accessor or local that supplies its value. */
export type StaticLink = { readonly id: string; readonly local: string; readonly direct: boolean }

/** Target runtime spelling and externally chosen function representation. */
export type Options = {
    /** Return the module linker's values as a Rust tuple. */
    readonly tuple?: boolean | undefined
    readonly links?: readonly StaticLink[] | undefined
    readonly capturedLinks?: ((owner: number) => readonly StaticLink[]) | undefined
    readonly runtime: string | null
    readonly text: (fn: Function) => string
    /**
     * The literals an earlier scope of the same function declared, which a
     * scope reads by their statics and does not declare again.
     */
    readonly known?: Literals | undefined
}

/** A prepared binding rendered as a target expression, for corpus adapters. */
export type External = { readonly binding: BindingId; readonly text: string; readonly uses?: readonly Use[] }

/** One token spelling shared by the prepared program, its imports and the enclosing Rust item. */
export type Printer = {
    readonly mark: (kind: TokenKind) => (text: string) => string
    readonly scope: (b: Block, options: Options, external?: readonly External[]) => Result<Scope, readonly unknown[]>
    readonly value: (v: Value, options: Options, external?: readonly External[], result?: boolean) => Result<Printed<string>, readonly unknown[]>
    readonly binding: (name: string, value: Value, options: Options, external?: readonly External[]) => Result<Printed<string>, readonly unknown[]>
    readonly useLines: (uses: Uses) => readonly string[]
    /** The import lines of exactly the names given, with the descriptor functions among them. */
    readonly imports: (uses: Uses) => readonly string[]
}
