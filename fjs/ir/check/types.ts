/**
 * What the checker carries through a function, which [`scope`](./scope/module.f.js) extends.
 *
 * @module
 */

import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { Result } from '../../types/result/types.ts'
import type { Interface, Signature, Slot, Term, Type, Typed } from '../types.ts'

/**
 * What a label names: a `block`, which a `br` leaves with a value of its
 * type, a `loop`, which a `br` repeats with its parameters, or an open
 * label of a producer's scope, which a `br` leaves with a value of any type
 * (`exitTypes`).
 */
export type _Label = readonly ['block', Type] | readonly ['loop', readonly (readonly [name: string, type: Type])[]] | readonly ['open']

/**
 * The scope of a term: the name of its function or its constant, the locals
 * and labels it sees, the module's functions, the interfaces it imports,
 * and the types of the module's constants.
 */
export type _Env = {
    readonly name: string
    readonly locals: OrderedMap<Type>
    readonly labels: OrderedMap<_Label>
    readonly functions: OrderedMap<Signature>
    readonly imports: OrderedMap<Interface>
    readonly constants: OrderedMap<Type>
    /** The name of the sealed types' interface that the module defines, or `null`. */
    readonly own: string | null
    /**
     * Whether the module is in its owned stage, which the lifetime pass
     * writes: only there may a counted type that the module defines be
     * sealed, released, copied or dropped, in the pass's two forms.
     */
    readonly owned: boolean
    /**
     * Whether the term is in the body of a function of the module, whose
     * name is `name`: a constant's value or an interface's types have
     * names too, and those of a hook are no hook's body.
     */
    readonly body: boolean
    /**
     * The slot mark of the function whose body the term is in, whose forms
     * the checker takes there alone, or `null`.
     */
    readonly slot: Slot | null
    /**
     * Whether the function whose body the term is in is a string-unit
     * extractor: `code_unit_of` / `unit7_of` / `id6_of` may brand any
     * subtype of the brand's width there.
     */
    readonly extractsCodeUnits: boolean
}

/** Check one term in its current scope. */
export type _CheckTerm = (env: _Env, term: Term) => Result<Typed, string>

/** The narrowest type that holds two types, or null where none does. */
export type _Join = (env: _Env, a: Type, b: Type) => Type | null
