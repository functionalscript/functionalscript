/**
 * What the emitter carries through a function.
 *
 * @module
 */

import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { Expr, Instruction, ValType } from '../../media/wasm/types.ts'
import type { Type, Typed } from '../types.ts'
import type { View } from '../view/types.ts'
import type { Literals } from '../pipeline/literals/types.ts'

/**
 * A function that a module calls, its own or an imported one: its index,
 * its parameters' types, and the position and the name of the parameter
 * that it gives back, or `null`.
 */
export type _Callee = readonly [index: number, params: readonly Type[], back: readonly [at: number, name: string] | null]

/**
 * A function that the target binds with an instruction of its own, as each
 * of L0's `Memory` is: the instruction, and its parameters' types.
 */
export type _Bound = readonly [instruction: Instruction, params: readonly Type[]]

/**
 * What a label names: a `block` of a type, or a `loop`, with the first local
 * and the type of each of its parameters, which a `br` to it sets.
 */
export type _Target = readonly ['block', Type] | readonly ['loop', readonly (readonly [local: number, type: Type])[]]

/**
 * A name that holds a value: its first local, the type that it was
 * bound at, which a branch on a comparison may narrow where it is read, and
 * the constant that it is, where it takes no local, or `null`.
 */
export type _Local = readonly [local: number, type: Type, known: Instruction | null]

/**
 * The scope of a term: the first index of each local that holds a value,
 * and the type that it was bound at, the depth of the structure that each label names and what it is, how deep
 * the term stands, the first local that no term before it took, the
 * module's functions, the functions of each interface that it imports
 * from a host, those that the target binds with instructions, by their
 * interface, the module's view, which gives its sealed types their carriers, the
 * module's type section, which gives a block of more than one value its
 * type, the global of each constant, by its module, `self` for the
 * module's own, and its name, the table index of each function that a
 * `code` term names, the global of `table_base` where the loader makes
 * the table, and each string literal's place, by its type and its spelling,
 * from the global of the first one, `literalBase`. A type of the type
 * section is by its parameters and results.
 */
export type _Env = {
    readonly locals: OrderedMap<_Local>
    readonly labels: OrderedMap<readonly [depth: number, target: _Target]>
    readonly depth: number
    readonly next: number
    readonly functions: OrderedMap<_Callee>
    readonly imports: OrderedMap<OrderedMap<_Callee>>
    readonly bound: OrderedMap<OrderedMap<_Bound>>
    readonly view: View
    readonly types: OrderedMap<number>
    readonly globals: OrderedMap<OrderedMap<number>>
    readonly codes: OrderedMap<number>
    readonly tableBase: number | null
    readonly literals: Literals
    /** The index of the global of the first literal. */
    readonly literalBase: number
    /** The `ready` flag of each guarded constant of the module's own, by its name. */
    readonly ready: OrderedMap<number>
    /** The function, or the constant, whose code the term is part of: the `where` of its trap sites. */
    readonly where: string
    /** The code of each trap site, by its text, and the index of `trap_reason`, the global that a trap stores its code in, where the module has a site. */
    readonly sites: { readonly codes: OrderedMap<number>, readonly global: number | null }
}

/** A term's code, and the names and types of the locals that it takes, from `next` on. */
export type _Code = {
    readonly code: Expr
    readonly locals: readonly (readonly [name: string, type: ValType])[]
}

/** Emit one typed term in its current scope. */
export type _EmitTerm = (env: _Env, term: Typed) => _Code

/** `valueOf` of the emitter: a term as a value of a type that holds the term's. */
export type _ValueOf = (emitTerm: _EmitTerm, env: _Env, taken: number, x: Typed, to: Type) => _Code
