/** Rust spelling of prepared FAST, including the VM names the text uses. @module */

import type { Primitive } from '../../media/datajs/types.ts'
import type { RequiredMap } from '../../types/object/types.ts'
import type { BindingId, LoopTarget } from '../../js/ast/types.ts'
import type { TokenKind } from '../../text/marked/types.ts'
import type { Result } from '../../types/result/types.ts'
import type { Block, Function, Statement, Value } from '../../js/ast/prepare/types.ts'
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
    readonly runtime: string | null
    readonly text: (fn: Function) => string
    /**
     * The literals an earlier scope of the same function declared, which a
     * scope reads by their statics and does not declare again.
     */
    readonly known?: Literals | undefined
}

/** A prepared binding rendered as a target expression, for corpus adapters. */
export type External = { readonly binding: BindingId; readonly text: string; readonly view?: string | undefined; readonly uses?: readonly Use[] }

/** One token spelling shared by the prepared program, its imports and the enclosing Rust item. */
export type Printer = {
    readonly mark: (kind: TokenKind) => (text: string) => string
    readonly scope: (b: Block, options: Options, external?: readonly External[]) => Result<Scope, readonly unknown[]>
    readonly value: (v: Value, options: Options, external?: readonly External[]) => Result<Printed<string>, readonly unknown[]>
    readonly binding: (name: string, value: Value, options: Options, external?: readonly External[]) => Result<Printed<string>, readonly unknown[]>
    readonly useLines: (uses: Uses) => readonly string[]
    /** The import lines of exactly the names given, with the descriptor functions among them. */
    readonly imports: (uses: Uses) => readonly string[]
}

export type _StaticValue = Primitive | _Descriptor
export type _ContainerLiteral = Extract<Value, readonly ['array' | 'object', unknown]>
export type _ContainerVisit = { readonly kind: 'container'; readonly value: _ContainerLiteral; readonly id: BindingId | null }
export type _ContainerItem = _StaticValue | { readonly id: null; readonly definition: _Definition }
export type _Container =
    | { readonly kind: 'Array'; readonly items: readonly _ContainerItem[] }
    | { readonly kind: 'Object'; readonly fields: readonly (readonly [string, _ContainerItem])[] }
export type _Definition = _Container | { readonly kind: 'Function'; readonly fn: Function }
export type _Descriptor = { readonly id: BindingId; readonly definition: _Definition }
export type _StaticBindings = PersistentMap<BindingId, _StaticValue>

export type _Tokens = RequiredMap<'keyword' | 'literal' | 'string' | 'number', (text: string) => string>

export type _Binding = readonly [BindingId, Printed<string>, (Printed<string> | undefined)?, Printed<string>?]

export type _Context = Omit<Options, 'runtime'> & {
    readonly tupleRoot?: Block | undefined
    /** The block of a module initializer, whose statements are cut into parts. */
    readonly parts?: Block | undefined
    readonly linkSlots?: readonly (readonly [string, number])[] | undefined
    /** The target index of every function this point is inside, outermost first. */
    readonly carriers?: readonly number[] | undefined
    /** The module binding or the index of the runtime in a closure's capture frame. */
    readonly runtime: string | number | null
    readonly tokens: _Tokens
    readonly captures?: _StaticBindings | undefined
    readonly moduleInit?: boolean
    readonly native?: boolean
    /**
     * What a supplied binding reads as, for a slot of the frame or of the arguments the same slot lent, and
     * for a slot or a constant the value seen where it lives.
     */
    readonly bindings: PersistentMap<BindingId, _Binding>
    readonly ownership?: undefined | {
        readonly aliases: PersistentMap<BindingId, BindingId>
        readonly moves: PersistentMap<BindingId, NonNullable<_Context['owner']> | null>
    }
    /** Owned locals consumed by this statement or block result. */
    readonly takes?: PersistentMap<BindingId, boolean>
    readonly guardSlot?: BindingId
    readonly moveLocal?: BindingId | undefined
    /** How many blocks of the scope enclose this point: what a deeper block declares dies before it. */
    readonly depth?: number
    readonly owner?: Statement | Extract<Block['exit'], readonly ['yield', unknown]>
    readonly names?: _Names
    /** The literals the enclosing scope declares as statics; absent where nothing declares them. */
    readonly literals?: Literals | undefined
    readonly ready?: readonly PersistentMap<unknown, _Output>[]
}

export type _Names = {
    readonly containers: PersistentMap<Value, _Container>
    readonly staticBindings: _StaticBindings
    readonly staticFunctions: PersistentMap<Function, _StaticBindings>
    /** The linked built-ins a function carries in its frame, by the function's target index. */
    readonly links: PersistentMap<number, readonly StaticLink[]>
    /** Functions that use the runtime or pass it to a nested closure. */
    readonly runtimes: PersistentMap<number, boolean>
    /** How many values read each binding; a spelling that borrows in place is counted with the rest. */
    readonly reads: PersistentMap<BindingId, number>
    /**
     * The locals a function reads where they live: `'place'` for one that keeps a value of its own and that
     * nothing writes, and `'view'` for one that binds a view. A local that is written and keeps its own
     * values has no entry.
     */
    readonly kinds: PersistentMap<BindingId, 'place' | 'view'>
    readonly literals: Literals
    readonly bindings: PersistentMap<BindingId, string>
    readonly loops: PersistentMap<LoopTarget, string>
}

/**
 * What the names pass records of a function's locals, in program order: an immutable `define` and a mutable
 * slot with the depth, the context and the value of the declaration, a write of a slot with its context and
 * value, a local that keeps its own value with its depth, and what a `while` leaves of its slot.
 */
export type _Record =
    | readonly ['define' | 'slot', BindingId, depth: number, _Context, Value]
    | readonly ['write', BindingId, _Context, Value]
    | readonly ['place', BindingId, depth: number]
    | readonly ['result', BindingId, depth: number, slot: BindingId]

/** A value's spelling and, where the value is seen where it lives, the `ViewAny` that sees it. */
export type _Seen = readonly [...Printed<string>, view?: Printed<string>]

export type _Output = Printed<string | readonly string[]> | _Seen
