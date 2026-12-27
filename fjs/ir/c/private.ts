/**
 * What the C emitter carries through a function.
 *
 * @module
 */

import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { SealedDef, Type, Typed } from '../types.ts'
import type { List } from '../../types/list/types.ts'

/** The C type of a scalar: a word of a range, by its width and signedness, or a `double`. */
export type _CType = 'uint32_t' | 'int32_t' | 'uint64_t' | 'int64_t' | 'double'

/**
 * A name that a function declares at its top: a local of a C type, or
 * `null` for a label, which takes a number too, so that two labels never
 * share a name.
 */
export type _Decl = readonly [name: string, type: _CType | null]

/**
 * A term as C: the statements that run it, the expressions of its values,
 * one for each scalar, which read only locals and have no effect, and the
 * names it declares. `dead` says that no path runs past its statements, as
 * none does past a `trap` or a `br`; such a term has no values, and the
 * checker takes it only where no value is used: as the body of a `let`, an
 * arm, a `block`, a `loop` or a function.
 */
export type _Code = {
    /** The statements, each a line at its indent, as a list flattened once at the end of a function. */
    readonly stmts: List<string>
    readonly vals: readonly string[]
    /** The names that the statements declare, as a list flattened once. */
    readonly locals: List<_Decl>
    /** How many names `locals` holds. */
    readonly taken: number
    /** How many statements `stmts` holds. */
    readonly size: number
    readonly dead: boolean
}

/** A name that holds a value: the C names of its scalars, and the type that it was bound at. */
export type _Local = readonly [names: readonly string[], type: Type]

/**
 * What a label names: a `block`, its C label and the locals of its
 * value; a `loop`, its C label and the locals of each parameter; or the
 * function's `return` and its result.
 */
export type _Target =
    | readonly ['block', label: string, results: readonly string[], type: Type]
    | readonly ['loop', label: string, params: readonly _Local[]]
    | readonly ['return', type: Type]

/** The sealed types that a module's terms name: by the module that names each, then by its name. */
export type _Sealed = OrderedMap<OrderedMap<SealedDef>>

/**
 * A constant that a term reads: the C names of its scalars, its type, and
 * the C name of its `ready` flag, where it is guarded, or `null`.
 */
export type _Constant = readonly [names: readonly string[], type: Type, ready: string | null]

/**
 * A string literal of a module: its key, its type and the static that holds
 * it; the host's function that makes it from its units at `address`, or
 * `null` where its bits are known, ORed with `address` where it is a block
 * of the data segment.
 */
export type _Literal = {
    readonly key: string
    readonly type: Type
    readonly symbol: string
    readonly maker: string | null
    readonly units: number
    readonly address: number
    readonly bits: bigint | null
    readonly block: boolean
}

/**
 * A function that a term calls: its C name, its parameters' types, its
 * result, and the index of the parameter that it gives back, `returns`, or
 * `null`: a C function of the host that answers nothing, and the caller
 * reads that argument again.
 */
export type _Callee = {
    readonly symbol: string
    readonly params: readonly Type[]
    readonly result: Type
    readonly returns: number | null
}

/** What the terms of one function read of its module, which is the same for each of them. */
export type _EnvModule = {
    /** The functions that a term may call, by their module, `self` or an interface's name, then by their names. */
    readonly modules: OrderedMap<OrderedMap<_Callee>>
    /** The sealed types that the module's terms name, by their module, then by their names. */
    readonly sealed: _Sealed
    /** The constants that a term may read, by their module, `self` or an interface's name, then by their names. */
    readonly constants: OrderedMap<OrderedMap<_Constant>>
    /** The index in the table of each function whose code a term takes. */
    readonly codes: OrderedMap<number>
    /** The signature of each C pointer type of the table's functions, by its text, which `fjst_signature` holds. */
    readonly signatures: OrderedMap<number>
    /** How many functions the table holds. */
    readonly tableSize: number
    /** The static of each string literal, by its type and spelling. */
    readonly literals: OrderedMap<string>
    /** The function or constant that the terms are of, as a trap names it. */
    readonly where: string
}

/**
 * The scope of a term: the locals by their IR names, the labels, the first
 * number that no name before the term took, and what it reads of the
 * module. It is copied for most terms, so what stays the same in a
 * function is one field of it, `module`.
 */
export type _Env = {
    readonly locals: OrderedMap<_Local>
    readonly labels: OrderedMap<_Target>
    readonly next: number
    readonly module: _EnvModule
    /** The indent of the statements written here. */
    readonly indent: string
}

/** The terms of a sequence as one: their statements and values, and the values of each. */
export type _Sequence = {
    readonly code: _Code
    readonly each: readonly (readonly string[])[]
}

/** What writes a term, which the functions that `term` calls are handed, since they call it too. */
export type _EmitTerm = (env: _Env, x: Typed) => _Code

/** The pieces of the C of a module, which one translation unit or several lay out. */
export type _Pieces = {
    /** Whether the module has a memory. */
    readonly memory: boolean
    /** What the host gives, declared. */
    readonly externs: readonly string[]
    /** Each constant and string literal whose value is known, defined. */
    readonly known: readonly string[]
    /** Each static that starts at zero, as `type name`. */
    readonly state: readonly string[]
    /** The data segment, defined, where it has bytes. */
    readonly data: readonly string[]
    /** The prototype of each function, with what it says of the function's effects. */
    readonly prototypes: readonly string[]
    /** The arrays of the function table, declared with no linkage, and the value of each. */
    readonly tableDecls: readonly string[]
    readonly tableValues: readonly string[]
    /** Each function's text, by its name. */
    readonly bodies: readonly (readonly [string, string])[]
    readonly start: string
    /** `fjs_init`, where the module has constants. */
    readonly init: readonly string[]
}
